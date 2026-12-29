/* 《電流割草》音效：全部用 Web Audio 即時合成，第一次觸碰後才啟動。 */
const PENTA = [0, 2, 4, 7, 9];
const GAP = {shoot: 0.06, kill: 0.028, orb: 0.03, hurt: 0.12, crit: 0.05, chain: 0.05, zap: 0.1, eshot: 0.1};

export function createAudio() {
  const A = {ctx: null, out: null, muted: false, last: {}, combo: 0, comboT: 0, orbN: 0, orbT: 0, noiseBuf: null};
  try { A.muted = localStorage.getItem('swarm-muted') === '1'; } catch { /* 沒有儲存空間也照玩 */ }

  A.unlock = () => {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const c = A.ctx = new AC();
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6;
      A.out = c.createGain(); A.out.gain.value = A.muted ? 0 : 0.7;
      A.out.connect(comp); comp.connect(c.destination);
      const n = c.sampleRate * 1, buf = A.noiseBuf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      c.resume().catch(() => {});
    } catch { A.ctx = null; }
  };
  A.setMuted = m => {
    A.muted = m;
    if (A.out) A.out.gain.value = m ? 0 : 0.7;
    try { localStorage.setItem('swarm-muted', m ? '1' : '0'); } catch { /* 同上 */ }
  };
  A.suspend = on => { if (A.ctx) (on ? A.ctx.suspend() : A.ctx.resume()).catch(() => {}); };

  function tone(f, f2, dur, type, vol, delay = 0) {
    const c = A.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(A.out); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, f1, f2, kind = 'lowpass', delay = 0) {
    const c = A.ctx, t = c.currentTime + delay, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = A.noiseBuf; s.loop = true; fl.type = kind; fl.Q.value = 0.8;
    fl.frequency.setValueAtTime(f1, t); fl.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(A.out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  const note = (step, base) => base * Math.pow(2, (PENTA[step % 5] + 12 * Math.floor(step / 5)) / 12);

  /* 由模擬事件觸發。同名音效有最短間隔，怪再多也不會糊成一片。 */
  A.play = (name, v) => {
    if (!A.ctx || A.muted || A.ctx.state !== 'running') return;
    const now = A.ctx.currentTime;
    if (GAP[name] && now - (A.last[name] || 0) < GAP[name]) return;
    A.last[name] = now;
    switch (name) {
      case 'shoot': tone(880, 300, 0.05, 'square', 0.035); break;
      case 'kill':   // 連殺越多，音越高
        if (now - A.comboT > 0.7) A.combo = 0;
        A.comboT = now; A.combo = Math.min(A.combo + 1, 19);
        tone(note(A.combo, 220), note(A.combo, 220) * 0.7, 0.09, 'triangle', 0.13); noise(0.05, 0.06, 5000, 800); break;
      case 'orb':
        if (now - A.orbT > 0.5) A.orbN = 0;
        A.orbT = now; A.orbN = Math.min(A.orbN + 1, 14);
        tone(note(A.orbN, 660), note(A.orbN, 660) * 1.02, 0.06, 'sine', 0.07); break;
      case 'cellGet': tone(523, 1046, 0.18, 'sine', 0.2); tone(784, 1568, 0.22, 'sine', 0.14, 0.06); break;
      case 'crit': tone(1500, 500, 0.12, 'sawtooth', 0.09); break;
      case 'chain': noise(0.09, 0.07, 9000, 2500, 'bandpass'); break;
      case 'level': [0, 2, 4, 5].forEach((s, i) => tone(note(s + 5, 262), note(s + 5, 262), 0.16, 'triangle', 0.2, i * 0.055)); break;
      case 'pick': tone(196, 98, 0.35, 'sawtooth', 0.16); noise(0.35, 0.22, 300, 6000); tone(784, 1568, 0.2, 'sine', 0.12, 0.03); break;
      case 'synergy': [0, 2, 4, 7, 9].forEach((s, i) => tone(note(s + 5, 330), note(s + 5, 330), 0.22, 'sine', 0.16, 0.1 + i * 0.05)); break;
      case 'ultStart': tone(90, 900, 0.5, 'sawtooth', 0.12); noise(0.5, 0.08, 400, 7000, 'bandpass'); break;
      case 'ult': tone(140, 32, 0.7, 'sine', 0.5); noise(0.6, 0.4, 9000, 200); for (let i = 0; i < 5; i++) noise(0.05, 0.2, 8000, 3000, 'highpass', 0.05 + i * 0.045); break;
      case 'overheat': noise(0.5, 0.16, 6000, 900, 'highpass'); tone(400, 120, 0.3, 'square', 0.05); break;
      case 'cool': tone(500, 900, 0.1, 'sine', 0.06); break;
      case 'shootThrough': tone(200, 40, 0.4, 'sawtooth', 0.3); noise(0.4, 0.3, 4000, 150); break;
      case 'nova': noise(0.2, 0.2, 5000, 400); break;
      case 'hurt': tone(150, 55, 0.16, 'square', 0.22); break;
      case 'fuse': tone(1200, 60, 0.6, 'sawtooth', 0.3); noise(0.5, 0.3, 8000, 100); break;
      case 'banner': tone(330, 330, 0.12, 'square', 0.09); tone(247, 247, 0.2, 'square', 0.09, 0.14); break;
      case 'boss': [0, 1, 2].forEach(i => tone(82, 78, 0.35, 'sawtooth', 0.22, i * 0.4)); break;
      case 'zap': noise(0.14, 0.2, 9000, 700); tone(900, 90, 0.12, 'sawtooth', 0.1); break;
      case 'eshot': tone(300, 200, 0.08, 'square', 0.04); break;
      case 'bossDash': tone(70, 220, 0.5, 'sawtooth', 0.2); break;
      case 'dead': tone(440, 40, 1.0, 'sawtooth', 0.28); noise(0.8, 0.25, 3000, 80); break;
      case 'win': [0, 2, 4, 5, 7, 9, 10].forEach((s, i) => tone(note(s, 262), note(s, 262), 0.3, 'triangle', 0.2, i * 0.09)); noise(1.0, 0.3, 200, 9000); break;
    }
  };
  return A;
}
