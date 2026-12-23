/* 《過衝巨像》的畫面：全部用 Canvas 2D 程式繪圖，沒有外部圖檔。
 * 地城背景先畫到離屏畫布，每格只貼可見範圍；首領、預兆、波形每格重畫。 */
import {W, WALL, OV, ROOMS, GEAR, SENTRY_RANGE} from './sim.js';

const TAU = Math.PI * 2, WORLD_H = 1760;
const C = {power: [255, 122, 60], control: [185, 140, 255], shield: [79, 216, 255], danger: [255, 59, 48], volt: [109, 255, 217], cur: [255, 181, 60], gold: [255, 210, 31], green: [93, 255, 176], violet: [185, 140, 255], white: [255, 255, 255]};
const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const mix = (a, b, k) => [Math.round(lerp(a[0], b[0], k)), Math.round(lerp(a[1], b[1], k)), Math.round(lerp(a[2], b[2], k))];
function lcg(s) { return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
const FONT = 'system-ui,-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';

// 舊版 Safari（iOS 15 以前）沒有 roundRect：補一個，免得整個畫面畫不出來
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r = 0) { r = Math.min(Math.abs(r), Math.abs(w) / 2, Math.abs(h) / 2); this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
}

/* ---------------- 地城背景（只畫一次） ---------------- */
function paintBackground(c) {
  const rnd = lcg(20261223);
  c.fillStyle = '#04060a'; c.fillRect(0, 0, W, WORLD_H);
  const rooms = [ROOMS.boss, ROOMS.r2, ROOMS.r1];
  const floor = (x, y, w, h, tw, th, base) => {
    for (let j = 0, yy = y; yy < y + h; yy += th, j++) for (let xx = x - (j % 2 ? tw / 2 : 0); xx < x + w; xx += tw) {
      const x0 = Math.max(x, xx), x1 = Math.min(x + w, xx + tw), y1 = Math.min(y + h, yy + th), k = rnd();
      const l = base + (k - 0.5) * 9;
      c.fillStyle = 'rgb(' + Math.round(l * 0.82) + ',' + Math.round(l * 0.92) + ',' + Math.round(l * 1.22) + ')'; c.fillRect(x0, yy, x1 - x0, y1 - yy);
      c.fillStyle = 'rgba(255,255,255,0.045)'; c.fillRect(x0, yy, x1 - x0, 0.8); c.fillRect(x0, yy, 0.8, y1 - yy);
      c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(x0, y1 - 1, x1 - x0, 1); c.fillRect(x1 - 1, yy, 1, y1 - yy);
      if (k > 0.86) { c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 0.7; c.beginPath(); let px = x0 + rnd() * (x1 - x0), py = yy + 2; c.moveTo(px, py); for (let i = 0; i < 4; i++) { px += (rnd() - 0.5) * 9; py += rnd() * 7; c.lineTo(px, Math.min(py, y1)); } c.stroke(); }
      if (k < 0.07) { c.fillStyle = 'rgba(70,200,190,0.10)'; c.fillRect(x0 + 3, yy + 3, x1 - x0 - 6, y1 - yy - 6); }
    }
  };
  for (const r of rooms) floor(WALL, r.y0, W - WALL * 2, r.y1 - r.y0, 40, 30, 30);
  for (const [a, b] of [[ROOMS.r2.y1, ROOMS.r1.y0], [ROOMS.boss.y1, ROOMS.r2.y0]]) {
    floor(143, a, 74, b - a, 37, 15, 24);
    c.fillStyle = '#04060a'; c.fillRect(WALL, a + 0.5, 143 - WALL, b - a - 1); c.fillRect(217, a + 0.5, W - WALL - 217, b - a - 1);
    for (const x of [143, 215]) { const gr = c.createLinearGradient(x, 0, x + 2, 0); gr.addColorStop(0, '#3a4660'); gr.addColorStop(1, '#141a28'); c.fillStyle = gr; c.fillRect(x, a, 2, b - a); }
  }
  // 銅線嵌紋：從走道一路通到首領座
  const trace = (pts, wd, a) => { c.strokeStyle = 'rgba(200,120,60,' + a + ')'; c.lineWidth = wd; c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); c.strokeStyle = 'rgba(255,190,120,' + a * 0.5 + ')'; c.lineWidth = wd * 0.3; c.stroke(); for (const p of [pts[0], pts[pts.length - 1]]) { c.fillStyle = 'rgba(220,150,80,' + a * 1.4 + ')'; c.beginPath(); c.arc(p[0], p[1], wd * 1.2, 0, TAU); c.fill(); } };
  for (const s of [-1, 1]) {
    trace([[180 + s * 9, 1700], [180 + s * 9, 1500], [180 + s * 60, 1450], [180 + s * 60, 1320], [180 + s * 9, 1270], [180 + s * 9, 1150], [180 + s * 90, 1060], [180 + s * 90, 900], [180 + s * 9, 760], [180 + s * 9, 600], [180 + s * 60, 530], [180 + s * 60, 440]], 2.4, 0.34);
    trace([[180 + s * 125, 1680], [180 + s * 125, 1560], [180 + s * 100, 1530]], 1.6, 0.22);
    trace([[180 + s * 130, 1120], [180 + s * 130, 980]], 1.6, 0.2); trace([[180 + s * 140, 600], [180 + s * 140, 470], [180 + s * 118, 440]], 1.8, 0.26);
    trace([[180 + s * 140, 70], [180 + s * 140, 170], [180 + s * 100, 200]], 1.8, 0.26);
  }
  // 首領座：像一個巨大的儀表盤，十字縫把場地分成四塊
  const b = ROOMS.boss;
  c.save(); c.translate(b.cx, b.cy);
  c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 3; c.beginPath(); c.moveTo(-154, 0); c.lineTo(154, 0); c.moveTo(0, b.y0 - b.cy); c.lineTo(0, b.y1 - b.cy); c.stroke();
  c.strokeStyle = 'rgba(120,150,190,0.16)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-154, 1.8); c.lineTo(154, 1.8); c.moveTo(1.8, b.y0 - b.cy); c.lineTo(1.8, b.y1 - b.cy); c.stroke();
  for (const [r, a, wd] of [[148, 0.3, 2.5], [112, 0.2, 1.2], [78, 0.4, 5]]) { c.strokeStyle = 'rgba(10,12,18,' + (a + 0.3) + ')'; c.lineWidth = wd + 2; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); c.strokeStyle = 'rgba(150,180,220,' + a + ')'; c.lineWidth = wd * 0.4; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); }
  for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, r0 = i % 6 ? 140 : 132; c.strokeStyle = 'rgba(170,200,240,' + (i % 6 ? 0.18 : 0.4) + ')'; c.lineWidth = i % 6 ? 0.8 : 1.6; c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * 147, Math.sin(a) * 147); c.stroke(); }
  const dg = c.createRadialGradient(0, 0, 10, 0, 0, 78); dg.addColorStop(0, 'rgba(8,10,16,0.9)'); dg.addColorStop(1, 'rgba(20,26,40,0.75)'); c.fillStyle = dg; c.beginPath(); c.arc(0, 0, 76, 0, TAU); c.fill();
  // 四條粗纜線從座底拖到牆角
  for (const [ex, ey, bend] of [[-150, -250, -40], [150, -250, 40], [-152, 180, -30], [152, 200, 30]]) {
    for (const [wd, col] of [[9, '#05070b'], [6, '#1c2230'], [1.5, 'rgba(140,170,210,0.35)']]) { c.strokeStyle = col; c.lineWidth = wd; c.lineCap = 'round'; c.beginPath(); c.moveTo(Math.sign(ex) * 40, Math.sign(ey) * 30); c.quadraticCurveTo(ex * 0.4 + bend, ey * 0.9, ex, ey); c.stroke(); }
  }
  c.restore();
  // 牆與柱：每間房的北牆看得到正面，兩側是整排電容柱與散熱鰭片
  for (const r of rooms) {
    const h = r.y1 - r.y0;
    for (const s of [0, 1]) {   // 側牆
      const x = s ? W - WALL : 0, gr = c.createLinearGradient(x, 0, x + WALL, 0);
      gr.addColorStop(s ? 1 : 0, '#080b12'); gr.addColorStop(s ? 0 : 1, '#232c40'); c.fillStyle = gr; c.fillRect(x, r.y0 - 30, WALL, h + 40);
      c.fillStyle = 'rgba(160,190,230,0.22)'; c.fillRect(s ? x : x + WALL - 1.2, r.y0, 1.2, h);
      for (let y = r.y0 + 6; y < r.y1 - 6; y += 13) { c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x + 3, y, WALL - 8, 1.5); }
      const sh = c.createLinearGradient(s ? x : x + WALL, 0, s ? x - 26 : x + WALL + 26, 0); sh.addColorStop(0, 'rgba(0,0,0,0.6)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = sh; c.fillRect(s ? x - 26 : x + WALL, r.y0, 26, h);
      for (let y = r.y0 + 62, i = 0; y < r.y1 - 40; y += 118, i++) {   // 電容柱（俯視：圓頂 + 往下拉出的柱身）
        const cx = s ? W - WALL + 3 : WALL - 3, R = 17;
        c.fillStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.ellipse(cx + (s ? -6 : 6), y + 30, R + 5, 10, 0, 0, TAU); c.fill();
        const bg = c.createLinearGradient(cx - R, 0, cx + R, 0); bg.addColorStop(0, '#0d1320'); bg.addColorStop(0.35, '#34425e'); bg.addColorStop(0.6, '#222c42'); bg.addColorStop(1, '#090c14');
        c.fillStyle = bg; c.fillRect(cx - R, y, R * 2, 26); c.beginPath(); c.ellipse(cx, y + 26, R, 6, 0, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,150,60,0.55)'; c.fillRect(cx - R, y + 16, R * 2, 3);
        const tg = c.createRadialGradient(cx - 5, y - 3, 2, cx, y, R); tg.addColorStop(0, '#5a6a8c'); tg.addColorStop(1, '#1a2132'); c.fillStyle = tg; c.beginPath(); c.ellipse(cx, y, R, 9, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(cx - 8, y); c.lineTo(cx + 8, y); c.moveTo(cx, y - 4); c.lineTo(cx, y + 4); c.stroke();
        c.strokeStyle = 'rgba(190,215,255,0.5)'; c.lineWidth = 1; c.beginPath(); c.ellipse(cx, y, R, 9, 0, Math.PI * 1.05, Math.PI * 1.8); c.stroke();
        // 柱間的散熱鰭片
        const fy = y + 52; if (fy < r.y1 - 50) { for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? '#1a2234' : '#2a3550'; c.fillRect(s ? W - WALL - 2 : 4, fy + k * 5, WALL - 2, 3); } }
      }
    }
    // 北牆正面
    const ny = r.y0 - 34, ng = c.createLinearGradient(0, ny, 0, r.y0); ng.addColorStop(0, '#0a0d15'); ng.addColorStop(0.15, '#2c3650'); ng.addColorStop(1, '#141a28');
    c.fillStyle = ng; c.fillRect(0, ny, W, 34);
    c.fillStyle = 'rgba(180,210,255,0.28)'; c.fillRect(0, ny + 4, W, 1.2);
    for (let x = 8; x < W; x += 43) { c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(x, ny + 6, 1.5, 28); c.fillStyle = '#0a0d14'; c.fillRect(x + 8, ny + 12, 24, 12); for (let k = 0; k < 4; k++) { c.fillStyle = 'rgba(120,150,190,0.25)'; c.fillRect(x + 10, ny + 14 + k * 2.6, 20, 1); } const on = rnd(); c.fillStyle = on > 0.6 ? 'rgba(255,170,60,0.9)' : on > 0.3 ? 'rgba(90,230,200,0.8)' : 'rgba(60,70,90,0.8)'; c.beginPath(); c.arc(x + 36, ny + 10, 1.5, 0, TAU); c.fill(); }
    const fs = c.createLinearGradient(0, r.y0, 0, r.y0 + 34); fs.addColorStop(0, 'rgba(0,0,0,0.7)'); fs.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = fs; c.fillRect(WALL, r.y0, W - WALL * 2, 34);
    // 南牆（只看得到牆頂）
    c.fillStyle = '#0a0d14'; c.fillRect(0, r.y1, 143, 14); c.fillRect(217, r.y1, W - 217, 14); if (r === ROOMS.r1) c.fillRect(143, r.y1, 74, 14);
    c.fillStyle = 'rgba(160,190,230,0.2)'; c.fillRect(WALL, r.y1, W - WALL * 2, 1);
    const ss = c.createLinearGradient(0, r.y1 - 22, 0, r.y1); ss.addColorStop(0, 'rgba(0,0,0,0)'); ss.addColorStop(1, 'rgba(0,0,0,0.5)'); c.fillStyle = ss; c.fillRect(WALL, r.y1 - 22, W - WALL * 2, 22);
  }
  // 首領房北牆：巨大的匯流排與兩顆壁掛變壓器
  for (const s of [-1, 1]) {
    c.fillStyle = '#0a0d14'; c.fillRect(180 + s * 104 - 26, 8, 52, 40);
    const tg = c.createLinearGradient(0, 8, 0, 48); tg.addColorStop(0, '#3b4764'); tg.addColorStop(1, '#161c2c'); c.fillStyle = tg; c.fillRect(180 + s * 104 - 23, 11, 46, 34);
    for (let k = 0; k < 7; k++) { c.fillStyle = 'rgba(210,130,60,0.5)'; c.fillRect(180 + s * 104 - 18 + k * 6, 16, 3, 24); }
    for (let k = 0; k < 3; k++) { c.fillStyle = '#5a3a22'; c.fillRect(180 + s * (20 + k * 14) - 3, 2, 6, 42); c.fillStyle = 'rgba(255,190,120,0.35)'; c.fillRect(180 + s * (20 + k * 14) - 3, 2, 1.5, 42); }
  }
  // 光：牆燈的暖光、首領座的冷光
  c.globalCompositeOperation = 'lighter';
  const light = (x, y, r, col, a) => { const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(col, a)); gr.addColorStop(1, rgba(col, 0)); c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2); };
  for (const r of rooms) for (let y = r.y0 + 120, i = 0; y < r.y1; y += 236, i++) { light(i % 2 ? W - WALL : WALL, y, 120, [255, 150, 70], 0.16); light(i % 2 ? WALL : W - WALL, y + 118, 100, [70, 200, 200], 0.08); }
  light(b.cx, b.cy, 220, [70, 160, 220], 0.14); light(180, 1600, 150, [255, 170, 90], 0.1);
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 900; i++) { c.fillStyle = 'rgba(' + (rnd() > 0.5 ? '255,255,255' : '0,0,0') + ',' + (0.03 + rnd() * 0.05) + ')'; c.fillRect(WALL + rnd() * (W - WALL * 2), rnd() * WORLD_H, 1, 1); }
}

