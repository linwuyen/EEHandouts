/* EE Handouts · 下冊：PFC、變流器與諧振轉換器。分冊設定。
 * 六章內容各在一個檔案（見 chapterSources），發布時由 chapter-loader.js 一次載入一章。
 * 這一冊依課程大綱重新撰寫，不對應講義頁碼（noPages）；例子的數字是為了說明而設計的，模型不代表任何實機。 */
window.EE_DATA = {
  version: '2026-12-24',
  volume: 'lower',
  noPages: true,
  pageCount: 0,
  progressKey: 'ee.lower.done',
  source: '依課程大綱重新撰寫（不對應講義頁碼）',
  heroKicker: 'PFC · INVERTER · RESONANT',
  heroTitle: '從市電到電網：把電流整形，把直流變成交流。',
  heroDescription: '功因修正、單相與三相變流器、空間向量與 dq 控制、多階架構、太陽能變流器，再到相移全橋與 LLC 諧振。每一節都有可以跟著算的例子、互動圖解與練習。',
  interactiveIntro: '先猜結果，再調整參數觀察；所有數值由本頁的教學模型即時計算，不是實機量測。',
  chapters: [],
  // Each file adds one chapter. The published page loads them one chapter at a time (chapter-loader.js).
  chapterSources: ['lower-pfc-data.js', 'lower-inv1-data.js', 'lower-inv3-data.js', 'lower-mlv-data.js', 'lower-pv-data.js', 'lower-res-data.js'],
  slideTitles: {}
};
window.EE_MATH = window.EE_MATH || {};
// Replaced by lower/labs.js (ES module). Kept as a readable fallback when modules cannot load (e.g. file://).
window.EE_LABS = window.EE_LABS || {
  mount: function (id, el) {
    if (el) el.innerHTML = '<p class="muted">互動實驗需要透過網址開啟（GitHub Pages 或本機靜態伺服器），直接開檔時瀏覽器不載入 ES module。</p>';
  }
};
