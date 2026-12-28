# EEHandouts｜開發與驗證

學習者請看 [README](../README.md)。本文件是從原 README 移出的開發、部署與模型範圍說明，內容未改寫；新增的學習迴路與測試工具說明在最後兩節。

## 使用方式
直接開啟 `index.html`，或在本資料夾啟動任何靜態網站伺服器。還沒執行過 `node scripts/build-guides.mjs`（或 `bash scripts/build-site.sh`）時沒有 `guides/`，網站會改在背景載入整份 `*-page-guides.js`，功能相同。數位分冊同理：沒有 `chapters/`（`node scripts/build-chapters.mjs` 產生）時，會先載入四個 `digital-*-data.js`。

### GitHub Pages（驗證後發布）

正式網站：<https://linwuyen.github.io/EEHandouts/>。

在 **Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**，Repository Variable `EEHANDOUTS_ACTIONS_PAGES=true` 啟用後，`.github/workflows/publish-verified.yml` 只會發布**通過 Verify EEHandouts 的 main SHA**。

發布流程使用 `queue: max`（不取消正在執行的驗證版本部署），避免較早完成的 CI 事件取消新版部署。發布前會再次向 GitHub 查詢最新 `main` HEAD；若測試 SHA 已過時便略過發布，並在打包前、部署前各核對一次，降低舊版覆蓋新版的風險。部署與 CI 分開執行；已通過 CI 不代表 CI 能阻止直接 push 到 `main`。仍應設定 Rulesets 要求 PR 與必要狀態檢查。

### 本機與 CI 驗證

測試依賴由 `package.json` 與 **`package-lock.json`** 固定。使用 Node.js 22（正式網站不需要 npm；本機 PDF 閱讀前需準備一次 PDF.js 資產）：

```bash
npm ci --ignore-scripts
bash scripts/prepare-pdfjs.sh  # PDF.js 4.10.38；檢查 npm tarball SHA-512 後產生 vendor/pdfjs/
npx playwright install --with-deps chromium
bash scripts/build-site.sh     # 產生 _site/，與 GitHub Pages 發布的內容相同
python3 -m http.server 4173 --directory _site
# 另開終端機：
npm test
```

`npm test` 先檢查部署防回退守門程式（current/stale/API-error）、Action Runtime／lockfile／重複測試，再跑上冊、中冊、KaTeX 公式的 Chromium Regression。CI 固定 `ubuntu-24.04`，GitHub Actions 使用 Node.js 24 Runtime 的新版 Action。

### 原講義 PDF 對照

1. 將你持有的《電力電子初級班講義（上）R2.pptx》以 PowerPoint 或 LibreOffice 匯出成 **107 頁 PDF**。
2. 網站選 **完整 107 頁講義** → 任一頁 → **載入原始講義 PDF**。
3. 網站會檢查實際頁數與首頁／第 24 頁的標題；驗證通過才可閱讀、儲存。本機檢視器真正渲染每頁影像（不是只改 PDF iframe 錨點）。
4. PDF 在瀏覽器本機 IndexedDB 儲存，可按「清除這台裝置的 PDF」移除。PDF.js 4.10.38 解析模組與 Worker 由建置時以 npm SHA-512 校驗後複製至同源 `vendor/pdfjs/`，瀏覽器讀取 PDF 不再依賴 PDF.js CDN；本機開發請先執行 `bash scripts/prepare-pdfjs.sh`（此建置步驟需要網路）。不支援／無法讀取文字的掃描版 PDF 可能無法通過身分校驗。

網站不附帶原 PPTX/PDF 二進位檔，避免未經確認公開轉載講義；你在網站載入的檔案不會傳送到 GitHub。若瀏覽器禁止 IndexedDB，重新整理後可能需重新選取。

