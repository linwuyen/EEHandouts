// 感測、保護與輸出控制章的互動圖解。markup 與韌體實作章共用；數值全部由 model.js 計算。
import { fmt, linear } from '../measure/viz-util.js';
import { slider, frame, readout, bindSliders, setter, setStatus } from '../embedded/labs.js';
import {
  senseChain, SENSE, remoteSense, REMOTE, enableChain, currentTrip, faultJudge, CHECK_MS, RISE_MS, EVENT_MS, SPIKE_MS,
  rampSteps, rampRun, fanState, FAN,
} from './model.js';

const buttons = (key, label, items) =>
  `<div class="viz-controls" role="group" aria-label="${label}">${items.map(([id, text]) => `<button type="button" data-${key}="${id}">${text}</button>`).join('')}</div>`;
const statusBox = '<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>';
// 一組互斥按鈕；state[key] 改變後重畫。
function bindChoice(root, key, state, draw) {
  const all = [...root.querySelectorAll(`[data-${key}]`)];
  const paint = () => all.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[key] === state[key])));
  all.forEach((b) => b.addEventListener('click', () => { state[key] = b.dataset[key]; paint(); draw(); }));
  paint();
}
const path = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
const text = (x, y, s, extra = '') => `<text x="${x}" y="${y}" font-size="13" ${extra}>${s}</text>`;

export function senseLab(host) {
  const state = { load: 'none' };
  const loads = { none: Infinity, k20: 20000, k2: 2000 };
  host.innerHTML = frame('sense', 'LAB · 電流感測鏈', '從安培走到 ADC，再算回安培',
    `感測器匝數比 ${SENSE.ratio}，放大 ${SENSE.gain} 倍，中央電壓 ${SENSE.refV} V。韌體一律用設計值 ${SENSE.burdenOhm} Ω 反算；把實際電阻改掉，看讀值差多少。`,
    `<div class="viz-controls">${slider('amps', '一次側電流', -70, 70, 5, 40, 'A')}${slider('burdenOhm', '實際量測電阻', 40, 60, 1, 50, 'Ω')}</div>
${buttons('load', '下一級輸入電阻', [['none', '下一級不影響'], ['k20', '輸入 20 kΩ'], ['k2', '輸入 2 kΩ']])}
<svg viewBox="0 0 560 210" role="img" aria-label="一次側電流與 ADC 電壓的關係"></svg>
${readout([['ma', '感測器輸出'], ['sv', '量測電阻電壓'], ['adc', 'ADC 電壓'], ['read', '韌體算回的電流']])}${statusBox}`);
  const set = setter(host), x = linear([-70, 70], [46, 546]), y = linear([0, 3.3], [178, 16]);
  let last = null;
  const draw = (v = last) => {
    last = v;
    const opt = { ...v, loadOhm: loads[state.load] }, s = senseChain(opt);
    const line = Array.from({ length: 141 }, (_, k) => k - 70).map((a) => [x(a), y(senseChain({ ...opt, amps: a }).adcV)]);
    host.querySelector('svg').innerHTML = `<path d="M46 16V178H546" fill="none" stroke="#9db0a5"/><path d="M46 ${y(1.65)}H546M${x(0)} 16V178" stroke="#d5dfd2" stroke-dasharray="4 4"/>
<path d="${path(line)}" fill="none" stroke="#146b5d" stroke-width="2.5"/><circle cx="${x(v.amps)}" cy="${y(s.adcV)}" r="6" fill="${s.clipped ? '#b5483a' : '#d9822b'}"/>
${text(4, 22, '3.3 V')}${text(4, y(1.65) + 4, '1.65')}${text(12, 182, '0 V')}${text(46, 202, '−70 A')}${text(x(0), 202, '0', 'text-anchor="middle"')}${text(546, 202, '+70 A', 'text-anchor="end"')}`;
    set('ma', `${fmt(s.mA, 1)} mA`); set('sv', `${fmt(s.senseV, 3)} V`); set('adc', `${fmt(s.adcV, 3)} V`); set('read', `${fmt(s.readA, 1)} A`);
    const err = s.readA - v.amps;
    setStatus(host, s.clipped || Math.abs(err) > 0.5 ? 'bad' : 'ok', s.clipped ? 'ADC 頂到量測範圍的邊界，真正的電流可能更大，這個讀值不能用。'
      : Math.abs(err) > 0.5 ? `讀值差 ${fmt(err, 1)} A。畫面看起來正常，只有和電流表比對才會發現。` : '讀值和實際電流相符。');
  };
  bindSliders(host, draw);
  bindChoice(host, 'load', state, () => draw());
}

