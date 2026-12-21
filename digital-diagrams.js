/* EE Handouts · 數位控制與量測：課節內的方塊圖（SVG 由程式產生，不含使用者或課文字串以外的輸入）。
 * 所有方塊皆為通用教學概念；外部功率級與感測電路只標示邊界，未代表任何實際產品。 */
(function () {
  'use strict';
  var INFO = {
    loop: { title: '多速率回授迴路', description: '波形產生器給出基礎命令，補償量疊加後經快速任務限幅並寫入 DAC；ADC 回來的資料先校正、重建，再經量測窗口統計，前景每回合只選 CV、CC、CP 其中一種模式更新。已保存的補償偏移仍會一起回到輸出路徑。外部功率級只標示邊界。' },
    reconstruct: { title: '負載電流重建的三條支路', description: '分段校正取得電壓 v 與分流電流 i_shunt，再減去電阻支路 G·v 與電容支路 C·dv/dt。電容支路用差分近似導數，時間基準必須是電壓的實際更新間隔。' },
    pi: { title: 'PI 與上一拍飽和閘門', description: '誤差分成比例直通與積分兩路，相加後限幅。上一拍的限幅前、後輸出是否相等，決定本拍積分是否更新（條件積分）。' },
    iir: { title: '一階 IIR 的兩個延遲狀態', description: '本拍與前一拍輸入相加後乘 c，再加上前一拍輸出乘極點 p，得到新輸出。兩個 z⁻¹ 分別保存一拍輸入與一拍輸出。' },
    dds: { title: '相位累加與波表內插', description: '設定頻率換成頻率字，32 位元相位累加器自然回繞；高位元當波表位址、次高位元當內插小數，查兩個表點後線性內插。方波另走位址與 duty 比較的支路。' },
    dac: { title: '從波形目標到 DAC 字', description: '波形值經比例與偏移成為目標，疊加補償後經斜率限制與限幅；參考基值與各補償偏移加總後另外限幅。兩者合成 DAC 字，測試旗標可改走手動路徑。' },
    'lab-loop': { title: '具有負載擾動與輸出限幅的離散 PI 閉迴路', description: '參考 r 減回授 y 得到誤差，經 PI 得到未限幅輸出，再限幅得到 u。負載 d 從 u 扣除後送入一階被控體（精確 ZOH）。被控體下一拍的輸出回到加總點；積分閘門看上一拍的限幅結果。' },
    'delay-loop': { title: '命令延遲與量測低通的 PI 閉迴路', description: 'r 減量測值 m 得到誤差。PI 與限幅產生命令 u，經 D 拍延遲成為實際致動 ua，減去負載 d 後送入被控體。實體輸出 y 經低通 F 成為 m 回到加總點；y 與 m 要分開觀察。' },
    pipeline: { title: '量測鏈的五個站點', description: 'ADC 同步取樣電壓與電流，DMA 依序寫進環形暫存區；CPU 讀出後逐筆解碼與校正，累加一個窗口的統計量再結算，最後把數值連同有效性、失效原因與校正 generation 一起發布。' }
  };
  var INK = '#304950', GREEN = '#397966', ORANGE = '#c76a43', MUTED = '#7e9397';
  function esc(v) { return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function draw(name, uid) {
    var info = INFO[name];
    function text(x, y, label, o) {
      o = o || {};
      return '<text x="' + x + '" y="' + y + '" text-anchor="' + (o.anchor || 'middle') + '" font-size="' + (o.size || 17) + '" fill="' + (o.fill || INK) + '" font-weight="' + (o.weight || 400) + '">' + esc(label) + '</text>';
    }
    function box(x, y, w, h, title, sub, kind) {
      var fill = kind === 'state' ? '#fcf0e8' : kind === 'external' ? '#f8faf8' : '#edf4ee';
      var stroke = kind === 'state' ? ORANGE : kind === 'external' ? MUTED : '#9bb7a8';
      return '<g><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="7" fill="' + fill + '" stroke="' + stroke + '"' + (kind === 'external' ? ' stroke-dasharray="6 4"' : '') + '/>' +
        text(x + w / 2, y + h / 2 - (sub ? 5 : -6), title, { size: 17, weight: 500 }) + (sub ? text(x + w / 2, y + h / 2 + 20, sub, { size: 13, fill: MUTED }) : '') + '</g>';
    }
    function line(points, o) {
      o = o || {};
      var color = o.color || GREEN;
      return '<polyline points="' + points.map(function (p) { return p.join(','); }).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2"' + (o.dash ? ' stroke-dasharray="6 4"' : '') +
        (o.arrow === false ? '' : ' marker-end="url(#' + uid + '-' + (color === ORANGE ? 'orange' : 'green') + ')"') + '/>' + (o.label ? text(o.lx, o.ly, o.label, { size: 14, fill: color }) : '');
    }
    function dot(x, y) { return '<circle cx="' + x + '" cy="' + y + '" r="4" fill="' + GREEN + '"/>'; }
    function sum(x, y, sign) { return '<circle cx="' + x + '" cy="' + y + '" r="23" fill="#fff" stroke="' + GREEN + '" stroke-width="2"/>' + text(x, y + 7, 'Σ', { size: 23 }) + (sign ? text(x - 14, y + 40, sign, { size: 14, fill: MUTED }) : ''); }
    var shape = '', w = 960, h = 480;
    if (name === 'loop') {
      shape = text(20, 32, '快速路徑：波形命令與 DAC 輸出', { anchor: 'start', size: 14, fill: MUTED }) +
        box(20, 70, 160, 82, '使用者設定', '目標／模式／頻率') + box(210, 70, 160, 82, '波形產生器', 'DDS 與狀態機') + box(400, 70, 160, 82, '疊加補償', '波形／參考偏移') + box(590, 70, 160, 82, '快速任務 → DAC', '加總、限幅、合成') + box(790, 70, 150, 82, '外部功率級', '類比部分未建模', 'external') +
        line([[180, 111], [210, 111]]) + line([[370, 111], [400, 111]]) + line([[560, 111], [590, 111]]) + line([[750, 111], [790, 111]]) +
        box(790, 275, 150, 82, '外部 ADC', '電壓與分流電流', 'external') + box(545, 275, 180, 82, '校正與重建', 'v[n]、i[n]') + box(285, 275, 195, 82, '量測窗口統計', '平均、RMS、功率') + box(20, 275, 200, 82, '選擇 CV／CC／CP', '每回合只更新一種') +
        line([[865, 152], [865, 275]], { label: '輸出與感測', lx: 795, ly: 218 }) + line([[790, 316], [725, 316]]) + line([[545, 316], [480, 316]]) + line([[285, 316], [220, 316]], { label: '回授', lx: 252, ly: 301 }) +
        line([[100, 152], [100, 275]], { color: ORANGE, dash: true, label: '參考 r', lx: 135, ly: 218 }) +
        line([[120, 357], [120, 416], [500, 416], [500, 152]], { color: ORANGE, label: '保存的偏移仍參與加總', lx: 330, ly: 453 }) +
        text(545, 248, '較慢的量測與前景補償路徑', { anchor: 'start', size: 14, fill: MUTED });
    } else if (name === 'reconstruct') {
      h = 450;
      shape = box(20, 65, 160, 80, 'ADC 電壓通道', '原始碼 count') + box(220, 65, 200, 80, 'offset ＋ 正負斜率', '校正後 v[n]') + line([[180, 105], [220, 105]]) + line([[420, 105], [530, 105]]) + dot(465, 105) + box(530, 65, 195, 80, '× G', 'i_R = G·v') +
        box(500, 190, 225, 88, '差分近似 dv/dt', '× C', 'state') + line([[465, 105], [465, 234], [500, 234]]) +
        box(20, 300, 160, 80, 'ADC 電流通道', '分流原始碼') + box(220, 300, 200, 80, 'offset ＋ 正負斜率', 'i_shunt[n]') + line([[180, 340], [220, 340]]) + line([[420, 340], [787, 340]], { label: '＋ i_shunt', lx: 530, ly: 323 }) + sum(810, 340) + line([[833, 340], [932, 340]], { label: 'i_load', lx: 891, ly: 320 }) +
        line([[725, 105], [810, 105], [810, 317]], { label: '− G·v', lx: 853, ly: 230 }) + line([[725, 234], [760, 234], [760, 390], [810, 390], [810, 363]], { label: '− C·dv/dt', lx: 700, ly: 414 }) +
        text(20, 32, '差分的時間基準必須對應電壓的實際更新間隔', { anchor: 'start', size: 14, fill: MUTED });
    } else if (name === 'pi') {
      h = 505;
      shape = text(26, 166, 'e[n]', { anchor: 'start' }) + box(100, 121, 125, 78, 'Kp', 'P[n] = Kp·e[n]') + line([[70, 160], [100, 160]]) + line([[225, 160], [667, 160]], { label: '比例直通 P[n]', lx: 450, ly: 143 }) + dot(255, 160) + sum(690, 160) + box(765, 121, 160, 78, '限幅', 'u_min ～ u_max') + line([[713, 160], [765, 160]], { label: 'u*', lx: 738, ly: 143 }) + line([[925, 160], [953, 160]], { label: 'u[n]', lx: 938, ly: 110 }) +
        box(285, 267, 125, 78, 'Ki', 'Ki × P[n]') + box(455, 260, 200, 92, '積分狀態 I[n]', 'g=1 累加；g=0 保持', 'state') +
        line([[255, 160], [255, 306], [285, 306]]) + line([[410, 306], [455, 306]]) + line([[655, 306], [690, 306], [690, 183]], { label: 'I[n]', lx: 727, ly: 273 }) +
        box(740, 399, 185, 76, '記住 u 與 u*', 'z⁻¹：上一次呼叫', 'state') + box(455, 399, 200, 76, '上一拍相等？', 'g[n] = 1 或 0', 'state') +
        line([[938, 160], [938, 437], [925, 437]], { color: ORANGE }) + line([[736, 160], [736, 361], [830, 361], [830, 399]], { color: ORANGE }) + line([[740, 437], [655, 437]], { color: ORANGE }) + line([[555, 399], [555, 352]], { color: ORANGE, label: '更新閘門 g[n]', lx: 635, ly: 383 }) +
        text(20, 32, '含飽和時：帶狀態的非線性遞迴，不是單一線性傳遞函數', { anchor: 'start', size: 14, fill: MUTED });
    } else if (name === 'iir') {
      w = 900; h = 425;
      shape = text(35, 106, 'x[n]') + line([[65, 100], [337, 100]]) + dot(140, 100) + sum(360, 100) + box(180, 206, 135, 74, 'z⁻¹', 'x[n−1]', 'state') + line([[140, 100], [140, 243], [180, 243]]) + line([[315, 243], [360, 243], [360, 123]]) +
        box(425, 63, 135, 74, '× c', '前饋係數') + line([[383, 100], [425, 100]]) + sum(650, 100) + line([[560, 100], [627, 100]]) + line([[673, 100], [860, 100]], { label: 'y[n]', lx: 834, ly: 78 }) + dot(815, 100) +
        box(660, 275, 135, 74, 'z⁻¹', 'y[n−1]', 'state') + box(460, 275, 135, 74, '× p', '回授係數（極點）') + line([[815, 100], [815, 312], [795, 312]]) + line([[660, 312], [595, 312]]) + line([[460, 312], [400, 312], [400, 183], [650, 183], [650, 123]], { label: '＋ p·y[n−1]', lx: 515, ly: 174 }) +
        text(20, 32, 'y[n] = c·(x[n] + x[n−1]) + p·y[n−1]', { anchor: 'start', size: 17 }) + text(20, 395, '先用舊狀態算出新 y，再保存 x；一拍 = 這個濾波器的一次實際執行。', { anchor: 'start', size: 14, fill: MUTED });
    } else if (name === 'dds') {
      h = 510;
      shape = box(20, 65, 145, 80, '設定頻率', 'Hz') + box(205, 65, 170, 80, '頻率字 FTW', '無號整數截斷') + box(415, 65, 200, 80, '32 位元相位累加', 'mod 2³²') + box(665, 65, 270, 80, '切分相位位元', '位址 10 ／ 小數 8 ／ 捨去 14') +
        line([[165, 105], [205, 105]]) + line([[375, 105], [415, 105]]) + line([[615, 105], [665, 105]]) +
        box(340, 255, 230, 84, '查兩個波表值', 'T[k]、T[(k+1) mod 1024]') + box(625, 255, 255, 84, '線性內插', 'T[k] + ΔT × α') +
        line([[710, 145], [710, 192], [455, 192], [455, 255]], { label: '位址 → k', lx: 555, ly: 218 }) + line([[800, 145], [800, 255]], { label: 'α = 小數 / 256', lx: 860, ly: 215 }) + line([[570, 297], [625, 297]]) + line([[880, 297], [935, 297]], { label: '波形值', lx: 900, ly: 370 }) +
        box(65, 400, 235, 74, '方波 duty 比較', '位址 < duty ? ＋A : −A') + line([[685, 145], [685, 168], [40, 168], [40, 437], [65, 437]], { color: ORANGE, dash: true }) + line([[300, 437], [935, 437], [935, 297]], { color: ORANGE, label: '方波支路：略過波表內插', lx: 635, ly: 461 }) +
        text(20, 32, '相位解析度、波表位址與內插解析度是三個不同概念', { anchor: 'start', size: 14, fill: MUTED });
    } else if (name === 'dac') {
      h = 520;
      shape = box(20, 60, 160, 78, '波形值', '有號整數') + box(220, 60, 180, 78, '× 比例 ＋ 偏移', '波形目標') + box(440, 60, 180, 78, '疊加波形補償', '模式相關偏移') + box(665, 60, 255, 78, '斜率限制 → 實際波形', '步進與差值相關') +
        line([[180, 99], [220, 99]]) + line([[400, 99], [440, 99]]) + line([[620, 99], [665, 99]]) +
        box(665, 215, 255, 78, '波形限幅', '0 ～ 65535') + line([[792, 138], [792, 215]]) +
        box(20, 215, 180, 78, '參考基值', '＋ 各補償偏移') + box(260, 215, 225, 78, '參考限幅', '下限 ～ 上限') + line([[200, 254], [260, 254]]) +
        box(350, 390, 260, 86, '整數合成', '波形、參考 → DAC 字') + line([[792, 293], [792, 355], [525, 355], [525, 390]]) + line([[372, 293], [372, 390]]) + line([[610, 433], [935, 433]], { label: '序列 DAC', lx: 880, ly: 414 }) +
        box(20, 390, 230, 86, '手動測試路徑', '測試旗標成立時覆蓋', 'state') + line([[250, 433], [280, 433], [280, 493], [935, 493], [935, 433]], { color: ORANGE, dash: true }) +
        text(20, 32, '控制器自己的限幅與最終輸出限幅，是不同層級', { anchor: 'start', size: 14, fill: MUTED });
    } else if (name === 'lab-loop') {
      w = 1000; h = 290;
      shape = text(50, 101, 'r[n]') + line([[25, 115], [110, 115]]) + sum(133, 115, '−') + line([[156, 115], [205, 115]], { label: 'e[n]', lx: 180, ly: 99 }) +
        box(205, 77, 170, 76, 'PI：P ＋ I', '上一拍飽和則凍結 I') + line([[375, 115], [415, 115]], { label: 'u*', lx: 395, ly: 99 }) + box(415, 77, 120, 76, '輸出限幅', '±L', 'state') + line([[535, 115], [579, 115]], { label: 'u[n]', lx: 556, ly: 99 }) +
        sum(602, 115) + line([[602, 38], [602, 92]], { label: '負載 d[n]（減）', lx: 602, ly: 27 }) + line([[625, 115], [670, 115]]) +
        box(670, 77, 230, 76, '一階被控體 · 精確 ZOH', 'y[n+1] = a·y[n] + (1−a)(u−d)') + line([[900, 115], [965, 115]], { label: 'y', lx: 940, ly: 99 }) + dot(939, 115) +
        line([[939, 115], [939, 235], [133, 235], [133, 138]], { label: '下一拍讀取 y，再計算新的誤差', lx: 520, ly: 260 });
    } else if (name === 'delay-loop') {
      w = 1160; h = 330;
      shape = text(50, 98, 'r[n]') + line([[24, 112], [105, 112]]) + sum(128, 112, '−') + line([[151, 112], [184, 112]]) +
        box(184, 74, 156, 76, 'PI ＋ 限幅', '條件積分') + line([[340, 112], [376, 112]], { label: 'u', lx: 358, ly: 96 }) + box(376, 74, 128, 76, '延遲 z⁻ᴰ', 'D 拍命令佇列', 'state') + line([[504, 112], [549, 112]], { label: 'ua', lx: 526, ly: 96 }) +
        sum(572, 112) + line([[572, 36], [572, 89]], { label: '負載 d（減）', lx: 572, ly: 26 }) + line([[595, 112], [640, 112]]) +
        box(640, 74, 220, 76, '被控體 · 精確 ZOH', '一階、τ = 0.25 s') + line([[860, 112], [1120, 112]], { label: '實體輸出 y', lx: 1000, ly: 96 }) + dot(960, 112) +
        line([[960, 112], [960, 243], [755, 243]]) + box(530, 207, 225, 72, '量測低通 F(z)', '預扭曲雙線性一階') + line([[530, 243], [128, 243], [128, 135]], { label: '量測值 m', lx: 330, ly: 228 }) +
        text(20, 312, 'A = PI·z⁻ᴰ·被控體；L = A·F；實體追蹤 Hy = A/(1+AF)；量測追蹤 Hm = AF/(1+AF)', { anchor: 'start', size: 14, fill: MUTED });
    } else if (name === 'pipeline') {
      w = 980; h = 400;
      shape = text(20, 32, '取樣、處理、發布是三個不同時刻', { anchor: 'start', size: 14, fill: MUTED }) +
        box(20, 70, 160, 90, '① ADC 取樣', 'V、I 同時刻成對') + box(215, 70, 175, 90, '② DMA 搬運', '依序寫入環形暫存區') + box(425, 70, 175, 90, '③ 解碼與校正', '逐筆 count → V、A') + box(635, 70, 155, 90, '④ 累加與結算', 'Σv、Σv²、Σvi、N') + box(825, 70, 140, 90, '⑤ 發布', '數值與狀態一起') +
        line([[180, 115], [215, 115]]) + line([[390, 115], [425, 115]]) + line([[600, 115], [635, 115]]) + line([[790, 115], [825, 115]]) +
        box(215, 225, 175, 90, '環形暫存區', '保留 guard，防止覆寫', 'state') + line([[302, 160], [302, 225]], { color: ORANGE }) + line([[390, 270], [512, 270], [512, 160]], { color: ORANGE, label: 'CPU 服務期限內讀走', lx: 520, ly: 296 }) +
        box(635, 225, 330, 90, '結果身份', 'validity、reason、校正 generation、結果序號', 'state') + line([[895, 160], [895, 225]], { color: ORANGE }) +
        text(20, 370, '處理時間晚於取樣時間；功率要用同一時刻的 v 與 i 相乘。', { anchor: 'start', size: 14, fill: MUTED });
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-labelledby="' + uid + '-title ' + uid + '-desc" class="control-svg"><title id="' + uid + '-title">' + esc(info.title) + '</title><desc id="' + uid + '-desc">' + esc(info.description) + '</desc>' +
      '<defs><marker id="' + uid + '-green" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="' + GREEN + '"/></marker><marker id="' + uid + '-orange" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="' + ORANGE + '"/></marker></defs>' +
      '<g font-family="Noto Sans TC,system-ui,sans-serif">' + shape + '</g></svg>';
  }

  var api = {};
  Object.keys(INFO).forEach(function (name) {
    api[name] = { title: INFO[name].title, description: INFO[name].description, svg: function (uid) { return draw(name, 'dg-' + String(uid).replace(/[^A-Za-z0-9_-]/g, '-')); } };
  });
  window.EE_DIAGRAMS = api;
})();
