/* 一支完整的 Buck 電源韌體，可以直接在電腦上執行。
 * EE Handouts 教學範例，所有數值都是教學虛構，不是任何實機的設計。
 *
 * 編譯：gcc -std=c99 -Wall -Wextra -o buck_firmware buck_firmware.c
 * 執行：./buck_firmware        （Windows：buck_firmware.exe）
 *
 * 第 1 到 6 段是韌體。換到真的板子時，只重寫第 3 段，並換掉第 7 段。
 * 沒有做的事：硬體過流比較器、看門狗、校正、通訊、睡眠。真的板子不能少了前兩項。 */
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>

/* ===== 1. 設定：所有數字集中在這裡 ===== */
#define TS_S            0.00005f  /* 控制中斷週期 50 us */
#define TICKS_PER_MS    20        /* 20 次中斷是 1 ms */
#define VOUT_SET_V      12.0f
#define RAMP_V_PER_MS   0.6f      /* 0 到 12 V 走 20 ms */
#define I_LIMIT_A       10.0f     /* 限制：電壓迴路最多只能要這麼多電流 */
#define I_TRIP_A        15.0f     /* 保護：超過就關，門檻要比限制高 */
#define V_TRIP_V        14.0f
#define VIN_OK_V        40.0f     /* 輸入高於這裡才准開機 */
#define VIN_OK_MS       10        /* 而且要連續 10 ms */
#define VIN_LOW_V       36.0f     /* 運轉中低於這裡就停；比開機門檻低，才不會來回跳 */
#define VOUT_LOW_V      9.6f      /* 運轉中輸出低於 80% */
#define VOUT_LOW_MS     5         /* 連續 5 ms，判定短路或過載 */
#define DUTY_MAX        0.9f
#define KP_V            1.9f      /* 電壓迴路：每差 1 V，多要 1.9 A */
#define KI_V            0.03f     /* 每拍再加上誤差的 0.03 倍 */
#define KP_I            2.8f      /* 電流迴路：每差 1 A，電感多給 2.8 V */

/* ===== 2. 中斷與主迴圈共用的資料 ===== */
typedef enum { ST_OFF, ST_CHECK, ST_RAMP, ST_RUN, ST_FAULT } state_t;
typedef enum { FAULT_NONE, FAULT_OC, FAULT_OV, FAULT_VIN, FAULT_SHORT } fault_t;

/* 主迴圈寫，中斷讀 */
static volatile bool  g_run_allowed;
static volatile float g_vref;
/* 中斷寫，主迴圈讀 */
static volatile float    g_vin, g_vout, g_il;
static volatile uint32_t g_ticks;
/* 故障鎖存：中斷只會設定它，只有清除故障的動作會放開它 */
static volatile fault_t  g_fault;
/* 使用者的要求：真的板子上由通訊或按鍵寫入 */
static volatile bool g_cmd_on, g_cmd_clear;

static state_t g_state;

/* ===== 3. 硬體介面：換板子只改這裡 ===== */
typedef struct { uint16_t vin, vout, il; } adc_t;
static adc_t hal_adc_read(void);
static void  hal_pwm_set(float duty);   /* 下一個週期生效 */
static void  hal_pwm_off(void);         /* 立刻關斷 */

/* ===== 4. 控制中斷：每 50 us 一次，只做不能等的事 ===== */
static void control_isr(void)
{
    static float integ;

    /* 量測：ADC 數字換成伏特與安培 */
    const adc_t raw = hal_adc_read();
    const float vin  = raw.vin  * (80.0f / 4096.0f);
    const float vout = raw.vout * (20.0f / 4096.0f);
    const float il   = raw.il   * (25.0f / 4096.0f);
    g_vin = vin; g_vout = vout; g_il = il;
    g_ticks++;

    /* 保護：先檢查，再控制 */
    if (g_fault == FAULT_NONE) {
        if (il > I_TRIP_A)        g_fault = FAULT_OC;
        else if (vout > V_TRIP_V) g_fault = FAULT_OV;
    }
    if (g_fault != FAULT_NONE || !g_run_allowed) {
        hal_pwm_off();
        integ = 0.0f;             /* 下次開機從乾淨的狀態開始 */
        return;
    }

    /* 電壓迴路：算出要多少電流，並限制在 0 到 I_LIMIT_A */
    const float ev = g_vref - vout;
    float iref = KP_V * ev + integ;
    if (iref > I_LIMIT_A)  iref = I_LIMIT_A;
    else if (iref < 0.0f)  iref = 0.0f;
    else                   integ += KI_V * ev;   /* 碰到限制就不再累加 */

    /* 電流迴路：算出電感要多少電壓，再換成責任週期 */
    float duty = (vout + KP_I * (iref - il)) / (vin > 1.0f ? vin : 1.0f);
    if (duty > DUTY_MAX) duty = DUTY_MAX;
    if (duty < 0.0f)     duty = 0.0f;
    hal_pwm_set(duty);
}

/* ===== 5. 慢速工作：每 1 ms 一次，決定現在該做什麼 ===== */
static void enter(state_t next)
{
    g_run_allowed = (next == ST_RAMP || next == ST_RUN);
    g_state = next;
}