## 新增互動研究範圍
- **事前預測狀態機：** READY → PREDICTED → REVIEWED。先調整參數或選「直接探索」則進入 EXPLORING，不能事後看答案再評為預測正確，重設才能重新作答。波形與曲線在作答／探索前不顯示。
- **適用域：** 小漣波整流模型預設使用 1650 μF，超過 20% 教學門檻時只顯示外插提示、不提供有效漣波估值或有效預測評分；磁路超過 0.3 T 教學門檻時明確標示固定 μ 外插。警告不等於硬體限幅。
- **專題反例：** 功率方向實驗翻轉 ±2 A；降低效率看 Pin；線性穩壓器看 (Vin−Vo)Io；高銅損 Boost 在 CCM 顯示 Duty 增加而 Vout 下降；OP 增益跨越理想 ±12 V 裁切邊界；H-Bridge 顯示 VAB 零電壓比例。
- **ADC：** 上冊章節實驗與課節模型統一使用教學用 12-bit、4096 等間距量化區間（對 0–3 V 取 floor，3 V 端點為 4095）；ADC 課節預設 Shunt 5 mΩ、Gain 14、偏壓 1.5 V，I=+10 A 時 Vadc=2.20 V、Code=3003，與教材公式一致。實際 C2000 ADCRESULT 仍須核對型號 TRM、參考電壓及轉換誤差。
- 三相六脈波線電流使用固定 DC 電流、120° 導通模型；三相電容輸入整流使用含等效來源電阻的逐時充放電模型。兩者**不可混用**，後者省略源側電感、二極體與 ESR 等寄生。六脈波諧波課節固定顯示第 5、7 次線電流 RMS 與比值，預測改由調整 Idc 驗證同一物理量，而非把切換觀察階次誤認為諧波變動。
- 磁芯損耗只做固定磁通擺幅的歸一化相對比較，不推算材料實際 W；Push-Pull 以 A/B 伏秒差顯示 flux walking 風險。
- Half/Full-Bridge 的輸出比僅使用講義約定的 `0<D<0.5` 兩個對稱脈波定義，其他 PWM 定義不可直接代入。
- 72 節有可調模型。逐頁讀圖可載入本機的原始 PDF 對照。
- 模型有適用條件，例如 Sallen-Key 章先用一階 RC 基礎對照、Boost 銅損只示範已驗證 CCM 的平均穩態、Forward 只計伏秒，不能推定硬體安全或迴路穩定。
- 預測功能固定其他參數與初始工況，指定單一比較方向與值；必須先作答才能揭曉曲線。先看到改變後的結果或直接探索，不能補作答取得事前預測分數。超出模型適用域也不宣稱預測正確；非單調曲線只比較指定變更，不預設全範圍單調。

- **三相時間游標：** 三相線電壓與六脈波整流使用同一時間快照產生數值、波形與導通相別。相位旋鈕是起始角、游標 t/T 對應額外 360°×t/T；0%、25%、75% 的瞬時值應一致。相電壓相等時標示「換相邊界」與候選相，無源側 L 的理想模型不能決定瞬間電流分配。拖曳游標更新即時數值，但事前預測評分仍固定使用 25% 的初始比較時刻。

## 範圍與限制
- 文字搜尋支援「25」「P.25」「第25頁」「頁碼 25」。抽取結果只有頁碼的圖形型投影片會提示必須查看原始 PDF。
- 本站提供主題重整、教學補充、完整頁碼及文字擷取。原始 PPTX 中以圖片形式存在的公式、波形及示波器截圖**不會被文字擷取取代**，請在原講義 PDF 檢視器核對；此 PDF 須使用者自行載入。
- 磁路互動圖顯示 **固定 μ 的線性磁路 B(I)** 工作關係，不宣稱模擬磁性材料的 B-H 曲線或飽和。
- PCC 公式分開標示時域 R/L 壓降與頻域第 h 次諧波的相量阻抗；不可直接將複數阻抗乘上時間訊號。
- 整流器的 ΔV≈I/(2fC) 為小漣波模型；本站設 ΔV/Vpeak≤20% 為教學近似的顯示門檻（不是設計標準），超界便停止給出 DC 平均值與該模型的電容波形。
- 小實驗使用理想或簡化模型，已標示適用條件；不得取代 datasheet、TRM、實機驗證或安全設計。
- 使用者的閱讀記錄僅保存在瀏覽器的 localStorage，不會送往伺服器。