export function remoteLab(host) {
  const state = { sense: 'local', clamp: '1' };
  host.innerHTML = frame('remote', 'LAB · 遠端量測', '負載端真的有 12 V 嗎？',
    `設定 ${REMOTE.setV} V。補償上限 ${REMOTE.maxCompV} V，端子過電壓保護 ${REMOTE.ovpV} V。這裡只算穩定後的結果。`,
    `<div class="viz-controls">${slider('amps', '負載電流', 0, 40, 1, 20, 'A')}${slider('wireMohm', '單程導線電阻', 0, 30, 1, 15, 'mΩ')}</div>
${buttons('sense', '量測方式', [['local', '在端子量'], ['remote', '在負載量'], ['broken', '在負載量，但線斷了']])}
${buttons('clamp', '補償上限', [['1', '有補償上限'], ['0', '沒有上限']])}
<svg viewBox="0 0 560 130" role="img" aria-label="電源端子與負載端的電壓"></svg>
${readout([['drop', '導線壓降'], ['term', '端子電壓'], ['loadv', '負載電壓']])}${statusBox}`);
  const set = setter(host), w = linear([10, 14], [150, 540]);
  let last = null;
  const draw = (v = last) => {
    last = v;
    const r = remoteSense({ ...v, remote: state.sense !== 'local', broken: state.sense === 'broken', clamp: state.clamp === '1' });
    const bar = (row, name, volts, color) => `${text(8, row + 21, name)}<rect x="150" y="${row}" width="${Math.max(0, w(Math.max(10, volts)) - 150)}" height="30" rx="4" fill="${color}"/>`;
    host.querySelector('svg').innerHTML = `${bar(12, '電源端子', r.terminal, '#cfe0ef')}${bar(54, '負載', r.load, '#cfe5d3')}
<path d="M${w(12)} 6V92" stroke="#146b5d" stroke-dasharray="4 4"/><path d="M${w(REMOTE.ovpV)} 6V92" stroke="#b5483a" stroke-dasharray="4 4"/>
${text(150, 114, '10 V')}${text(w(12), 114, '設定 12 V', 'text-anchor="middle"')}${text(w(REMOTE.ovpV), 114, `過電壓 ${REMOTE.ovpV} V`, 'text-anchor="middle"')}`;
    set('drop', `${fmt(r.drop, 2)} V`); set('term', `${fmt(r.terminal, 2)} V`); set('loadv', `${fmt(r.load, 2)} V`);
    const off = Math.abs(r.load - REMOTE.setV) > 0.12;
    setStatus(host, r.tripped || off ? 'bad' : 'ok', r.tripped ? '輸出一路升高，端子過電壓保護動作，已關閉。'
      : state.sense === 'broken' ? '量測線斷了：輸出停在補償上限，沒有失控，但負載電壓沒有人在管。'
        : r.limited ? '需要的補償超過上限，負載電壓仍然偏低；要換粗線或縮短導線。'
          : off ? '導線吃掉的電壓沒有補回來，負載偏低。' : '負載端接近 12 V。');
  };
  bindSliders(host, draw);
  bindChoice(host, 'sense', state, () => draw());
  bindChoice(host, 'clamp', state, () => draw());
}