static void task_1ms(void)
{
    static int ok_ms, low_ms;

    /* 不管在哪個狀態，都先看故障與關機 */
    if (g_run_allowed && g_vin < VIN_LOW_V && g_fault == FAULT_NONE) g_fault = FAULT_VIN;
    if (g_fault != FAULT_NONE) enter(ST_FAULT);
    else if (!g_cmd_on)        enter(ST_OFF);

    switch (g_state) {
    case ST_OFF:
        if (g_cmd_on) { ok_ms = 0; enter(ST_CHECK); }
        break;
    case ST_CHECK:                              /* 輸入要連續正常 */
        ok_ms = (g_vin > VIN_OK_V) ? ok_ms + 1 : 0;
        if (ok_ms >= VIN_OK_MS) { g_vref = g_vout; enter(ST_RAMP); }
        break;
    case ST_RAMP:                               /* 目標慢慢往上走 */
        g_vref = g_vref + RAMP_V_PER_MS;
        if (g_vref >= VOUT_SET_V) { g_vref = VOUT_SET_V; low_ms = 0; enter(ST_RUN); }
        break;
    case ST_RUN:                                /* 輸出一直拉不起來，就是短路 */
        low_ms = (g_vout < VOUT_LOW_V) ? low_ms + 1 : 0;
        if (low_ms >= VOUT_LOW_MS) { g_fault = FAULT_SHORT; enter(ST_FAULT); }
        break;
    case ST_FAULT:                              /* 有人清除才離開 */
        if (g_cmd_clear) { g_fault = FAULT_NONE; enter(ST_OFF); }
        break;
    }
    g_cmd_clear = false;                        /* 清除要求只用一次 */
}

/* ===== 6. 主迴圈：一直繞，時間到了才做慢速工作 ===== */
static void main_loop_once(void)
{
    static uint32_t last;
    if (g_ticks - last >= TICKS_PER_MS) { last += TICKS_PER_MS; task_1ms(); }
    /* 通訊、顯示、記錄放在這裡：晚一點做也沒關係的事 */
}

/* 真的板子上，main() 只剩這幾行：
 *     hal_init();  start_control_timer();
 *     for (;;) main_loop_once();
 */

/* ===== 7. 電腦上的替身：功率級、ADC 與測試劇本。真的板子不需要這一段 ===== */
static struct { double vin, il, vout, load_ohm, duty; } plant;

static uint16_t to_adc(double value, double full_scale)
{
    const double n = value / full_scale * 4096.0;
    return (uint16_t)(n < 0.0 ? 0.0 : n > 4095.0 ? 4095.0 : n);
}
static adc_t hal_adc_read(void)
{
    const adc_t a = { to_adc(plant.vin, 80.0), to_adc(plant.vout, 20.0), to_adc(plant.il, 25.0) };
    return a;
}
static void hal_pwm_set(float duty) { plant.duty = duty; }
static void hal_pwm_off(void)       { plant.duty = 0.0; }

static void plant_step(double dt)       /* 開關動作平均掉；二極體不讓電流反向 */
{
    const double L = 220e-6, C = 1000e-6, DCR = 0.05;
    plant.il += (plant.vin * plant.duty - plant.vout - plant.il * DCR) / L * dt;
    if (plant.il < 0.0) plant.il = 0.0;
    plant.vout += (plant.il - plant.vout / plant.load_ohm) / C * dt;
}

int main(void)
{
    static const char *const state_name[] = { "OFF", "CHECK", "RAMP", "RUN", "FAULT" };
    static const char *const fault_name[] = { "-", "OVERCURRENT", "OVERVOLTAGE", "INPUT", "SHORT" };
    state_t shown = ST_OFF;
    double il_max = 0.0, v_before = 0.0, v_dip = 99.0, v_end = 0.0;
    fault_t seen = FAULT_NONE;

    printf("time_ms state  vin    vout   iL     fault\n");
    for (int k = 0; k <= 200 * TICKS_PER_MS; k++) {
        const double ms = (double)k / TICKS_PER_MS;

        /* 測試劇本：輸入 20 ms 升到 48 V，5 ms 時下令開機，70 ms 加重負載，
         * 100 到 130 ms 輸出短路，150 ms 清除故障 */
        plant.vin = ms < 20.0 ? 48.0 * ms / 20.0 : 48.0;
        plant.load_ohm = (ms >= 100.0 && ms < 130.0) ? 0.05 : (ms >= 70.0 ? 2.0 : 6.0);
        if (ms >= 5.0) g_cmd_on = true;
        if (k == 150 * TICKS_PER_MS) g_cmd_clear = true;

        control_isr();                          /* 真的板子由計時器觸發 */
        main_loop_once();
        if (g_state != shown || k % (10 * TICKS_PER_MS) == 0) {
            shown = g_state;
            printf("%7.2f %-6s %5.2f  %5.2f  %5.2f  %s\n", ms, state_name[g_state],
                   plant.vin, plant.vout, plant.il, fault_name[g_fault]);
        }
        for (int i = 0; i < 10; i++) plant_step(TS_S / 10.0);

        /* 記下驗收要看的數字 */
        if (plant.il > il_max) il_max = plant.il;
        if (k == 69 * TICKS_PER_MS) v_before = plant.vout;
        if (ms >= 70.0 && ms < 100.0 && plant.vout < v_dip) v_dip = plant.vout;
        if (k == 140 * TICKS_PER_MS) seen = g_fault;
        v_end = plant.vout;
    }

    const bool pass = v_before > 11.9 && v_before < 12.1 && v_dip > VOUT_LOW_V
                   && il_max < I_TRIP_A && seen == FAULT_SHORT
                   && g_state == ST_RUN && v_end > 11.9 && v_end < 12.1;
    printf("steady %.3f V, dip %.3f V, max iL %.2f A, end %.3f V\n%s\n",
           v_before, v_dip, il_max, v_end, pass ? "PASS" : "FAIL");
    return pass ? 0 : 1;
}