/* ---------------- 首領：過衝巨像 ---------------- */
function drawBoss(g, B, S, R) {
  const P = B.plant, t = R.t, enh = B.enh, ph = B.phase;
  const ct = S.stage === 'collapse' || S.stage === 'collapse2' ? S.stageT : S.stage === 'loot' || S.stage === 'end' ? 99 : S.stage === 'boss2Intro' ? 3.2 * (1 - ease(S.stageT / 1.9)) : 0;
  const wake = S.stage === 'bossIntro' ? ease(S.stageT / 1.6) : ['w1', 'w1done', 'w2', 'w2done', 'walk'].includes(S.stage) || (S.stage === 'dead' && S.fight[0] === 'w') ? 0 : 1;
  const dark = Math.max(ease((ct - 2.3) / 0.4), 1 - wake), lit = 1 - dark;
  const sink = ease((ct - 0.6) / 2.0), fallL = ease((ct - 1.0) / 0.8), fallR = ease((ct - 1.5) / 0.8);
  const stun = B.stun > 0 && ct === 0, jit = (ct > 0 && ct < 2.3 ? 2.5 : ph >= 3 && !stun ? 0.7 : 0) * (R.reduced ? 0 : 1);
  const up = clamp((P.v - 1) * 20, -10, 16) * lit, bob = Math.sin(t * 1.7) * 1.4 * lit + (stun ? 4 : 0) + sink * 16;
  const iron = enh ? [74, 66, 104] : [56, 64, 84], ironD = enh ? [28, 24, 44] : [22, 26, 38], rim = enh ? [214, 190, 255] : [160, 186, 224];
  const glowC = enh ? [206, 130, 255] : ph === 1 ? [90, 230, 255] : ph === 2 ? [255, 176, 64] : [255, 96, 60];
  const heat = clamp((P.v - 1.1) / (OV - 1.1), 0, 1.4) * lit, cur = B.cur * lit;
  const jx = jit ? (Math.sin(t * 61) + Math.sin(t * 37)) * jit * 0.5 : 0;
  g.save(); g.translate(B.x + jx, B.y);
  // 影子
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.ellipse(0, 34, 92, 30, 0, 0, TAU); g.fill();
  // 強化版背後的光環
  if (enh && lit > 0.1) { g.save(); g.rotate(t * 0.4); g.strokeStyle = rgba(glowC, 0.5 * lit); g.lineWidth = 3; g.setLineDash([18, 10]); g.beginPath(); g.arc(0, -30, 96, 0, TAU); g.stroke(); g.setLineDash([]); g.restore(); }
  // 底座與履帶
  const plate = (pts, c0, c1, stroke = true) => { const ys = pts.map(p => p[1]), gr = g.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys)); gr.addColorStop(0, rgba(c0, 1)); gr.addColorStop(1, rgba(c1, 1)); g.fillStyle = gr; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); if (stroke) { g.strokeStyle = '#05070b'; g.lineWidth = 2; g.stroke(); } };
  const rimLine = (pts, a = 0.7) => { g.strokeStyle = rgba(rim, a * (0.35 + 0.65 * lit)); g.lineWidth = 1.4; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); };
  for (const s of [-1, 1]) {
    plate([[s * 16, 8], [s * 66, 4], [s * 72, 40], [s * 20, 46]], iron, ironD);
    for (let k = 0; k < 4; k++) { g.fillStyle = '#05070b'; g.fillRect(s * 26 + (s > 0 ? k * 10 : -k * 10 - 6), 16, 6, 22); }
    rimLine([[s * 16, 8], [s * 66, 4]], 0.5);
  }
  // 手臂：粗銅排加夾鉗拳頭，重錘預兆時舉起
  const arm = (s, raise, fall) => {
    const sx = s * 66, sy = -40 + bob - up * 0.6 + fall * 46, fx = s * (86 - raise * 22) + s * fall * 18, fy = lerp(24, -104, raise) + fall * 14, ex = s * (98 - raise * 6) + s * fall * 10, ey = lerp(-8, -70, raise) + fall * 30;
    for (const [wd, col] of [[17, '#05070b'], [13, enh ? '#6a4a8a' : '#7a4a26'], [4, enh ? 'rgba(230,200,255,0.55)' : 'rgba(255,200,140,0.55)']]) { g.strokeStyle = col; g.lineWidth = wd; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.lineTo(fx, fy); g.stroke(); }
    g.fillStyle = '#05070b'; g.beginPath(); g.arc(fx, fy, 17, 0, TAU); g.fill();
    const fg = g.createRadialGradient(fx - 5, fy - 6, 2, fx, fy, 16); fg.addColorStop(0, rgba(mix(iron, rim, 0.5), 1)); fg.addColorStop(1, rgba(ironD, 1)); g.fillStyle = fg; g.beginPath(); g.arc(fx, fy, 14.5, 0, TAU); g.fill();
    g.fillStyle = '#05070b'; g.beginPath(); g.moveTo(fx, fy); g.arc(fx, fy, 15, Math.PI * 0.3, Math.PI * 0.7); g.closePath(); g.fill();
    if (raise > 0.05) { g.fillStyle = rgba(C.danger, 0.5 * raise); g.beginPath(); g.arc(fx, fy, 20, 0, TAU); g.fill(); }
  };
  arm(-1, R.armL, fallL); arm(1, R.armR, fallR);
  // 軀幹：疊片鐵芯，中間的窗裡是發光的線圈
  g.save(); g.translate(0, bob); g.rotate(sink * 0.12);
  plate([[-48, -60 - up], [48, -60 - up], [56, 14], [-56, 14]], mix(iron, rim, 0.12), ironD);
  g.save(); g.beginPath(); g.moveTo(-48, -60 - up); g.lineTo(48, -60 - up); g.lineTo(56, 14); g.lineTo(-56, 14); g.closePath(); g.clip();
  for (let y = -58 - up; y < 14; y += 4.5) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(-58, y, 116, 1.4); }
  g.fillStyle = 'rgba(255,200,40,0.5)'; for (let x = -60; x < 60; x += 12) { g.beginPath(); g.moveTo(x, 14); g.lineTo(x + 6, 14); g.lineTo(x + 12, 5); g.lineTo(x + 6, 5); g.fill(); }
  g.restore();
  const wy0 = -46 - up * 0.7, wy1 = 0;
  g.fillStyle = '#04050a'; g.beginPath(); g.roundRect(-25, wy0, 50, wy1 - wy0, 5); g.fill();
  const coilC = mix(mix([150, 84, 40], glowC, 0.35 + 0.3 * lit), [255, 255, 255], clamp(heat * 0.6, 0, 0.8));
  if (lit > 0.05) { const cg = g.createRadialGradient(0, (wy0 + wy1) / 2, 2, 0, (wy0 + wy1) / 2, 44); cg.addColorStop(0, rgba(glowC, (0.5 + heat * 0.4) * lit)); cg.addColorStop(1, rgba(glowC, 0)); g.fillStyle = cg; g.fillRect(-44, wy0 - 20, 88, wy1 - wy0 + 40); }
  for (let i = 0; i < 6; i++) { const y = lerp(wy0 + 6, wy1 - 6, i / 5); g.strokeStyle = '#05070b'; g.lineWidth = 6.5; g.beginPath(); g.ellipse(0, y, 20, 4.2, 0, 0, TAU); g.stroke(); g.strokeStyle = rgba(mix([70, 44, 30], coilC, lit), 1); g.lineWidth = 4; g.stroke(); g.strokeStyle = rgba(C.white, 0.35 * lit + heat * 0.3); g.lineWidth = 1; g.beginPath(); g.ellipse(0, y - 0.8, 17, 3, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
  rimLine([[-48, -60 - up], [48, -60 - up]]); rimLine([[-48, -60 - up], [-56, 14]], 0.4);
  if (ph >= 3 || ct > 0) { g.strokeStyle = rgba(glowC, 0.9 * lit); g.lineWidth = 1.6; g.beginPath(); g.moveTo(-40, -52 - up); g.lineTo(-33, -30); g.lineTo(-44, -14); g.lineTo(-36, 6); g.moveTo(42, -40 - up); g.lineTo(34, -22); g.lineTo(46, -4); g.stroke(); }
  g.restore();
  // 肩甲：兩大塊散熱片，鰭片向上張開（輪廓的主角）
  const shoulder = (s, fall) => {
    g.save(); g.translate(s * (72 + fall * 30), -44 + bob - up * 0.8 + fall * 62); g.rotate(s * (0.1 + fall * 0.9 + (ph >= 3 && s < 0 ? 0.12 : 0)));
    const hot = ph >= 2 && lit > 0.2 ? clamp(0.35 + (ph - 2) * 0.3 + heat * 0.3, 0, 1) : heat * 0.4;
    for (let k = 0; k < 6; k++) { const x = -24 + k * 9.6, h = 20 + (k % 2 ? 6 : 0) + (k === 2 || k === 3 ? 6 : 0); const fg = g.createLinearGradient(0, -14 - h, 0, -10); fg.addColorStop(0, rgba(mix(mix(iron, rim, 0.3), [255, 120, 40], hot * lit), 1)); fg.addColorStop(1, rgba(ironD, 1)); g.fillStyle = fg; g.strokeStyle = '#05070b'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 3.4, -10); g.lineTo(x - 2.2 + s * 3, -14 - h); g.lineTo(x + 2.2 + s * 3, -14 - h); g.lineTo(x + 3.4, -10); g.closePath(); g.fill(); g.stroke(); }
    plate([[-30, -12], [30, -14], [34, 14], [-28, 20]], mix(iron, rim, 0.18), ironD);
    g.fillStyle = 'rgba(0,0,0,0.3)'; for (let k = 0; k < 5; k++) g.fillRect(-22 + k * 10, -6, 5, 18);
    rimLine([[-30, -12], [30, -14]]);
    g.fillStyle = rgba(rim, 0.6); for (const x of [-24, 26]) { g.beginPath(); g.arc(x, -7, 1.6, 0, TAU); g.fill(); }
    g.restore();
  };
  shoulder(-1, fallL); shoulder(1, fallR);
  // 頭：一條窄窄的示波器視窗當眼睛
  g.save(); g.translate(0, bob - up + sink * 10); g.rotate(sink * -0.18);
  plate([[-30, -86], [30, -86], [36, -60], [-36, -60]], mix(iron, rim, 0.2), ironD);
  g.fillStyle = '#020408'; g.beginPath(); g.roundRect(-26, -81, 52, 15, 3); g.fill();
  if (lit > 0.05) {
    g.save(); g.beginPath(); g.rect(-25, -80, 50, 13); g.clip();
    const eye = stun ? C.control : heat > 0.75 ? C.danger : glowC;
    g.fillStyle = rgba(eye, 0.16 * lit); g.fillRect(-25, -80, 50, 13);
    g.strokeStyle = rgba(eye, lit); g.lineWidth = 1.5; g.beginPath();
    const H = R.hist, n = Math.min(H.length, 70);
    if (ct > 2.2 || n < 2) { g.moveTo(-25, -73.5); g.lineTo(25, -73.5); }
    else for (let i = 0; i < n; i++) { const h = H[H.length - n + i], x = -25 + i / (n - 1) * 50, y = -73.5 - clamp((h.v - 1) * 13, -6, 6); i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke(); g.restore();
  }
  rimLine([[-30, -86], [30, -86]]);
  // 頭冠：五顆電容，過流時由左到右一顆顆亮起
  for (let i = 0; i < 5; i++) {
    const x = -30 + i * 15, h = [15, 22, 30, 22, 15][i], popped = ct > 0.6 + i * 0.3 ? ease((ct - 0.6 - i * 0.3) / 0.7) : 0;
    const on = clamp(cur * 5 - i, 0, 1), px = x + popped * (i - 2) * 26, py = -86 - popped * (40 - popped * 150);
    if (popped >= 1 && ct < 90) continue;
    g.save(); g.translate(px, popped >= 1 ? 60 + i * 3 : py); g.rotate(popped * (i - 2) * 1.4);
    const cg = g.createLinearGradient(-5.5, 0, 5.5, 0); cg.addColorStop(0, rgba(mix([18, 24, 40], C.cur, on * 0.7), 1)); cg.addColorStop(0.4, rgba(mix([70, 86, 120], [255, 240, 200], on), 1)); cg.addColorStop(1, rgba(mix([14, 18, 30], C.cur, on * 0.5), 1));
    g.fillStyle = cg; g.strokeStyle = '#05070b'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(-5.5, -h, 11, h, 2); g.fill(); g.stroke();
    g.fillStyle = rgba(mix([200, 120, 50], [255, 255, 255], on), 0.9); g.fillRect(-5.5, -h + 4, 11, 2);
    if (on > 0.05) { const og = g.createRadialGradient(0, -h, 0, 0, -h, 16); og.addColorStop(0, rgba(C.cur, 0.8 * on)); og.addColorStop(1, rgba(C.cur, 0)); g.fillStyle = og; g.fillRect(-16, -h - 16, 32, 32); }
    g.restore();
  }
  g.restore();
  // 狀態疊層
  if (heat > 0.5 && ct === 0) { const hg = g.createRadialGradient(0, -30, 20, 0, -30, 130); hg.addColorStop(0, rgba(C.danger, (heat - 0.5) * 0.5)); hg.addColorStop(1, rgba(C.danger, 0)); g.globalCompositeOperation = 'lighter'; g.fillStyle = hg; g.fillRect(-130, -160, 260, 260); g.globalCompositeOperation = 'source-over'; }
  if (P.ctrl > 0 && ct === 0) {   // 控制生效：紫色夾環
    const a = clamp(P.ctrl * 3, 0, 1); g.strokeStyle = rgba(C.control, 0.85 * a); g.lineWidth = 3;
    for (const [y, rx] of [[-52, 64], [-22, 74], [8, 70]]) { g.beginPath(); g.ellipse(0, y + bob, rx, 10, 0, 0.15 + Math.sin(t * 9) * 0.05, Math.PI - 0.15); g.stroke(); }
    g.fillStyle = rgba(C.control, 0.12 * a); g.beginPath(); g.ellipse(0, -22 + bob, 78, 64, 0, 0, TAU); g.fill();
  }
  if (B.sag && ct === 0) { g.fillStyle = 'rgba(0,0,0,' + (0.25 + 0.1 * Math.sin(t * 30)) + ')'; g.beginPath(); g.ellipse(0, -24, 80, 70, 0, 0, TAU); g.fill(); }
  if (B.hitFlash > 0 && ct === 0) { g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,255,255,' + B.hitFlash * 1.6 + ')'; g.beginPath(); g.ellipse(0, -24, 66, 60, 0, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over'; }
  g.restore();
}