export function logicLab(host) {
  const state = { pin: 'float', pull: 'none', invert: '0' };
  host.innerHTML = frame('logic', 'LAB · 啟動線', '程式還沒跑，功率級是開還是關？',
    '控制腳經過外部電阻，可能再經過一級反相，最後高電位讓功率級打開。',
    `${buttons('pin', '控制腳狀態', [['float', '剛重置（不輸出）'], ['high', '輸出高'], ['low', '輸出低']])}
${buttons('pull', '外部電阻', [['none', '沒有電阻'], ['up', '電阻接高'], ['down', '電阻接地']])}
${buttons('invert', '中間電路', [['0', '不反相'], ['1', '有一級反相']])}
${readout([['level', '控制線電位'], ['final', '致能腳電位'], ['stage', '功率級']])}${statusBox}`);
  const set = setter(host), names = { high: '高', low: '低' };
  const draw = () => {
    const invert = state.invert === '1', r = enableChain({ ...state, invert });
    set('level', names[r.level] ?? '不確定');
    set('final', r.state === 'unknown' ? '不確定' : r.state === 'on' ? '高' : '低');
    set('stage', { on: '開', off: '關', unknown: '不確定' }[r.state]);
    const safe = enableChain({ pin: 'float', pull: state.pull, invert }).state === 'off';
    setStatus(host, safe ? 'ok' : 'bad', safe ? '重置或控制線脫落時，功率級會保持關閉。'
      : state.pull === 'none' ? '沒有外部電阻：重置時電位不確定，功率級可能開也可能關。' : '電阻方向錯了：一重置，功率級就會打開。');
  };
  for (const key of ['pin', 'pull', 'invert']) bindChoice(host, key, state, draw);
  draw();
}

export function windowLab(host) {
  const state = { sign: '1', both: '1', latch: '0' };
  host.innerHTML = frame('window', 'LAB · 峰值電流保護', '短路發生後，PWM 關幾次？',
    '教學模型：開通時每微秒上升 4 A，關閉後每微秒下降 2 A。沒有計入比較器與關斷的延遲，實際峰值會更高。',
    `<div class="viz-controls">${slider('limitA', '電流限制', 20, 80, 5, 45, 'A')}</div>
${buttons('sign', '短路電流方向', [['1', '正向'], ['-1', '負向']])}${buttons('both', '比較器', [['1', '正負都有'], ['0', '只有正向']])}${buttons('latch', '故障後', [['0', '自動恢復'], ['1', '鎖住']])}
<svg viewBox="0 0 560 210" role="img" aria-label="短路後的電流波形"></svg>
${readout([['trips', '關閉次數'], ['peak', '最大電流']])}${statusBox}`);
  const set = setter(host), x = linear([0, 60], [50, 546]);
  let last = null;
  const draw = (v = last) => {
    last = v;
    const sign = Number(state.sign), r = currentTrip({ ...v, sign, both: state.both === '1', latch: state.latch === '1' });
    const y = linear([-120, 120], [180, 14]), clip = (a) => Math.max(-120, Math.min(120, a));
    const limit = (a) => `<path d="M50 ${y(a)}H546" stroke="#b5483a" stroke-dasharray="5 4"/>`;
    host.querySelector('svg').innerHTML = `<path d="M50 14V180M50 ${y(0)}H546" stroke="#9db0a5"/>${limit(v.limitA)}${state.both === '1' ? limit(-v.limitA) : ''}
<path d="${path(r.points.map((p) => [x(p.t), y(clip(p.i))]))}" fill="none" stroke="#146b5d" stroke-width="2.5"/>
${text(2, 24, '120 A')}${text(20, y(0) + 5, '0')}${text(0, 180, '−120')}${text(50, 202, '0')}${text(546, 202, '60 µs', 'text-anchor="end"')}`;
    set('trips', `${r.trips} 次`); set('peak', r.watched ? `${fmt(r.peak, 0)} A` : '一直上升');
    setStatus(host, r.watched && r.trips === 1 ? 'ok' : 'bad', !r.watched ? '負向沒有比較器，電流一直上升，完全沒有保護。'
      : r.trips === 1 ? '關閉一次就鎖住，等待查明原因。' : `60 µs 內關閉 ${r.trips} 次又恢復，等於持續對短路供電。`);
  };
  bindSliders(host, draw);
  for (const key of ['sign', 'both', 'latch']) bindChoice(host, key, state, () => draw());
}

