/* 主執行緒用的編譯器介面：載入編譯器、編譯、整理錯誤訊息。 */
// @yowasp/clang 22.0.0-git20695-13
export const COMPILER_SIZE_BYTES = 104146055;       // 解開後
export const COMPILER_DOWNLOAD_BYTES = 27180725;    // 實際下載（gzip）

export function createCompiler() {
  let worker = null, nextId = 1, loading = null;
  const waiting = new Map();
  const fresh = () => {
    worker = new Worker(new URL('./compiler-worker.js', import.meta.url), {type: 'module'});
    worker.onmessage = event => {
      const message = event.data, entry = waiting.get(message.id);
      if (!entry) return;
      if (message.type === 'progress') return entry.onProgress && entry.onProgress(message);
      waiting.delete(message.id);
      if (message.type === 'failed') entry.reject(new Error(message.message)); else entry.resolve(message);
    };
    worker.onerror = event => {
      // Worker 本身壞掉（例如記憶體不足）：所有等待中的工作都失敗，下次重新開始。
      const error = new Error('編譯器 Worker 停止：' + (event.message || '未知原因'));
      for (const entry of waiting.values()) entry.reject(error);
      waiting.clear(); worker.terminate(); worker = null; loading = null;
    };
  };
  const call = (payload, onProgress) => new Promise((resolve, reject) => {
    if (!worker) fresh();
    const id = nextId++;
    waiting.set(id, {resolve, reject, onProgress});
    worker.postMessage(Object.assign({id}, payload));
  });
  return {
    /* 下載並準備編譯器。onProgress({totalLength, doneLength})。重複呼叫只會下載一次。 */
    load(onProgress) {
      if (!loading) loading = call({type: 'load'}, onProgress).catch(error => { loading = null; throw error; });
      return loading;
    },
    /* 回傳 {ok, wasm, diagnostics:[{line, column, severity, message}], text, ms}。 */
    async compile(source) {
      if (!loading) throw new Error('請先下載編譯器');
      await loading;
      return call({type: 'compile', source: String(source)});
    },
    dispose() { if (worker) worker.terminate(); worker = null; loading = null; waiting.clear(); }
  };
}