/* ---------------- 繪圖器 ---------------- */
export function createRenderer(canvas, reduced) {
  const g = canvas.getContext('2d', {alpha: false});
  const R = {reduced, maxDpr: 2, scale: 1, dpr: 1, vh: 640, ox: 0, camY: 1160, t: 0, shake: 0, flash: 0, flashCol: C.white, flashLog: [], parts: [], texts: [], rings: [], bolts: [], hist: [], banner: null,
    bg: null, bgScale: 0, armL: 0, armR: 0, lagHp: 1, hurtVig: 0, got: null};
  const rnd = Math.random;

  R.resize = () => {
    const cw = innerWidth, ch = innerHeight;
    R.cw = cw; R.ch = ch; R.ready = cw >= 8 && ch >= 8;
    if (!R.ready) return;
    R.dpr = Math.min(devicePixelRatio || 1, R.maxDpr); R.scale = Math.min(cw / W, ch / 540); R.ox = (cw / R.scale - W) / 2; R.vh = ch / R.scale; R.cw = cw; R.ch = ch;
    canvas.width = Math.round(cw * R.dpr); canvas.height = Math.round(ch * R.dpr);
    const bs = Math.min(R.scale * R.dpr, 2.4);
    if (!R.bg || Math.abs(bs - R.bgScale) > 0.05) {
      R.bgScale = bs; R.bg = document.createElement('canvas'); R.bg.width = Math.round(W * bs); R.bg.height = Math.round(WORLD_H * bs);
      const c = R.bg.getContext('2d'); c.scale(bs, bs); paintBackground(c);
    }
  };
  R.reset = () => { R.parts.length = R.texts.length = R.rings.length = R.bolts.length = R.hist.length = 0; R.banner = null; R.shake = R.flash = 0; R.camY = 1160; R.lagHp = 1; R.got = null; };

  /** 每個模擬步記一筆波形（首領、或小怪階段的衛士與哨兵）。 */
  R.sample = S => {
    const f = focus(S);
    R.hist.push({t: S.t, v: f ? f.v : 1, cur: f ? f.cur : 0, ctrl: f ? f.ctrl > 0 : false, on: !!f});
    if (R.hist.length > 400) R.hist.splice(0, R.hist.length - 400);
  };
  const inBossStage = S => ['bossIntro', 'boss', 'boss2Intro', 'boss2', 'collapse', 'collapse2', 'loot', 'end'].includes(S.stage) || (S.stage === 'dead' && (S.fight === 'boss' || S.fight === 'boss2'));
  function focus(S) {
    const B = S.boss;
    if (B && inBossStage(S)) {
      const dead = ((S.stage === 'collapse' || S.stage === 'collapse2') && S.stageT > 2.3) || S.stage === 'loot' || S.stage === 'end';
      let step = null, trip = null, rel = null;
      for (const a of B.acts) { if (a.type === 'surge' && !a.stepped) step = a.pre + a.wind - a.t; if (a.type === 'oc' && !a.fired) trip = a.dur - a.t; if (a.type === 'load' && !a.rel) rel = a.tele + a.on - a.t; }
      return {v: dead ? 0.5 : B.plant.v, cur: B.cur, ctrl: B.plant.ctrl, r: B.plant.r, step, trip, rel, name: B.enh ? '過衝巨像・重啟' : '過衝巨像', boss: B, dead};
    }
    let sp = null, cur = 0, trip = null;
    for (const e of S.enemies) { if (e.kind === 'spring') sp = e; if (e.kind === 'sentry' && e.cur > cur) { cur = e.cur; trip = e.state === 'ramp' ? e.t : null; } }
    if (sp) return {v: sp.plant.v, cur: 0, ctrl: sp.plant.ctrl, r: sp.plant.r, step: sp.state === 'wind' ? sp.t : null, trip: null, rel: null, name: '彈簧衛士'};
    if (S.enemies.some(e => e.kind === 'sentry')) return {v: 1, cur, ctrl: 0, r: 1, step: null, trip, rel: null, name: '充能哨兵'};
    return null;
  }

  const spark = (x, y, n, col, sp = 120, life = 0.5, size = 2, grav = 0) => { if (R.reduced) n = Math.ceil(n / 3); for (let i = 0; i < n && R.parts.length < 320; i++) { const a = rnd() * TAU, v = sp * (0.3 + rnd() * 0.7); R.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.5 + rnd() * 0.5), max: life, size: size * (0.6 + rnd() * 0.8), col, grav}); } };
  const ring = (x, y, r0, r1, life, col, width = 3) => R.rings.push({x, y, r0, r1, life, max: life, col, width});
  const text = (x, y, s, col, size = 15, life = 0.9) => { if (R.texts.length > 14) R.texts.shift(); R.texts.push({x, y, s, col, size, life, max: life}); };
  const bolt = (x0, y0, x1, y1, col, width, life, jag = 9) => { const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 22)), pts = []; for (let i = 0; i <= n; i++) { const k = i / n, o = i && i < n ? (rnd() - 0.5) * jag * 2 : 0; pts.push([lerp(x0, x1, k) + o, lerp(y0, y1, k) + o]); } R.bolts.push({pts, col, width, life, max: life}); };
  const flash = (col, a) => { if (R.reduced) return; const now = R.t; R.flashLog = R.flashLog.filter(x => now - x < 1); if (R.flashLog.length >= 2) return; R.flashLog.push(now); R.flash = a; R.flashCol = col; };   // 一秒內最多兩次大面積閃光
  const shake = a => { if (!R.reduced) R.shake = Math.max(R.shake, a); };
  const say = (title, sub, col = C.white, life = 2.4) => { R.banner = {title, sub, col, life, max: life}; };

  /** 模擬事件 → 特效；回傳要定格多久（秒）。 */
  R.fx = (e, S) => {
    const p = S.p, B = S.boss;
    switch (e.type) {
      case 'shot': {
        const ty = e.y1 - (B && e.x1 === B.x && e.y1 === B.y ? 24 : 0);
        if (e.power) { for (let i = 0; i < 3; i++) bolt(e.x0, e.y0, e.x1, ty, C.power, 7 - i * 2, 0.28, 16); ring(e.x1, ty, 10, 70, 0.35, C.power, 5); spark(e.x1, ty, 26, C.power, 260, 0.6, 3); shake(7); return 0.07; }
        bolt(e.x0, e.y0, e.x1 + (rnd() - 0.5) * 20, ty + (rnd() - 0.5) * 20, e.near ? [255, 240, 170] : [150, 220, 255], e.near ? 2.6 : 1.6, 0.09, e.near ? 5 : 7); return 0;
      }
      case 'hitE': spark(e.x, e.y, e.big ? 12 : 3, [255, 220, 150], 140, 0.3, 2); if (e.big) text(e.x, e.y - 18, String(Math.round(e.dmg)), C.power, 16); return 0;
      case 'hitB': if (e.big || e.crit && rnd() < 0.25) text(B.x + (rnd() - 0.5) * 60, B.y - 70 - rnd() * 30, String(Math.round(e.dmg)), e.src === 'reflect' ? C.gold : e.crit ? [255, 240, 150] : C.power, e.big ? 20 : 13); if (rnd() < 0.5) spark(B.x + (rnd() - 0.5) * 60, B.y - 20 - rnd() * 40, 2, [255, 220, 150], 120, 0.3, 2); return 0;
      case 'killE': spark(e.x, e.y, e.kind === 'crawler' ? 12 : 30, e.kind === 'crawler' ? [255, 120, 90] : C.cur, 200, 0.6, 3); ring(e.x, e.y, 6, e.kind === 'crawler' ? 30 : 60, 0.3, C.white, 3); if (e.kind !== 'crawler') { shake(6); return 0.06; } return 0;
      case 'cast':
        if (e.skill === 'control') { ring(p.x, p.y, 10, 60, 0.3, C.control, 4); if (B && B.hp > 0) for (let i = 0; i < 3; i++) ring(B.x, B.y - 22, 150 - i * 22, 76, 0.3 + i * 0.07, C.control, 4); for (const en of S.enemies) if (en.plant) ring(en.x, en.y, 80, 26, 0.3, C.control, 4); else if (en.stun > 0) ring(en.x, en.y, 26, 12, 0.3, C.control, 2); }
        else if (e.skill === 'shield') ring(p.x, p.y, 34, 20, 0.2, C.shield, 4);
        return 0;
      case 'popup': text(e.x, e.y, e.text, e.kind === 'good' ? C.gold : [255, 120, 110], e.kind === 'good' ? 22 : 18, 1.1); return 0;
      case 'slamHit': ring(e.x, e.y, e.r * 0.5, e.r * 1.25, 0.3, [255, 190, 150], 6); spark(e.x, e.y, 16, [200, 190, 180], 170, 0.5, 3, 300); shake(8); R.armL = R.armR = 0; return 0;
      case 'surgeWind': return 0;
      case 'burst': case 'springBurst': {
        const x = e.x ?? B.x, y = e.y ?? B.y - 22, big = e.type === 'burst';
        ring(x, y, 40, big ? 420 : 165, big ? 0.5 : 0.35, C.danger, 12); ring(x, y, 30, big ? 300 : 120, 0.38, C.white, 4);
        for (let i = 0; i < (big ? 9 : 5); i++) { const a = rnd() * TAU, L = big ? 150 + rnd() * 160 : 110; bolt(x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, [255, 200, 190], 3, 0.3, 16); }
        spark(x, y, 40, C.danger, 380, 0.7, 3); flash(C.danger, 0.4); shake(big ? 16 : 9); return big ? 0.09 : 0.05;
      }
      case 'stabilize': { const y = e.small ? e.y : e.y - 22; for (let i = 0; i < 3; i++) ring(e.x, y, 150 - i * 30, e.small ? 26 : 70, 0.4 + i * 0.08, C.control, 5); spark(e.x, y, 26, C.control, 180, 0.8, 3); flash(C.control, 0.22); return 0.08; }
      case 'ocBlast': case 'sentryBlast': {
        if (e.res === 'miss') { ring(e.x, e.y, 20, SENTRY_RANGE, 0.3, C.cur, 3); return 0; }
        const sx = e.type === 'ocBlast' ? B.x : e.x, sy = e.type === 'ocBlast' ? B.y - 96 : e.y - 8;
        for (let i = 0; i < 3; i++) bolt(sx, sy, p.x, p.y, e.res === 'perfect' ? C.gold : C.cur, 8 - i * 2.5, 0.3, 14);
        if (e.res === 'hit') { ring(p.x, p.y, 8, 90, 0.4, C.cur, 8); spark(p.x, p.y, 40, C.cur, 320, 0.7, 3); flash(C.cur, 0.45); shake(18); return 0.1; }
        return 0;
      }
      case 'perfect': {
        ring(p.x, p.y, 16, 120, 0.45, C.gold, 8); ring(p.x, p.y, 10, 70, 0.3, C.white, 4); spark(p.x, p.y, 40, C.gold, 300, 0.8, 3);
        if (B && B.hp > 0 && (S.stage === 'boss' || S.stage === 'boss2')) { for (let i = 0; i < 3; i++) bolt(p.x, p.y, B.x, B.y - 30, C.gold, 9 - i * 3, 0.4, 18); ring(B.x, B.y - 30, 20, 120, 0.4, C.gold, 8); spark(B.x, B.y - 30, 30, C.gold, 260, 0.7, 3); }
        flash(C.gold, 0.4); shake(12); return 0.14;
      }
      case 'block': ring(p.x, p.y, 22, 44, 0.25, C.shield, 5); spark(p.x, p.y, 12, C.shield, 180, 0.4, 2); return 0.03;
      case 'hurt': R.hurtVig = Math.min(1, R.hurtVig + (e.heavy ? 0.9 : 0.4)); text(p.x + (rnd() - 0.5) * 16, p.y - 22, '-' + Math.round(e.amt), [255, 110, 100], e.heavy ? 20 : 14); spark(p.x, p.y, e.heavy ? 16 : 6, [255, 90, 80], 160, 0.4, 2); shake(e.heavy ? 10 : 4); return 0;
      case 'beamHit': spark(e.x, e.y, 14, [255, 150, 200], 200, 0.4, 2); return 0;
      case 'loadOn': shake(10); ring(B.x, B.y, 60, 300, 0.5, [255, 170, 80], 6); return 0.05;
      case 'loadOff': ring(B.x, B.y, 260, 60, 0.4, C.control, 3); return 0;
      case 'phase': say(e.enh ? '完全失控' : e.n === 2 ? '負載突變' : '失控', e.enh ? '最後階段' : '第 ' + (e.n === 2 ? '二' : '三') + ' 階段', e.n >= 3 || e.enh ? C.danger : C.cur); ring(B.x, B.y - 20, 40, 420, 0.8, C.white, 6); spark(B.x, B.y - 30, 50, C.cur, 300, 1.0, 3); shake(14); flash(C.white, 0.3); return 0.12;
      case 'bossIntro': say('過衝巨像', '失控的巨型電源', C.volt, 2.6); shake(8); return 0;
      case 'boss2Intro': say('過衝巨像・重啟', '這次換你輾過它', [206, 130, 255], 2.6); shake(10); flash([206, 130, 255], 0.3); return 0;
      case 'bossDown': flash(C.white, 0.6); shake(20); R.banner = null; return 0.32;
      case 'equip': { const G = GEAR.find(x => x.id === e.gear), col = C[G.hue] || C.gold; for (let i = 0; i < 3; i++) ring(p.x, p.y, 10, 90 + i * 30, 0.5 + i * 0.1, col, 6); spark(p.x, p.y, 40, col, 240, 0.9, 3); R.got = {title: G.name, sub: G.line, col, life: 3.2, max: 3.2}; return 0; }
      case 'pickup': { const col = e.kind === 'control' ? C.control : C.cur; for (let i = 0; i < 2; i++) ring(p.x, p.y, 10, 80 + i * 30, 0.5, col, 5); spark(p.x, p.y, 30, col, 220, 0.8, 3); R.got = e.kind === 'control' ? {title: '學會「控制」', sub: '壓住正要暴衝的波形', col, life: 3.4, max: 3.4} : {title: '大電容', sub: '能量上限提高', col, life: 3, max: 3}; return 0.05; }
      case 'drop': return 0;
      case 'dead': flash(C.danger, 0.5); shake(16); spark(p.x, p.y, 40, [255, 90, 80], 240, 0.9, 3); return 0.2;
      case 'win': say('巨像再次倒下', '', C.gold, 3); return 0;
      case 'loot': return 0;
    }
    return 0;
  };

  R.update = (dt, S) => {
    R.t += dt;
    if (R.shake > 0) R.shake = Math.max(0, R.shake - dt * 40);
    if (R.flash > 0) R.flash = Math.max(0, R.flash - dt * 2.6);
    if (R.hurtVig > 0) R.hurtVig = Math.max(0, R.hurtVig - dt * 1.6);
    for (const p of R.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 3; p.vy = p.vy * (1 - dt * 3) + p.grav * dt; }
    R.parts = R.parts.filter(p => p.life > 0);
    for (const a of [R.texts, R.rings, R.bolts]) { for (const x of a) x.life -= dt; }
    R.texts = R.texts.filter(x => x.life > 0); R.rings = R.rings.filter(x => x.life > 0); R.bolts = R.bolts.filter(x => x.life > 0);
    if (R.banner && (R.banner.life -= dt) <= 0) R.banner = null;
    if (R.got && (R.got.life -= dt) <= 0) R.got = null;
    // 鏡頭
    const p = S.p, vh = R.vh, inBoss = inBossStage(S);
    let ty;
    if (inBoss) { ty = ROOMS.boss.cy + 40 - (112 + (vh - 112) / 2); ty = clamp(ty, p.y - vh + 190, p.y - 210); ty = Math.min(ty, ROOMS.boss.y1 + 30 - vh + 90); }
    else ty = p.y - vh * 0.62;
    ty = clamp(ty, -40, WORLD_H - vh + 20);
    R.camY += (ty - R.camY) * Math.min(1, dt * (inBoss ? 3 : 6));
    // 首領舉臂：有重錘預兆就舉
    const B = S.boss; let wantL = 0, wantR = 0;
    if (B) for (const h of S.haz) if (!h.done) { const k = clamp(h.t / h.at, 0, 1); if (h.x < B.x) wantL = Math.max(wantL, k); else wantR = Math.max(wantR, k); }
    R.armL += (wantL - R.armL) * Math.min(1, dt * 10); R.armR += (wantR - R.armR) * Math.min(1, dt * 10);
    if (B) { const f = B.hp / B.maxHp; R.lagHp = f > R.lagHp ? f : R.lagHp + (f - R.lagHp) * Math.min(1, dt * 2); }
    // 持續性的粒子：過熱火花、垮掉時的碎屑、重場的下沉塵
    if (B && !R.reduced) {
      const fight = S.stage === 'boss' || S.stage === 'boss2';
      if (fight && B.phase >= 3 && rnd() < dt * 14) spark(B.x + (rnd() - 0.5) * 90, B.y - 20 - rnd() * 70, 1, [255, 170, 90], 90, 0.6, 2, 200);
      if (fight && B.plant.v > OV - 0.12 && B.plant.dv > 0 && B.plant.ctrl <= 0 && rnd() < dt * 60) spark(B.x + (rnd() - 0.5) * 100, B.y - 30 - rnd() * 60, 1, C.danger, 160, 0.4, 2.5);
      if (S.stage === 'collapse' || S.stage === 'collapse2') {   // 垮掉的節拍：電容一顆顆爆、兩肩落地、最後一聲悶響
        const marks = [0.6, 0.9, 1.0, 1.2, 1.5, 1.8, 2.3], k = R.colK || 0;
        if (k < marks.length && S.stageT >= marks[k]) {
          R.colK = k + 1; const last = k === marks.length - 1, side = k === 2 ? -1 : k === 4 ? 1 : 0;
          const x = B.x + (side ? side * 90 : (rnd() - 0.5) * 70), y = side ? B.y + 10 : last ? B.y : B.y - 90;
          ring(x, y, 8, last ? 260 : side ? 110 : 70, last ? 0.7 : 0.4, last ? [200, 200, 210] : [255, 220, 170], last ? 10 : 6); spark(x, y, last ? 50 : 24, last ? [170, 170, 180] : [255, 200, 120], last ? 260 : 300, 0.9, 3, 400); R.shake = Math.max(R.shake, last ? 16 : side ? 12 : 7);
        }
      } else R.colK = 0;
      if ((S.stage === 'collapse' || S.stage === 'collapse2') && S.stageT < 2.6 && rnd() < dt * 50) { spark(B.x + (rnd() - 0.5) * 120, B.y - 90 + rnd() * 100, 1, rnd() < 0.5 ? [255, 200, 120] : [180, 180, 190], 200, 0.9, 3, 500); if (rnd() < 0.2) ring(B.x + (rnd() - 0.5) * 100, B.y - 40 + (rnd() - 0.5) * 80, 4, 40, 0.3, [255, 220, 170], 3); }
      if ((S.stage === 'collapse' || S.stage === 'collapse2') && S.stageT > 2.6 && rnd() < dt * 8) R.parts.push({x: B.x + (rnd() - 0.5) * 200, y: B.y - 160 + rnd() * 60, vx: 0, vy: 26, life: 2.4, max: 2.4, size: 1.3, col: [150, 160, 180], grav: 0});
    }
  };

  const glow = (x, y, r, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(col, a)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const label = (s, x, y, size, col, align = 'center', weight = 900, a = 1) => { g.font = weight + ' ' + size + 'px ' + FONT; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,' + 0.85 * a + ')'; g.lineWidth = Math.max(2.5, size * 0.22); g.strokeText(s, x, y); g.fillStyle = typeof col === 'string' ? col : rgba(col, a); g.fillText(s, x, y); };

  function drawGate(x0, x1, y, open) {
    if (open >= 1) return;
    const h = 26 * (1 - open);
    for (let x = x0 + 4; x < x1; x += 9) { g.fillStyle = '#05070b'; g.fillRect(x - 2.5, y - h, 5, h + 2); const gr = g.createLinearGradient(x - 2, 0, x + 2, 0); gr.addColorStop(0, '#6c7c9c'); gr.addColorStop(1, '#232c40'); g.fillStyle = gr; g.fillRect(x - 1.6, y - h, 3.2, h); }
    g.fillStyle = '#2a3550'; g.fillRect(x0, y - h - 3, x1 - x0, 4); g.fillStyle = rgba(C.danger, 0.8); g.fillRect(x0 + 6, y - h - 2, x1 - x0 - 12, 1.5);
  }

  function drawZones(B, S) {
    const Z = B.zones; if (!Z) return;
    const r = ROOMS.boss, t = R.t, on = Z.state === 'on', ending = on && Z.left < 0.9;
    for (let q = 0; q < 4; q++) if (Z.q[q]) {
      const x0 = q & 1 ? B.x : WALL, x1 = q & 1 ? W - WALL : B.x, y0 = q & 2 ? B.y : r.y0, y1 = q & 2 ? r.y1 : B.y;
      g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
      const a = on ? (ending ? 0.3 + 0.2 * Math.sin(t * 26) : 0.55) : 0.12 + 0.14 * ease(Z.t / 1.4) + 0.06 * Math.sin(t * 14);
      g.fillStyle = 'rgba(60,24,6,' + a + ')'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      // 往下沉的橫線與箭頭：一看就知道這裡很「重」
      g.strokeStyle = rgba([255, 150, 60], on ? 0.5 : 0.3); g.lineWidth = on ? 2 : 1.2;
      const off = on && !R.reduced ? (t * 40) % 26 : 0;
      for (let y = y0 - 26 + off; y < y1; y += 26) for (let x = x0 + 16; x < x1; x += 34) { g.beginPath(); g.moveTo(x - 8, y); g.lineTo(x, y + 8); g.lineTo(x + 8, y); g.stroke(); }
      g.restore();
      g.strokeStyle = rgba(ending ? C.control : [255, 150, 60], on ? 0.9 : 0.5 + 0.4 * Math.sin(t * 14)); g.lineWidth = 3; g.setLineDash(on ? [] : [10, 7]); g.strokeRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4); g.setLineDash([]);
    }
  }

  function drawPlayer(S) {
    const p = S.p, t = R.t, tg = p.target, ang = tg ? Math.atan2(tg.y - (tg === S.boss ? 20 : 0) - p.y, tg.x - p.x) : Math.atan2(p.fy, p.fx);
    const dead = S.stage === 'dead';
    g.save(); g.translate(p.x, p.y);
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.ellipse(0, 7, 12, 5, 0, 0, TAU); g.fill();
    // 腳下的血量弧與能量弧：眼睛不用離開角色
    if (!dead) {
      g.lineCap = 'round'; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 4.5; g.beginPath(); g.arc(0, 3, 19, Math.PI * 0.12, Math.PI * 0.88); g.stroke();
      const hf = p.hp / p.maxHp; g.strokeStyle = rgba(hf > 0.5 ? [110, 240, 130] : hf > 0.25 ? [255, 200, 70] : [255, 80, 70], 1); g.lineWidth = 3; g.beginPath(); g.arc(0, 3, 19, Math.PI * (0.88 - 0.76 * hf), Math.PI * 0.88); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 3.4; g.beginPath(); g.arc(0, 3, 24, Math.PI * 0.16, Math.PI * 0.84); g.stroke();
      g.strokeStyle = rgba([255, 226, 110], 1); g.lineWidth = 2; g.beginPath(); g.arc(0, 3, 24, Math.PI * (0.84 - 0.68 * p.en / p.maxEn), Math.PI * 0.84); g.stroke(); g.lineCap = 'butt';
    }
    if (p.gear === 'boots') { g.strokeStyle = rgba(C.green, p.heavy ? 0.9 : 0.45); g.lineWidth = p.heavy ? 3 : 1.6; g.beginPath(); g.ellipse(0, 6, 15 + Math.sin(t * 8) * 1.5, 7, 0, 0, TAU); g.stroke(); if (p.heavy) glow(0, 4, 46, C.green, 0.35); }
    if (dead) { g.rotate(1.3); g.globalAlpha = 0.6; }
    const hurt = p.hurtT > 0 && Math.sin(t * 60) > 0;
    // 斗篷身體
    const bob = p.moving ? Math.sin(t * 16) * 1.2 : 0;
    g.fillStyle = '#05070b'; g.beginPath(); g.ellipse(0, bob, 9.6, 11.4, 0, 0, TAU); g.fill();
    const cg = g.createLinearGradient(-8, -8, 8, 8); cg.addColorStop(0, hurt ? '#ff9a90' : '#3fd0c0'); cg.addColorStop(1, hurt ? '#a02a2a' : '#14606a'); g.fillStyle = cg; g.beginPath(); g.ellipse(0, bob, 8, 9.8, 0, 0, TAU); g.fill();
    g.fillStyle = '#0c2a34'; g.beginPath(); g.moveTo(-6, 4 + bob); g.lineTo(0, 11 + bob); g.lineTo(6, 4 + bob); g.closePath(); g.fill();
    // 背上的電池：能量越多越亮
    g.fillStyle = '#05070b'; g.fillRect(-5, 1 + bob, 10, 6); g.fillStyle = rgba([255, 226, 110], 0.3 + 0.7 * p.en / p.maxEn); g.fillRect(-4, 2 + bob, 8 * p.en / p.maxEn, 4);
    // 頭與兜帽
    g.fillStyle = '#05070b'; g.beginPath(); g.arc(0, -5 + bob, 6.4, 0, TAU); g.fill();
    g.fillStyle = hurt ? '#ffd0c8' : '#e8f6ff'; g.beginPath(); g.arc(0, -5 + bob, 5, 0, TAU); g.fill();
    g.fillStyle = hurt ? '#a02a2a' : '#1c7c88'; g.beginPath(); g.arc(0, -6 + bob, 5.2, Math.PI * 0.95, Math.PI * 2.05); g.fill();
    // 探針長槍：指向目標
    g.save(); g.rotate(ang); g.strokeStyle = '#05070b'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(4, 0); g.lineTo(18, 0); g.stroke(); g.strokeStyle = '#c8d8f0'; g.lineWidth = 2; g.stroke();
    const hot = p.hasteT > 0; g.fillStyle = rgba(hot ? C.power : [150, 230, 255], 1); g.beginPath(); g.arc(19, 0, hot ? 3.4 : 2.4, 0, TAU); g.fill(); g.lineCap = 'butt'; g.restore();
    if (p.hasteT > 0) glow(Math.cos(ang) * 19, Math.sin(ang) * 19, 16, C.power, 0.7);
    // 裝備外觀
    if (p.gear === 'cap') for (let i = 0; i < 3; i++) { const a = t * 2.2 + i * TAU / 3, x = Math.cos(a) * 21, y = Math.sin(a) * 9 - 4; g.fillStyle = '#05070b'; g.fillRect(x - 3.4, y - 5.4, 6.8, 10.8); g.fillStyle = rgba(C.gold, 1); g.fillRect(x - 2.4, y - 4.4, 4.8, 8.8); g.fillStyle = '#fff'; g.fillRect(x - 2.4, y - 2, 4.8, 1.4); }
    if (p.gear === 'coil') { g.strokeStyle = rgba(C.control, 0.9); g.lineWidth = 2; for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(0, -14 - i * 3.4 + Math.sin(t * 5 + i) * 0.8, 8 - i * 1.6, 2.6, 0, 0, TAU); g.stroke(); } }
    // 護盾：頭 0.5 秒金邊 = 完美格擋的時機
    if (p.shieldT > 0) {
      const perfect = p.gear === 'cap' || S.t - p.shieldAt <= 0.5, col = perfect ? C.gold : C.shield, k = p.shieldT / (p.shieldDur || 0.9);
      g.globalCompositeOperation = 'lighter'; const sg = g.createRadialGradient(0, -2, 6, 0, -2, 24); sg.addColorStop(0, rgba(col, 0.05)); sg.addColorStop(0.8, rgba(col, 0.35)); sg.addColorStop(1, rgba(col, 0)); g.fillStyle = sg; g.beginPath(); g.arc(0, -2, 24, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over';
      g.strokeStyle = rgba(col, 0.95); g.lineWidth = perfect ? 3.4 : 2; g.beginPath(); for (let i = 0; i <= 6; i++) { const a = i / 6 * TAU + t * 1.5; i ? g.lineTo(Math.cos(a) * 22, Math.sin(a) * 22 - 2) : g.moveTo(Math.cos(a) * 22, Math.sin(a) * 22 - 2); } g.stroke();
      g.strokeStyle = rgba(C.white, 0.8); g.lineWidth = 1.2; g.beginPath(); g.arc(0, -2, 22, -Math.PI / 2, -Math.PI / 2 + TAU * k); g.stroke();
    }
    g.restore();
  }

  function drawEnemy(e, S) {
    const t = R.t, fl = e.flash > 0;
    g.save(); g.translate(e.x, e.y);
    if (e.kind === 'crawler') {
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(0, 4, 10, 4, 0, 0, TAU); g.fill();
      const a = Math.atan2(S.p.y - e.y, S.p.x - e.x); g.rotate(a);
      g.strokeStyle = '#05070b'; g.lineWidth = 1.6; for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) { const w = e.stun > 0 ? 0 : Math.sin(t * 22 + i * 2 + e.wob) * 2; g.beginPath(); g.moveTo(i * 5, s * 4); g.lineTo(i * 5 + w, s * 10); g.stroke(); }
      g.fillStyle = '#05070b'; g.beginPath(); g.roundRect(-9, -6.5, 18, 13, 3); g.fill();
      g.fillStyle = fl ? '#fff' : e.stun > 0 ? '#6a5a9a' : '#3a2a30'; g.beginPath(); g.roundRect(-7.6, -5.2, 15.2, 10.4, 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(-6, -4.4, 12, 2);
      g.fillStyle = e.stun > 0 ? rgba(C.control, 1) : '#ff5040'; g.beginPath(); g.arc(5.4, 0, 2.2, 0, TAU); g.fill();
    } else if (e.kind === 'sentry') {
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.ellipse(0, 9, 19, 7, 0, 0, TAU); g.fill();
      g.strokeStyle = '#05070b'; g.lineWidth = 5; g.lineCap = 'round'; for (const a of [0.6, 2.54, 4.71]) { g.beginPath(); g.moveTo(0, 2); g.lineTo(Math.cos(a) * 17, Math.sin(a) * 8 + 8); g.stroke(); } g.strokeStyle = '#4a5878'; g.lineWidth = 2.6; for (const a of [0.6, 2.54, 4.71]) { g.beginPath(); g.moveTo(0, 2); g.lineTo(Math.cos(a) * 17, Math.sin(a) * 8 + 8); g.stroke(); } g.lineCap = 'butt';
      const cg = g.createLinearGradient(-11, 0, 11, 0); cg.addColorStop(0, '#141a28'); cg.addColorStop(0.4, fl ? '#fff' : rgba(mix([84, 100, 136], [255, 230, 170], e.cur), 1)); cg.addColorStop(1, '#0a0d14');
      g.fillStyle = '#05070b'; g.beginPath(); g.roundRect(-12.5, -24, 25, 30, 5); g.fill(); g.fillStyle = cg; g.beginPath(); g.roundRect(-11, -22.5, 22, 27, 4); g.fill();
      g.fillStyle = rgba(C.cur, 0.9); g.fillRect(-11, -8, 22, 3);
      g.fillStyle = '#05070b'; g.fillRect(-7, 3 - 22 * 1, 14, 22); g.fillStyle = rgba(mix(C.cur, C.white, e.cur * 0.6), 1); g.fillRect(-6, 2 - 20 * e.cur, 12, 20 * e.cur);   // 充能條
      if (e.cur > 0.05) glow(0, -12, 30 + e.cur * 26, C.cur, 0.5 * e.cur);
    } else {   // 彈簧衛士：身體高度直接跟著波形伸縮
      const v = e.plant.v, h = 26 + (v - 1) * 46, st = e.stun > 0;
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.ellipse(0, 12, 26, 9, 0, 0, TAU); g.fill();
      g.fillStyle = '#05070b'; g.beginPath(); g.roundRect(-21, 2, 42, 14, 4); g.fill(); g.fillStyle = '#3a4662'; g.beginPath(); g.roundRect(-19.5, 3.5, 39, 11, 3); g.fill();
      for (let i = 0; i < 5; i++) { const y = 2 - (i + 0.5) / 5 * h; g.strokeStyle = '#05070b'; g.lineWidth = 6; g.beginPath(); g.ellipse(0, y, 15, 4, 0, 0, TAU); g.stroke(); g.strokeStyle = fl ? '#fff' : st ? rgba(C.control, 1) : rgba(mix([200, 130, 70], C.danger, clamp((v - 1.2) / 0.3, 0, 1)), 1); g.lineWidth = 3.4; g.stroke(); }
      g.fillStyle = '#05070b'; g.beginPath(); g.roundRect(-17, -h - 16, 34, 18, 5); g.fill(); g.fillStyle = st ? '#4a3a7a' : '#55678c'; g.beginPath(); g.roundRect(-15.5, -h - 14.5, 31, 15, 4); g.fill();
      g.fillStyle = '#020408'; g.fillRect(-11, -h - 11, 22, 7); g.fillStyle = rgba(st ? C.control : v > OV - 0.08 ? C.danger : C.volt, 1); g.fillRect(-9, -h - 9, 7, 3); g.fillRect(2, -h - 9, 7, 3);
      if (e.plant.ctrl > 0) { g.strokeStyle = rgba(C.control, 0.9); g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, -h / 2, 24, h / 2 + 12, 0, 0, TAU); g.stroke(); }
      if (e.state === 'wind') { const k = e.t / 1.0; g.strokeStyle = rgba(C.control, 0.9); g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 30 + k * 90, 0, TAU); g.stroke(); g.strokeStyle = rgba(C.control, 0.4); g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 30, 0, TAU); g.stroke(); }
    }
    if (e.kind !== 'crawler' && e.hp < e.maxHp) { const w = e.kind === 'spring' ? 44 : 28, y = e.kind === 'spring' ? 22 : 18; g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(-w / 2 - 1, y - 1, w + 2, 5); g.fillStyle = '#ff6a4a'; g.fillRect(-w / 2, y, w * Math.max(0, e.hp / e.maxHp), 3); }
    g.restore();
  }

  function drawScope(S, top) {
    const f = focus(S); if (!f) return;
    const x0 = 8, w = W - 16, y0 = top, h = 66, nowX = x0 + w * 0.7, pps = (w * 0.7) / 4.2, t = S.t;
    const yRed = y0 + h * 0.2, yBot = y0 + h - 6, yv = v => clamp(yBot - (v - 0.45) / (OV - 0.45) * (yBot - yRed), y0 + 3, y0 + h - 3), yc = c => yBot - c * (yBot - yRed);
    const over = f.v > OV && !f.dead;
    g.fillStyle = 'rgba(4,8,12,0.88)'; g.beginPath(); g.roundRect(x0, y0, w, h, 7); g.fill();
    g.save(); g.beginPath(); g.roundRect(x0, y0, w, h, 7); g.clip();
    g.fillStyle = 'rgba(40,90,90,0.10)'; g.fillRect(x0, y0, w, h);
    g.strokeStyle = 'rgba(120,220,200,0.10)'; g.lineWidth = 0.6; g.beginPath(); const gs = (t * pps) % 28; for (let x = nowX - gs; x > x0; x -= 28) { g.moveTo(x, y0); g.lineTo(x, y0 + h); } for (let y = y0 + 11; y < y0 + h; y += 11) { g.moveTo(x0, y); g.lineTo(x0 + w, y); } g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(nowX, y0, x0 + w - nowX, h);   // 右邊是「接下來」
    g.fillStyle = rgba(C.danger, over ? 0.3 + 0.15 * Math.sin(R.t * 30) : 0.1); g.fillRect(x0, y0, w, yRed - y0);
    g.strokeStyle = rgba(C.danger, 0.95); g.lineWidth = 1.6; g.setLineDash([7, 4]); g.beginPath(); g.moveTo(x0, yRed); g.lineTo(x0 + w, yRed); g.stroke(); g.setLineDash([]);
    g.strokeStyle = 'rgba(160,255,230,0.22)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x0, yv(1)); g.lineTo(nowX, yv(1)); g.stroke();
    // 接下來：目標電壓的虛線（階躍會從右邊滑過來）、過流斜坡的延長線
    const xs = f.step !== null ? Math.min(x0 + w, nowX + f.step * pps) : null;
    g.strokeStyle = rgba(C.volt, 0.55); g.lineWidth = 1.3; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(nowX, yv(f.r));
    if (xs !== null) { g.lineTo(xs, yv(f.r)); g.lineTo(xs, yv(1.42)); g.lineTo(x0 + w, yv(1.42)); } else g.lineTo(x0 + w, yv(f.r)); g.stroke(); g.setLineDash([]);
    if (xs !== null && xs < x0 + w) { g.fillStyle = rgba(C.control, 0.9); g.beginPath(); g.moveTo(xs, y0 + h); g.lineTo(xs - 5, y0 + h - 8); g.lineTo(xs + 5, y0 + h - 8); g.fill(); g.fillStyle = rgba(C.control, 0.25); g.fillRect(xs - 1, y0, 2, h); }
    if (f.trip !== null) { const xt = nowX + f.trip * pps; g.strokeStyle = rgba(C.cur, 0.6); g.lineWidth = 1.3; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(nowX, yc(f.cur)); g.lineTo(xt, yRed); g.stroke(); g.setLineDash([]); if (xt < x0 + w) { g.fillStyle = rgba(C.shield, 0.95); g.beginPath(); g.moveTo(xt, yRed + 1); g.lineTo(xt - 5, yRed - 8); g.lineTo(xt + 5, yRed - 8); g.fill(); } }
    if (f.rel !== null) { const xr = Math.min(x0 + w, nowX + f.rel * pps); g.fillStyle = 'rgba(255,150,60,0.28)'; g.fillRect(nowX, y0 + h - 5, xr - nowX, 5); if (xr < x0 + w) { g.fillStyle = rgba(C.control, 0.9); g.beginPath(); g.moveTo(xr, y0 + h); g.lineTo(xr - 5, y0 + h - 8); g.lineTo(xr + 5, y0 + h - 8); g.fill(); } }
    // 走過的波形
    const H = R.hist; let i0 = Math.max(0, H.length - 1); while (i0 > 0 && t - H[i0].t < 4.4) i0--;
    const path = (get, col, wd) => { g.strokeStyle = col; g.lineWidth = wd; g.lineJoin = 'round'; g.beginPath(); let pen = false; for (let i = i0; i < H.length; i++) { const s = H[i]; if (!s.on) { pen = false; continue; } const x = nowX - (t - s.t) * pps, y = get(s); pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true; } g.stroke(); };
    if (H.some(s => s.cur > 0.01)) { path(s => yc(s.cur), rgba(C.cur, 0.3), 5); path(s => yc(s.cur), rgba(C.cur, 1), 1.8); }
    path(s => yv(s.v), rgba(over ? C.danger : C.volt, 0.28), 6); path(s => yv(s.v), rgba(over ? [255, 190, 180] : C.volt, 1), 2);
    // 控制生效的那幾段疊上紫色
    g.strokeStyle = rgba(C.control, 1); g.lineWidth = 3; g.beginPath(); let pen = false; for (let i = i0; i < H.length; i++) { const s = H[i]; if (!s.ctrl || !s.on) { pen = false; continue; } const x = nowX - (t - s.t) * pps, y = yv(s.v); pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true; } g.stroke();
    // 現在
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(nowX, y0); g.lineTo(nowX, y0 + h); g.stroke();
    glow(nowX, yv(f.v), 9, over ? C.danger : f.ctrl > 0 ? C.control : C.volt, 0.9); g.fillStyle = '#fff'; g.beginPath(); g.arc(nowX, yv(f.v), 2.4, 0, TAU); g.fill();
    if (f.cur > 0.01) { glow(nowX, yc(f.cur), 8, C.cur, 0.9); g.fillStyle = '#fff'; g.beginPath(); g.arc(nowX, yc(f.cur), 2, 0, TAU); g.fill(); }
    g.restore();
    g.strokeStyle = over ? rgba(C.danger, 0.9) : 'rgba(120,200,190,0.4)'; g.lineWidth = over ? 2.4 : 1.2; g.beginPath(); g.roundRect(x0, y0, w, h, 7); g.stroke();
    g.font = '800 8.5px ' + FONT; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = rgba(C.danger, 0.95); g.fillText('紅線', x0 + 5, yRed - 6);
    g.textAlign = 'right'; g.fillStyle = rgba(C.cur, 0.9); g.fillText('● 電流', x0 + w - 5, y0 + h - 8); g.fillStyle = rgba(C.volt, 0.9); g.fillText('● 電壓', x0 + w - 42, y0 + h - 8); g.textAlign = 'left';
  }

  R.draw = (S, ui) => {
    const p = S.p, B = S.boss, t = R.t, k = R.dpr * R.scale, vh = R.vh;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#020305'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(k, 0, 0, k, R.ox * k, 0);
    g.save(); g.beginPath(); g.rect(0, 0, W, vh); g.clip();
    const sx = R.shake ? (Math.random() - 0.5) * R.shake : 0, sy = R.shake ? (Math.random() - 0.5) * R.shake : 0;
    g.save(); g.translate(sx, sy - R.camY);
    // 背景
    const y0 = Math.max(0, R.camY - 10), y1 = Math.min(WORLD_H, R.camY + vh + 10), bs = R.bgScale;
    if (y1 > y0) g.drawImage(R.bg, 0, y0 * bs, W * bs, (y1 - y0) * bs, 0, y0, W, y1 - y0);
    // 門
    R.g1 = lerp(R.g1 ?? 0, S.gates.g1 ? 1 : 0, 0.08); R.g2 = lerp(R.g2 ?? 0, S.gates.g2 ? 1 : 0, 0.08); R.gd = lerp(R.gd ?? 1, S.gates.door ? 0 : 1, 0.12);
    drawGate(143, 217, ROOMS.r1.y0 + 1, R.g1); drawGate(143, 217, ROOMS.r2.y0 + 1, R.g2); drawGate(143, 217, ROOMS.boss.y1 + 13, R.gd);
    // 掉落物
    for (const q of S.pickups) { const col = q.kind === 'control' ? C.control : C.cur, by = Math.sin(t * 3) * 3; g.globalCompositeOperation = 'lighter'; const lg = g.createLinearGradient(0, q.y - 120, 0, q.y); lg.addColorStop(0, rgba(col, 0)); lg.addColorStop(1, rgba(col, 0.45)); g.fillStyle = lg; g.fillRect(q.x - 11, q.y - 120, 22, 120); glow(q.x, q.y, 50, col, 0.5); g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.ellipse(q.x, q.y + 6, 12, 4, 0, 0, TAU); g.fill(); g.fillStyle = '#05070b'; g.beginPath(); g.arc(q.x, q.y - 12 + by, 12.5, 0, TAU); g.fill(); g.fillStyle = rgba(col, 1); g.beginPath(); g.arc(q.x, q.y - 12 + by, 11, 0, TAU); g.fill(); label(q.kind === 'control' ? '◎' : '▮', q.x, q.y - 12 + by, 14, '#0a0f1e'); }
    const fight = B && (S.stage === 'boss' || S.stage === 'boss2');
    if (B && fight) {
      drawZones(B, S);
      // 重錘預兆
      for (const h of S.haz) { const kk = clamp(h.t / h.at, 0, 1); if (h.done) continue; g.fillStyle = rgba(C.danger, 0.16); g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.fill(); g.fillStyle = rgba(C.danger, 0.4); g.beginPath(); g.arc(h.x, h.y, h.r * kk, 0, TAU); g.fill(); g.strokeStyle = rgba(C.danger, 0.95); g.lineWidth = 2.4; g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.stroke(); }
      // 光束
      if (B.beam) { const bm = B.beam, warm = bm.warm > 0, c = Math.cos(bm.ang), s = Math.sin(bm.ang), L = 420; g.save(); g.beginPath(); g.rect(WALL, ROOMS.boss.y0, W - WALL * 2, ROOMS.boss.y1 - ROOMS.boss.y0); g.clip(); g.lineCap = 'butt';
        if (warm) { g.strokeStyle = rgba([255, 120, 200], 0.3 + 0.3 * Math.sin(t * 16)); g.lineWidth = 2; g.setLineDash([8, 8]); g.beginPath(); g.moveTo(B.x - c * L, B.y - s * L); g.lineTo(B.x + c * L, B.y + s * L); g.stroke(); g.setLineDash([]); }
        else { for (const [wd, col] of [[30, rgba([255, 60, 160], 0.2)], [18, rgba([255, 90, 180], 0.55)], [7, 'rgba(255,255,255,0.95)']]) { g.strokeStyle = col; g.lineWidth = wd + (wd > 10 ? Math.sin(t * 40) * 2 : 0); g.beginPath(); g.moveTo(B.x - c * L, B.y - s * L); g.lineTo(B.x + c * L, B.y + s * L); g.stroke(); }
          if (!B.zones) { const a2 = bm.ang + bm.dir * 0.35, c2 = Math.cos(a2), s2 = Math.sin(a2); g.strokeStyle = rgba([255, 120, 200], 0.28); g.lineWidth = 1.5; g.setLineDash([5, 9]); g.beginPath(); g.moveTo(B.x - c2 * L, B.y - s2 * L); g.lineTo(B.x + c2 * L, B.y + s2 * L); g.stroke(); g.setLineDash([]); } }
        g.restore(); }
      // 過衝預兆：紫圈往首領收，收到底的那一刻放控制
      for (const a of B.acts) if (a.type === 'surge' && !a.stepped) {
        const left = a.pre + a.wind - a.t, kk = clamp(left / (a.pre + a.wind), 0, 1);
        g.strokeStyle = rgba(C.control, 0.45); g.lineWidth = 2; g.beginPath(); g.ellipse(B.x, B.y, 76, 76 * 0.8, 0, 0, TAU); g.stroke();
        g.strokeStyle = rgba(C.control, a.winded ? 0.95 : 0.5); g.lineWidth = a.winded ? 4.5 : 2.5; g.beginPath(); g.ellipse(B.x, B.y, 76 + kk * 130, (76 + kk * 130) * 0.8, 0, 0, TAU); g.stroke();
      }
      if (B.zones && B.zones.state === 'on' && B.zones.left < 0.9) { const kk = B.zones.left / 0.9; g.strokeStyle = rgba(C.control, 0.95); g.lineWidth = 4.5; g.beginPath(); g.ellipse(B.x, B.y, 76 + kk * 90, (76 + kk * 90) * 0.8, 0, 0, TAU); g.stroke(); g.strokeStyle = rgba(C.control, 0.45); g.lineWidth = 2; g.beginPath(); g.ellipse(B.x, B.y, 76, 61, 0, 0, TAU); g.stroke(); }
      // 過流預兆：瞄準線越來越粗，藍圈往玩家收，收到底的前一刻開保護
      for (const a of B.acts) if (a.type === 'oc' && !a.fired) {
        const kk = a.t / a.dur, left = a.dur - a.t;
        g.strokeStyle = rgba(C.cur, 0.15 + kk * 0.5); g.lineWidth = 1 + kk * 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(B.x, B.y - 100); g.lineTo(p.x, p.y); g.stroke(); g.lineCap = 'butt';
        if (left < 1.5) { const rr = 16 + left / 1.5 * 70; g.strokeStyle = rgba(C.shield, 0.4); g.lineWidth = 1.6; g.beginPath(); g.arc(p.x, p.y, 16, 0, TAU); g.stroke(); g.strokeStyle = rgba(left < 0.5 ? C.gold : C.shield, 0.95); g.lineWidth = left < 0.5 ? 4.5 : 3; g.beginPath(); g.arc(p.x, p.y, rr, 0, TAU); g.stroke(); }
      }
    }
    for (const e of S.enemies) if (e.kind === 'sentry') {   // 哨兵射程：站在圈外就打不到
      g.strokeStyle = rgba(C.cur, e.state === 'ramp' ? 0.35 + e.cur * 0.4 : 0.16); g.lineWidth = 1.5; g.setLineDash([6, 8]); g.beginPath(); g.arc(e.x, e.y, SENTRY_RANGE, 0, TAU); g.stroke(); g.setLineDash([]);
      if (e.state === 'ramp') { g.fillStyle = rgba(C.cur, 0.05 + e.cur * 0.06); g.beginPath(); g.arc(e.x, e.y, SENTRY_RANGE, 0, TAU); g.fill(); }
    }
    for (const e of S.enemies) if (e.kind === 'sentry' && e.state === 'ramp' && Math.hypot(e.x - p.x, e.y - p.y) <= SENTRY_RANGE) {
      g.strokeStyle = rgba(C.cur, 0.15 + e.cur * 0.5); g.lineWidth = 1 + e.cur * 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(e.x, e.y - 14); g.lineTo(p.x, p.y); g.stroke(); g.lineCap = 'butt';
      if (e.t < 1.5) { const rr = 16 + e.t / 1.5 * 70; g.strokeStyle = rgba(e.t < 0.5 ? C.gold : C.shield, 0.95); g.lineWidth = e.t < 0.5 ? 4.5 : 3; g.beginPath(); g.arc(p.x, p.y, rr, 0, TAU); g.stroke(); g.strokeStyle = rgba(C.shield, 0.4); g.lineWidth = 1.6; g.beginPath(); g.arc(p.x, p.y, 16, 0, TAU); g.stroke(); }
    }
    // 角色（依 y 排序，首領當成站在自己的 y）
    const ents = S.enemies.map(e => ({y: e.y, f: () => drawEnemy(e, S)}));
    ents.push({y: p.y, f: () => drawPlayer(S)});
    if (B && R.camY < ROOMS.boss.y1) ents.push({y: B.y + 20, f: () => drawBoss(g, B, S, R)});
    ents.sort((a, b) => a.y - b.y); for (const e of ents) e.f();
    // 垮掉後的掉寶光柱
    if (B && (S.stage === 'loot' || (S.stage === 'collapse' && S.stageT > 4.1))) {
      const a = S.stage === 'loot' ? 1 : ease((S.stageT - 4.1) / 0.9); g.globalCompositeOperation = 'lighter';
      const lg = g.createLinearGradient(0, B.y - 320, 0, B.y + 20); lg.addColorStop(0, rgba(C.gold, 0)); lg.addColorStop(1, rgba(C.gold, 0.5 * a)); g.fillStyle = lg; g.beginPath(); g.moveTo(B.x - 60, B.y - 320); g.lineTo(B.x + 60, B.y - 320); g.lineTo(B.x + 26, B.y + 20); g.lineTo(B.x - 26, B.y + 20); g.fill();
      glow(B.x, B.y, 150, C.gold, 0.45 * a); g.globalCompositeOperation = 'source-over';
      GEAR.forEach((G, i) => { const ax = B.x + (i - 1) * 62, ay = B.y - 70 - a * 26 + Math.sin(t * 2.4 + i) * 5, col = C[G.hue]; glow(ax, ay, 36, col, 0.7 * a); g.globalAlpha = a; g.fillStyle = '#05070b'; g.beginPath(); g.arc(ax, ay, 17, 0, TAU); g.fill(); g.fillStyle = rgba(col, 1); g.beginPath(); g.arc(ax, ay, 15, 0, TAU); g.fill(); label(G.glyph, ax, ay + 1, 18, '#0a0f1e'); g.globalAlpha = 1; });
    }
    // 閃電、環、粒子
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const b of R.bolts) { const a = b.life / b.max; g.strokeStyle = rgba(b.col, a * 0.35); g.lineWidth = b.width * 2.6; g.beginPath(); b.pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke(); g.strokeStyle = rgba(mix(b.col, C.white, 0.6), a); g.lineWidth = b.width * 0.8; g.stroke(); }
    for (const r of R.rings) { const kk = 1 - r.life / r.max, rr = lerp(r.r0, r.r1, 1 - (1 - kk) * (1 - kk)); g.strokeStyle = rgba(r.col, (1 - kk) * 0.9); g.lineWidth = r.width * (1 - kk * 0.6); g.beginPath(); g.arc(r.x, r.y, Math.max(1, rr), 0, TAU); g.stroke(); }
    for (const q of R.parts) { const a = clamp(q.life / q.max * 1.6, 0, 1); g.fillStyle = rgba(q.col, a); g.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size); }
    g.globalCompositeOperation = 'source-over'; g.lineCap = 'butt';
    for (const x of R.texts) { const kk = 1 - x.life / x.max; label(x.s, x.x, x.y - kk * 26, x.size * (kk < 0.12 ? 0.6 + kk / 0.12 * 0.6 : 1.2 - Math.min(0.2, (kk - 0.12) * 2)), x.col, 'center', 900, clamp(x.life / x.max * 3, 0, 1)); }
    g.restore();

    // ---- 畫面層 ----
    // 暗角與受傷紅邊
    const vg = g.createRadialGradient(W / 2, vh / 2, vh * 0.3, W / 2, vh / 2, vh * 0.72); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.62)'); g.fillStyle = vg; g.fillRect(0, 0, W, vh);
    const low = p.hp / p.maxHp < 0.3 && S.stage !== 'dead' ? 0.25 + 0.15 * Math.sin(t * 6) : 0, hv = Math.max(R.hurtVig * 0.6, low);
    if (hv > 0.01) { const hg = g.createRadialGradient(W / 2, vh / 2, vh * 0.25, W / 2, vh / 2, vh * 0.7); hg.addColorStop(0, rgba(C.danger, 0)); hg.addColorStop(1, rgba(C.danger, hv)); g.fillStyle = hg; g.fillRect(0, 0, W, vh); }
    if (p.heavy && p.gear !== 'boots') { g.fillStyle = 'rgba(40,16,0,0.22)'; g.fillRect(0, 0, W, vh); }
    if (R.flash > 0.01) { g.fillStyle = rgba(R.flashCol, R.flash * 0.6); g.fillRect(0, 0, W, vh); }
    // 上方：首領名、血條、波形
    const top = ui.safeTop / R.scale + 6, f = focus(S);
    if (f) {
      if (f.boss) {
        const bw = W - 60, hp = B.hp / B.maxHp, th = B.enh ? [0.5] : [0.7, 0.35];
        label(f.name, 10, top + 7, 13, B.enh ? [220, 190, 255] : '#e8f2ff', 'left');
        g.fillStyle = 'rgba(0,0,0,0.75)'; g.beginPath(); g.roundRect(9, top + 17, bw + 2, 12, 4); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(10, top + 18, bw * clamp(R.lagHp, 0, 1), 10);
        const hg = g.createLinearGradient(0, top + 18, 0, top + 28); hg.addColorStop(0, B.enh ? '#e0a0ff' : '#ff9a6a'); hg.addColorStop(1, B.enh ? '#7a2ac0' : '#c2281e'); g.fillStyle = hg; g.fillRect(10, top + 18, bw * hp, 10);
        g.fillStyle = 'rgba(0,0,0,0.7)'; for (const x of th) g.fillRect(10 + bw * x - 1, top + 17, 2, 12);
        if (B.stun > 0 && (S.stage === 'boss' || S.stage === 'boss2')) label('穩住中・傷害加深', B.enh ? 122 : 80, top + 7, 11, C.control, 'left');
      } else label(f.name, 10, top + 22, 13, '#e8f2ff', 'left');
      drawScope(S, top + 34);
    }
    // 下方：血量與能量（角色腳下也有一份）
    const vy = vh - ui.safeBottom / R.scale - 20, vw = 128 * p.maxHp / 100;
    g.fillStyle = 'rgba(0,0,0,0.7)'; g.beginPath(); g.roundRect(26, vy - 18, vw + 4, 11, 4); g.fill(); g.beginPath(); g.roundRect(26, vy - 5, 132, 8, 3); g.fill();
    const hf = p.hp / p.maxHp; g.fillStyle = hf > 0.5 ? '#5fe07a' : hf > 0.25 ? '#ffc846' : '#ff5046'; g.fillRect(28, vy - 16, vw * hf, 7);
    g.fillStyle = '#ffe26e'; g.fillRect(28, vy - 3, 128 * p.en / 100, 4);
    g.fillStyle = 'rgba(0,0,0,0.6)'; for (const c of [25, 30, 35]) g.fillRect(28 + 128 * c / 100, vy - 4, 1, 6);
    label('♥', 18, vy - 12, 11, '#ff7a70'); label('⚡', 18, vy - 1, 10, '#ffe26e');
    // 橫幅
    for (const [b, yy] of [[R.banner, vh * 0.36], [R.got, vh * 0.62]]) if (b) {
      const kk = 1 - b.life / b.max, a = clamp(Math.min(kk * 8, b.life * 2.5), 0, 1), sc = R.reduced ? 1 : 1 + (1 - ease(kk * 6)) * 0.5;
      g.fillStyle = 'rgba(0,0,0,' + 0.55 * a + ')'; g.fillRect(0, yy - 30, W, b.sub ? 62 : 46);
      g.fillStyle = rgba(b.col, 0.8 * a); g.fillRect(0, yy - 30, W, 1.5); g.fillRect(0, yy + (b.sub ? 30.5 : 14.5), W, 1.5);
      label(b.title, W / 2, yy - 6, 27 * sc, b.col, 'center', 900, a); if (b.sub) label(b.sub, W / 2, yy + 18, 13, '#fff', 'center', 700, a);
    }
    g.restore();
    // 搖桿（畫在螢幕座標）
    if (ui.joy.active) { g.setTransform(R.dpr, 0, 0, R.dpr, 0, 0); const j = ui.joy; g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 2; g.fillStyle = 'rgba(255,255,255,0.05)'; g.beginPath(); g.arc(j.ox, j.oy, 46, 0, TAU); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.arc(j.ox + j.x * 44, j.oy + j.y * 44, 20, 0, TAU); g.fill(); }
  };

  R.resize();
  return R;
}