export function faultLab(host) {
  const state = { from: 'command', scene: 'none' };
  host.innerHTML = frame('fault', 'LAB · 故障判定', '該停的停，不該停的別停',
    `低電壓保護每 ${CHECK_MS} ms 檢查一次。功率級打開後，輸出要 ${RISE_MS} ms 才升到正常。`,
    `<div class="viz-controls">${slider('stageMs', '功率級實際打開', 1, 14, 1, 6, 'ms')}${slider('blankMs', '啟動等待', 0, 16, 1, 10, 'ms')}${slider('need', '連續異常次數', 1, 12, 1, 4, '次')}</div>
${buttons('from', '等待的起點', [['command', '從送出命令算'], ['stage', '從實際打開算']])}
${buttons('scene', '啟動後的狀況', [['none', '一切正常'], ['spike', `${EVENT_MS} ms 有 ${SPIKE_MS} ms 雜訊`], ['real', `${EVENT_MS} ms 真的掉電壓`]])}
<svg viewBox="0 0 560 160" role="img" aria-label="輸出電壓與保護開始檢查的時間"></svg>
${readout([['arm', '開始檢查'], ['trip', '判定故障']])}${statusBox}`);
  const set = setter(host), x = linear([0, 45], [20, 546]);
  let last = null;
  const draw = (v = last) => {
    last = v;
    const r = faultJudge({ ...v, ...state }), up = v.stageMs + RISE_MS;
    const wave = [[0, 118], [v.stageMs, 118], [up, 40]];
    if (state.scene !== 'none') wave.push([EVENT_MS, 40], [EVENT_MS, 104]);
    if (state.scene === 'spike') wave.push([EVENT_MS + SPIKE_MS, 104], [EVENT_MS + SPIKE_MS, 40]);
    wave.push([45, wave.at(-1)[1]]);
    host.querySelector('svg').innerHTML = `<rect x="${x(r.armMs)}" y="22" width="${Math.max(0, 546 - x(r.armMs))}" height="100" fill="#cfe5d3" opacity=".55"/>
<path d="M20 122H546" stroke="#9db0a5"/><path d="M20 44H546" stroke="#b5483a" stroke-dasharray="5 4"/>
<path d="${path(wave.map(([t, h]) => [x(t), h]))}" fill="none" stroke="#146b5d" stroke-width="2.5"/>
${r.tripMs === null ? '' : `<path d="M${x(r.tripMs)} 18V122" stroke="#b5483a" stroke-width="3"/>`}
${text(20, 14, '綠底：保護正在檢查')}${text(20, 146, '0')}${text(546, 146, '45 ms', 'text-anchor="end"')}`;
    set('arm', `${fmt(r.armMs, 0)} ms`); set('trip', r.tripMs === null ? '沒有' : `${fmt(r.tripMs, 1)} ms`);
    setStatus(host, r.verdict === 'quiet' || r.verdict === 'correct' ? 'ok' : 'bad', {
      quiet: '沒有誤動作。', missed: '真的故障，卻沒有在圖示時間內判定。',
      correct: `故障發生後 ${fmt(r.tripMs - EVENT_MS, 1)} ms 判定，正確。`,
      false: r.tripMs < up ? '誤動作：輸出還在上升，就被當成故障。' : '誤動作：短暫雜訊被當成故障。',
    }[r.verdict]);
  };
  bindSliders(host, draw);
  bindChoice(host, 'from', state, () => draw());
  bindChoice(host, 'scene', state, () => draw());
}

