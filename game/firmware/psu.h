#ifndef PSU_H
#define PSU_H

/* 控制函式每 10 µs 執行一次。回傳 0.0 到 0.9 的 Duty。 */
#define PSU_PERIOD_S 0.00001f

float control_step(float target_v, float measured_v);

#endif
