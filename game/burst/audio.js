/* 即時合成的音效（Web Audio）。第一次觸碰後才建立；沒有聲音時遊戲照常運作。 */

const SCALE = [0, 2, 4, 7, 9];
const noteHz = n => 262 * Math.pow(2, (Math.floor(n / 5) * 12 + SCALE[((n % 5) + 5) % 5]) / 12);

export function createAudio() {
  let ctx = null, master = null, muted = false, noise = null, drone = null, riser = null;

  function build() {
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.18;
    master.connect(comp); comp.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 光束的持續音：越準濾波器開得越大、聲音越厚。
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 180; filter.Q.value = 3;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const oscs = [['sawtooth', 1, 0.5], ['sawtooth', 1.498, 0.3], ['square', 2.005, 0.16], ['sine', 0.5, 0.7]].map(([type, ratio, level]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = 55 * ratio; g.gain.value = level;
      o.connect(g); g.connect(ratio === 0.5 ? gain : filter); o.start();
      return {o, ratio};
    });
    filter.connect(gain); gain.connect(master);
    const crackle = ctx.createBufferSource(); crackle.buffer = noise; crackle.loop = true;
    const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 2600; cf.Q.value = 0.8;
    const cg = ctx.createGain(); cg.gain.value = 0;
    crackle.connect(cf); cf.connect(cg); cg.connect(master); crackle.start();
    drone = {filter, gain, oscs, cg};
  }
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try { ctx = new AC(); build(); } catch (e) { ctx = null; return false; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }
  const live = () => ctx && ctx.state === 'running' && !muted;

  function tone(type, f0, f1, dur, level, when = 0, attack = 0.005) {
    if (!live()) return;
    const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }
  function burst(freq0, freq1, dur, level, when = 0, q = 0.7, type = 'bandpass') {
    if (!live()) return;
    const t = ctx.currentTime + when, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.03);
  }

  return {
    ensure,
    get muted() { return muted; },
    setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.02); },
    /* 每幀呼叫：accuracy 0–1、heat 0–1、volts、active（光束是否在場）。 */
    frame(accuracy, heat, volts, active) {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime, base = 55 * Math.sqrt(Math.max(0.3, volts / 24));
      for (const {o, ratio} of drone.oscs) o.frequency.setTargetAtTime(base * ratio * (ratio > 1.4 && ratio < 1.6 ? 1 + (1 - accuracy) * 0.04 : 1), t, 0.03);
      drone.filter.frequency.setTargetAtTime(170 + 2300 * accuracy * accuracy, t, 0.05);
      drone.gain.gain.setTargetAtTime(active ? 0.07 + 0.11 * accuracy : 0, t, 0.06);
      drone.cg.gain.setTargetAtTime(active ? heat * heat * 0.22 : 0, t, 0.05);
    },
    tick(near) { tone('square', near ? 1320 : 990, near ? 1320 : 990, 0.05, 0.06); },
    whoosh(up) { burst(up ? 300 : 2400, up ? 2400 : 300, 0.28, 0.16, 0, 1.4); },
    catchNote(combo, grade) {
      if (grade === 2) {
        const n = Math.min(combo, 22);
        tone('triangle', noteHz(n), noteHz(n), 0.32, 0.3); tone('sine', noteHz(n + 2), noteHz(n + 2), 0.36, 0.16, 0.03);
        tone('sine', 150, 60, 0.16, 0.4); burst(5000, 2500, 0.08, 0.1);
      } else if (grade === 1) tone('triangle', 196, 196, 0.14, 0.14);
      else { tone('sawtooth', 110, 52, 0.3, 0.22); burst(900, 200, 0.2, 0.16); }
    },
    full() { [0, 2, 4].forEach((n, i) => tone('triangle', noteHz(n + 5), noteHz(n + 5), 0.3, 0.16, i * 0.06)); },
    chargeStart() {
      if (!live() || riser) return;
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), trem = ctx.createOscillator(), tg = ctx.createGain(), t = ctx.currentTime;
      o.type = 'sawtooth'; o2.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(720, t + 1.1);
      o2.frequency.setValueAtTime(45, t); o2.frequency.exponentialRampToValueAtTime(110, t + 1.1);
      trem.frequency.setValueAtTime(6, t); trem.frequency.linearRampToValueAtTime(28, t + 1.1); tg.gain.value = 0.05;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.13, t + 0.9);
      trem.connect(tg); tg.connect(g.gain); o.connect(g); o2.connect(g); g.connect(master); o.start(); o2.start(); trem.start();
      riser = {o, o2, trem, g};
    },
    chargeStop() {
      if (!riser) return;
      const {o, o2, trem, g} = riser, t = ctx.currentTime; riser = null;
      g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.015);
      for (const n of [o, o2, trem]) n.stop(t + 0.12);
    },
    /* 釋放：低頻衝擊、噪音爆開、往上的琶音一格一格亮。 */
    release(level, district, grand) {
      tone('sine', 120, 28, 0.9, 0.85); tone('sine', 62, 31, 1.3, 0.5, 0.02);
      burst(7000, 300, 0.5, 0.4, 0, 0.5); burst(200, 60, 0.7, 0.5, 0, 0.6, 'lowpass');
      const root = district * 2, count = grand ? 12 : 7;
      for (let i = 0; i < count; i++) {
        tone('triangle', noteHz(root + i), noteHz(root + i), 0.3, 0.17, 0.14 + i * 0.085);
        tone('sine', noteHz(root + i + 5), noteHz(root + i + 5), 0.24, 0.07, 0.14 + i * 0.085);
      }
      const end = 0.14 + count * 0.085;
      [0, 2, 4, 7].forEach(n => tone('sawtooth', noteHz(root + n) / 2, noteHz(root + n) / 2, grand ? 1.6 : 0.9, 0.06 + level * 0.03, end, 0.03));
    },
    blow() {
      tone('sine', 160, 22, 1.4, 0.9); tone('sawtooth', 420, 30, 0.9, 0.3);
      burst(6000, 120, 1.1, 0.6, 0, 0.4); burst(300, 40, 1.6, 0.6, 0, 0.5, 'lowpass');
      for (let i = 0; i < 9; i++) burst(3000 + Math.random() * 4000, 1500, 0.05, 0.25, 0.15 + Math.random() * 1.2, 2);
    },
    dawn(districts) { [0, 2, 4, 7, 9].forEach((n, i) => tone('triangle', noteHz(n + districts), noteHz(n + districts), 1.6, 0.13, i * 0.11, 0.05)); tone('sine', 65, 65, 2.2, 0.3, 0, 0.3); },
    install() { [0, 4, 7, 9, 12].forEach((n, i) => tone('square', noteHz(n), noteHz(n), 0.16, 0.09, i * 0.07)); tone('sine', 90, 45, 0.5, 0.5, 0.35); },
    ui() { tone('triangle', 660, 660, 0.07, 0.1); }
  };
}
