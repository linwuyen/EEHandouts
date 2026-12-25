/* 畫面：城市、光束、機器、粒子。這裡全是誇飾，但光束的形狀就是引擎算出來的輸出電壓，
 * 粗細就是電感電流，右邊的預告線是「手不動的話，輸入會把輸出推到哪裡」。 */
import {CYCLES_PER_SEC, TARGET_V, GREEN_V, FLASHOVER_V, SURGES, vinAt, DISTRICTS} from './level.js';
import {TRACE} from './round.js';

const TAU = Math.PI * 2, MASK = TRACE - 1;
const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, x) => a + (b - a) * x;
const ease = x => 1 - Math.pow(1 - lim(x, 0, 1), 3);
const C = {mint: '#5dfbd0', white: '#ffffff', amber: '#ffb238', pink: '#ff3d7a', gold: '#ffe38a', blue: '#7ad7ff', violet: '#b48cff'};
const rgb = (a, b, x) => { const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16); return 'rgb(' + [16, 8, 0].map(s => Math.round(mix(p >> s & 255, q >> s & 255, x))).join(',') + ')'; };
function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function createRenderer(canvas, reducedMotion) {
  const ctx = canvas.getContext('2d', {alpha: false});
  let W = 0, H = 0, dpr = 1, quality = 1, g = null, cityDark = null, cityLit = null, buildings = [];
  const glow = {};
  for (const [name, color] of Object.entries(C)) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, color); grad.addColorStop(0.25, color + 'aa'); grad.addColorStop(1, color + '00');
    x.fillStyle = grad; x.fillRect(0, 0, 64, 64); glow[name] = c;
  }
  const P = [];                         // 粒子
  const rings = [], bolts = [], pops = [], sweeps = [];
  let kick = 0;
  const lit = new Float32Array(DISTRICTS).fill(-1);   // -1 = 暗；0–1 = 正在亮起來；1 = 亮著
  let shakeAmp = 0, flashA = 0, flashColor = '#fff', lastFlash = -9, flare = 0, pop = 0, popGrade = 2, time = 0, scorch = 0;
  const stars = Array.from({length: 46}, (_, i) => { const r = rng(i * 77 + 5); return [r(), r(), r()]; });

  function geometry() {
    const cityBase = H * 0.37, beamTop = H * 0.405, beamBot = H * 0.705;
    return {cityBase, cityH: cityBase * 0.74, beamTop, beamBot, yc: (beamTop + beamBot) / 2, pxV: (beamBot - beamTop) / 2 / 9.4,
      headX: W * 0.36, pps: W * 0.34, deckTop: beamBot + H * 0.012, dw: W / DISTRICTS};
  }
  const vy = v => g.yc - lim(v - TARGET_V, -9.4, 9.4) * g.pxV;

  function buildCity() {
    const r = rng(20261223), s = W / 390;
    buildings = [];
    for (let d = 0; d < DISTRICTS; d++) {
      let x = d * g.dw + 2 * s;
      const end = (d + 1) * g.dw - 2 * s, lift = 0.5 + 0.5 * Math.sin((d + 0.5) / DISTRICTS * Math.PI);
      while (x < end - 6 * s) {
        const w = Math.min(end - x, (11 + r() * 15) * s), h = g.cityH * (0.26 + r() * 0.5 + lift * 0.24);
        buildings.push({d, x, w, h, tint: [C.gold, C.amber, C.pink, C.blue, C.gold][Math.floor(r() * 5)], seed: Math.floor(r() * 1e6), spire: r() < 0.3});
        x += w + (1 + r() * 2) * s;
      }
    }
    const make = () => { const c = document.createElement('canvas'); c.width = Math.ceil(W * dpr); c.height = Math.ceil(g.cityBase * dpr); const x = c.getContext('2d'); x.scale(dpr, dpr); return [c, x]; };
    let x; [cityDark, x] = make();
    for (const b of buildings) {
      const top = g.cityBase - b.h, grad = x.createLinearGradient(0, top, 0, g.cityBase);
      grad.addColorStop(0, '#1a1245'); grad.addColorStop(1, '#0c0828'); x.fillStyle = grad; x.fillRect(b.x, top, b.w, b.h);
      if (b.spire) x.fillRect(b.x + b.w / 2 - 1, top - 12 * s, 2, 12 * s);
      x.fillStyle = 'rgba(180,160,255,0.07)';
      const rr = rng(b.seed), cw = 3.2 * s, ch = 4.2 * s;
      for (let wy = top + 5 * s; wy < g.cityBase - 6 * s; wy += ch + 3 * s) for (let wx = b.x + 2.5 * s; wx < b.x + b.w - cw; wx += cw + 2.4 * s) { rr(); x.fillRect(wx, wy, cw, ch); }
    }
    [cityLit, x] = make();
    for (const b of buildings) {
      const top = g.cityBase - b.h, grad = x.createLinearGradient(0, top, 0, g.cityBase);
      grad.addColorStop(0, '#3a2a7a'); grad.addColorStop(1, '#241650'); x.fillStyle = grad; x.fillRect(b.x, top, b.w, b.h);
      const rr = rng(b.seed), cw = 3.2 * s, ch = 4.2 * s;
      for (let wy = top + 5 * s; wy < g.cityBase - 6 * s; wy += ch + 3 * s) for (let wx = b.x + 2.5 * s; wx < b.x + b.w - cw; wx += cw + 2.4 * s) {
        const v = rr(); if (v < 0.14) continue;
        x.globalAlpha = 0.55 + v * 0.45; x.fillStyle = v > 0.9 ? '#ffffff' : b.tint; x.fillRect(wx, wy, cw, ch);
      }
      x.globalAlpha = 1; x.fillStyle = b.tint; x.fillRect(b.x, top, b.w, 2 * s);
      if (b.spire) { x.fillStyle = C.pink; x.fillRect(b.x + b.w / 2 - 1, top - 12 * s, 2, 12 * s); x.beginPath(); x.arc(b.x + b.w / 2, top - 12 * s, 2.2 * s, 0, TAU); x.fill(); }
    }
    x.fillStyle = C.gold; x.fillRect(0, g.cityBase - 2 * s, W, 2 * s);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(window.devicePixelRatio || 1, quality > 0.7 ? 2 : quality > 0.4 ? 1.5 : 1);
    if (!w || !h || (w === W && h === H && d === dpr)) return;
    W = w; H = h; dpr = d; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    g = geometry(); buildCity();
  }

  /* ---- 粒子與特效 ---- */
  const budget = () => Math.round((reducedMotion ? 120 : 620) * quality);
  function spawn(p) { if (P.length < budget()) P.push(p); }
  function sparks(x, y, n, o = {}) {
    n = Math.ceil(n * quality * (reducedMotion ? 0.35 : 1));
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? 0) + (Math.random() - 0.5) * (o.spread ?? TAU), v = (o.speed ?? 260) * (0.35 + Math.random());
      spawn({kind: 0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: (o.life ?? 0.6) * (0.5 + Math.random()), size: (o.size ?? 2) * (0.6 + Math.random()), color: o.colors ? o.colors[i % o.colors.length] : (o.color || C.gold), grav: o.grav ?? 520});
    }
  }
  function motes(x, y, n, name, o = {}) {
    n = Math.ceil(n * quality * (reducedMotion ? 0.35 : 1));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = (o.speed ?? 60) * Math.random();
      spawn({kind: 1, x: x + (Math.random() - 0.5) * (o.rx ?? 0), y: y + (Math.random() - 0.5) * (o.ry ?? 0), vx: Math.cos(a) * v + (o.vx ?? 0), vy: Math.sin(a) * v + (o.vy ?? 0), life: 0, max: (o.life ?? 0.8) * (0.5 + Math.random()), size: (o.size ?? 10) * (0.5 + Math.random()), sprite: name, grav: o.grav ?? 0});
    }
  }
  const ring = (x, y, color, size, dur = 0.5, width = 5) => rings.push({x, y, color, size, dur, width, t: 0});
  function shake(a) { if (!reducedMotion) shakeAmp = Math.max(shakeAmp, a); }
  function flash(a, color = '#fff') { if (reducedMotion || time - lastFlash < 0.45) return; lastFlash = time; flashA = Math.min(0.32, a); flashColor = color; }
  const head = round => ({x: g.headX, y: vy(round.vOut)});
  const districtX = d => (d + 0.5) * g.dw;

  const fx = {
    sparks, motes, ring, shake, flash,
    catch(round, grade, combo) {
      const h = head(round); pop = 1; popGrade = grade;
      if (grade === 2) {
        ring(h.x, h.y, C.mint, 60 + Math.min(combo, 12) * 8, 0.4, 5); sparks(h.x, h.y, 16 + Math.min(combo, 12) * 4, {colors: [C.mint, C.white, C.gold], speed: 300 + combo * 14, life: 0.5});
        shake(3 + Math.min(combo, 10) * 0.6);
      } else if (grade === 1) ring(h.x, h.y, C.amber, 40, 0.3, 3);
      else { ring(h.x, h.y, C.pink, 80, 0.35, 7); sparks(h.x, h.y, 26, {colors: [C.pink, C.amber], speed: 380, life: 0.5}); shake(8); }
    },
    full(round) { const h = head(round); ring(h.x, h.y, C.gold, 90, 0.6, 4); ring(h.x, h.y, C.gold, 50, 0.4, 3); },
    /* 蓄力時把光點從四周吸進光球。 */
    charging(round, level) {
      const h = head(round), n = quality > 0.5 ? 2 : 1;
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, r = 90 + Math.random() * 140; spawn({kind: 4, x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r * 0.8, tx: h.x, ty: h.y, life: 0, max: 0.42 - level * 0.14, size: 7 + level * 9, sprite: Math.random() < 0.5 ? 'gold' : 'white'}); }
      shake(level * 3.5);
    },
    release(round, district, level) {
      const h = head(round), grand = district >= DISTRICTS, d = (district - 1) % DISTRICTS, tx = districtX(d), b = tallest(d), ty = g.cityBase - (b ? b.h * 0.5 : g.cityH * 0.4);
      bolts.push({x0: h.x, y0: h.y, x1: tx, y1: ty, t: 0, dur: 0.42, seed: Math.random() * 1e6});
      ring(h.x, h.y, C.white, Math.max(W, H) * 0.9, 0.7, 12); ring(h.x, h.y, C.gold, 180, 0.45, 8); ring(tx, ty, C.gold, 150, 0.6, 6);
      sparks(h.x, h.y, 90, {colors: [C.gold, C.white, C.amber, C.mint], speed: 560, life: 0.9, size: 2.6});
      sparks(tx, ty, 50, {colors: [C.gold, C.white, C.pink], speed: 380, life: 0.9});
      motes(h.x, h.y, 16, 'gold', {speed: 220, life: 0.7, size: 26});
      shake(16 + level * 8); flash(0.28, '#fff3c4'); flare = 1; if (!reducedMotion) kick = 1;
      sweeps.push({x: tx, t: 0, dur: 0.7});
      // 城市上空的煙火：跟著琶音一發一發開
      const targets = grand ? [...Array(DISTRICTS).keys()] : [d];
      targets.forEach((dd, n) => { for (let i = 0; i < 3; i++) pops.push({x: districtX(dd) + (Math.random() - 0.5) * g.dw * 0.8, y: g.cityBase - g.cityH * (0.75 + Math.random() * 0.5), delay: 0.25 + i * 0.2 + n * 0.11, color: [C.gold, C.pink, C.blue][(i + n) % 3]}); });
      if (district > DISTRICTS) lit.fill(0); else { lit[d] = 0; if (grand) for (let i = 0; i < DISTRICTS; i++) if (i !== d) lit[i] = Math.min(lit[i], 0.999), waves.push({d: i, delay: 0.5 + Math.abs(i - d) * 0.12}); }
    },
    blow(round) {
      const h = head(round), my = g.deckTop + (H - g.deckTop) * 0.42;
      // 光束碎成火花：沿著真正的波形撒。
      for (let j = 0; j < 150; j += 4) { const x = g.headX - j / CYCLES_PER_SEC * g.pps * 3, y = vy(round.traceV[(round.k - 1 - j * 3) & MASK]); if (x < 0) break; sparks(x, y, 3, {colors: [C.pink, C.amber, C.white], speed: 240, life: 1.1}); }
      sparks(h.x, h.y, 70, {colors: [C.white, C.amber, C.pink], speed: 620, life: 1.2, size: 3});
      sparks(W * 0.42, my, 90, {colors: [C.amber, C.white, C.gold], speed: 700, life: 1.4, size: 3, angle: -Math.PI / 2, spread: Math.PI * 1.1});
      const count = Math.ceil(22 * Math.max(0.5, quality));
      for (let i = 0; i < count; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 380 + Math.random() * 620;
        spawn({kind: 2, shape: i % 4, x: W * (0.2 + Math.random() * 0.5), y: my, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 16, life: 0, max: 2.6, size: 9 + Math.random() * 15, grav: 900});
      }
      for (let i = 0; i < 12; i++) spawn({kind: 3, x: W * (0.2 + Math.random() * 0.5), y: my + Math.random() * 30, vx: (Math.random() - 0.5) * 50, vy: -50 - Math.random() * 90, life: 0, max: 2 + Math.random(), size: 26 + Math.random() * 30});
      ring(W * 0.42, my, C.amber, Math.max(W, H), 0.8, 16); ring(h.x, h.y, C.pink, 240, 0.5, 9);
      shake(26); flash(0.32, '#ffd9b0'); scorch = 1;
    },
    install() { ring(W / 2, g.yc, C.mint, Math.max(W, H), 0.9, 10); sparks(W / 2, g.yc, 80, {colors: [C.mint, C.white, C.blue], speed: 480, life: 1}); },
    reset() { P.length = 0; rings.length = 0; bolts.length = 0; pops.length = 0; sweeps.length = 0; kick = 0; waves.length = 0; lit.fill(-1); shakeAmp = 0; flashA = 0; flare = 0; scorch = 0; pop = 0; },
    setLit(n) { for (let i = 0; i < DISTRICTS; i++) lit[i] = i < n ? 1 : -1; }
  };
  const waves = [];
  const tallest = d => buildings.filter(b => b.d === d).sort((a, b) => b.h - a.h)[0];

  /* 特效自己的時間：dt 已經乘過慢動作倍率。 */
  function update(dt, rawDt) {
    time += rawDt;
    shakeAmp *= Math.exp(-rawDt * 9); flashA = Math.max(0, flashA - rawDt * 1.6); flare = Math.max(0, flare - rawDt * 0.9); pop = Math.max(0, pop - rawDt * 2.6);
    kick = Math.max(0, kick - rawDt * 3.2);
    for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i]; p.delay -= dt; if (p.delay <= 0) { sparks(p.x, p.y, 22, {colors: [p.color, C.white], speed: 190, grav: 150, life: 0.9, size: 2}); ring(p.x, p.y, p.color, 34, 0.45, 3); motes(p.x, p.y, 1, 'white', {size: 30, life: 0.25, speed: 0}); pops.splice(i, 1); } }
    for (let i = sweeps.length - 1; i >= 0; i--) { sweeps[i].t += dt; if (sweeps[i].t >= sweeps[i].dur) sweeps.splice(i, 1); }
    for (let i = waves.length - 1; i >= 0; i--) { waves[i].delay -= dt; if (waves[i].delay <= 0) { lit[waves[i].d] = 0; waves.splice(i, 1); } }
    for (let d = 0; d < DISTRICTS; d++) if (lit[d] >= 1 && Math.random() < 0.07 * quality) motes(d * g.dw + Math.random() * g.dw, g.cityBase - Math.random() * g.cityH * 0.8, 1, 'gold', {vy: -22, speed: 6, life: 1.6, size: 4});
    for (let d = 0; d < DISTRICTS; d++) if (lit[d] >= 0 && lit[d] < 1) {
      lit[d] = Math.min(1, lit[d] + dt / 0.85);
      const y = g.cityBase - ease(lit[d]) * g.cityH;
      if (Math.random() < 0.8) sparks(d * g.dw + Math.random() * g.dw, y, 2, {colors: [C.gold, C.white, C.pink], speed: 90, life: 0.5, grav: 200, size: 1.6});
    }
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.life += dt;
      if (p.life >= p.max) { P[i] = P[P.length - 1]; P.pop(); continue; }
      if (p.kind === 4) { const k = Math.min(1, dt * (5 + 14 * p.life / p.max)); p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; continue; }
      p.vy += (p.grav || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 2) { p.rot += p.vr * dt; if (p.y > H - 6 && p.vy > 0) { p.y = H - 6; p.vy *= -0.38; p.vx *= 0.7; p.vr *= 0.6; } }
      if (p.kind === 3) { p.vx *= 1 - dt; p.size += 22 * dt; }
    }
    for (let i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t >= rings[i].dur) rings.splice(i, 1); }
    for (let i = bolts.length - 1; i >= 0; i--) { bolts[i].t += dt; if (bolts[i].t >= bolts[i].dur) bolts.splice(i, 1); }
    while (P.length > budget()) P.pop();
  }

  /* ---- 畫 ---- */
  function sky(S) {
    const dawn = S.dawn, grad = ctx.createLinearGradient(0, 0, 0, g.cityBase);
    grad.addColorStop(0, rgb('#060518', '#2b2a6b', dawn)); grad.addColorStop(0.62, rgb('#150c38', '#b0508f', dawn)); grad.addColorStop(1, rgb('#2a1150', '#ffa25e', dawn));
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, g.cityBase + 2);
    ctx.fillStyle = '#fff';
    for (const [sx, sy, sp] of stars) { ctx.globalAlpha = (0.25 + 0.5 * Math.abs(Math.sin(time * (0.4 + sp) + sp * 9))) * (1 - dawn); ctx.fillRect(sx * W, sy * g.cityBase * 0.7, 1.4, 1.4); }
    ctx.globalAlpha = 1;
    // 月亮就是時鐘：從左走到右，落下時天亮、下班。
    const p = S.progress, mx = mix(W * 0.1, W * 0.9, p), my = g.cityBase * (0.3 - 0.17 * Math.sin(p * Math.PI) + 0.25 * p * p);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 * (1 - dawn * 0.6); ctx.drawImage(glow.violet, mx - 42, my - 42, 84, 84);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1 - dawn * 0.5;
    ctx.fillStyle = '#f4ecff'; ctx.beginPath(); ctx.arc(mx, my, 9, 0, TAU); ctx.fill();
    ctx.fillStyle = rgb('#0b0722', '#5a3d86', dawn); ctx.beginPath(); ctx.arc(mx - 4.5, my - 2.5, 7.6, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    if (dawn > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = dawn * 0.9; const r = W * (0.5 + dawn * 0.4); ctx.drawImage(glow.amber, W / 2 - r, g.cityBase - r * (0.3 + dawn * 0.5), r * 2, r * 2); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  }

  function city(S) {
    ctx.globalCompositeOperation = 'lighter';
    for (let d = 0; d < DISTRICTS; d++) if (lit[d] > 0) {
      const a = ease(lit[d]), cx = districtX(d), tw = 0.75 + 0.25 * Math.sin(time * 2.3 + d * 1.7);
      ctx.globalAlpha = a * (0.5 + flare * 0.4); ctx.drawImage(glow.amber, cx - g.dw * 1.5, g.cityBase - g.cityH * 1.1, g.dw * 3, g.cityH * 1.9);
      // 往天上打的光柱
      const sway = Math.sin(time * 0.7 + d * 2.1) * g.dw * 0.3, beam = ctx.createLinearGradient(0, g.cityBase - g.cityH, 0, 0);
      beam.addColorStop(0, 'rgba(255,214,130,' + (0.2 * a * tw + flare * 0.25) + ')'); beam.addColorStop(1, 'rgba(255,214,130,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(cx - g.dw * 0.12, g.cityBase - g.cityH * 0.6); ctx.lineTo(cx + g.dw * 0.12, g.cityBase - g.cityH * 0.6); ctx.lineTo(cx + sway + g.dw * 0.45, 0); ctx.lineTo(cx + sway - g.dw * 0.45, 0); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(cityDark, 0, 0, W, g.cityBase);
    for (let d = 0; d < DISTRICTS; d++) if (lit[d] > 0) {
      const hgt = ease(lit[d]) * (g.cityH + 16), y = g.cityBase - hgt, sx = d * g.dw;
      ctx.globalAlpha = 0.9 + 0.1 * Math.sin(time * 5 + d);
      ctx.drawImage(cityLit, sx * dpr, y * dpr, g.dw * dpr, hgt * dpr, sx, y, g.dw, hgt);
      ctx.globalAlpha = 1;
      if (lit[d] < 1) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#fff6d0'; ctx.fillRect(sx, y - 1.5, g.dw, 3); ctx.drawImage(glow.gold, sx - g.dw * 0.3, y - 22, g.dw * 1.6, 44); ctx.globalCompositeOperation = 'source-over'; }
    }
    // 還沒亮的下一區：微微閃一下，告訴玩家能量要送去哪裡。
    if (S.ready && S.round && S.round.districts < DISTRICTS) { const d = S.round.districts; ctx.globalAlpha = 0.25 + 0.2 * Math.sin(time * 9); ctx.strokeStyle = C.gold; ctx.lineWidth = 1.5; ctx.strokeRect(d * g.dw + 2, g.cityBase - g.cityH, g.dw - 4, g.cityH); ctx.globalAlpha = 1; }
    ctx.fillStyle = '#080618'; ctx.fillRect(0, g.cityBase, W, g.beamTop - g.cityBase);
  }

  function corridor(S) {
    const top = vy(TARGET_V + GREEN_V), bot = vy(TARGET_V - GREEN_V), heat = S.round ? S.round.heat : 0;
    const bg = ctx.createLinearGradient(0, g.beamTop, 0, g.beamBot);
    bg.addColorStop(0, rgb('#0a0722', '#3a0a24', heat)); bg.addColorStop(0.5, rgb('#0d0a2c', '#240a22', heat)); bg.addColorStop(1, '#070518');
    ctx.fillStyle = bg; ctx.fillRect(0, g.beamTop, W, g.beamBot - g.beamTop);
    // 往左流動的刻線，讓時間有速度感
    ctx.fillStyle = 'rgba(160,140,255,0.07)';
    const gap = g.pps * 0.25, off = S.round ? (S.round.k / CYCLES_PER_SEC * g.pps) % gap : 0;
    for (let x = g.headX - off + Math.ceil((off - g.headX) / gap) * gap; x < W; x += gap) ctx.fillRect(x, g.beamTop, 1, g.beamBot - g.beamTop);
    // 上方的擊穿線
    const fy = vy(FLASHOVER_V); ctx.strokeStyle = 'rgba(255,61,122,' + (0.35 + heat * 0.5) + ')'; ctx.lineWidth = 2; ctx.beginPath();
    for (let x = 0, i = 0; x <= W + 8; x += 8, i++) ctx[i ? 'lineTo' : 'moveTo'](x, fy + (i % 2 ? -3 : 3));
    ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    const a = S.accuracy, band = ctx.createLinearGradient(0, top, 0, bot);
    band.addColorStop(0, 'rgba(93,251,208,' + (0.16 + a * 0.1) + ')'); band.addColorStop(0.5, 'rgba(93,251,208,' + (0.03 + a * 0.05) + ')'); band.addColorStop(1, 'rgba(93,251,208,' + (0.16 + a * 0.1) + ')');
    ctx.fillStyle = band; ctx.fillRect(0, top, W, bot - top);
    ctx.fillStyle = 'rgba(93,251,208,' + (0.5 + a * 0.4) + ')'; ctx.fillRect(0, top - 1, W, 2); ctx.fillRect(0, bot - 1, W, 2);
    ctx.globalCompositeOperation = 'source-over';
  }

  /* 預告：手不動的話，接下來的輸入會把輸出推到哪。出綠區的部分塗成熱色，並用箭頭指出該往哪滑。 */
  function forecast(S) {
    const r = S.round, t = r.tSec, k = r.duty * r.loadOhm / (r.loadOhm + 0.2), top = vy(TARGET_V + GREEN_V), bot = vy(TARGET_V - GREEN_V), n = 44, span = (W - g.headX) / g.pps;
    const pts = [];
    for (let i = 0; i <= n; i++) { const dt = span * i / n; pts.push([g.headX + dt * g.pps, vy(k * vinAt(t + dt))]); }
    ctx.globalCompositeOperation = 'lighter';
    for (const [edge, sign] of [[top, -1], [bot, 1]]) {
      ctx.beginPath(); let open = false;
      for (const [x, y] of pts) { const out = sign < 0 ? Math.min(y, edge) : Math.max(y, edge); if (!open) { ctx.moveTo(x, edge); open = true; } ctx.lineTo(x, out); }
      ctx.lineTo(W, edge); ctx.closePath();
      const grad = ctx.createLinearGradient(0, edge, 0, edge + sign * g.pxV * 8);
      grad.addColorStop(0, 'rgba(255,178,56,0.10)'); grad.addColorStop(1, 'rgba(255,61,122,0.5)'); ctx.fillStyle = grad; ctx.fill();
    }
    ctx.setLineDash([3, 7]); ctx.lineDashOffset = -time * 40; ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.stroke(); ctx.setLineDash([]);
    for (const s of SURGES) {
      const lead = s.t - t; if (lead > span || s.t + s.dur < t) continue;
      const x0 = g.headX + Math.max(0, lead) * g.pps, x1 = g.headX + (s.t + s.dur - t) * g.pps, up = s.to > s.from, power = Math.min(1, Math.abs(s.to - s.from) / 18), near = lim(1 - lead / span, 0, 1);
      ctx.fillStyle = up ? 'rgba(255,61,122,' + (0.05 + 0.12 * near) + ')' : 'rgba(122,215,255,' + (0.05 + 0.12 * near) + ')'; ctx.fillRect(x0, g.beamTop, Math.max(3, x1 - x0), g.beamBot - g.beamTop);
      if (lead > 0) { ctx.fillStyle = up ? C.pink : C.blue; ctx.globalAlpha = 0.4 + 0.6 * near; ctx.fillRect(x0 - 1.5, g.beamTop, 3, g.beamBot - g.beamTop); ctx.globalAlpha = 1; }
      if (!S.auto && lead > -s.dur) {     // 該往哪滑：輸入上衝就往下壓
        const dir = up ? 1 : -1, cx = Math.max(x0, g.headX + 20) + 16, size = 9 + power * 9, cy = up ? g.beamTop + 26 : g.beamBot - 26, slide = (time * 2.2) % 1;
        ctx.strokeStyle = up ? C.pink : C.blue; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (let i = 0; i < 3; i++) { const y = cy + dir * (i + slide) * size * 1.1; ctx.globalAlpha = (0.35 + 0.65 * near) * (1 - (i + slide) / 3.2); ctx.beginPath(); ctx.moveTo(cx - size, y - dir * size * 0.55); ctx.lineTo(cx, y); ctx.lineTo(cx + size, y - dir * size * 0.55); ctx.stroke(); }
        ctx.globalAlpha = 1;
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function beam(S) {
    const r = S.round, a = S.accuracy, e = Math.abs(r.error), hot = lim((e - GREEN_V) / 3.5, 0, 1);
    const color = e <= GREEN_V ? rgb(C.blue, C.mint, a) : rgb(C.amber, C.pink, hot), k1 = r.k - 1, span = Math.ceil(g.headX / g.pps * CYCLES_PER_SEC) + 9;
    const amps = lim(r.iL / 2, 0.5, 3.2), wide = 1 + (amps - 1) * 0.55;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let j = 0; j <= span; j += 3) { const x = g.headX - j / CYCLES_PER_SEC * g.pps, y = vy(r.traceV[(k1 - j) & MASK]); j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    const passes = quality > 0.5 ? [[26, 0.07 + a * 0.08], [12, 0.16 + a * 0.2], [5.5, 0.85]] : [[14, 0.2 + a * 0.2], [5.5, 0.85]];
    ctx.strokeStyle = color;
    for (const [w, al] of passes) { ctx.lineWidth = w * wide; ctx.globalAlpha = al; ctx.stroke(); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6 + a * 1.6; ctx.globalAlpha = 0.6 + a * 0.4; ctx.stroke(); ctx.globalAlpha = 1;
    // 光球
    const h = head(r), charge = Math.max(0, S.charge), pulse = S.ready ? 0.5 + 0.5 * Math.sin(time * 10) : 0, R = (34 + a * 22 + pulse * 10 + charge * 70) * wide;
    ctx.globalAlpha = 0.75; ctx.drawImage(glow[e <= GREEN_V ? 'mint' : hot > 0.5 ? 'pink' : 'amber'], h.x - R, h.y - R, R * 2, R * 2);
    if (S.ready || charge > 0) { const R2 = R * (1.1 + charge * 0.5); ctx.globalAlpha = 0.6 + charge * 0.4; ctx.drawImage(glow.gold, h.x - R2, h.y - R2, R2 * 2, R2 * 2); }
    ctx.globalAlpha = 1; ctx.drawImage(glow.white, h.x - R * 0.42, h.y - R * 0.42, R * 0.84, R * 0.84);
    ctx.globalCompositeOperation = 'source-over';
    // 能量環
    const rr = 21 + charge * 12;
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.beginPath(); ctx.arc(h.x, h.y, rr, 0, TAU); ctx.stroke();
    ctx.strokeStyle = S.ready ? C.gold : C.white; ctx.lineWidth = S.ready ? 6 + pulse * 2 : 5; ctx.beginPath(); ctx.arc(h.x, h.y, rr, -Math.PI / 2, -Math.PI / 2 + TAU * lim(r.energy, 0, 1)); ctx.stroke();
    if (S.ready && charge <= 0) for (let i = 0; i < 8; i++) { const an = time * 1.5 + i * TAU / 8, r0 = rr + 8 + pulse * 4, r1 = r0 + 9 + pulse * 8; ctx.strokeStyle = C.gold; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(h.x + Math.cos(an) * r0, h.y + Math.sin(an) * r0); ctx.lineTo(h.x + Math.cos(an) * r1, h.y + Math.sin(an) * r1); ctx.stroke(); }
    if (charge > 0) { ctx.strokeStyle = C.gold; ctx.lineWidth = 4; ctx.globalAlpha = 0.9; const cr = rr + 60 * (1 - charge) + 10; ctx.beginPath(); ctx.arc(h.x, h.y, cr, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
    // 連擊
    if (r.combo > 1 || pop > 0) {
      const sc = 1 + pop * pop * 0.9, txt = '×' + r.combo;
      ctx.save(); ctx.translate(h.x + 44, h.y - 40); ctx.rotate(-0.1); ctx.scale(sc, sc);
      ctx.font = 'italic 900 ' + Math.round(26 + Math.min(r.combo, 12) * 1.6) + 'px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 6; ctx.strokeStyle = '#0a0722'; ctx.strokeText(txt, 0, 0);
      ctx.fillStyle = popGrade === 0 && pop > 0 ? C.pink : r.combo >= 8 ? C.gold : C.mint; ctx.fillText(txt, 0, 0); ctx.restore();
    }
  }

  function deck(S) {
    const top = g.deckTop, hgt = H - top, heat = S.round ? S.round.heat : 0, blown = S.mode === 'blown';
    const bg = ctx.createLinearGradient(0, top, 0, H); bg.addColorStop(0, '#15103a'); bg.addColorStop(1, '#070515'); ctx.fillStyle = bg; ctx.fillRect(0, top, W, hgt);
    ctx.fillStyle = rgb('#3b2c86', C.pink, heat); ctx.fillRect(0, top, W, 2);
    const cy = top + hgt * 0.42, s = Math.min(W / 390, hgt / 260);
    if (!blown) {
      // 電感：一圈一圈的銅線，越熱越亮
      const copper = rgb('#b5632a', '#fff0c0', heat), n = 9, rx = 13 * s, ry = 46 * s, x0 = W * 0.42 - n * 15 * s / 2;
      ctx.lineCap = 'round'; ctx.strokeStyle = '#241a52'; ctx.lineWidth = 16 * s; ctx.beginPath(); ctx.moveTo(x0 - 30 * s, cy); ctx.lineTo(x0 + n * 15 * s + 30 * s, cy); ctx.stroke();
      for (let i = 0; i < n; i++) { ctx.strokeStyle = copper; ctx.lineWidth = 7 * s; ctx.beginPath(); ctx.ellipse(x0 + i * 15 * s + 7 * s, cy, rx, ry, 0.12, 0, TAU); ctx.stroke(); }
      if (heat > 0.05) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = heat * (0.7 + 0.3 * Math.sin(time * 18)); ctx.drawImage(glow.pink, W * 0.42 - 150 * s, cy - 110 * s, 300 * s, 220 * s); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
      // 電容
      for (let i = 0; i < 2; i++) { const cx = W * 0.42 + (96 + i * 44) * s, ch = (74 - i * 12) * s; ctx.fillStyle = '#2a2168'; ctx.fillRect(cx, cy + 40 * s - ch, 34 * s, ch); ctx.fillStyle = rgb('#5a4bc0', C.amber, heat); ctx.fillRect(cx, cy + 40 * s - ch, 34 * s, 7 * s); ctx.fillStyle = '#1a1348'; ctx.fillRect(cx + 22 * s, cy + 40 * s - ch + 7 * s, 5 * s, ch - 7 * s); }
    } else { ctx.globalAlpha = scorch * 0.8; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(W * 0.42, cy + 30 * s, 130 * s, 26 * s, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
    if (S.mode === 'tally' || blown) { ctx.fillStyle = 'rgba(7,5,21,' + (blown ? 0.5 : 0.93) + ')'; ctx.fillRect(0, top + 2, W, hgt); }
    // Duty 拉桿：跟著拇指走
    if (S.round && !blown) {
      const x = W - 20, y0 = g.beamTop + 14, y1 = g.beamBot - 14, y = mix(y1, y0, lim((S.round.duty - 0.2) / 0.6, 0, 1));
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x - 2, y0, 4, y1 - y0);
      ctx.fillStyle = S.auto ? C.mint : '#fff'; ctx.globalAlpha = S.auto ? 0.9 : 0.8; ctx.fillRect(x - 9, y - 3, 18, 6); ctx.globalAlpha = 1;
    }
    // 手勢提示（只有圖）
    if (S.hint === 'drag') {
      const hx = W * 0.5, ph = Math.sin(time * 2.4), hy = top + hgt * 0.5 + ph * hgt * 0.16;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 24, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.arc(hx, hy, 24, 0, TAU); ctx.fill();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const dir of [-1, 1]) { const ay = top + hgt * 0.5 + dir * hgt * 0.34; ctx.beginPath(); ctx.moveTo(hx - 12, ay - dir * 10); ctx.lineTo(hx, ay); ctx.lineTo(hx + 12, ay - dir * 10); ctx.stroke(); }
    } else if (S.hint === 'hold') {
      const hx = W * 0.5, hy = top + hgt * 0.45, ph = (time * 0.9) % 1;
      ctx.strokeStyle = C.gold; ctx.lineWidth = 4; ctx.globalAlpha = 1 - ph; ctx.beginPath(); ctx.arc(hx, hy, 26 + (1 - ph) * 34, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(255,227,138,0.3)'; ctx.beginPath(); ctx.arc(hx, hy, 26, 0, TAU); ctx.fill(); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 26, 0, TAU); ctx.stroke();
      if (S.hintText) { ctx.font = '700 17px system-ui,"PingFang TC","Noto Sans TC",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = C.gold; ctx.fillText(S.hintText, hx, hy + 62); }
    }
  }

  function effects() {
    ctx.globalCompositeOperation = 'lighter';
    for (const b of bolts) {
      const r = reducedMotion ? rng(b.seed) : Math.random, fade = 1 - b.t / b.dur, dx = b.x1 - b.x0, dy = b.y1 - b.y0, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
      for (const [w, col, al] of [[22, C.gold, 0.22], [9, C.gold, 0.6], [3.5, '#fff', 1]]) {
        const rr = reducedMotion ? rng(b.seed) : r;
        ctx.strokeStyle = col; ctx.lineWidth = w * (0.5 + fade * 0.5); ctx.globalAlpha = al * fade; ctx.beginPath(); ctx.moveTo(b.x0, b.y0);
        for (let i = 1; i < 9; i++) { const o = (rr() - 0.5) * 46 * Math.sin(i / 9 * Math.PI); ctx.lineTo(b.x0 + dx * i / 9 + nx * o, b.y0 + dy * i / 9 + ny * o); }
        ctx.lineTo(b.x1, b.y1); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    for (const sw of sweeps) { const p = sw.t / sw.dur, w = ease(p) * W * 1.3; ctx.globalAlpha = 1 - p; ctx.fillStyle = '#fff6d0'; ctx.fillRect(sw.x - w / 2, g.cityBase - 3, w, 4); ctx.drawImage(glow.gold, sw.x - w / 2, g.cityBase - 26, w, 52); }
    ctx.globalAlpha = 1;
    for (const r of rings) { const p = r.t / r.dur; ctx.globalAlpha = (1 - p) * 0.9; ctx.strokeStyle = r.color; ctx.lineWidth = r.width * (1 - p) + 1; ctx.beginPath(); ctx.arc(r.x, r.y, r.size * ease(p), 0, TAU); ctx.stroke(); }
    ctx.lineCap = 'round';
    for (const p of P) {
      const f = 1 - p.life / p.max;
      if (p.kind === 0) { ctx.globalAlpha = f; ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); ctx.stroke(); }
      else if (p.kind === 1 || p.kind === 4) { const s = p.size * (p.kind === 4 ? 0.5 + f : f + 0.3); ctx.globalAlpha = p.kind === 4 ? 1 - f * 0.6 : f; ctx.drawImage(glow[p.sprite], p.x - s, p.y - s, s * 2, s * 2); }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const p of P) {
      const f = 1 - p.life / p.max;
      if (p.kind === 3) { ctx.globalAlpha = f * 0.35; ctx.fillStyle = '#2a2440'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill(); }
      else if (p.kind === 2) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = Math.min(1, f * 3);
        if (p.shape === 0) { ctx.strokeStyle = '#d9803a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(0, 0, p.size * 0.5, p.size, 0, 0, TAU); ctx.stroke(); }          // 線圈
        else if (p.shape === 1) { ctx.fillStyle = '#3a2f8a'; ctx.fillRect(-p.size * 0.5, -p.size * 0.8, p.size, p.size * 1.6); ctx.fillStyle = '#8c7bff'; ctx.fillRect(-p.size * 0.5, -p.size * 0.8, p.size, 4); } // 電容
        else if (p.shape === 2) { ctx.fillStyle = '#c9c4e8'; ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos(i * TAU / 6) * p.size * 0.4, Math.sin(i * TAU / 6) * p.size * 0.4); ctx.fill(); }  // 螺帽
        else { ctx.fillStyle = '#1d6b5a'; ctx.beginPath(); ctx.moveTo(-p.size * 0.7, -p.size * 0.4); ctx.lineTo(p.size * 0.6, -p.size * 0.6); ctx.lineTo(p.size * 0.3, p.size * 0.5); ctx.lineTo(-p.size * 0.5, p.size * 0.3); ctx.fill(); } // 電路板碎片
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  function pips(S) {
    const n = S.round ? S.round.districts : 0, s = 7, x0 = 16, y = g.cityBase + (g.beamTop - g.cityBase) / 2;
    for (let i = 0; i < DISTRICTS; i++) { ctx.save(); ctx.translate(x0 + i * (s * 2 + 5), y); ctx.rotate(Math.PI / 4); ctx.fillStyle = i < n ? C.gold : 'rgba(255,255,255,0.14)'; ctx.fillRect(-s / 2, -s / 2, s, s); ctx.restore(); }
    if (n > DISTRICTS) { ctx.font = '900 13px system-ui,sans-serif'; ctx.fillStyle = C.gold; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('+' + (n - DISTRICTS), x0 + DISTRICTS * (s * 2 + 5), y); }
  }

  /* S: {mode, round, auto, accuracy, ready, charge, dawn, progress, hint, hintText} */
  function draw(S) {
    resize(); if (!g) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#070515'; ctx.fillRect(0, 0, W, H);
    const heat = S.round ? S.round.heat : 0, amp = shakeAmp + (reducedMotion || S.mode !== 'play' ? 0 : heat * heat * 2.5), charge = Math.max(0, S.charge);
    ctx.save();
    if (kick > 0) ctx.translate(0, Math.sin(kick * Math.PI) * 9 * kick);
    if (amp > 0.2) ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2);
    if (charge > 0 && !reducedMotion && S.round) { const h = head(S.round), z = 1 + charge * 0.06; ctx.translate(h.x, h.y); ctx.scale(z, z); ctx.translate(-h.x, -h.y); }
    sky(S); city(S); corridor(S);
    if (S.round && S.mode === 'play') forecast(S);
    deck(S);
    if (S.round && S.mode !== 'blown') beam(S);
    if (charge > 0) { ctx.fillStyle = 'rgba(4,2,16,' + charge * 0.35 + ')'; ctx.fillRect(-20, g.beamTop, W + 40, H); if (S.round) { ctx.globalCompositeOperation = 'lighter'; const h = head(S.round), R = 60 + charge * 90; ctx.drawImage(glow.gold, h.x - R, h.y - R, R * 2, R * 2); ctx.drawImage(glow.white, h.x - R * 0.4, h.y - R * 0.4, R * 0.8, R * 0.8); ctx.globalCompositeOperation = 'source-over'; } }
    effects(); pips(S);
    ctx.restore();
    if (heat > 0.15 && S.mode === 'play') { const v = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.25, W / 2, H * 0.55, H * 0.75); v.addColorStop(0, 'rgba(255,40,90,0)'); v.addColorStop(1, 'rgba(255,40,90,' + (heat * heat * 0.5 * (reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(time * 7))) + ')'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
    if (flashA > 0) { ctx.globalAlpha = flashA; ctx.fillStyle = flashColor; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  }

  return {draw, update, fx, resize,
    setQuality(q) { quality = q; W = 0; resize(); },
    get quality() { return quality; }, get particles() { return P.length; }, get geometry() { return g; }, lit};
}
