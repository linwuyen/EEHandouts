/* 《電流割草》的自動玩家，只給平衡批次與測試用，不進發布包。
 * 三種走法：still 站著不動、random 亂走、smart 會閃避、撿能量、挑時機放電。 */
import {createSim, step, choose, makeRng, SIM_DT} from '../game/swarm/sim.js';

export function makeMover(kind, seed) {
  const rng = makeRng(seed ^ 0x9e3779b9), mem = {t: 0, x: 0, y: 0, side: 1, flip: 0};
  if (kind === 'still') return () => ({x: 0, y: 0});
  if (kind === 'random') return () => {
    if ((mem.t -= SIM_DT) <= 0) { mem.t = 0.4 + rng() * 1.0; const a = rng() * Math.PI * 2, go = rng() < 0.85; mem.x = go ? Math.cos(a) : 0; mem.y = go ? Math.sin(a) : 0; }
    return mem;
  };
  return S => {
    const p = S.p; let fx = 0, fy = 0, inUlt = 0, minD = 1e9;
    for (const e of S.enemies) {
      const dx = p.x - e.x, dy = p.y - e.y, D = Math.hypot(dx, dy) || 1, d = D - e.r - p.r;
      if (D < S.d.ultR * 0.85) inUlt++;
      if (d < minD) minD = d;
      const dash = (e.type === 'd' && (e.state === 1 || e.state === 2)) || (e.boss && e.state >= 3);
      const reach = dash ? 240 : e.big ? 190 : 120;
      if (d < reach) {
        const w = Math.pow((reach - d) / reach, 2) * (e.big ? 3 : 1);
        fx += dx / D * w; fy += dy / D * w;
        if (dash) { const s = (dx * -e.dy + dy * e.dx) > 0 ? 1 : -1; fx += -e.dy * s * w * 2; fy += e.dx * s * w * 2; }
      }
    }
    for (const b of S.ebullets) {
      const dx = p.x - b.x, dy = p.y - b.y, D = Math.hypot(dx, dy) || 1;
      if (D > 120 || dx * b.vx + dy * b.vy < 0) continue;
      const sp = Math.hypot(b.vx, b.vy), nx = -b.vy / sp, ny = b.vx / sp, s = dx * nx + dy * ny > 0 ? 1 : -1, w = (120 - D) / 120 * 1.5;
      fx += nx * s * w; fy += ny * s * w;
    }
    for (const z of S.zaps) {
      const dx = p.x - z.x, dy = p.y - z.y, D = Math.hypot(dx, dy) || 1;
      if (D < z.r + 24) { const w = 2.5; fx += (D < 2 ? mem.side : dx / D) * w; fy += (D < 2 ? 0 : dy / D) * w; }
    }
    if (p.cap >= p.capMax && ((inUlt >= Math.min(14, 4 + S.t / 15) && minD > 16) || p.charging)) return {x: 0, y: 0};
    let gx = 0, gy = 0, best = 1e9;
    for (const o of S.orbs) {
      const d = Math.hypot(o.x - p.x, o.y - p.y) / (o.big ? 3 : 1);
      if (d < best && d < 260) { best = d; gx = o.x - p.x; gy = o.y - p.y; }
    }
    const gm = Math.hypot(gx, gy) || 1; gx /= gm; gy /= gm;
    const danger = Math.hypot(fx, fy);
    if ((mem.flip -= SIM_DT) <= 0) { mem.flip = 2 + rng() * 3; mem.side = -mem.side; }
    let x, y;
    if (danger > 0.04) { const k = Math.min(1, danger * 3); x = fx / danger * k + -fy / danger * 0.45 * mem.side * k + gx * (1 - k * 0.7); y = fy / danger * k + fx / danger * 0.45 * mem.side * k + gy * (1 - k * 0.7); }
    else { x = gx; y = gy; }
    const m = Math.hypot(x, y);
    return m > 0.01 ? {x: x / m, y: y / m} : {x: 0, y: 0};
  };
}

export const ROUTES = {
  random: [],
  arc: ['chain', 'phase', 'ind', 'kp'],
  heat: ['liquid', 'sink', 'oc', 'xf'],
  cap: ['cap', 'surge', 'static', 'mag'],
  blast: ['dead', 'gnd', 'oc', 'fuse'],
  pierce: ['ind', 'xf', 'ki', 'kp'],
  orbit: ['orbit', 'gnd', 'regen', 'mag'],
};
export function makePicker(route, seed) {
  const rng = makeRng(seed ^ 0x51ed270b), want = ROUTES[route];
  return S => { for (const id of want) { const i = S.choices.indexOf(id); if (i >= 0) return i; } return (rng() * S.choices.length) | 0; };
}

/* 跑完一局（或到 limit 秒）。onStep 可以拿來截取中途狀態。 */
export function playRun(seed, mover = 'smart', route = 'random', limit = 420, onStep) {
  const S = createSim(seed), move = makeMover(mover, seed), pick = makePicker(route, seed);
  while (!S.over && S.t < limit) {
    if (S.choices) choose(S, pick(S));
    step(S, move(S));
    if (onStep) onStep(S);
    S.events.length = 0;
  }
  return S;
}
