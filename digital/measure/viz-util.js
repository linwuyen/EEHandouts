// 圖解共用工具：數字格式、比例尺、動畫控制。不依賴任何外部套件。
export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 固定小數位並使用 Unicode 負號；-0 顯示為 0。 */
export function fmt(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const fixed = (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toFixed(digits);
  return fixed.replace('-', '−');
}

/** 線性比例尺：domain → range，並附 invert。 */
export function linear([d0, d1], [r0, r1]) {
  const k = (r1 - r0) / (d1 - d0);
  const f = (x) => r0 + (x - d0) * k;
  f.invert = (y) => d0 + (y - r0) / k;
  return f;
}

/** 以固定間隔呼叫 step()，step 回傳 false 時停止。回傳 stop 函式。 */
export function play(step, intervalMs, onStop) {
  let timer = setInterval(() => {
    if (step() === false) stop();
  }, intervalMs);
  function stop() {
    if (timer === null) return;
    clearInterval(timer);
    timer = null;
    onStop?.();
  }
  return stop;
}

/** 頁面換章時 main 會被整個替換；計時器要跟著停。 */
export function stopWhenDetached(el, stop) {
  const check = setInterval(() => {
    if (!el.isConnected) {
      stop();
      clearInterval(check);
    }
  }, 500);
}

export function pointerX(event, svg, viewBoxWidth) {
  const box = svg.getBoundingClientRect();
  return ((event.clientX - box.left) / box.width) * viewBoxWidth;
}