## 結構
- `index.html`：語意化網站結構
- `styles.css`：響應式視覺設計
- `data.js`：七章課程與講義頁碼資料
- `app.js`：導航、搜尋、測驗、學習進度和 KaTeX 公式插入
- `escape-html.js`：全站唯一的 HTML 跳脫函式 `EE_ESC`；組字串輸出 HTML 的腳本都用它，各頁最先載入
- 字級：CSS 的字級一律寫成 `calc(Npx*var(--fs))`，倍率 `--fs` 定義在 `styles.css` 的 `:root`。`power-firmware-map.html` 自帶樣式，另有一份相同數值的 `--fs`（`tests/digital-contracts.mjs` 會比對兩者一致）。SVG 圖表內的文字（座標軸、元件標籤）跟著 viewBox 縮放，不乘倍率；`@media print` 內倍率為 1
- `upper-page-guides.js`、`middle-page-guides.js`：逐頁導讀的原始檔，只在這裡編輯。網頁不直接載入它們
- `scripts/build-guides.mjs`：把逐頁導讀切成 `guides/<冊>-<章>.js` 與 `guides/<冊>-index.js`（產生檔，不提交；`build-site.sh` 會執行）
- `guide-loader.js`：依路由下載需要的章節（`EE_GUIDES.ensure`）；索引內的卡片骨架讓複習卡在導讀下載前就存在
- `formula-math.js`：上冊／中冊經人工編寫並分段呈現的數學式資料
- `labs.js`：七個互動實驗與數學模型
- `interactive-lessons.js`：72 節的研究題、47 種可重用模型及同步波形（上冊／中冊共用）
- `source-viewer.js`：同源固定 PDF.js 模組解析及身分／頁數驗證、Canvas 繪製、IndexedDB 本機保存；不向網站後端上傳 PDF
- `tests/smoke.mjs`：Playwright 真實瀏覽器測試
- `tests/interactive-smoke.mjs`：逐一操作上、下冊 72 節的預測、滑桿、時間游標、重設和手機版檢查
- `tests/interactive-engineering.mjs`：獨立數值 fixture，驗證 CCM/DCM、Boost 適用域、反相 PI 相位、Gate/Vsw/VL、三相整流諧波與電容能量平衡、Push-Pull、Forward、Bridge、SCR、CTR、ADC 模型
- `tests/middle-engineering.mjs`：七個中冊互動模型、Buck CCM／BCM／DCM 公式與實際模型電流波形的獨立預期值測試
- `.github/workflows/verify.yml`：每次推送執行桌機／手機及數學邊界回歸測試
- `.nojekyll`：GitHub Pages 靜態資產處理

## 驗證

Node.js 22 開發環境：執行 `npm ci --ignore-scripts`，再安裝 Chromium、啟動本機靜態網站後執行 `npm test`。完整測試分為守門程式 `tests/release-guard.mjs`、上冊 `tests/smoke.mjs`、中冊 `tests/middle-smoke.mjs`、中冊工程模式與 Buck DCM `tests/middle-engineering.mjs`、公式排版 `tests/math-smoke.mjs`、`tests/interactive-smoke.mjs`。上冊／中冊都有 PDF 測試、手機顯示與錯誤條件檢查；工具程式和固定相依版本見 `package.json`、`package-lock.json`。

本專案由使用者提供的講義與前述學習討論整理而成。

## 進階電力電子實驗室（獨立於 72 節教材）

第三入口 [advanced.html](../advanced.html) 提供七種參數互動模型；不改變上冊 38 節、中冊 34 節、47 個原有課節模型與讀書進度。

