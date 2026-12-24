/* EE Handouts · 數位控制與量測：分冊設定。
 * 八章內容各在一個檔案（見 chapterSources）：CH01 數位控制迴路、CH02 量測鏈與校正、CH03 韌體實作、CH04 感測、保護與輸出控制、
 * CH05 多迴路與限制、CH06 並聯、同步與波形、CH07 順序、狀態與故障、CH08 韌體工程。
 * 這一冊沒有講義頁碼（noPages）；所有例子都是教學虛構，模型不代表任何實機。 */
window.EE_DATA = {
  version: '2026-12-21',
  volume: 'digital',
  noPages: true,
  pageCount: 0,
  progressKey: 'ee.digital.done',
  source: '通用教學內容（不對應講義頁碼）',
  heroKicker: 'DIGITAL CONTROL · MEASUREMENT',
  heroTitle: '把控制迴路與量測鏈，先算清楚再相信。',
  heroDescription: '從取樣時間、離散 PI、Bode 與延遲，到 ADC 量測、分段校正、RMS 與功率，再到封包、DMA、多核心、記憶體與上電，以及多迴路、並聯同步、系統狀態與韌體工程。例子都是教學虛構，模型不代表任何實機。',
  interactiveIntro: '先猜結果，再調整參數觀察；所有數值由本頁的教學模型即時計算，不是實機量測。',
  chapters: [],
  // Each file adds one chapter. The published page loads them one chapter at a time (chapter-loader.js).
  chapterSources: ['digital-control-data.js', 'digital-measure-data.js', 'digital-embedded-data.js', 'digital-protect-data.js',
    'digital-loop-data.js', 'digital-sync-data.js', 'digital-sequence-data.js', 'digital-firmware-data.js'],
  slideTitles: {}
};
window.EE_MATH = window.EE_MATH || {};
// Replaced by digital/labs.js (ES module). Kept as a readable fallback when modules cannot load (e.g. file://).
window.EE_LABS = window.EE_LABS || {
  mount: function (id, el) {
    if (el) el.innerHTML = '<p class="muted">互動實驗需要透過網址開啟（GitHub Pages 或本機靜態伺服器），直接開檔時瀏覽器不載入 ES module。</p>';
  }
};
