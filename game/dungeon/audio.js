/* 《過衝巨像》的聲音：全部用 Web Audio 即時合成，第一次觸碰後才啟動。
 * 四層：機房低鳴、首領的「嗓音」（音高跟著波形走，過衝聽得見）、過流升頻、打擊音效。 */
const GAP = {shot: 0.05, hitE: 0.04, hurt: 0.1, nocast: 0.15, slamHit: 0.08, block: 0.1};

export function createAudio() {
  const A = {ctx: null, out: null, muted: false, last: {}, noiseBuf: null, hush: 1, beat: 0, beatT: 0};
  try { A.muted = localStorage.getItem('dungeon-muted') === '1'; } catch { /* 沒有儲存空間也照玩 */ }
  let c, amb, voice, voiceG, whine, whineG, ambG, sfx, heavyG;

  A.unlock = () => {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      c = A.ctx = new AC();
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
      A.out = c.createGain(); A.out.gain.value = A.muted ? 0 : 0.8; A.out.connect(comp); comp.connect(c.destination);
      sfx = c.createGain(); sfx.connect(A.out);
      const n = c.sampleRate, buf = A.noiseBuf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      // 機房低鳴：兩個略微失諧的低頻 + 濾過的雜訊
      ambG = c.createGain(); ambG.gain.value = 0; ambG.connect(A.out);
      for (const [f, v, type] of [[50, 0.12, 'sine'], [50.6, 0.1, 'sine'], [100.3, 0.03, 'triangle']]) { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(ambG); o.start(); }
      const ns = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain(); ns.buffer = buf; ns.loop = true; nf.type = 'lowpass'; nf.frequency.value = 260; ng.gain.value = 0.05; ns.connect(nf); nf.connect(ng); ng.connect(ambG); ns.start();
      // 首領嗓音
      voice = c.createOscillator(); voice.type = 'sawtooth'; voice.frequency.value = 55;
      const vf = c.createBiquadFilter(); vf.type = 'lowpass'; vf.frequency.value = 420; vf.Q.value = 4; A.voiceF = vf;
      voiceG = c.createGain(); voiceG.gain.value = 0; voice.connect(vf); vf.connect(voiceG); voiceG.connect(A.out); voice.start();
      // 過流升頻
      whine = c.createOscillator(); whine.type = 'square'; whine.frequency.value = 200;
      const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 1400; wf.Q.value = 2;
      whineG = c.createGain(); whineG.gain.value = 0; whine.connect(wf); wf.connect(whineG); whineG.connect(A.out); whine.start();
      // 重場的悶壓
      const ho = c.createOscillator(); ho.type = 'sine'; ho.frequency.value = 36; heavyG = c.createGain(); heavyG.gain.value = 0; ho.connect(heavyG); heavyG.connect(A.out); ho.start();
      c.resume().catch(() => {});
    } catch { A.ctx = null; }
  };
  A.setMuted = m => { A.muted = m; if (A.out) A.out.gain.value = m ? 0 : 0.8; try { localStorage.setItem('dungeon-muted', m ? '1' : '0'); } catch { /* 同上 */ } };
  A.suspend = on => { if (A.ctx) (on ? A.ctx.suspend() : A.ctx.resume()).catch(() => {}); };

  function tone(f, f2, dur, type, vol, delay = 0) {
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, f1, f2, kind = 'lowpass', delay = 0) {
    const t = c.currentTime + delay, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = A.noiseBuf; s.loop = true; fl.type = kind; fl.Q.value = 0.8;
    fl.frequency.setValueAtTime(f1, t); fl.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(sfx); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  /** 每格畫面呼叫：讓持續的聲音層跟著模擬狀態走。 */
  A.track = (S, dt) => {
    if (!c || c.state !== 'running') return;
    const now = c.currentTime, B = S.boss, fight = S.stage === 'boss' || S.stage === 'boss2', intro = S.stage === 'bossIntro' || S.stage === 'boss2Intro';
    const quiet = S.stage === 'collapse' || S.stage === 'collapse2' ? (S.stageT > 2.6 ? 0 : 1) : S.stage === 'loot' ? 0.25 : 1;   // 垮掉後的安靜
    A.hush += (quiet - A.hush) * Math.min(1, dt * 6);
    ambG.gain.setTargetAtTime(0.9 * A.hush, now, 0.1);
    let vg = 0, vf = 55, wg = 0, wf = 200, hg = 0;
    if (B && (fight || intro || S.stage === 'dead' || S.stage === 'collapse' || S.stage === 'collapse2')) {
      const v = B.plant.v, falling = S.stage === 'collapse' || S.stage === 'collapse2';
      vf = 55 * Math.max(0.3, v) * (B.enh ? 1.12 : 1) * (falling ? Math.max(0.2, 1 - S.stageT * 0.35) : 1);
      vg = (0.05 + Math.min(0.2, Math.abs(v - 1) * 0.42) + (B.phase - 1) * 0.012) * (falling ? Math.max(0, 1 - S.stageT / 2.6) : 1) * (B.stun > 0 ? 0.4 : 1);
      A.voiceF.frequency.setTargetAtTime(300 + Math.max(0, v - 1) * 2600 + (B.phase - 1) * 120, now, 0.05);
      if (B.cur > 0.02 && fight) { wg = 0.02 + B.cur * 0.06; wf = 180 + B.cur * B.cur * 1500; }
      if (S.p.heavy) hg = 0.3;
    }
    for (const e of S.enemies) if (e.kind === 'sentry' && e.state === 'ramp') { wg = Math.max(wg, 0.02 + e.cur * 0.05); wf = Math.max(wf, 220 + e.cur * e.cur * 1300); }
    voice.frequency.setTargetAtTime(vf, now, 0.03); voiceG.gain.setTargetAtTime(vg * A.hush, now, 0.06);
    whine.frequency.setTargetAtTime(wf, now, 0.03); whineG.gain.setTargetAtTime(wg, now, 0.04);
    heavyG.gain.setTargetAtTime(hg, now, 0.15);
    // 戰鬥心跳：階段越後面越快
    if (fight && B && B.trans <= 0) {
      A.beatT -= dt;
      if (A.beatT <= 0) { const bpm = (B.enh ? 126 : 96) + B.phase * 12; A.beatT += 60 / bpm; A.beat++;
        if (A.beat % 2 === 0) { tone(72, 38, 0.16, 'sine', 0.3); } else noise(0.04, 0.05, 6000, 3000, 'highpass');
        if (A.beat % 8 === 6) tone(B.enh ? 147 : 110, B.enh ? 147 : 110, 0.2, 'triangle', 0.07); }
    } else A.beatT = 0.2;
  };

  A.play = (name, e = {}) => {
    if (!A.ctx || A.muted || c.state !== 'running') return;
    const now = c.currentTime;
    if (GAP[name] && now - (A.last[name] || 0) < GAP[name]) return;
    A.last[name] = now;
    switch (name) {
      case 'shot': if (e.power) { tone(180, 50, 0.35, 'sawtooth', 0.3); noise(0.3, 0.3, 7000, 300); tone(900, 1800, 0.12, 'square', 0.08); } else tone(e.near ? 760 : 620, e.near ? 280 : 240, 0.06, 'square', e.near ? 0.05 : 0.035); break;
      case 'hitE': noise(0.04, 0.07, 3000, 900); break;
      case 'hitB': if (e.big) { tone(95, 45, 0.22, 'sine', 0.4); noise(0.16, 0.25, 2400, 300); } break;
      case 'killE': tone(e.kind === 'crawler' ? 420 : 200, 60, 0.18, 'triangle', 0.16); noise(0.12, 0.12, 5000, 500); break;
      case 'cast': if (e.skill === 'control') { tone(700, 180, 0.4, 'sine', 0.2); tone(1050, 270, 0.4, 'sine', 0.1); noise(0.3, 0.06, 800, 4000, 'bandpass'); } else if (e.skill === 'shield') { tone(520, 1040, 0.09, 'triangle', 0.18); noise(0.12, 0.08, 9000, 5000, 'highpass'); } break;
      case 'nocast': tone(140, 110, 0.09, 'square', 0.07); break;
      case 'slamTele': tone(190, 150, 0.25, 'sawtooth', 0.045); break;
      case 'slamHit': tone(70, 30, 0.3, 'sine', 0.5); noise(0.22, 0.3, 1500, 120); break;
      case 'surgeWind': tone(160, 520, e.dur || 0.9, 'sawtooth', 0.11); noise(e.dur || 0.9, 0.05, 400, 5000, 'bandpass'); break;
      case 'springWind': tone(240, 640, 1.0, 'triangle', 0.1); break;
      case 'burst': case 'springBurst': noise(0.5, 0.5, 9000, 200); tone(1400, 60, 0.45, 'sawtooth', 0.3); tone(60, 30, 0.5, 'sine', 0.5); break;
      case 'stabilize': tone(392, 392, 0.5, 'sine', 0.16); tone(587, 587, 0.5, 'sine', 0.13, 0.05); tone(784, 784, 0.6, 'sine', 0.1, 0.1); noise(0.25, 0.1, 6000, 500); break;
      case 'ocBlast': case 'sentryBlast': if (e.res === 'perfect') break; noise(0.4, e.res === 'hit' ? 0.5 : 0.25, 8000, 150); tone(2000, 90, 0.3, 'square', 0.16); tone(50, 28, 0.5, 'sine', 0.5); break;
      case 'perfect': tone(1318, 1318, 0.5, 'triangle', 0.22); tone(1976, 1976, 0.6, 'sine', 0.16, 0.04); tone(2637, 2637, 0.7, 'sine', 0.1, 0.08); noise(0.2, 0.3, 10000, 3000, 'highpass'); tone(120, 50, 0.3, 'sine', 0.4, 0.02); break;
      case 'block': tone(320, 260, 0.14, 'triangle', 0.2); noise(0.1, 0.12, 4000, 1500, 'bandpass'); break;
      case 'hurt': tone(170, 60, 0.2, 'square', e.heavy ? 0.3 : 0.16); if (e.heavy) noise(0.2, 0.2, 1200, 200); break;
      case 'loadTele': tone(90, 60, 1.2, 'sawtooth', 0.12); tone(45, 40, 1.3, 'sine', 0.3); break;
      case 'loadOn': tone(60, 28, 0.6, 'sine', 0.55); noise(0.5, 0.25, 500, 80); break;
      case 'loadOff': tone(200, 800, 0.25, 'sine', 0.1); break;
      case 'beamHit': noise(0.15, 0.25, 6000, 1500, 'bandpass'); tone(900, 300, 0.15, 'sawtooth', 0.12); break;
      case 'phase': tone(55, 110, 1.6, 'sawtooth', 0.28); noise(1.6, 0.25, 200, 6000, 'bandpass'); [0, 0.5, 1.0].forEach(d => tone(65, 40, 0.4, 'sine', 0.4, d)); break;
      case 'bossIntro': case 'boss2Intro': tone(30, 62, 2.0, 'sawtooth', 0.3); noise(2.0, 0.2, 100, 3000, 'lowpass'); [0.3, 0.9, 1.5].forEach(d => tone(82, 41, 0.5, 'sine', 0.45, d)); if (name === 'boss2Intro') tone(220, 880, 1.8, 'square', 0.05); break;
      case 'bossDown': tone(220, 30, 2.4, 'sawtooth', 0.35); noise(2.4, 0.4, 6000, 60); [0.3, 0.8, 1.2, 1.7, 2.1].forEach(d => { tone(90, 30, 0.35, 'sine', 0.5, d); noise(0.25, 0.3, 2500, 200, 'lowpass', d); }); break;
      case 'loot': [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, f, 0.7, 'sine', 0.13, i * 0.11)); noise(1.2, 0.06, 3000, 12000, 'highpass'); break;
      case 'equip': tone(196, 98, 0.5, 'sawtooth', 0.2); noise(0.4, 0.25, 300, 7000); [392, 587, 784, 1175].forEach((f, i) => tone(f, f, 0.4, 'triangle', 0.15, 0.05 + i * 0.07)); break;
      case 'drop': tone(880, 1320, 0.3, 'sine', 0.14); break;
      case 'pickup': [523, 784, 1046].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.18, i * 0.08)); break;
      case 'gate': tone(60, 45, 0.9, 'sawtooth', 0.18); noise(0.9, 0.14, 900, 200); break;
      case 'dead': tone(330, 40, 1.2, 'sawtooth', 0.3); noise(0.9, 0.25, 2500, 80); break;
      case 'win': [392, 494, 587, 784, 988, 1175].forEach((f, i) => tone(f, f, 0.6, 'triangle', 0.16, i * 0.12)); break;
      case 'adds': tone(300, 200, 0.2, 'square', 0.08); break;
      case 'sentryRamp': break;
    }
  };
  return A;
}