export function rampLab(host) {
  const state = { method: 'round' }, tickUs = 40;
  host.innerHTML = frame('ramp', 'LAB · 輸出緩升', '最後一步停在哪裡？',
    `每 ${tickUs} µs 走一步，從 0 開始。規格時間是 10% 到 90%。`,
    `<div class="viz-controls">${slider('to', '目標', 100, 2000, 10, 1730, '格')}${slider('specMs', '規格上升時間', 0.4, 8, 0.4, 4.8, 'ms')}</div>
${buttons('method', '走法', [['exact', '商加餘數'], ['round', '每步四捨五入'], ['decay', '每次走剩下的八分之一']])}
<svg viewBox="0 0 560 200" role="img" aria-label="套用值逐步走向目標"></svg>
${readout([['steps', '總步數'], ['qr', '商與餘數'], ['end', '最後停在'], ['err', '和目標相差']])}${statusBox}`);
  const set = setter(host);
  let last = null;
  const draw = (v = last) => {
    last = v;
    const steps = rampSteps(v.specMs * 1000, tickUs), r = rampRun({ from: 0, to: v.to, steps, method: state.method });
    const top = Math.max(v.to, r.values.at(-1)) * 1.08, x = linear([0, steps], [20, 546]), y = linear([0, top], [168, 12]);
    host.querySelector('svg').innerHTML = `<path d="M20 168H546" stroke="#9db0a5"/><path d="M20 ${y(v.to)}H546" stroke="#d9822b" stroke-dasharray="5 4"/>
<path d="${path(r.values.map((a, k) => [x(k), y(a)]))}" fill="none" stroke="#146b5d" stroke-width="2.5"/>
${text(24, y(v.to) + 18, `目標 ${v.to}`)}${text(20, 190, '0')}${text(546, 190, `${fmt(steps * tickUs / 1000, 2)} ms`, 'text-anchor="end"')}`;
    set('steps', `${steps} 步`); set('qr', `${r.q} 餘 ${r.r}`); set('end', String(r.values.at(-1))); set('err', `${r.error} 格`);
    setStatus(host, r.error ? 'bad' : 'ok', r.error > 0 ? '超出目標，輸出會先衝過頭再拉回。' : r.error < 0 ? '到時間了還沒走到目標，最後得跳一下，或永遠差一點。' : '最後一步剛好等於目標。');
  };
  bindSliders(host, draw);
  bindChoice(host, 'method', state, () => draw());
}

export function fanLab(host) {
  const state = { sensor: '1', spin: '1', ppr: '2' };
  host.innerHTML = frame('fan', 'LAB · 風扇', '要求、送出、真的有轉',
    `教學風扇全速 ${FAN.fullRpm} 轉，每圈 ${FAN.pulses} 個脈波。轉速低於預期的七成就當成異常。`,
    `<div class="viz-controls">${slider('request', '使用者要求', 0, 100, 5, 40, '%')}${slider('tempC', '溫度', 20, 90, 1, 52, '°C')}</div>
${buttons('sensor', '溫度感測器', [['1', '感測器正常'], ['0', '感測器斷線']])}${buttons('spin', '風扇', [['1', '風扇正常'], ['0', '風扇卡住']])}${buttons('ppr', '程式設定的每圈脈波數', [['1', '設成 1'], ['2', '設成 2'], ['4', '設成 4']])}
${readout([['floor', '溫度下限'], ['applied', '實際送出'], ['actual', '實際轉速'], ['shown', '畫面顯示轉速']])}${statusBox}`);
  const set = setter(host);
  let last = null;
  const draw = (v = last) => {
    last = v;
    const sensorOk = state.sensor === '1', spinning = state.spin === '1', pulses = Number(state.ppr);
    const r = fanState({ ...v, sensorOk, spinning, pulses });
    set('floor', `${fmt(r.floor, 1)}%`); set('applied', `${fmt(r.applied, 1)}%`); set('actual', `${fmt(r.actual, 0)} 轉`); set('shown', `${fmt(r.shown, 0)} 轉`);
    setStatus(host, r.healthy && sensorOk && pulses === FAN.pulses ? 'ok' : 'bad', !spinning ? '命令已送出，但沒有轉速：不可以允許大功率輸出。'
      : pulses < FAN.pulses ? '每圈脈波數設太小，顯示的轉速變成兩倍，風扇變慢也看不出來。'
        : pulses > FAN.pulses ? '每圈脈波數設太大，顯示的轉速只剩一半，正常的風扇被當成異常。'
          : !sensorOk ? '溫度不可信，改送最大風量，並提出警告。'
            : r.applied > v.request ? '溫度下限接手；使用者的要求仍保留，降溫後會恢復。' : '照使用者的要求運轉，轉速正常。');
  };
  bindSliders(host, draw);
  for (const key of ['sensor', 'spin', 'ppr']) bindChoice(host, key, state, () => draw());
}

export const PROTECT = {
  'dprot-sense': senseLab,
  'dprot-remote': remoteLab,
  'dprot-logic': logicLab,
  'dprot-window': windowLab,
  'dprot-believe': faultLab,
  'dprot-ramp': rampLab,
  'dprot-fan': fanLab,
};