1. **Boost PFC**：單相整流源的指定市電相位，固定 DC Bus，理想 CCM／BCM／DCM 分段 Duty、Gate/IL/VL/VSW 同步波形；由理想線電流命令導出整流瞬時輸入功率。**不是**整個 50/60Hz 週期的 PF/THD、外電壓迴路或整流橋損耗模擬。
2. **LLC**：半橋 ±Vin/2 方波、Lr/Cr/Lm 開關週期時域隱式梯形積分，使用經 FHA 近似的整流等效負載 Rac=8 n² Rdc/π²；觀察諧振電流、磁化電流、電容電壓、儲能及基波輸入阻抗相位。Rac 線性等效負載會吸收高次諧波，所以 FHA 基波換算 DC 功率與 Rac 全頻帶耗散不一定相等；兩者已分開顯示。無法由電感性相位直接確認實機 ZVS，不計非線性二極體與 Coss。
3. **PSFB**：雙橋臂 50% 相移、一個週期內 ±Vin/0、次級理想全波整流和輸出濾波 L CCM/BCM/DCM；只示範理想有效 Duty，未計循環電流、漏感換流 Duty Loss 或 ZVS。
4. **Bode / 補償**：電壓模式 Buck **CCM** 小訊號 L/C/ESR 電壓植物，PI + 高頻極點、PWM ramp 和固定延遲；掃描所有 0dB 交越，顯示相位與增益裕度。多重交越警告；無完整 z-domain/ZOH、電流內迴路或大訊號穩定證據。
5. **C2000 ePWM/ADC/ISR**：以 F28004x UP-DOWN TBCLK 量化，SOCA ZERO/PERIOD/CMPA up/down → ADC acquisition/EOC → ISR → CMP shadow load；ADC 與 CPU 延遲為使用者假設值，不是特定晶片測得時間或可直接套用的暫存器設定。
6. **同步 Buck 非理想**：高低側 RDS(on)、DCR、Body Diode Dead Time、Eon+Eoff 和 ESR；比較電壓、效率、電感/電容波形，並做平均能量平衡。僅適用正向 CCM。
7. **PSFB ZVS 前提**：Llk 電流儲能對兩顆等效 Coss 充放能量、Dead Time 粗估需求，不宣稱完整換流或 ZVS 已達成。

測試：`npm test` 必須執行 `tests/advanced-engineering.mjs`、`tests/advanced-smoke.mjs`；`cross-browser` 額外在 Firefox/WebKit 驗證 7 個新實驗與 390px 顯示。原有基礎教材和 PDF Regression 保持完整。

