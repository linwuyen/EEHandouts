/* 主執行緒：把編譯好的程式交給 Worker 執行，並在它沒有回應時終止它。 */
export const STALL_MS = 1000;

/* 回傳 {status: 'done' | 'stalled' | 'crashed', ...}。stalled 代表玩家程式沒有結束。 */
export function runFirmware(wasm, options = {}) {
  const stallMs = options.stallMs || STALL_MS;
  return new Promise(resolve => {
    const worker = new Worker(new URL('./worker.js', import.meta.url), {type: 'module'});
    const started = performance.now();
    let timer = null;
    const finish = result => { clearTimeout(timer); worker.terminate(); resolve(Object.assign({wallMs: performance.now() - started}, result)); };
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => finish({status: 'stalled', message: '中斷沒有結束'}), stallMs); };
    worker.onmessage = event => {
      const message = event.data;
      if (message.type === 'done') finish(Object.assign({status: 'done'}, message));
      else if (message.type === 'crashed') finish({status: 'crashed', message: message.message});
      else arm();
    };
    worker.onerror = event => finish({status: 'crashed', message: event.message || 'Worker 無法啟動'});
    arm();
    worker.postMessage({wasm, scenarioId: options.scenarioId || 'first-shift', config: options.config || null, keepEvery: options.keepEvery || 100});
  });
}
