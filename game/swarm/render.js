/* 《電流割草》畫面：Canvas 2D。怪用預先畫好的小圖，粒子與電弧只是裝飾，不影響模擬。 */
import {TAU, clamp, UPGRADES} from './sim.js';

const FONT = 'system-ui, -apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
const COL = {n: '#ff2e7e', m: '#ff7ab0', w: '#ff9a1f', d: '#ff4433', p: '#9b4dff', e: '#c8f03c', E: '#d3123e', B: '#ff5577'};
const HUE = {hot: '#ff7a28', cool: '#5ae6ff', volt: '#ffd21f', arc: '#8fb2ff', guard: '#5dffb0', ctrl: '#dd93ff'};
const jag = (g, n, r1, r2, wob) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU, r = (i % 2 ? r2 : r1) * (1 + wob * Math.sin(i * 7.3)); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); };
const PAINT = {
  n(g, r) { jag(g, 6, r * 1.2, r * 0.72, 0.12); g.fillStyle = COL.n; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#ffd0e2'; g.stroke(); g.fillStyle = '#3a0520'; g.beginPath(); g.arc(0, 0, r * 0.38, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(r * 0.12, -r * 0.1, r * 0.13, 0, TAU); g.fill(); },
  m(g, r) { g.beginPath(); g.moveTo(r * 1.3, 0); g.lineTo(-r, r); g.lineTo(-r * 0.6, -r * 1.1); g.closePath(); g.fillStyle = COL.m; g.fill(); g.lineWidth = 1; g.strokeStyle = '#fff'; g.stroke(); },
  w(g, r) { g.beginPath(); g.moveTo(0, -r * 1.25); g.quadraticCurveTo(r * 1.5, 0, 0, r * 1.25); g.quadraticCurveTo(-r * 1.5, 0, 0, -r * 1.25); g.fillStyle = COL.w; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#fff1d6'; g.stroke(); g.beginPath(); g.moveTo(-r * 0.7, 0); g.quadraticCurveTo(-r * 0.35, -r * 0.6, 0, 0); g.quadraticCurveTo(r * 0.35, r * 0.6, r * 0.7, 0); g.lineWidth = 1.6; g.strokeStyle = '#5a2a00'; g.stroke(); },
  d(g, r) { g.beginPath(); g.moveTo(r * 1.5, 0); g.lineTo(-r, r * 0.95); g.lineTo(-r * 0.4, 0); g.lineTo(-r, -r * 0.95); g.closePath(); g.fillStyle = COL.d; g.fill(); g.lineWidth = 1.4; g.strokeStyle = '#ffe3d6'; g.stroke(); },
  p(g, r) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = COL.p; g.fill(); g.lineWidth = 2; g.strokeStyle = '#e3ccff'; g.stroke(); g.fillStyle = '#e6d2ff'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(Math.cos(i * 2.1) * r * 0.45, Math.sin(i * 2.1) * r * 0.45, r * 0.26, 0, TAU); g.fill(); } },
  e(g, r) { g.beginPath(); g.moveTo(0, -r * 1.2); g.lineTo(r * 1.2, 0); g.lineTo(0, r * 1.2); g.lineTo(-r * 1.2, 0); g.closePath(); g.fillStyle = COL.e; g.fill(); g.lineWidth = 1.4; g.strokeStyle = '#fbffe0'; g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.45, 0, TAU); g.strokeStyle = '#3f5200'; g.lineWidth = 2; g.stroke(); },
  E(g, r) { jag(g, 9, r * 1.15, r * 0.85, 0.05); g.fillStyle = COL.E; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#ffd34d'; g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.5, 0, TAU); g.fillStyle = '#2a0410'; g.fill(); g.strokeStyle = '#ffd34d'; g.lineWidth = 2; g.stroke(); g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(0, 0, r * 0.18, 0, TAU); g.fill(); },
};
function makeSprite(r, paint) {
  const size = Math.ceil(r * 3.4 + 6), k = 3, mk = () => { const c = document.createElement('canvas'); c.width = c.height = size * k; return c; };
  const img = mk(), g = img.getContext('2d'); g.scale(k, k); g.translate(size / 2, size / 2); paint(g, r);
  const white = mk(), w = white.getContext('2d'); w.drawImage(img, 0, 0); w.globalCompositeOperation = 'source-in'; w.fillStyle = '#fff'; w.fillRect(0, 0, size * k, size * k);
  return {img, white, size, half: size / 2};
}
function makeTile() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.scale(2, 2);
  g.fillStyle = '#090d1c'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#0f1730'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 256; i += 32) { g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); } g.stroke();
  g.strokeStyle = '#142848'; g.lineWidth = 2.5; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const t of [[20, 40, 80, 40, 110, 70, 110, 130], [150, 20, 150, 60, 200, 110, 236, 110], [30, 220, 90, 220, 120, 190, 120, 160], [180, 236, 180, 190, 220, 150]]) { g.beginPath(); for (let i = 0; i < t.length; i += 2) g.lineTo(t[i], t[i + 1]); g.stroke(); }
  g.fillStyle = '#1a3966'; for (const [x, y] of [[20, 40], [110, 130], [150, 20], [236, 110], [30, 220], [120, 160], [180, 236], [220, 150]]) { g.beginPath(); g.arc(x, y, 4.5, 0, TAU); g.fill(); }
  g.fillStyle = '#090d1c'; for (const [x, y] of [[20, 40], [110, 130], [150, 20], [236, 110], [30, 220], [120, 160], [180, 236], [220, 150]]) { g.beginPath(); g.arc(x, y, 1.8, 0, TAU); g.fill(); }
  return c;
}
function makeGlow(rgb) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, `rgba(${rgb},0.75)`); gr.addColorStop(0.4, `rgba(${rgb},0.22)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return c;
}

export function createRenderer(canvas, reduced) {
  const ctx = canvas.getContext('2d', {alpha: false});
  const R = {reduced, w: 0, h: 0, dpr: 1, maxDpr: 2, scale: 1, vw: 400, vh: 800, parts: [], rings: [], arcs: [], texts: [], shake: 0, flash: 0, flashLog: [], banner: null, hurtT: 0, time: 0, ultHints: 0, camx: 0, camy: 0};
  const SPR = {}; for (const k in PAINT) SPR[k] = makeSprite({n: 8, m: 5, w: 7, d: 9, p: 16, e: 9, E: 22}[k], PAINT[k]);
  const tile = makeTile(), glowCyan = makeGlow('90,230,255'), glowGreen = makeGlow('93,255,176'), glowHot = makeGlow('255,120,40');

  R.resize = () => {
    const cw = Math.max(200, window.innerWidth), ch = Math.max(200, window.innerHeight);
    R.dpr = Math.min(window.devicePixelRatio || 1, R.maxDpr);
    R.w = cw; R.h = ch; R.scale = Math.min(cw / 400, ch / 620); R.vw = cw / R.scale; R.vh = ch / R.scale;
    canvas.width = Math.round(cw * R.dpr); canvas.height = Math.round(ch * R.dpr);
  };
  R.reset = () => { R.parts.length = R.rings.length = R.arcs.length = R.texts.length = 0; R.shake = R.flash = R.hurtT = 0; R.banner = null; };

  const flash = a => {   // 大面積閃光每秒最多 3 次；減少動態效果時完全不閃
    if (R.reduced) return;
    const now = R.time; R.flashLog = R.flashLog.filter(t => now - t < 1);
    if (R.flashLog.length >= 3) return;
    R.flashLog.push(now); R.flash = Math.max(R.flash, a);
  };
  const shake = a => { if (!R.reduced) R.shake = Math.min(16, Math.max(R.shake, a)); };
  const ring = (x, y, r, col, life = 0.35, lw = 4) => R.rings.push({x, y, r, col, life, max: life, lw});
  const text = (x, y, s, col, size = 14, life = 0.8) => { if (R.texts.length < 40) R.texts.push({x, y, s, col, size, life, max: life}); };
  function shards(x, y, col, n, sp) {
    if (R.reduced) n = Math.min(n, 2);
    for (let i = 0; i < n && R.parts.length < 520; i++) { const a = Math.random() * TAU, v = sp * (0.4 + Math.random() * 0.8); R.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.25 + Math.random() * 0.3, max: 0.55, col, s: 2 + Math.random() * 3.5, rot: a, vr: (Math.random() - 0.5) * 20}); }
  }
  function arc(pts, life = 0.16, wide = false) {
    if (R.arcs.length > 70) return;
    const out = [pts[0], pts[1]];
    for (let i = 2; i < pts.length; i += 2) {
      const x0 = pts[i - 2], y0 = pts[i - 1], x1 = pts[i], y1 = pts[i + 1], len = Math.hypot(x1 - x0, y1 - y0) || 1, n = Math.max(1, Math.round(len / 18)), nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
      for (let j = 1; j <= n; j++) { const f = j / n, o = j < n ? (Math.random() - 0.5) * 14 : 0; out.push(x0 + (x1 - x0) * f + nx * o, y0 + (y1 - y0) * f + ny * o); }
    }
    R.arcs.push({pts: out, life, max: life, wide});
  }

  /* 把模擬事件變成畫面效果。回傳需要頓格的秒數。 */
  R.fx = (e, S) => {
    const p = S.p;
    switch (e.type) {
      case 'kill': shards(e.x, e.y, COL[e.k], e.k === 'E' || e.k === 'B' ? 26 : R.parts.length > 300 ? 2 : 5, 60 + e.r * 9);
        if (e.k === 'E') { ring(e.x, e.y, 90, '#ffd34d', 0.5, 6); shake(9); flash(0.2); return 0.07; }
        if (e.k === 'B') { ring(e.x, e.y, 400, '#fff', 0.9, 10); shake(16); flash(0.4); return 0.25; }
        return 0;
      case 'chain': arc(e.pts); return 0;
      case 'crit': text(e.x, e.y - 12, String(Math.round(e.dmg)), '#ffd21f', 15); return 0;
      case 'ult': {
        ring(e.x, e.y, e.r, '#fff', 0.5, 10); ring(e.x, e.y, e.r * 0.7, '#5ae6ff', 0.4, 6);
        const n = e.pts.length / 2;
        for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 14))) arc([e.x, e.y, e.pts[i * 2], e.pts[i * 2 + 1]], 0.28, true);
        for (let i = 0; i + 3 < e.pts.length; i += 6) arc([e.pts[i], e.pts[i + 1], e.pts[i + 2], e.pts[i + 3]], 0.24);
        if (e.kills) text(e.x, e.y - 46, '×' + e.kills, '#fff', 30, 1.2);
        shake(14); flash(0.34); return 0.11;
      }
      case 'pick': ring(e.x, e.y, e.r, '#5ae6ff', 0.45, 8); ring(e.x, e.y, e.r * 0.6, '#fff', 0.3, 4); shake(6); flash(0.2); return 0;
      case 'synergy': R.banner = {text: '共鳴・' + e.name, kind: 'syn', t: 0}; return 0;
      case 'hurt': shake(5); R.hurtT = 0.35; return 0;
      case 'nova': ring(e.x, e.y, e.r, '#7dffb3', 0.3, 5); return 0;
      case 'shootThrough': ring(e.x, e.y, e.r, '#ff7a28', 0.45, 9); shards(e.x, e.y, '#ffb347', 18, 260); shake(8); flash(0.18); return 0.05;
      case 'fuse': ring(e.x, e.y, e.r, '#fff', 0.6, 12); shards(e.x, e.y, '#fff', 30, 320); text(e.x, e.y - 40, '保險絲熔斷', '#fff', 20, 1.4); shake(14); flash(0.36); return 0.2;
      case 'zap': ring(e.x, e.y, e.r, '#ff5d5d', 0.3, 6); arc([e.x + 30, e.y - 500, e.x - 10, e.y - 250, e.x, e.y], 0.22, true); shards(e.x, e.y, '#ffb0b0', 8, 160); return 0;
      case 'elitePulse': ring(e.x, e.y, e.r, '#ffd34d', 0.35, 7); return 0;
      case 'cellGet': ring(p.x, p.y, 60, '#5dffb0', 0.4, 6); text(p.x, p.y - 34, '能量包', '#5dffb0', 14); return 0;
      case 'overheat': text(p.x, p.y - 34, '過熱', '#ff7a28', 18, 1.0); return 0;
      case 'banner': R.banner = {text: e.text, kind: e.kind, t: 0}; return 0;
      case 'bossRing': ring(e.x, e.y, 60, '#ff3df2', 0.3, 4); return 0;
      case 'bossSummon': ring(e.x, e.y, 80, '#ff9a1f', 0.4, 5); return 0;
      case 'level': flash(0.12); return 0;
      case 'dead': ring(p.x, p.y, 160, '#ff5a4a', 0.7, 10); shards(p.x, p.y, '#fff', 20, 300); shards(p.x, p.y, '#5ae6ff', 20, 220); shake(16); flash(0.3); return 0.2;
      case 'win': text(p.x, p.y - 50, '清場', '#fff6a0', 30, 1.6); return 0;
      default: return 0;
    }
  };

  R.update = dt => {
    R.time += dt;
    const P = R.parts;
    for (let i = 0; i < P.length; i++) { const q = P[i]; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.93; q.vy *= 0.93; q.rot += q.vr * dt; if ((q.life -= dt) <= 0) { P[i--] = P[P.length - 1]; P.pop(); } }
    for (const L of [R.rings, R.arcs, R.texts]) for (let i = 0; i < L.length; i++) if ((L[i].life -= dt) <= 0) { L[i--] = L[L.length - 1]; L.pop(); }
    R.shake *= Math.pow(0.002, dt); R.flash = Math.max(0, R.flash - dt * 2.2); R.hurtT = Math.max(0, R.hurtT - dt);
    if (R.banner && (R.banner.t += dt) > 1.9) R.banner = null;
  };

  const label = (s, x, y, size, col, align = 'center', weight = 800) => {
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.lineWidth = Math.max(3, size * 0.22); ctx.strokeStyle = 'rgba(4,8,20,0.85)'; ctx.lineJoin = 'round';
    ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y);
  };

  function drawBoss(e, t) {
    ctx.save(); ctx.translate(e.x, e.y);
    const hit = e.flash > 0;
    ctx.rotate(t * 0.7); ctx.beginPath();
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, r = e.r * (i % 2 ? 1.18 : 0.96); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fillStyle = hit ? '#fff' : '#7a0c2e'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#ff5577'; ctx.stroke();
    ctx.rotate(-t * 0.7);
    ctx.beginPath(); ctx.arc(0, 0, e.r * 0.68, 0, TAU); ctx.fillStyle = hit ? '#ffd0d8' : '#16040c'; ctx.fill(); ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); for (let x = -e.r * 0.6; x <= e.r * 0.6; x += 2) ctx.lineTo(x, Math.sin(x * 0.28 + t * 9) * e.r * 0.3 * (e.hp < e.maxHp * 0.5 ? 1.4 : 1));
    ctx.strokeStyle = '#ffe44d'; ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
  }

  R.draw = (S, ui) => {
    const p = S.p, t = R.time, k = R.dpr * R.scale, vw = R.vw, vh = R.vh;
    const sx = R.shake ? (Math.random() - 0.5) * R.shake : 0, sy = R.shake ? (Math.random() - 0.5) * R.shake : 0;
    const camx = R.camx = p.x - vw / 2 + sx, camy = R.camy = p.y - vh / 2 + sy;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const ox = -(((camx % 256) + 256) % 256), oy = -(((camy % 256) + 256) % 256);
    for (let y = oy; y < vh; y += 256) for (let x = ox; x < vw; x += 256) ctx.drawImage(tile, x, y, 256.5, 256.5);
    ctx.translate(-camx, -camy);
    const x0 = camx - 50, x1 = camx + vw + 50, y0 = camy - 50, y1 = camy + vh + 50;
    const vis = o => o.x > x0 && o.x < x1 && o.y > y0 && o.y < y1;

    // 預告：落雷、衝刺線、菁英衝擊圈
    for (const z of S.zaps) {
      const f = 1 - z.t / z.T;
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, TAU); ctx.fillStyle = `rgba(255,60,60,${0.1 + 0.2 * f})`; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,110,110,0.9)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r * f, 0, TAU); ctx.fillStyle = 'rgba(255,90,90,0.35)'; ctx.fill();
    }
    ctx.lineCap = 'round';
    for (const e of S.enemies) {
      if (e.type === 'd' && e.state === 1) { ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + e.dx * 200, e.y + e.dy * 200); ctx.lineWidth = 12; ctx.strokeStyle = `rgba(255,70,50,${0.15 + 0.3 * (1 - e.timer / 0.6)})`; ctx.stroke(); }
      else if (e.type === 'E' && e.state === 1) { const f = 1 - e.timer / 0.9; ctx.beginPath(); ctx.arc(e.x, e.y, 105, 0, TAU); ctx.fillStyle = `rgba(255,200,60,${0.08 + 0.2 * f})`; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#ffd34d'; ctx.stroke(); ctx.beginPath(); ctx.arc(e.x, e.y, 105 * f, 0, TAU); ctx.fillStyle = 'rgba(255,200,60,0.25)'; ctx.fill(); }
      else if (e.boss && e.state === 3) { ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + e.dx * 340, e.y + e.dy * 340); ctx.lineWidth = 70; ctx.strokeStyle = `rgba(255,50,90,${0.12 + 0.25 * (1 - e.timer / 0.9)})`; ctx.stroke(); }
    }
    // 電容滿了：顯示放電範圍；蓄力中往內收
    if (p.cap >= p.capMax && !S.over) {
      const R0 = S.d.ultR, f = p.charging ? p.hold / 0.5 : 0;
      ctx.setLineDash([6, 8]); ctx.lineDashOffset = -t * 30; ctx.beginPath(); ctx.arc(p.x, p.y, R0, 0, TAU); ctx.lineWidth = 2; ctx.strokeStyle = `rgba(255,232,90,${0.35 + 0.2 * Math.sin(t * 8)})`; ctx.stroke(); ctx.setLineDash([]);
      if (p.charging) { ctx.beginPath(); ctx.arc(p.x, p.y, R0 * (1 - f) + 16, 0, TAU); ctx.lineWidth = 3 + 5 * f; ctx.strokeStyle = `rgba(255,255,255,${0.4 + 0.6 * f})`; ctx.stroke(); ctx.beginPath(); ctx.arc(p.x, p.y, R0, 0, TAU); ctx.fillStyle = `rgba(255,240,140,${0.12 * f})`; ctx.fill(); }
    }

    // 能量球
    ctx.fillStyle = '#5dffb0'; ctx.beginPath();
    for (const o of S.orbs) if (!o.big && vis(o)) { const s = o.v > 2 ? 4 : 2.8; ctx.moveTo(o.x, o.y - s); ctx.lineTo(o.x + s, o.y); ctx.lineTo(o.x, o.y + s); ctx.lineTo(o.x - s, o.y); }
    ctx.fill();
    for (const o of S.orbs) if (o.big && (o.ttl > 5 || Math.sin(t * 16) > 0)) {
      const s = 11 + Math.sin(t * 6) * 2;
      ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(glowGreen, o.x - 36, o.y - 36, 72, 72); ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.lineTo(o.x + Math.cos(i / 6 * TAU + t) * s, o.y + Math.sin(i / 6 * TAU + t) * s); ctx.closePath();
      ctx.fillStyle = '#eafff3'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#19e58a'; ctx.stroke();
    }

    // 怪
    let boss = null;
    for (const e of S.enemies) {
      if (!vis(e)) continue;
      if (e.boss) { boss = e; continue; }
      const sp = SPR[e.type], img = e.flash > 0 ? sp.white : sp.img;
      if (e.type === 'd' || e.type === 'm') {
        const a = e.type === 'd' && e.state >= 1 && e.state <= 2 ? Math.atan2(e.dy, e.dx) : Math.atan2(p.y - e.y, p.x - e.x), c = Math.cos(a) * k, s = Math.sin(a) * k;
        ctx.setTransform(c, s, -s, c, (e.x - camx) * k, (e.y - camy) * k); ctx.drawImage(img, -sp.half, -sp.half, sp.size, sp.size); ctx.setTransform(k, 0, 0, k, -camx * k, -camy * k);
      } else if (e.type === 'e' && e.state === 1) { ctx.drawImage(sp.white, e.x - sp.half, e.y - sp.half, sp.size, sp.size); }
      else ctx.drawImage(img, e.x - sp.half, e.y - sp.half, sp.size, sp.size);
      if (e.type === 'E') { ctx.fillStyle = '#000a'; ctx.fillRect(e.x - 22, e.y - 36, 44, 5); ctx.fillStyle = '#ffd34d'; ctx.fillRect(e.x - 22, e.y - 36, 44 * clamp(e.hp / e.maxHp, 0, 1), 5); }
    }
    if (boss) drawBoss(boss, t);

    // 敵方子彈：亮粉紅外圈加白心，和我方的黃白閃電分得開
    ctx.fillStyle = '#ff3df2'; ctx.beginPath(); for (const b of S.ebullets) { ctx.moveTo(b.x + 6, b.y); ctx.arc(b.x, b.y, 6, 0, TAU); } ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); for (const b of S.ebullets) { ctx.moveTo(b.x + 2.5, b.y); ctx.arc(b.x, b.y, 2.5, 0, TAU); } ctx.fill();

    // 我方閃電彈
    for (const pass of [0, 1]) {
      ctx.beginPath();
      for (const b of S.bolts) if (!!b.crit === !!pass) { const m = 0.03; ctx.moveTo(b.x - b.vx * m, b.y - b.vy * m); ctx.lineTo(b.x, b.y); }
      ctx.lineWidth = pass ? 5 : 3; ctx.strokeStyle = pass ? '#ffd21f' : '#fff9c2'; ctx.stroke();
    }
    if (S.d.orbit && S.over !== 'dead') for (let i = 0; i < S.d.orbit; i++) {
      const a = S.t * 3.4 + i * TAU / S.d.orbit, x = p.x + Math.cos(a) * S.d.orbitR, y = p.y + Math.sin(a) * S.d.orbitR;
      ctx.beginPath(); ctx.arc(p.x, p.y, S.d.orbitR, a - 0.7, a); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(90,230,255,0.45)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#5ae6ff'; ctx.stroke();
    }

    // 玩家：暗底、青色光暈、白色核心，在暖色怪群裡一眼看得到
    if (S.over !== 'dead') {
      const heat = p.heat / 100, blink = p.invuln > 0 && Math.sin(t * 50) > 0;
      ctx.beginPath(); ctx.arc(p.x, p.y, 25, 0, TAU); ctx.fillStyle = 'rgba(3,6,16,0.55)'; ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(p.hot ? glowHot : glowCyan, p.x - 44, p.y - 44, 88, 88); ctx.globalCompositeOperation = 'source-over';
      const capF = clamp(p.cap / p.capMax, 0, 1), full = capF >= 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, 21, 0, TAU); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, 21, -Math.PI / 2, -Math.PI / 2 + TAU * capF); ctx.lineWidth = full ? 4 + Math.sin(t * 10) * 1.5 : 3; ctx.strokeStyle = full ? '#fff6a0' : '#ffd21f'; ctx.stroke();
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang);
      ctx.fillStyle = '#fff'; ctx.fillRect(4, -3.5, 15, 7); ctx.fillStyle = p.precise ? '#ffe44d' : '#5ae6ff'; ctx.fillRect(15, -3.5, 4, 7);
      ctx.restore();
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fillStyle = blink ? '#ff9a9a' : '#fff'; ctx.fill();
      ctx.lineWidth = 3.5; ctx.strokeStyle = p.hot ? '#ff4a1c' : `rgb(${Math.round(90 + 165 * heat)},${Math.round(230 - 110 * heat)},${Math.round(255 - 215 * heat)})`; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, TAU); ctx.fillStyle = '#0b1530'; ctx.fill();
      // 腳下：血量（綠→紅）與熱量（橘）
      const hp = clamp(p.hp / p.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(p.x - 19, p.y + 28, 38, 5); ctx.fillStyle = hp > 0.5 ? '#4dff88' : hp > 0.25 ? '#ffc93c' : '#ff4545'; ctx.fillRect(p.x - 19, p.y + 28, 38 * hp, 5);
      if (heat > 0.02) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(p.x - 19, p.y + 35, 38, 3); ctx.fillStyle = p.hot ? (Math.sin(t * 30) > 0 ? '#fff' : '#ff4a1c') : '#ff9a3c'; ctx.fillRect(p.x - 19, p.y + 35, 38 * heat, 3); }
      if (full && !p.charging && R.ultHints < 3) label('鬆手放電', p.x, p.y - 32, 13, '#fff6a0');
    }

    // 電弧、碎片、衝擊圈、數字
    ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
    for (const a of R.arcs) {
      const f = a.life / a.max; ctx.beginPath(); for (let i = 0; i < a.pts.length; i += 2) ctx.lineTo(a.pts[i], a.pts[i + 1]);
      ctx.lineWidth = a.wide ? 9 : 6; ctx.strokeStyle = `rgba(80,200,255,${0.4 * f})`; ctx.stroke(); ctx.lineWidth = a.wide ? 3 : 1.8; ctx.strokeStyle = `rgba(255,255,255,${f})`; ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const q of R.parts) { const f = q.life / q.max, c = Math.cos(q.rot) * q.s, s = Math.sin(q.rot) * q.s; ctx.globalAlpha = Math.min(1, f * 2); ctx.fillStyle = q.col; ctx.beginPath(); ctx.moveTo(q.x + c, q.y + s); ctx.lineTo(q.x - s * 0.6, q.y + c * 0.6); ctx.lineTo(q.x - c, q.y - s); ctx.fill(); }
    ctx.globalAlpha = 1;
    for (const g of R.rings) { const f = 1 - g.life / g.max, e = 1 - Math.pow(1 - f, 3); ctx.globalAlpha = 1 - f; ctx.beginPath(); ctx.arc(g.x, g.y, Math.max(1, g.r * e), 0, TAU); ctx.lineWidth = g.lw * (1 - f) + 1; ctx.strokeStyle = g.col; ctx.stroke(); }
    ctx.globalAlpha = 1;
    for (const q of R.texts) { const f = q.life / q.max; ctx.globalAlpha = Math.min(1, f * 2.5); label(q.s, q.x, q.y - (1 - f) * 26, q.size, q.col); }
    ctx.globalAlpha = 1;

    // 以下是貼在螢幕上的資訊
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (R.hurtT > 0 || p.hp < p.maxHp * 0.3) {
      const a = Math.max(R.hurtT / 0.35 * 0.5, p.hp < p.maxHp * 0.3 && !S.over ? 0.22 + 0.1 * Math.sin(t * 6) : 0), g = ctx.createRadialGradient(vw / 2, vh / 2, vh * 0.3, vw / 2, vh / 2, vh * 0.72);
      g.addColorStop(0, 'rgba(255,0,40,0)'); g.addColorStop(1, `rgba(255,0,40,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, vw, vh);
    }
    if (R.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${R.flash})`; ctx.fillRect(0, 0, vw, vh); }
    // 螢幕外的能量包（綠）與大怪（紅）方向
    const arrow = (o, col) => {
      const dx = o.x - p.x, dy = o.y - p.y;
      if (Math.abs(dx) < vw / 2 - 10 && Math.abs(dy) < vh / 2 - 10) return;
      const f = Math.min((vw / 2 - 22) / Math.abs(dx || 1), (vh / 2 - 60) / Math.abs(dy || 1)), x = vw / 2 + dx * f, y = vh / 2 + dy * f, a = Math.atan2(dy, dx);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, 9); ctx.lineTo(-3, 0); ctx.lineTo(-8, -9); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#04081488'; ctx.stroke(); ctx.restore();
    };
    for (const o of S.orbs) if (o.big) arrow(o, '#5dffb0');
    for (const e of S.enemies) if (e.big) arrow(e, e.boss ? '#ff5577' : '#ffd34d');

    const top = (ui.safeTop || 0) / R.scale;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, top, vw, 7); ctx.fillStyle = '#5dffb0'; ctx.fillRect(0, top, vw * clamp(p.xp / p.xpNeed, 0, 1), 7);
    ctx.textBaseline = 'alphabetic';
    label('Lv ' + (p.lvl + 1), 62, top + 30, 15, '#5dffb0', 'left');
    const mm = Math.floor(S.t / 60), ss = Math.floor(S.t % 60);
    label(mm + ':' + String(ss).padStart(2, '0'), vw / 2, top + 30, 18, '#fff');
    label('擊殺 ' + S.stats.kills, vw - 56, top + 30, 13, '#ffd0e2', 'right', 700);
    // 已經拿到的升級：一排小徽章，看得出這局在走哪一套
    let bx = 8; ctx.textAlign = 'center';
    for (const u of UPGRADES) {
      const n = S.st[u.id]; if (!n) continue;
      ctx.fillStyle = HUE[u.hue]; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, top + 40, 17, 17, 4) : ctx.rect(bx, top + 40, 17, 17); ctx.fill();
      ctx.font = `800 11px ${FONT}`; ctx.fillStyle = '#0a0f1e'; ctx.fillText(u.glyph, bx + 8.5, top + 53);
      if (n > 1) { ctx.font = `800 9px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText(n, bx + 8.5, top + 66); }
      bx += 20; if (bx > vw - 70) break;
    }
    if (S.dir.boss && !S.dir.boss.dead) {
      const b = S.dir.boss, f = clamp(b.hp / b.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(24, top + 74, vw - 48, 10); ctx.fillStyle = f < 0.5 ? '#ff2e4f' : '#ff5577'; ctx.fillRect(24, top + 74, (vw - 48) * f, 10);
      ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 1.5; ctx.strokeRect(24, top + 74, vw - 48, 10);
      label('振盪器', vw / 2, top + 100, 12, '#ffd34d');
    }
    if (R.banner) {
      const b = R.banner, a = clamp(Math.min(b.t / 0.15, (1.9 - b.t) / 0.4), 0, 1), s = 1 + Math.max(0, 0.15 - b.t) * 3;
      ctx.globalAlpha = a;
      label(b.text, vw / 2, vh * 0.24, (b.kind === 'boss' ? 44 : 34) * s, {wave: '#ff9a1f', elite: '#ffd34d', boss: '#ff5577', syn: '#fff6a0'}[b.kind] || '#fff', 'center', 900);
      ctx.globalAlpha = 1;
    }
    if (ui.joy && ui.joy.active) {
      const j = ui.joy, s = R.scale;
      ctx.beginPath(); ctx.arc(j.ox / s, j.oy / s, 46, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(j.ox / s + j.x * 46, j.oy / s + j.y * 46, 20, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fill();
    }
  };
  R.resize();
  return R;
}