工程參考：
- TI [Boost PFC Modes](https://www.ti.com/document-viewer/lit/html/SLUAAO8/GUID-86F7AD2D-7DF0-45E7-B7A9-79F8DC862F14)
- TI [PSFB Operational Principles](https://www.ti.com/document-viewer/lit/html/SLUP414/GUID-C4C4C20D-3B3D-4298-813F-5E3A9DA91B12)
- TI [TMS320F28004x TRM](https://www.ti.com/lit/ug/sprui33c/sprui33c.pdf)

### F28004x 時序模型的硬體限制（2026/10/30）

- 由 **SYSCLK → EPWMCLKDIV → HSPCLKDIV／CLKDIV → TBCLK** 推導計數時脈（F28004x 最大 100 MHz SYSCLK），不再讓使用者將 200 MHz TBCLK 假設成合法設定。TBPRD、CMPA 依衍生時脈量化，過小／不可能的設定顯示 `OUT_OF_DEVICE_DOMAIN`。
- ADC 取樣窗由整數 **ACQPS** 計算：`tSH=(ACQPS+1)/SYSCLK`；依 TI F28004x 最新 datasheet 的 75 ns 下限（Rs≤50 Ω）和至少 1 ADCCLK 週期檢查。100 MHz SYSCLK 下最短整數可設定值為 80 ns；高源阻抗仍需更多 settling 時間，不能把下限當成足夠取樣保證。
- `SAME_PWM_CYCLE` 代表 shadow load 位於當前 TBCTR ZERO–ZERO 週期，`NEXT_PWM_CYCLE` 代表下一個週期，不再誤把『早於下一次 SOCA』等同『同 PWM 週期』。CPU overrun 另依下一個 SOCA 判斷。
- EOC／ADCINT／ISR 入口／WCET 與 shadow setup guard 仍為教學假設，不能當真實 F280049C 延遲 datasheet 或 register configuration generator。
- 第一手來源：[TI F28004x Datasheet Rev. H](https://www.ti.com/lit/ds/symlink/tms320f280049c-q1.pdf)、[TI F28004x TRM](https://www.ti.com/lit/ug/sprui33c/sprui33c.pdf)。

### 品質與正式站版本驗收（2026/10/30）

- `tests/content-contracts.mjs` 直接比對 38＋34 節、107＋52 頁、71 節 KaTeX／120 條公式及 README 數量；避免文件和教材資料悄悄漂移。
- `tests/accessibility-smoke.mjs` 檢查上／中／進階的語意標籤、skip link、鍵盤第一焦點、可見表單名稱、SVG 無障礙名稱及重複 ID；這只是 smoke test，不能宣稱完整 WCAG、螢幕閱讀器、色彩對比或真實手機驗收。
- Pages 部署時將已通過 CI 的 exact SHA 另寫入 `release-sha.txt`（由部署環境生成，非原始 Repo 檔案），部署後對公開網址做限時重試，確認該 SHA 與三個課程入口和 `advanced-models.js` 皆可取得。若 GitHub Pages 邊緣快取延遲或站點未發佈，發布 workflow 會顯示失敗，不會把 skipped 誤判成成功。
- GitHub Ruleset 的 Require conversation resolution 與 Require branch up to date 需具備管理權限的維護者在 GitHub UI 開啟；教材擷取文字的公開散布權利也仍需權利人核可，不會因 CI PASS 自動視為合法授權。

## 學習迴路模組

- `learning-core.js`：純函式與本機儲存。卡片從 `data.js`／`middle-data.js` 的課節測驗與常見誤解、`*-page-guides.js` 的 `check`／`pitfall`／`equations[].why`，以及中冊 R2 `readings` 擷取，不新寫內容。排程沿用 `workbench/assets/learning/learning-assessment.js` 的 `RETENTION_INTERVALS_MS`（1、7、30、90 天）；`tests/learning-core.mjs` 會在兩邊數值不同步時失敗。
- `learning-views.js`：`#path`、`#review`、`#mixed`、`#pretest/<章>`、`#sheet/<章|all>` 頁面，以及課節的「一句話解釋」、逐頁自評。由 `app.js` 建立，上冊與中冊共用。
- `learning.css`：上述頁面樣式與速查卡列印版面。
- 儲存鍵：`<progressKey>.learn`，即 `ee.done.learn` 與 `ee.middle.done.learn`，內容為 `cards`、`meta`、`notes`、`pretest`。紀錄損壞時會從空白開始，不會讓頁面停止。

## 視覺化模組

- `visual-circuits.js`：Buck／Boost／反相 Buck-Boost／Flyback 的理想穩態模型（非同步二極體、電阻負載，用 K = 2Lfs/R′ 判斷 CCM／BCM／DCM）、SVG 電路圖與電流路徑、波形、推導步驟資料（`DERIVATIONS`），以及課節內嵌對照表（`LESSONS`）。純函式掛在 `globalThis.EE_VISUAL_MODEL`。
- `tests/visual-models.mjs` 用模型自己的波形做數值積分，獨立驗證每個工作點的電感伏秒平衡與輸出電荷平衡（平均輸出電流 = Vo/R）、電流不為負、CCM 增益與教科書公式一致，並檢查電流路徑閉合、推導步驟引用的元件存在。共 180 個工作點，涵蓋 CCM 與 DCM。
- `visual-views.js`：`#map`、`#progress`、`#visual/<拓撲>` 頁面與共用提示框。跨章先修關係在 `PREREQ`／`EXTERNAL`，是本站的教學編排，不出自原講義。
- `visual.css`：淺色與深色模式各自一組單色階掌握度色階。動畫在 `prefers-reduced-motion` 時預設暫停。
- 每日複習次數記在 `meta.log`（保留約 13 個月），連續天數由 `EE_LEARN.streak` 計算。

## 數位控制與量測分冊（digital.html）

- `digital.html` 使用同一套 `app.js`、`learning-core.js`、`learning-views.js`、`visual-views.js` 與樣式。`digital-data.js` 設定 `volume: 'digital'`、`noPages: true`（沒有講義頁碼，`app.js` 會隱藏頁碼、講義索引與 `#slide` 路由）。
- 分章載入：四個課程資料檔是原始檔，只在這裡編輯，檔名列在 `digital-data.js` 的 `chapterSources`。`scripts/build-chapters.mjs` 把它們切成 `chapters/digital-index.js`（各章資訊與課節骨架：標題，加上讓複習卡存在所需的最少欄位）與 `chapters/digital-<章>.js`（該章完整課文與公式）；`chapters/` 是產生檔，不提交，`build-site.sh` 會執行並且不發布四個原始檔。`chapter-loader.js`（`EE_CHAPTERS.ensure`）依路由下載：首頁、學習路徑、知識地圖只用索引；章頁、課節、前測、章末評量、單章速查表下載該章；複習、混合測驗、學習儀表板、全部速查表與搜尋下載全部。課節物件是原地補上內容，所以先前建立的清單不會失效。沒有 `chapters/` 時（直接開啟原始碼目錄）改為先依序載入四個原始檔。
- 課程資料：`digital-control-data.js`（CH01，11 節）、`digital-measure-data.js`（CH02，8 節）、`digital-embedded-data.js`（CH03，18 節）、`digital-protect-data.js`（CH04，7 節）。課節可帶 `sections`（深入推導：段落、方塊圖、公式、程式碼 `code`、表格、練習），由 `app.js` 逐字跳脫後輸出；方塊圖只來自 `digital-diagrams.js` 的程式產生 SVG。
- 互動：`digital/labs.js`（ES module）註冊 `EE_LABS`（章節實驗）與 `EE_INTERACTIVE`（課節內的操作區）。`digital/control/` 是 PI 閉迴路、Bode／極點與多項式求根模型；`digital/measure/` 是量測數學、圖解與練習題；`digital/embedded/` 與 `digital/protect/` 是韌體實作章、感測保護章的模型（`model.js`）、圖解與練習題。直接以檔案開啟時瀏覽器不載入 ES module，頁面會顯示提示，其餘內容照常閱讀。
- 測試：`tests/digital-models.mjs` 執行 `digital/tests/*.test.mjs`（解析解、ZOH、條件積分、頻域與極點、校正、RMS 合併、練習題手算答案）；`tests/digital-contracts.mjs` 檢查資料結構、課節與實驗連結、導覽入口，並阻擋雇主或產品相關名稱進入網站；`tests/digital-smoke.mjs` 在 Chromium 逐節開啟、確認公式排版、互動、搜尋、學習迴路與 390 px 手機版。
- 開放題：課節可帶 `open: [{id, q, hint, keys, a}]`。`learning-core.js` 把每題轉成 `open:<課節>:<題>` 卡片（`kind: 'open'`），`learning-views.js` 的 `openSection` 在課節頁顯示作答區，`#review` 也用同樣的「寫答案 → 對照要點 → 自評」流程。寫的答案不儲存；只有自評進入間隔複習。題目的 `id` 一經發布就不要改，否則複習紀錄會對不上。
- 內容規則：例子一律寫成教學虛構，並保持數字自洽；不引用任何產品、公司程式碼、檔名或內部文件。

- 第 5 到 8 章（`digital-loop-data.js`、`digital-sync-data.js`、`digital-sequence-data.js`、`digital-firmware-data.js`）是「宣告式」章節：每章一個目錄（`digital/loop/`、`sync/`、`sequence/`、`firmware/`），內有 `model.js`（純函式）、`labs.js`（`LABS`：課節 id → 圖解宣告或 `null`；`FEATURED`：章節頁並排的圖解）與 `exercises.js`（`exercises`）。畫面由 `digital/shared/param-lab.js` 依宣告產生，`digital/shared/chapters.js` 負責掛到課節頁與章節頁，`digital/shared/practice.js` 與 `answers.js` 是練習題的畫面與判分。
- 寫新章節時先跑 `node scripts/check-chapter.mjs <分冊設定檔> <資料檔> <目錄>`：檢查欄位、TeX、表格欄數、選項長度、每個圖解在整個參數範圍內沒有壞掉的數字（`sweepLab`），以及每節至少兩題練習。規則本身在 `tests/helpers/chapter-contract.mjs`，`tests/digital-contracts.mjs` 與 `tests/lower-contracts.mjs` 用的是同一份。
- 模型測試（`digital/tests/<章>.test.mjs`、`lower/tests/<章>.test.mjs`）要有手算值：每一題計算題的答案都和手寫的數字比對，不能只是再呼叫同一個函式。

## 下冊（lower.html）

- `lower.html` 與數位分冊用同一套外殼。`lower-data.js` 設定 `volume: 'lower'`、`noPages: true`、`progressKey: 'ee.lower.done'`，並在 `chapterSources` 列出六個章節檔（`lower-pfc-data.js`、`lower-inv1-data.js`、`lower-inv3-data.js`、`lower-mlv-data.js`、`lower-pv-data.js`、`lower-res-data.js`）。發布時同樣分章載入（`chapters/lower-*.js`）。
- 每章一個目錄 `lower/<章>/`（`model.js`、`labs.js`、`exercises.js`），格式與數位分冊第 5 到 8 章相同；一節需要兩個圖解時，`LABS` 的那一格改放陣列（例如 `inv1-reverse`）。入口是 `lower/labs.js`。練習題的答對紀錄與數位分冊共用 `ee.digital.exercises`（題目 id 全站唯一，`tests/lower-contracts.mjs` 會檢查不重複）。
- 內容規則：依課程大綱用自己的話重寫，不放原講義的頁面、圖片或句子；例子的數字是為了說明而設計的。提到標準時只寫名稱與概念，限值以標準原文為準。
- 測試：`tests/lower-models.mjs`（執行 `lower/tests/*.test.mjs`）、`tests/lower-contracts.mjs`（資料結構、圖解、練習、導覽入口、發布清單）、`tests/lower-smoke.mjs`（Chromium 逐節開啟）。
- 課節 id 一經發布就不要改（學習進度與複習卡都以它為鍵）；兩個合約測試都把目前的 id 順序寫死。

## 電源韌體全圖（power-firmware-map.html）

- 單一檔案，樣式、資料與程式都在頁內，不載入 `app.js`；只共用 `ee.theme`。架構、情況與步驟都是頁內資料，新增一種架構不需要改繪圖程式。
- `tests/firmware-map-smoke.mjs` 走完每個架構、情況與步驟，檢查文字、版面寬度與各冊入口。

## 測試工具

- `npm test`：與 CI 相同，執行 `test:ci` 與 `test:browser` 的明確清單（`tests/release-guard.mjs` 會稽核這些清單）。瀏覽器測試由 `scripts/run-tests.mjs --jobs=3` 同時跑三個檔案，最久的排最前面；各檔案的輸出在結束時整段印出，任一失敗則整體失敗。新的瀏覽器測試不可依賴其他測試檔的執行順序。
- `npm run test:auto`：`scripts/run-tests.mjs` 自動找出 `tests/*.mjs`。有 import `playwright` 的檔案歸為瀏覽器測試，其餘歸為 Node 測試，另含 workbench 的 `node:test`。可加過濾字：`node scripts/run-tests.mjs ci adc`。
- `npm run test:list`：列出自動分類結果。
- `tests/test-inventory.mjs`（在 `test:ci` 內）：新增的測試檔若沒有放進 `npm test` 的正確清單就會失敗，避免手動清單漏掉測試。
