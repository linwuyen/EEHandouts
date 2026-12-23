/* 在 Worker 裡載入編譯器並編譯玩家的 C。編譯器很大，所以只在收到 load 後才下載。 */
const FLAGS = ['-O1', '-nostdlib', '-Wall', '-I.', '-Wl,--no-entry', '-Wl,--export=control_step', 'user.c', '-o', 'firmware.wasm'];
let clang = null, header = null;

async function load(id) {
  if (!clang) {
    const [mod, psu] = await Promise.all([import('../vendor/clang/bundle.js'), fetch(new URL('./psu.h', import.meta.url)).then(r => {
      if (!r.ok) throw new Error('psu.h: HTTP ' + r.status);
      return r.text();
    })]);
    let last = 0;
    // 不帶參數呼叫只會下載並準備編譯器，不會執行。
    await mod.runClang(null, {}, {fetchProgress({totalLength, doneLength}) {
      const now = performance.now();
      if (doneLength < totalLength && now - last < 200) return;
      last = now; postMessage({id, type: 'progress', totalLength, doneLength});
    }});
    clang = mod; header = psu;
  }
  // 瀏覽器回報的實際傳輸量：0 代表來自快取；null 代表瀏覽器沒有提供。
  const big = performance.getEntriesByType('resource').filter(x => /\/vendor\/clang\/.*\.(wasm|tar)$/.test(x.name));
  postMessage({id, type: 'loaded', version: clang.version, transferBytes: big.length ? big.reduce((sum, x) => sum + x.transferSize, 0) : null});
}

async function compile(id, source) {
  if (!clang) throw new Error('編譯器尚未載入');
  const started = performance.now(), decoder = new TextDecoder();
  let text = '';
  const collect = bytes => { if (bytes) text += decoder.decode(bytes, {stream: true}); };
  let wasm = null, exitCode = 0;
  try {
    const out = await clang.runClang(['clang', ...FLAGS], {'user.c': source, 'psu.h': header}, {stdout: collect, stderr: collect, decodeASCII: false});
    wasm = out['firmware.wasm'] || null;
  } catch (error) {
    if (!(error instanceof clang.Exit)) throw error;
    exitCode = error.code;
  }
  // 「user.c:行:欄: error: 訊息」整理成清單，原文也保留。
  const diagnostics = [...text.matchAll(/^user\.c:(\d+):(\d+): (error|warning|fatal error): (.*)$/gm)]
    .map(m => ({line: Number(m[1]), column: Number(m[2]), severity: m[3] === 'warning' ? 'warning' : 'error', message: m[4]}));
  const result = {id, type: 'compiled', ok: !!wasm, exitCode, diagnostics, text, ms: performance.now() - started, wasm: wasm ? wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) : null};
  postMessage(result, wasm ? [result.wasm] : []);
}

self.onmessage = event => {
  const {id, type, source} = event.data;
  (type === 'load' ? load(id) : compile(id, source)).catch(error => postMessage({id, type: 'failed', message: String(error && error.message || error)}));
};
