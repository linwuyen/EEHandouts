/*
 * EEHandouts circuit animation + step-by-step derivations.
 *
 * Ideal teaching models (asynchronous diode, lossless parts, resistive load, steady state,
 * constant output voltage within a period). The animation shows WHERE current flows in each
 * switching interval; dash speed is proportional to |current|. Not SPICE, not a design check.
 *
 * Pure model functions are exported for Node tests (globalThis.EE_VISUAL_MODEL).
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------ models */
  // K = 2 L fs / R' (R' referred to the inductor side). Boundary K_crit per topology.
  var TOPOLOGIES = {
    buck: {
      name: 'Buck 降壓', defaults: { vin: 24, d: 0.4, l: 47e-6, r: 5, fs: 100e3 },
      rRange: [1, 100], kcrit: function (d) { return 1 - d; },
      mCCM: function (d) { return d; },
      mDCM: function (d, k) { return 2 / (1 + Math.sqrt(1 + 4 * k / (d * d))); },
      vOn: function (vin, vo) { return vin - vo; }, vOff: function (vin, vo) { return -vo; },
      iAvgCCM: function (vo, r, d) { return vo / r; },
      outDuring: 'all'
    },
    boost: {
      name: 'Boost 升壓', defaults: { vin: 12, d: 0.5, l: 47e-6, r: 20, fs: 100e3 },
      rRange: [2, 300], kcrit: function (d) { return d * (1 - d) * (1 - d); },
      mCCM: function (d) { return 1 / (1 - d); },
      mDCM: function (d, k) { return (1 + Math.sqrt(1 + 4 * d * d / k)) / 2; },
      vOn: function (vin) { return vin; }, vOff: function (vin, vo) { return vin - vo; },
      iAvgCCM: function (vo, r, d) { return vo / (r * (1 - d)); },
      outDuring: 'off'
    },
    buckboost: {
      name: '反相 Buck-Boost', defaults: { vin: 12, d: 0.4, l: 47e-6, r: 10, fs: 100e3 },
      rRange: [1, 200], kcrit: function (d) { return (1 - d) * (1 - d); },
      mCCM: function (d) { return d / (1 - d); },
      mDCM: function (d, k) { return d / Math.sqrt(k); },
      vOn: function (vin) { return vin; }, vOff: function (vin, vo) { return -vo; },
      iAvgCCM: function (vo, r, d) { return vo / (r * (1 - d)); },
      outDuring: 'off'
    },
    flyback: {
      // Inductor = magnetizing Lm on the primary; n = Np/Ns. Equivalent to Buck-Boost with
      // Vo' = n·Vo and R' = n²·R on the primary side.
      name: 'Flyback 返馳', defaults: { vin: 48, d: 0.35, l: 200e-6, r: 5, fs: 100e3, n: 4 },
      rRange: [1, 200], kcrit: function (d) { return (1 - d) * (1 - d); },
      mCCM: function (d) { return d / (1 - d); },
      mDCM: function (d, k) { return d / Math.sqrt(k); },
      vOn: function (vin) { return vin; }, vOff: function (vin, voRef) { return -voRef; },
      iAvgCCM: function (voRef, rRef, d) { return voRef / (rRef * (1 - d)); },
      outDuring: 'off'
    }
  };

  /**
   * Steady-state solution. Returns mode, Vo, interval fractions (d, d2, d3) and the
   * inductor (magnetizing, primary-referred) current breakpoints.
   */
  function solve(topo, params) {
    var T = TOPOLOGIES[topo];
    if (!T) throw new Error('Unknown topology ' + topo);
    var p = Object.assign({}, T.defaults, params || {});
    var n = topo === 'flyback' ? p.n : 1;
    var rRef = p.r * n * n, ts = 1 / p.fs;
    var k = 2 * p.l * p.fs / rRef, kc = T.kcrit(p.d);
    var ccm = k >= kc;
    var mode = Math.abs(k - kc) / kc < 1e-3 ? 'BCM' : ccm ? 'CCM' : 'DCM';
    var mRef = ccm ? T.mCCM(p.d) : T.mDCM(p.d, k);
    var voRef = mRef * p.vin;            // output referred to the inductor side
    var vo = voRef / n;                  // real output (magnitude for the inverting stage)
    var vOn = T.vOn(p.vin, voRef), vOff = T.vOff(p.vin, voRef);
    var d2, iMin, iMax;
    if (ccm) {
      var ripple = vOn * p.d * ts / p.l;
      var avg = T.iAvgCCM(voRef, rRef, p.d);
      iMin = avg - ripple / 2; iMax = avg + ripple / 2; d2 = 1 - p.d;
    } else {
      iMin = 0; iMax = vOn * p.d * ts / p.l; d2 = iMax * p.l / (-vOff * ts);
    }
    return {
      topo: topo, params: p, n: n, mode: mode, ccm: ccm, k: k, kcrit: kc,
      vo: vo, io: vo / p.r, voRef: voRef, vOn: vOn, vOff: vOff,
      d: p.d, d2: d2, d3: Math.max(0, 1 - p.d - d2), iMin: iMin, iMax: iMax, ts: ts,
      outDuring: T.outDuring
    };
  }

  function phaseAt(s, t) {
    var x = ((t % 1) + 1) % 1;
    if (x < s.d) return 'on';
    if (x < s.d + s.d2) return 'off';
    return 'zero';
  }
  /** Inductor current (primary-referred for Flyback) at fraction t of the period. */
  function currentAt(s, t) {
    var x = ((t % 1) + 1) % 1;
    if (x < s.d) return s.iMin + (s.iMax - s.iMin) * x / s.d;
    if (x < s.d + s.d2) return s.iMax - (s.iMax - s.iMin) * (x - s.d) / s.d2;
    return 0;
  }
  function inductorVoltageAt(s, t) {
    var ph = phaseAt(s, t);
    return ph === 'on' ? s.vOn : ph === 'off' ? s.vOff : 0;
  }
  /** Current delivered to the output node (C ∥ R) by the switching cell. */
  function outputCurrentAt(s, t) {
    var i = currentAt(s, t), ph = phaseAt(s, t);
    if (s.outDuring === 'all') return i;
    return ph === 'off' ? i * s.n : 0;
  }

  /* --------------------------------------------------------- schematics */
  var TOP = 70, BOT = 250;
  var CIRCUITS = {
    buck: {
      parts: [
        { id: 'Vin', type: 'source', a: [60, BOT], b: [60, TOP] },
        { id: 'S', type: 'switch', a: [110, TOP], b: [190, TOP] },
        { id: 'D', type: 'diode', a: [240, BOT], b: [240, TOP], side: -1 },
        { id: 'L', type: 'inductor', a: [280, TOP], b: [380, TOP] },
        { id: 'C', type: 'cap', a: [450, TOP], b: [450, BOT], side: -1 },
        { id: 'R', type: 'resistor', a: [540, TOP], b: [540, BOT], side: -1 }
      ],
      wires: [[[60, TOP], [110, TOP]], [[190, TOP], [280, TOP]], [[380, TOP], [540, TOP]], [[60, BOT], [540, BOT]]],
      dots: [[240, TOP], [240, BOT], [450, TOP], [450, BOT]],
      flows: {
        on: [[60, BOT], [60, TOP], [540, TOP], [540, BOT], [60, BOT]],
        off: [[240, BOT], [240, TOP], [540, TOP], [540, BOT], [240, BOT]],
        cap: [[450, BOT], [450, TOP], [540, TOP], [540, BOT], [450, BOT]]
      },
      conduct: { on: ['Vin', 'S', 'L', 'C', 'R'], off: ['D', 'L', 'C', 'R'], zero: ['C', 'R'] }
    },
    boost: {
      parts: [
        { id: 'Vin', type: 'source', a: [60, BOT], b: [60, TOP] },
        { id: 'L', type: 'inductor', a: [100, TOP], b: [200, TOP] },
        { id: 'S', type: 'switch', a: [240, TOP], b: [240, BOT], side: -1 },
        { id: 'D', type: 'diode', a: [280, TOP], b: [370, TOP] },
        { id: 'C', type: 'cap', a: [450, TOP], b: [450, BOT], side: -1 },
        { id: 'R', type: 'resistor', a: [540, TOP], b: [540, BOT], side: -1 }
      ],
      wires: [[[60, TOP], [100, TOP]], [[200, TOP], [280, TOP]], [[370, TOP], [540, TOP]], [[60, BOT], [540, BOT]]],
      dots: [[240, TOP], [240, BOT], [450, TOP], [450, BOT]],
      flows: {
        on: [[60, BOT], [60, TOP], [240, TOP], [240, BOT], [60, BOT]],
        off: [[60, BOT], [60, TOP], [540, TOP], [540, BOT], [60, BOT]],
        cap: [[450, BOT], [450, TOP], [540, TOP], [540, BOT], [450, BOT]]
      },
      conduct: { on: ['Vin', 'L', 'S', 'C', 'R'], off: ['Vin', 'L', 'D', 'C', 'R'], zero: ['C', 'R'] }
    },
    buckboost: {
      parts: [
        { id: 'Vin', type: 'source', a: [60, BOT], b: [60, TOP] },
        { id: 'S', type: 'switch', a: [110, TOP], b: [190, TOP] },
        { id: 'L', type: 'inductor', a: [240, TOP], b: [240, BOT], side: -1 },
        { id: 'D', type: 'diode', a: [370, TOP], b: [290, TOP] },
        { id: 'C', type: 'cap', a: [450, TOP], b: [450, BOT], side: -1 },
        { id: 'R', type: 'resistor', a: [540, TOP], b: [540, BOT], side: -1 }
      ],
      wires: [[[60, TOP], [110, TOP]], [[190, TOP], [290, TOP]], [[370, TOP], [540, TOP]], [[60, BOT], [540, BOT]]],
      dots: [[240, TOP], [240, BOT], [450, TOP], [450, BOT]],
      flows: {
        on: [[60, BOT], [60, TOP], [240, TOP], [240, BOT], [60, BOT]],
        off: [[240, TOP], [240, BOT], [540, BOT], [540, TOP], [240, TOP]],
        cap: [[540, BOT], [540, TOP], [450, TOP], [450, BOT], [540, BOT]]
      },
      conduct: { on: ['Vin', 'S', 'L', 'C', 'R'], off: ['L', 'D', 'C', 'R'], zero: ['C', 'R'] },
      outLabel: '−Vo'
    },
    flyback: {
      parts: [
        { id: 'Vin', type: 'source', a: [60, BOT], b: [60, TOP] },
        { id: 'L', type: 'inductor', a: [200, 80], b: [200, 160], side: -1, label: 'Np' },
        { id: 'S', type: 'switch', a: [200, 180], b: [200, BOT], side: -1 },
        { id: 'Ns', type: 'inductor', a: [256, 80], b: [256, 160], side: 1, label: 'Ns' },
        { id: 'D', type: 'diode', a: [300, TOP], b: [380, TOP] },
        { id: 'C', type: 'cap', a: [450, TOP], b: [450, BOT], side: -1 },
        { id: 'R', type: 'resistor', a: [540, TOP], b: [540, BOT], side: -1 }
      ],
      wires: [[[60, TOP], [200, TOP], [200, 80]], [[200, 160], [200, 180]], [[60, BOT], [200, BOT]],
        [[256, 80], [256, TOP], [300, TOP]], [[380, TOP], [540, TOP]], [[256, 160], [256, BOT], [540, BOT]]],
      dots: [[450, TOP], [450, BOT]],
      core: true,
      flows: {
        on: [[60, BOT], [60, TOP], [200, TOP], [200, BOT], [60, BOT]],
        off: [[256, BOT], [256, TOP], [540, TOP], [540, BOT], [256, BOT]],
        cap: [[450, BOT], [450, TOP], [540, TOP], [540, BOT], [450, BOT]]
      },
      conduct: { on: ['Vin', 'L', 'S', 'C', 'R'], off: ['Ns', 'D', 'C', 'R'], zero: ['C', 'R'] }
    }
  };

  var PHASE_TEXT = {
    buck: {
      on: '開關導通：Vin 經 S 推電流穿過電感到負載。VL = Vin − Vo > 0，電感電流上升、儲能增加。',
      off: '開關關斷：電感電流不能突變，改走二極體續流。VL = −Vo，電流下降、電感把能量交給輸出。',
      zero: 'DCM 零電流區：電感電流已降到 0，二極體截止，只剩輸出電容供應負載。'
    },
    boost: {
      on: '開關導通：電感直接接在 Vin 兩端充電（VL = Vin），二極體反偏；此時負載只靠電容。',
      off: '開關關斷：電感電壓反轉，與 Vin 串聯經二極體一起送到輸出，所以 Vo > Vin。VL = Vin − Vo < 0。',
      zero: 'DCM 零電流區：電感能量已送完，二極體截止，電容獨自供應負載。'
    },
    buckboost: {
      on: '開關導通：Vin 只對電感充電（VL = Vin），輸出與輸入完全斷開，負載靠電容。',
      off: '開關關斷：電感電流經二極體從輸出「往回拉」，輸出極性為負。VL = −|Vo|。',
      zero: 'DCM 零電流區：電感電流為 0，只剩電容供應負載。'
    },
    flyback: {
      on: '開關導通：一次側激磁電感充電（VLm = Vin），二次側因點記號相反而二極體反偏，能量存在磁芯。',
      off: '開關關斷：磁芯能量從二次側經二極體釋放到輸出；一次側看到反射電壓 n·Vo。',
      zero: 'DCM 零電流區：磁芯能量已釋放完，二極體截止，電容供應負載。'
    }
  };
  var PHASE_NAME = { on: 'ON（開關導通）', off: 'OFF（續流／放能）', zero: 'ZERO（DCM 零電流）' };

  /* ------------------------------------------------------- derivations */
  var DERIVATIONS = {
    'buck-vs': {
      topo: 'buck', title: 'Buck：伏秒平衡推出 Vo = D·Vin', ccmOnly: true,
      dcm: { tex: '(V_{in}-V_o)D-V_oD_2=0\\;\\Rightarrow\\;V_o=\\frac{D}{D+D_2}V_{in}', plain: '(Vin − Vo)·D − Vo·D2 = 0 ⇒ Vo = D/(D + D2) · Vin', vo: function (s) { return s.params.vin * s.d / (s.d + s.d2); } },
      steps: [
        { text: 'ON 區間：S 導通，電感左端接 Vin、右端接 Vo。', tex: 'v_L=V_{in}-V_o', plain: 'vL = Vin − Vo', parts: ['S', 'L'], interval: 'on' },
        { text: 'OFF 區間：二極體續流，電感左端接地。', tex: 'v_L=-V_o', plain: 'vL = −Vo', parts: ['D', 'L'], interval: 'off' },
        { text: '穩態時一週期結束電感電流回到原值，所以電感電壓的面積（伏秒）加總為零。看波形：ON 的正面積等於 OFF 的負面積。', tex: '(V_{in}-V_o)\\,DT_s+(-V_o)(1-D)T_s=0', plain: '(Vin − Vo)·D·Ts + (−Vo)·(1−D)·Ts = 0', parts: ['L'], interval: 'period' },
        { text: '展開整理，Ts 約掉。只在 CCM（整個 OFF 區間都有電流）成立。', tex: 'V_o=D\\,V_{in}', plain: 'Vo = D·Vin', parts: ['C', 'R'], interval: null },
        { text: '順便得到電流漣波：ON 區間電流以 (Vin−Vo)/L 的斜率上升 D·Ts 的時間。', tex: '\\Delta I_L=\\frac{(V_{in}-V_o)\\,D}{L f_s}', plain: 'ΔIL = (Vin − Vo)·D / (L·fs)', parts: ['L'], interval: 'on' }
      ]
    },
    'buck-boundary': {
      topo: 'buck', title: 'Buck：CCM／DCM 邊界 2Lfs/R = 1 − D',
      steps: [
        { text: '電感平均電流等於負載電流（電容平均電流為 0）。', tex: '\\bar I_L=I_o=\\frac{V_o}{R}', plain: 'IL(avg) = Io = Vo/R', parts: ['L', 'R'], interval: 'period' },
        { text: '用 OFF 區間寫漣波：電流以 Vo/L 下降 (1−D)Ts。', tex: '\\Delta I_L=\\frac{V_o(1-D)}{L f_s}', plain: 'ΔIL = Vo·(1−D)/(L·fs)', parts: ['D', 'L'], interval: 'off' },
        { text: '邊界（BCM）：谷值剛好碰到 0，也就是平均值等於漣波的一半。', tex: '\\frac{V_o}{R}=\\frac{1}{2}\\cdot\\frac{V_o(1-D)}{L f_s}', plain: 'Vo/R = ½ · Vo·(1−D)/(L·fs)', parts: ['L'], interval: 'off' },
        { text: '整理成無因次的 K。K 大於邊界時是 CCM；負載變輕（R 變大）K 變小，就會掉進 DCM。拖 R 滑桿試試。', tex: 'K=\\frac{2Lf_s}{R}\\;\\ge\\;1-D\\;\\Rightarrow\\;\\text{CCM}', plain: 'K = 2L·fs/R ≥ 1 − D ⇒ CCM', parts: ['R'], interval: null }
      ]
    },
    'boost-vs': {
      topo: 'boost', title: 'Boost：伏秒平衡推出 Vo = Vin/(1 − D)', ccmOnly: true,
      dcm: { tex: 'V_{in}D+(V_{in}-V_o)D_2=0\\;\\Rightarrow\\;V_o=\\frac{D+D_2}{D_2}V_{in}', plain: 'Vin·D + (Vin − Vo)·D2 = 0 ⇒ Vo = (D + D2)/D2 · Vin', vo: function (s) { return s.params.vin * (s.d + s.d2) / s.d2; } },
      steps: [
        { text: 'ON：S 把電感右端接地，電感兩端就是 Vin。', tex: 'v_L=V_{in}', plain: 'vL = Vin', parts: ['L', 'S'], interval: 'on' },
        { text: 'OFF：電感經二極體接到輸出，右端被 Vo 鉗住。', tex: 'v_L=V_{in}-V_o', plain: 'vL = Vin − Vo', parts: ['L', 'D'], interval: 'off' },
        { text: '伏秒平衡：ON 的正面積等於 OFF 的負面積。', tex: 'V_{in}DT_s+(V_{in}-V_o)(1-D)T_s=0', plain: 'Vin·D·Ts + (Vin − Vo)·(1−D)·Ts = 0', parts: ['L'], interval: 'period' },
        { text: '解出輸出（只在 CCM 成立）。D 越接近 1 增益越大；但真實電路有銅損，增益不會無限大（見 Boost 寄生電阻課節）。', tex: 'V_o=\\frac{V_{in}}{1-D}', plain: 'Vo = Vin / (1 − D)', parts: ['C', 'R'], interval: null }
      ]
    },
    'buckboost-vs': {
      topo: 'buckboost', title: '反相 Buck-Boost：|Vo| = D/(1 − D)·Vin', ccmOnly: true,
      dcm: { tex: 'V_{in}D-|V_o|D_2=0\\;\\Rightarrow\\;|V_o|=\\frac{D}{D_2}V_{in}', plain: 'Vin·D − |Vo|·D2 = 0 ⇒ |Vo| = D/D2 · Vin', vo: function (s) { return s.params.vin * s.d / s.d2; } },
      steps: [
        { text: 'ON：電感直接接 Vin，輸出側斷開。', tex: 'v_L=V_{in}', plain: 'vL = Vin', parts: ['S', 'L'], interval: 'on' },
        { text: 'OFF：電感經二極體接到輸出，輸出是負電壓。', tex: 'v_L=-|V_o|', plain: 'vL = −|Vo|', parts: ['L', 'D'], interval: 'off' },
        { text: '伏秒平衡。', tex: 'V_{in}DT_s-|V_o|(1-D)T_s=0', plain: 'Vin·D·Ts − |Vo|·(1−D)·Ts = 0', parts: ['L'], interval: 'period' },
        { text: 'D < 0.5 降壓、D > 0.5 升壓，極性反相（只在 CCM 成立）。', tex: '|V_o|=\\frac{D}{1-D}V_{in}', plain: '|Vo| = D/(1−D) · Vin', parts: ['C', 'R'], interval: null }
      ]
    },
    'flyback-vs': {
      topo: 'flyback', title: 'Flyback：Vo = (Ns/Np)·D/(1 − D)·Vin', ccmOnly: true,
      dcm: { tex: 'V_{in}D-nV_oD_2=0\\;\\Rightarrow\\;V_o=\\frac{1}{n}\\cdot\\frac{D}{D_2}V_{in}', plain: 'Vin·D − n·Vo·D2 = 0 ⇒ Vo = (1/n) · D/D2 · Vin', vo: function (s) { return s.params.vin * s.d / (s.n * s.d2); } },
      steps: [
        { text: 'ON：一次側激磁電感接 Vin；二次側二極體反偏，能量存進磁芯。', tex: 'v_{L_m}=V_{in}', plain: 'vLm = Vin', parts: ['L', 'S'], interval: 'on' },
        { text: 'OFF：二次側導通，輸出電壓經匝比反射回一次側（n = Np/Ns）。', tex: 'v_{L_m}=-n\\,V_o', plain: 'vLm = −n·Vo', parts: ['Ns', 'D'], interval: 'off' },
        { text: '對激磁電感做伏秒平衡。', tex: 'V_{in}DT_s-nV_o(1-D)T_s=0', plain: 'Vin·D·Ts − n·Vo·(1−D)·Ts = 0', parts: ['L', 'Ns'], interval: 'period' },
        { text: '就是 Buck-Boost 再乘上匝比，並且輸入輸出隔離（只在 CCM 成立）。', tex: 'V_o=\\frac{1}{n}\\cdot\\frac{D}{1-D}V_{in}', plain: 'Vo = (1/n) · D/(1−D) · Vin', parts: ['C', 'R'], interval: null }
      ]
    }
  };
  var DERIVATIONS_BY_TOPO = { buck: ['buck-vs', 'buck-boundary'], boost: ['boost-vs'], buckboost: ['buckboost-vs'], flyback: ['flyback-vs'] };

  /* ---------------------------------------------------------- drawing */
  var esc = root.EE_ESC;
  function f(x) { return Math.round(x * 10) / 10; }
  var BODY = { inductor: 60, resistor: 50, cap: 12, diode: 30, switch: 40, source: 52 };
  function partSVG(p) {
    var dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], len = Math.sqrt(dx * dx + dy * dy);
    var ang = Math.atan2(dy, dx) * 180 / Math.PI, bl = BODY[p.type], s = (len - bl) / 2, e = s + bl, body = '';
    var leads = '<path class="cv-wire" d="M0 0H' + f(s) + 'M' + f(e) + ' 0H' + f(len) + '"/>';
    if (p.type === 'inductor') {
      var d = 'M' + f(s) + ' 0'; for (var i = 0; i < 4; i++) d += 'a7.5 7.5 0 0 1 15 0';
      body = '<path class="cv-sym" d="' + d + '"/>';
    } else if (p.type === 'resistor') {
      var z = 'M' + f(s) + ' 0'; for (var j = 1; j <= 6; j++) z += 'L' + f(s + j * bl / 6 - bl / 12) + ' ' + (j % 2 ? -8 : 8);
      z += 'L' + f(e) + ' 0'; body = '<path class="cv-sym" d="' + z + '"/>';
    } else if (p.type === 'cap') {
      body = '<path class="cv-sym" d="M' + f(s) + ' -16V16M' + f(e) + ' -16V16"/>';
    } else if (p.type === 'diode') {
      body = '<path class="cv-sym cv-fill" d="M' + f(s) + ' -12L' + f(s) + ' 12L' + f(s + 24) + ' 0Z"/><path class="cv-sym" d="M' + f(s) + ' 0H' + f(e) + 'M' + f(s + 25) + ' -12V12"/>';
    } else if (p.type === 'switch') {
      body = '<circle class="cv-term" cx="' + f(s) + '" cy="0" r="3"/><circle class="cv-term" cx="' + f(e) + '" cy="0" r="3"/>' +
        '<path class="cv-sym cv-lever cv-lever-open" d="M' + f(s) + ' 0L' + f(e - 4) + ' -18"/><path class="cv-sym cv-lever cv-lever-closed" d="M' + f(s) + ' 0L' + f(e) + ' 0"/>';
    } else if (p.type === 'source') {
      var c = len / 2;
      body = '<circle class="cv-sym" cx="' + f(c) + '" cy="0" r="24"/><text class="cv-pm" transform="translate(' + f(c + 11) + ' 0) rotate(' + f(-ang) + ')" text-anchor="middle" dominant-baseline="central">+</text>' +
        '<text class="cv-pm" transform="translate(' + f(c - 11) + ' 0) rotate(' + f(-ang) + ')" text-anchor="middle" dominant-baseline="central">−</text>';
    }
    var side = p.side || 1, rad = ang * Math.PI / 180, off = p.type === 'source' ? 40 : 26;
    var mx = (p.a[0] + p.b[0]) / 2 + side * off * Math.sin(rad), my = (p.a[1] + p.b[1]) / 2 - side * off * Math.cos(rad);
    return '<g class="cv-part cv-' + p.type + '" data-part="' + esc(p.id) + '"><g transform="translate(' + p.a[0] + ' ' + p.a[1] + ') rotate(' + f(ang) + ')">' + leads + body + '</g>' +
      '<text class="cv-label" x="' + f(mx) + '" y="' + f(my) + '" text-anchor="middle" dominant-baseline="central">' + esc(p.label || p.id) + '</text></g>';
  }
  function poly(points) { return 'M' + points.map(function (pt) { return pt[0] + ' ' + pt[1]; }).join('L'); }
  function circuitSVG(topo) {
    var c = CIRCUITS[topo];
    var wires = c.wires.map(function (w) { return '<path class="cv-wire" d="' + poly(w) + '"/>'; }).join('');
    var dots = c.dots.map(function (d) { return '<circle class="cv-node" cx="' + d[0] + '" cy="' + d[1] + '" r="3.5"/>'; }).join('');
    var core = c.core ? '<path class="cv-core" d="M224 84V156M232 84V156"/><circle class="cv-node" cx="190" cy="88" r="3"/><circle class="cv-node" cx="266" cy="152" r="3"/>' : '';
    var flows = ['cap', 'on', 'off'].map(function (k) { return '<path class="cv-flow cv-flow-' + k + '" data-flow="' + k + '" d="' + poly(c.flows[k]) + '"/>'; }).join('');
    return '<g class="cv-wires">' + wires + dots + core + '</g>' + flows + c.parts.map(partSVG).join('') +
      '<text class="cv-out" x="575" y="' + (TOP + 6) + '" text-anchor="end">' + (c.outLabel || '+Vo') + '</text>';
  }

  /* ------------------------------------------------------- waveforms */
  var WX0 = 52, WX1 = 590, PERIODS = 2;
  function waveSVG(s) {
    var w = WX1 - WX0, px = function (t) { return WX0 + w * t / PERIODS; };
    var ymaxI = Math.max(s.iMax, 1e-9) * 1.15, iy = function (i) { return 150 - 100 * i / ymaxI; };
    var vmax = Math.max(Math.abs(s.vOn), Math.abs(s.vOff)) * 1.1 || 1;
    var shade = '', iPath = '', vPath = '', gate = '';
    for (var k = 0; k < PERIODS; k++) {
      [['on', 0, s.d], ['off', s.d, s.d + s.d2], ['zero', s.d + s.d2, 1]].forEach(function (seg) {
        if (seg[2] - seg[1] < 1e-6) return;
        shade += '<rect class="cv-int cv-int-' + seg[0] + '" data-interval="' + seg[0] + '" x="' + f(px(k + seg[1])) + '" y="22" width="' + f(px(k + seg[2]) - px(k + seg[1])) + '" height="210"/>';
      });
      var pts = [[0, s.iMin], [s.d, s.iMax], [s.d + s.d2, s.iMin]];
      if (!s.ccm) pts.push([1, 0]);
      iPath += (k ? 'L' : 'M') + pts.map(function (q) { return f(px(k + q[0])) + ' ' + f(iy(q[1])); }).join('L');
      var vy = function (v) { return 205 - 22 * v / vmax; };
      vPath += (k ? 'L' : 'M') + [[0, s.vOn], [s.d, s.vOn], [s.d, s.vOff], [s.d + s.d2, s.vOff], [s.d + s.d2, 0], [1, 0]]
        .map(function (q) { return f(px(k + q[0])) + ' ' + f(vy(q[1])); }).join('L');
      gate += '<rect class="cv-gate" x="' + f(px(k)) + '" y="6" width="' + f(px(k + s.d) - px(k)) + '" height="10"/>';
    }
    return shade +
      '<text class="cv-axis" x="4" y="14">Gate</text>' + gate +
      '<path class="cv-grid" d="M' + WX0 + ' ' + f(iy(0)) + 'H' + WX1 + '"/>' +
      '<text class="cv-axis" x="4" y="' + f(iy(s.iMax)) + '">' + (s.topo === 'flyback' ? 'iLm' : 'iL') + '</text>' +
      '<text class="cv-axis cv-tick" x="' + (WX0 - 4) + '" y="' + f(iy(s.iMax) + 4) + '" text-anchor="end">' + s.iMax.toFixed(2) + '</text>' +
      '<text class="cv-axis cv-tick" x="' + (WX0 - 4) + '" y="' + f(iy(0) + 4) + '" text-anchor="end">0</text>' +
      '<path class="cv-iline" d="' + iPath + '"/>' +
      '<path class="cv-grid" d="M' + WX0 + ' 205H' + WX1 + '"/><text class="cv-axis" x="4" y="209">' + (s.topo === 'flyback' ? 'vLm' : 'vL') + '</text>' +
      '<path class="cv-vline" d="' + vPath + '"/>' +
      '<line class="cv-cursor" x1="' + WX0 + '" x2="' + WX0 + '" y1="2" y2="234"/><circle class="cv-cursor-dot" r="5" cx="' + WX0 + '" cy="' + f(iy(s.iMin)) + '"/>';
  }

  /* --------------------------------------------------------- widget */
  function fmt(x, d) { return Number(x).toFixed(d == null ? 2 : d); }
  var LOGSTEPS = 100;
  function rFromSlider(v, range) { return range[0] * Math.pow(range[1] / range[0], v / LOGSTEPS); }
  function sliderFromR(r, range) { return Math.round(LOGSTEPS * Math.log(r / range[0]) / Math.log(range[1] / range[0])); }

  function mount(host, opts) {
    var o = opts || {};
    var topo = o.topo || 'buck', free = !!o.free;
    var reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var st = { t: 0, playing: !reduce && o.autoplay !== false, speed: 1, params: {}, deriv: null, step: 0, last: 0, offsets: { on: 0, off: 0, cap: 0 } };
    var uid = 'cv' + Math.random().toString(36).slice(2, 8);

    function derivOptions() {
      return (DERIVATIONS_BY_TOPO[topo] || []).map(function (id) { return '<option value="' + id + '"' + (st.deriv === id ? ' selected' : '') + '>' + esc(DERIVATIONS[id].title) + '</option>'; }).join('');
    }
    function build() {
      var T = TOPOLOGIES[topo], p = Object.assign({}, T.defaults, st.params);
      st.deriv = st.deriv && DERIVATIONS[st.deriv] && DERIVATIONS[st.deriv].topo === topo ? st.deriv : (o.derivation && DERIVATIONS[o.derivation] && DERIVATIONS[o.derivation].topo === topo ? o.derivation : (DERIVATIONS_BY_TOPO[topo] || [])[0]);
      host.innerHTML = '<div class="cv" data-topo="' + topo + '">' +
        '<div class="cv-head"><strong>' + esc(T.name) + '</strong><span class="cv-mode" aria-live="polite"></span>' +
        (free ? '<label class="cv-topo"><span class="sr-only">拓撲</span><select data-cv="topo">' + Object.keys(TOPOLOGIES).map(function (k) { return '<option value="' + k + '"' + (k === topo ? ' selected' : '') + '>' + esc(TOPOLOGIES[k].name) + '</option>'; }).join('') + '</select></label>' : '') + '</div>' +
        '<div class="cv-stage"><svg class="cv-circuit" viewBox="0 0 600 300" role="img" aria-labelledby="' + uid + '-desc"><title id="' + uid + '-desc"></title><g class="cv-schem"></g></svg>' +
        '<div class="cv-side"><svg class="cv-wave" viewBox="0 0 600 240" role="img" aria-label="開關週期的 Gate、電感電流與電感電壓波形"></svg>' +
        '<div class="cv-readouts"></div></div></div>' +
        '<p class="cv-phase" aria-live="polite"><strong class="cv-phase-name"></strong><span class="cv-phase-text"></span></p>' +
        '<div class="cv-controls">' +
          '<div class="cv-transport"><button type="button" class="btn btn-primary" data-cv="play"></button>' +
          '<button type="button" class="btn" data-cv="prev">← 上一區間</button><button type="button" class="btn" data-cv="next">下一區間 →</button>' +
          '<label class="cv-speed">速度 <select data-cv="speed"><option value="0.25">×0.25</option><option value="1" selected>×1</option><option value="2">×2</option></select></label></div>' +
          '<label class="cv-range"><span>時間 t/Ts</span><input type="range" data-cv="t" min="0" max="1000" step="1" value="0" aria-label="時間 t/Ts"><output data-out="t"></output></label>' +
          '<label class="cv-range"><span>Duty D</span><input type="range" data-cv="d" min="5" max="90" step="1" value="' + Math.round(p.d * 100) + '" aria-label="Duty D"><output data-out="d"></output></label>' +
          '<label class="cv-range"><span>負載 R</span><input type="range" data-cv="r" min="0" max="' + LOGSTEPS + '" step="1" value="' + sliderFromR(p.r, T.rRange) + '" aria-label="負載電阻 R"><output data-out="r"></output></label>' +
          '<label class="cv-range"><span>電感 L' + (topo === 'flyback' ? 'm' : '') + '</span><input type="range" data-cv="l" min="10" max="400" step="1" value="' + Math.round(p.l * 1e6) + '" aria-label="電感 L"><output data-out="l"></output></label>' +
          '<button type="button" class="btn btn-muted" data-cv="reset">重設參數</button>' +
        '</div>' +
        (st.deriv ? '<section class="cv-derive" aria-label="公式逐步推導"><div class="cv-derive-head"><h3>公式逐步推導</h3>' +
          ((DERIVATIONS_BY_TOPO[topo] || []).length > 1 ? '<label><span class="sr-only">選擇推導</span><select data-cv="deriv">' + derivOptions() + '</select></label>' : '<span class="muted">' + esc(DERIVATIONS[st.deriv].title) + '</span>') +
          '</div><div class="cv-dcm-note" role="status" hidden></div><ol class="cv-steps"></ol><div class="cv-derive-nav"><button type="button" class="btn" data-cv="dprev">← 上一步</button><span class="cv-step-count"></span><button type="button" class="btn btn-primary" data-cv="dnext">下一步 →</button></div></section>' : '') +
        '<p class="cv-note muted">理想教學模型：非同步二極體、元件無損、電阻負載、穩態且一週期內 Vo 視為定值。虛線流動的速度與電流大小成正比；Flyback 顯示一次側參考的激磁電流。不是 SPICE，也不能當設計驗收。</p></div>';
      redraw();
    }
    function solved() { return solve(topo, st.params); }
    var S = null;
    function redraw() {
      S = solved();
      host.querySelector('.cv-schem').innerHTML = circuitSVG(topo);
      host.querySelector('.cv-wave').innerHTML = waveSVG(S);
      var mode = host.querySelector('.cv-mode');
      mode.textContent = S.mode + '　K = ' + fmt(S.k, 3) + '，邊界 ' + fmt(S.kcrit, 3);
      mode.dataset.mode = S.mode;
      host.querySelector('[data-out="d"]').textContent = Math.round(S.d * 100) + '%';
      host.querySelector('[data-out="r"]').textContent = fmt(S.params.r, S.params.r < 10 ? 1 : 0) + ' Ω';
      host.querySelector('[data-out="l"]').textContent = Math.round(S.params.l * 1e6) + ' μH';
      renderDerivation();
      frame(0);
    }
    function renderDerivation(park) {
      var list = host.querySelector('.cv-steps');
      if (!list || !st.deriv) return;
      var D = DERIVATIONS[st.deriv];
      list.innerHTML = D.steps.slice(0, st.step + 1).map(function (s, i) {
        return '<li class="' + (i === st.step ? 'current' : '') + '"><p>' + esc(s.text) + '</p><div class="cv-tex" data-tex="' + esc(s.tex) + '"><span class="cv-tex-plain">' + esc(s.plain) + '</span></div></li>';
      }).join('');
      if (root.katex) list.querySelectorAll('[data-tex]').forEach(function (el) {
        try { root.katex.render(el.dataset.tex, el, { displayMode: true, throwOnError: true, trust: false, strict: 'warn' }); } catch (err) { /* keep plain text */ }
      });
      host.querySelector('.cv-step-count').textContent = (st.step + 1) + ' / ' + D.steps.length;
      // CCM-only derivations must not present the CCM result while the model is in DCM.
      var note = host.querySelector('.cv-dcm-note');
      var dcm = D.ccmOnly && S && !S.ccm && D.dcm;
      note.hidden = !dcm;
      if (dcm) {
        note.innerHTML = '<strong>目前是 DCM：這組推導只在 CCM 成立。</strong><p>上面假設 OFF 區間是 (1 − D)Ts；DCM 時電感電流在 ' + fmt(S.d + S.d2, 3) + 'Ts 就歸零，零電流區間的電感電壓是 0。伏秒平衡要改用實際放電時間 D₂Ts：</p>' +
          '<div class="cv-tex" data-tex="' + esc(D.dcm.tex) + '"><span class="cv-tex-plain">' + esc(D.dcm.plain) + '</span></div>' +
          '<p>此刻 D = ' + fmt(S.d, 3) + '、D₂ = ' + fmt(S.d2, 3) + ' ⇒ ' + (topo === 'buckboost' ? '|Vo|' : 'Vo') + ' = ' + fmt(D.dcm.vo(S), 2) + ' V（CCM 公式會算出 ' + fmt(TOPOLOGIES[topo].mCCM(S.d) * S.params.vin / S.n, 2) + ' V）。D₂ 本身由負載決定，所以 DCM 的增益和 R、L、fs 有關。</p>';
        if (root.katex) note.querySelectorAll('[data-tex]').forEach(function (el) {
          try { root.katex.render(el.dataset.tex, el, { displayMode: true, throwOnError: true, trust: false, strict: 'warn' }); } catch (err) { /* keep plain text */ }
        });
      }
      host.querySelector('[data-cv="dprev"]').disabled = st.step === 0;
      host.querySelector('[data-cv="dnext"]').disabled = st.step === D.steps.length - 1;
      var step = D.steps[st.step];
      host.querySelectorAll('.cv-part').forEach(function (g) { g.classList.toggle('cv-hl', step.parts.indexOf(g.dataset.part) >= 0); });
      var cv = host.querySelector('.cv');
      cv.dataset.focus = step.interval || '';
      if (park && (step.interval === 'on' || step.interval === 'off')) {
        // Park the cursor in the middle of the interval being discussed.
        st.t = step.interval === 'on' ? S.d / 2 : S.d + S.d2 / 2;
        st.playing = false;
      }
    }
    function frame(dt) {
      if (!S) return;
      var ph = phaseAt(S, st.t), i = currentAt(S, st.t), c = CIRCUITS[topo];
      var cv = host.querySelector('.cv');
      cv.dataset.phase = ph;
      host.querySelectorAll('.cv-switch').forEach(function (g) { g.classList.toggle('closed', ph === 'on'); });
      var active = { on: ph === 'on', off: ph === 'off', cap: ph === 'zero' || (ph === 'on' && S.outDuring !== 'all') };
      var iRef = Math.max(S.iMax, S.io, 1e-9);
      var speeds = { on: Math.abs(i), off: Math.abs(i), cap: S.io };
      ['on', 'off', 'cap'].forEach(function (k) {
        var el = host.querySelector('[data-flow="' + k + '"]');
        el.classList.toggle('active', active[k]);
        if (active[k]) st.offsets[k] -= dt * 90 * Math.max(0.12, speeds[k] / iRef);
        el.style.strokeDashoffset = f(st.offsets[k]);
      });
      host.querySelectorAll('.cv-part').forEach(function (g) { g.classList.toggle('cv-on', c.conduct[ph].indexOf(g.dataset.part) >= 0); });
      var w = WX1 - WX0, x = WX0 + w * st.t / PERIODS;
      var ymaxI = Math.max(S.iMax, 1e-9) * 1.15;
      var cur = host.querySelector('.cv-cursor'), dot = host.querySelector('.cv-cursor-dot');
      cur.setAttribute('x1', f(x)); cur.setAttribute('x2', f(x));
      dot.setAttribute('cx', f(x)); dot.setAttribute('cy', f(150 - 100 * i / ymaxI));
      host.querySelector('.cv-phase-name').textContent = PHASE_NAME[ph] + '　';
      host.querySelector('.cv-phase-text').textContent = PHASE_TEXT[topo][ph];
      var vl = inductorVoltageAt(S, st.t), energy = 0.5 * S.params.l * i * i * 1e6;
      host.querySelector('.cv-readouts').innerHTML =
        '<div><small>Vo</small><strong>' + (topo === 'buckboost' ? '−' : '') + fmt(S.vo, 2) + ' V</strong></div>' +
        '<div><small>Io</small><strong>' + fmt(S.io, 2) + ' A</strong></div>' +
        '<div><small>' + (topo === 'flyback' ? 'iLm' : 'iL') + '（此刻）</small><strong>' + fmt(i, 2) + ' A</strong></div>' +
        '<div><small>' + (topo === 'flyback' ? 'vLm' : 'vL') + '（此刻）</small><strong>' + fmt(vl, 1) + ' V</strong></div>' +
        '<div><small>磁能 ½Li²</small><strong>' + fmt(energy, 1) + ' μJ</strong></div>' +
        '<div><small>導通</small><strong>' + esc(c.conduct[ph].join('、')) + '</strong></div>';
      host.querySelector('title').textContent = TOPOLOGIES[topo].name + ' 電路，' + PHASE_NAME[ph] + '，' + c.conduct[ph].join('、') + ' 有電流';
      var tIn = host.querySelector('[data-cv="t"]');
      tIn.value = String(Math.round(1000 * (st.t % PERIODS) / PERIODS));
      host.querySelector('[data-out="t"]').textContent = fmt(st.t % 1, 2);
      host.querySelector('[data-cv="play"]').textContent = st.playing ? '❚❚ 暫停' : '▶ 播放';
    }
    function loop(ts) {
      if (!host.isConnected) return;
      var dt = st.last ? Math.min(0.1, (ts - st.last) / 1000) : 0;
      st.last = ts;
      if (st.playing) st.t = (st.t + dt * st.speed / 4) % PERIODS; // one period ≈ 4 s at ×1
      frame(st.playing ? dt : 0);
      root.requestAnimationFrame(loop);
    }
    function jump(dir) {
      var x = st.t % 1, base = st.t - x, marks = [0, S.d, S.d + S.d2].filter(function (m, i, a) { return m < 1 - 1e-9 && a.indexOf(m) === i; });
      var mids = marks.map(function (m, i) { var end = marks[i + 1] != null ? marks[i + 1] : 1; return (m + end) / 2; });
      var idx = mids.findIndex(function (m) { return m > x + 1e-6; });
      if (dir > 0) st.t = idx < 0 ? base + 1 + mids[0] : base + mids[idx];
      else { var back = mids.filter(function (m) { return m < x - 1e-6; }); st.t = back.length ? base + back[back.length - 1] : Math.max(0, base - 1 + mids[mids.length - 1]); }
      st.t = st.t % PERIODS; st.playing = false; frame(0);
    }
    host.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-cv]'); if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
      var a = b.dataset.cv;
      if (a === 'play') { st.playing = !st.playing; frame(0); }
      if (a === 'prev') jump(-1);
      if (a === 'next') jump(1);
      if (a === 'reset') { st.params = {}; build(); }
      if (a === 'dnext' || a === 'dprev') { st.step += a === 'dnext' ? 1 : -1; renderDerivation(true); frame(0); }
    });
    host.addEventListener('input', function (ev) {
      var a = ev.target.dataset.cv, v = Number(ev.target.value), T = TOPOLOGIES[topo];
      if (a === 't') { st.t = PERIODS * v / 1000; st.playing = false; frame(0); return; }
      if (a === 'd') st.params.d = v / 100;
      else if (a === 'r') st.params.r = rFromSlider(v, T.rRange);
      else if (a === 'l') st.params.l = v * 1e-6;
      else return;
      redraw();
    });
    host.addEventListener('change', function (ev) {
      var a = ev.target.dataset.cv;
      if (a === 'speed') st.speed = Number(ev.target.value);
      if (a === 'topo') { topo = ev.target.value; st.params = {}; st.deriv = null; st.step = 0; if (o.onTopo) o.onTopo(topo); build(); }
      if (a === 'deriv') { st.deriv = ev.target.value; st.step = 0; renderDerivation(); frame(0); }
    });
    build();
    root.requestAnimationFrame(loop);
    return { state: st, solved: function () { return S; } };
  }

  // Lessons that get an embedded animation, and which derivation opens first.
  var LESSONS = {
    pwm: ['buck', 'buck-vs'],
    'mid-topologies': ['buck', 'buck-vs'], 'mid-buck-pwm': ['buck', 'buck-vs'], 'mid-switching-lc': ['buck', 'buck-vs'],
    'mid-voltsecond': ['buck', 'buck-vs'], 'mid-ccm-dcm': ['buck', 'buck-boundary'], 'mid-bcm': ['buck', 'buck-boundary'],
    'mid-buck-dcm': ['buck', 'buck-boundary'],
    'mid-boost-ccm': ['boost', 'boost-vs'], 'mid-boost-ripple': ['boost', 'boost-vs'], 'mid-boost-dcm': ['boost', 'boost-vs'],
    'mid-buckboost-ccm': ['buckboost', 'buckboost-vs'], 'mid-buckboost-dcm': ['buckboost', 'buckboost-vs'],
    'mid-isolated-types': ['flyback', 'flyback-vs'], 'mid-flyback-ccm': ['flyback', 'flyback-vs'], 'mid-flyback-dcm': ['flyback', 'flyback-vs']
  };

  var api = {
    TOPOLOGIES: TOPOLOGIES, CIRCUITS: CIRCUITS, DERIVATIONS: DERIVATIONS, DERIVATIONS_BY_TOPO: DERIVATIONS_BY_TOPO, LESSONS: LESSONS,
    solve: solve, phaseAt: phaseAt, currentAt: currentAt, inductorVoltageAt: inductorVoltageAt, outputCurrentAt: outputCurrentAt,
    mount: mount
  };
  root.EE_VISUAL_MODEL = api;
})(typeof window !== 'undefined' ? window : globalThis);
