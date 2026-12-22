# EEHandouts｜驗收矩陣與發布規則

這份文件定義每次修改都要覆蓋的固定範圍，避免只對上一個發現的問題新增單一測試，就宣告「完整驗收」。

## 全課節互動的新增驗收

- 上冊 38 節、中冊 34 節，每節必須對應具體研究模型，不可靜默退回不相干的圖形或虛構數字。
- 對每節測『READY → 先預測 → 套用指定比較值 → REVIEWED → 重設』；先調整參數、自由探索、事後選答案或同時改變其他參數，必須進入 EXPLORING 且不能評分。反轉功率／降低負載／進入 DCM 的題目，指定比較值必須真正跨過方向或導通模式邊界，不能一律把滑桿增加一格。有波形者另測同步時間游標。390px 手機不得整頁橫向溢位。
- Buck／Boost／Buck-Boost／Flyback 的 CCM/BCM/DCM 波形必須符合電流連續與 DCM 不為負；Gate 指令、Vsw、VL、VDS 需分開命名、單位正確，並驗證 ON／OFF／ZERO 區間。Forward OFF 伏秒不足要警告，不能聲稱復位完成。
- 所有模型明確標示假設；PI 相位需符合所採用的反相傳遞函數；三相電容整流、固定 DC 電流六脈波諧波不得混用；Boost CCM 銅損越界不可顯示有效穩態值，數值參數掃描遇到無效區間必須斷線，不能連接無效區間兩側的有效點；磁芯損耗只做相對比例。整流電容超過 ΔV/Vpeak 20% 時不得用外插值進行有效預測評分；磁路固定 μ 超過教學門檻時必須標示數學外插，不能當有效磁芯設計數據；ADC 教學量化必須用相同 4096 區間政策。未建模的磁材、補償迴路、換向暫態、器件保護不可宣稱已經模擬或驗收。
- 執行 `npm test`，包括 `tests/interactive-smoke.mjs`，並保留截圖 evidence。

- 三相線電壓與三相六二極體整流應以相位偏移加單一時間游標的同一份模型狀態更新即時數值、VA/VB/VC/VAB/VDC 波形與導通相別；0%、25%、75% 各點需以獨立公式驗證，拖曳游標不可改變已完成的事前預測評分。理想 30°／90° 相電位相等的換相點須顯示候選二極體，而非虛構唯一導通相或瞬時分流。
- 六脈波固定 DC 電流模型必須在同一 Idc 下同時呈現第 5、7 次 RMS 與約 7/5 的理想比值；改變「觀察諧波次數」不許被當成第 5 次物理幅值變化，課節預測只更動 Idc 並維持評分指標名稱。
- ADC 課節預設增益須與講義一致為 14：5 mΩ、+10 A、1.5 V 中點→2.20 V 與 floor(4096×2.2/3)=3003；保留獨立滑桿做其他增益的有效域驗證。

## 固定範圍

1. **導覽與內容**：上冊七章、38 個小節、107 頁索引；搜尋標題、前言、公式、例題、工程注意、常見誤解、測驗及完整擷取文字；錯誤 URL 不使頁面停止運作。
2. **工程計算**：PF、理想 Buck PWM、磁路、MOSFET 損耗、單相整流、三相及 ADC。每個實驗分別測預設、有效範圍與超界輸入；超出物理模型適用範圍不得顯示可誤認為有效的估值。中冊 Buck / CCM / DCM 必須用獨立伏秒與電荷平衡公式驗證 Vout、IL peak/valley、續流與零電流時間；非同步 Buck DCM 谷值不得為負。其餘六個中冊模型須有跨功率方向、四象限和磁通極值的數值 fixture。Boost 電容漣波要用與產品公式獨立的二極體電流數值時間積分，在 CCM／BCM／DCM、零電流區段及 BCM 兩側驗證，且小漣波以 mVpp 清楚顯示。
3. **PDF**：檔案格式、大小、107 頁、既定來源 PDF SHA-256 或九個跨頁文字錨點；拒絕 106 頁及錯誤來源；實際繪製的頁面需隨頁碼不同；更換／清除／重新整理／異步交錯時不得讓舊 PDF 復活。中冊 52 頁必須通過九個跨章節辨識錨點；僅第 1、37 頁出現泛用 Converter 或其中一章錯誤的 PDF 必須拒絕。
4. **使用性**：桌機、320px／390px 手機、768px 平板；側欄、搜尋鍵盤焦點、深淺模式、學習完成紀錄及測驗。KaTeX JS 或 CSS 任一無法載入時仍必須顯示可讀的原始文字公式。H-Bridge 切換 Bipolar 時 B Duty 必須停用、顯示 100%−A 的有效值；切回 Unipolar 時恢復先前 B Duty，不得讓 UI 與運算值不一致。
5. **部署**：測試須通過，發布須使用**被驗證過的 exact SHA**；新 PR 不可任意覆寫別人的分支修改。

## CI 與部署安全條件

1. **Verify EEHandouts** 應使用 Node.js 22 跑測試、Actions Node.js 24 Runtime（checkout/setup-node/upload-artifact v7）、`ubuntu-24.04`，並以已提交的 `package-lock.json` 執行 `npm ci`。這避免浮動 Ubuntu 與 npm 轉依賴影響可重現性。
2. `npm test` 先執行 `tests/release-guard.mjs`，檢查 release guard 的「最新 HEAD、過時 SHA、GitHub API 失敗」三種情況及工作流程結構，再跑上冊、中冊、Buck DCM 工程模型、KaTeX 公式 Regression。
3. **Publish EEHandouts only after verified CI** 只能回應 GitHub 自己 repository 中 `main` 的成功 Verify；上傳及部署均必須使用該次 `workflow_run.head_sha`。
4. 部署前要查詢最新 `main` HEAD **兩次**：打包前與部署前。若 SHA 不符，該次部署略過；GitHub API 查詢失敗則 fail-closed。請勿讓舊的 CI 重新覆蓋新版。這可降低回退風險，但最後一次檢查與 GitHub Pages 實際發布間，仍不是原子交易。
5. 在 GitHub **Settings → Pages** 使用 `Source = GitHub Actions`，並設定 **Repository Actions Variable** `EEHANDOUTS_ACTIONS_PAGES=true`。必須從 Actions 確認真正的 `deploy` 步驟 success，不能把 `skipped` 當成部署。
6. 在 **Settings → Rules → Rulesets**（或 Branch Protection）另行要求 `main` 由 PR 合併、`browser-regression` 必須成功，並限制 force-push。這是 GitHub 管理設定，目前無法由現有的 Github Chat connector 代改；沒有確認之前不能宣稱分支已被強制保護。

## 模型限制

- **磁路**：線性 `μr = 2000`、等效截面與氣隙模型。本站 `0.3 T`（章節實驗與課節模型一致） 是教學時用的顯示警示門檻，並非磁芯飽和額定值。超界會停止提供電感與 B 工作點估值；需要實際材料 B-H 曲線。
- **ADC**：理論輸入離開 0–3 V 時不提供有效轉換碼；**不存在**軟體裁切就能保護類比腳位的保證。額定值、保護、共模、取樣與校正需要另外驗證。
- **整流**：`ΔV≈I/(2fC)` 僅為小漣波近似；`ΔV/Vpeak≤20%` 是教學門檻，不是業界通用標準。
- **PDF**：SHA-256 精確比對已確認的 107 頁匯出檔；不同匯出則檢查九頁文字錨點，**並非防偽或內容完全一致的保證**。不支援掃描版無法抽出文字時的自動驗證。
- **資料權利**：Repository 為公開可見，包含從使用者講義擷取的文字；權利應由內容持有人確認。此限制無法用 CI 自動裁定。
- **瀏覽器覆蓋**：CI 以 Chromium 及指定 viewport 驗證；Firefox、Safari、極慢網路與裝置異常仍非完全涵蓋。

## 驗收口徑

- **Code-level PASS**：語法、資料、公式與程式邏輯已驗證。
- **Browser PASS**：實際 Chromium 流程通過，附 log 與 screenshot。
- **Deployment PASS**：GitHub Pages 實際發布 exact SHA。
- **Gate enforced**：已切 GitHub Actions Source，且受保護 main / 測試成功觸發已確認。
- **Engineering release PASS**：另外需要磁芯、實際 MCU、datasheet、波形與安全測試；教材網站驗收不等於硬體安全設計驗收。

未列入本次範圍的異常，不能聲稱「永遠沒有問題」。新增需求或新環境可能產生新測試案例；新的 Review 必須區分**新發現缺陷、原已知限制、功能需求變更**。

## 2026-10-30 追加驗收

- Pages workflow 必須 `queue: max` 且 `cancel-in-progress: false`，舊／新 CI 反序完成仍不得取消最新部署，維持部署前後 exact SHA 對齊（佇列容量上限不在保證範圍內）。
- `VA`、`VB`、`VAB` 理想 H-Bridge PWM 使用水平／垂直階梯波，包含週期邊界，不能以斜線誤示切換斜率；保持原平均值、Duty ownership 與 Unipolar/Bipolar 切換。
- PDF.js 4.10.38 必須在建置階段驗證 npm tarball SHA-512 後部署同源 module + worker，Chromium 測試須在封鎖舊 PDF.js CDN 下仍能驗證並渲染 107／52 頁講義。
- `main` Repository Ruleset 未確認之前，不可聲稱它已強制 PR／required status checks；此管理設定不能靠 repo 檔案替代。

- Firefox、WebKit 至少覆蓋上／中冊首頁、搜尋焦點恢復、手機選單、課節預測／探索／重設、H-Bridge 階梯波、PDF.js 本地模組與無整頁橫向溢位；CI 需分開顯示 `cross-browser` status。


## 進階電力電子實驗室（新功能）工程 Gate

- 新建 `advanced.html`，不改舊 72 個課節 IDs/47 個模型，且上／中冊均有入口。GitHub Pages 必須打包三個新資產 `advanced.html` / `advanced-models.js` / `advanced-app.js` 及 `advanced.css`。
- Boost PFC 在給定瞬時整流相位的 **CCM/DCM** 需滿足電流面積、伏秒、週期 ON/OFF/ZERO 時間和理想功率平衡。不能用單週期波形宣稱整個市電週期 PF/THD。
- PSFB 的主橋一次側 +Vin/0/−Vin、對稱雙脈波與次級全波整流，平均有效 Duty 和輸出 L 的 CCM/DCM 峰谷/功率平衡由獨立 fixture 驗證，ZVS/死區/漏感不在此模型內。
- LLC 使用 A-stable 隱式梯形積分，應通過高 Rac/Lr 的剛性工作點回歸，且必須顯示有用的非零諧振波形，Lr/Cr 所算 f0 與獨立公式相符；最後週期的平均輸入功率與 FHA 負載耗散、儲能變化能量平衡殘差應在容差內。磁化電流、Rac、阻抗相位不可當實際 ZVS 判定。
- Buck Bode 的所有 0dB 交越需保留，頻域複數算式納入 L/C/ESR、補償 PI、高頻 pole、固定 delay；超出 CCM 要標 out of domain。不得以正 PM 保證實機穩定。
- C2000 時序 TBPRD 與 CMPA 整數量化，SOCA/ADC EOC/ISR/Shadow load 具嚴格先後，超過下一個 SOCA 要視為 WCET 警告；不得將滑桿值當真實 F28004x 延遲規格。
- Buck 非理想電壓、損耗與效率需要 P_in=P_out+P_loss 的獨立檢查；遇負電流/Dead Time 重疊禁止標有效。PSFB Coss/Llk 只檢查 ZVS 必要前提，不得標成 ZVS 已驗收。
- Chromium/Firefox/WebKit 至少驗證七模型初始有效、波形可呈現、320px/390px 不橫向溢位、游標與滑桿可操作，以及上中冊既有測試無回歸。

- 進階同步 Buck 必須以真正的 DEAD/HIGH/DEAD/LOW 切換邊界解析積分，並以**區間端點的精確 IL min/max**判斷 CCM；115–125 kHz 之類取樣格點不對齊時也不可誤把負電流判成有效 CCM。週期首尾連續、電容電荷閉合需可觀測。
- 電容 ESR 要用整個週期 iC=IL−Io 的 RMS² 計算耗損，明列於總損失／輸入功率／效率；ESR 100 mΩ、6 App 理想三角電流應新增約 0.3 W。以獨立數值積分交叉驗證，不能僅依 Pin−Pout−Ploss 的恆等式宣稱真實功率守恆。模型固定 Io 近似、非完全動態耦合的限制應公開。

- Bode 應找增益局部極值與高 Q 窄峰；即使原本 220 點都在 0dB 下方，仍須找出雙交越，保留每個交越的 PM 並於圖上畫出峰值。以獨立 16k 點頻率掃描作 fixture，不得僅單純增加固定掃描點數。
- 72 節掃描曲線的有限樣本如為 `validity.scorable === false`，該樣本不得列入有效曲線與現在值標記；至少測 ADC、B-H、磁阻或安培定律跨有效域，維持原預測評分的不可評分規則。

- F28004x 時序模型必須從 SYSCLK/EPWMCLKDIV/HSPCLKDIV/CLKDIV 推導 TBCLK，不能允許 >100 MHz F28004x SYSCLK、短於 75 ns 的 S+H 或過界 TBPRD；ACQPS 必須整數量化，100MHz SYSCLK 下 ACQPS=7 表示 80ns。ADC 前端高阻抗可能需更長取樣窗。
- 以 100kHz、SOCA CMP_UP=1.75us、shadow ZERO=10us 反例確認 `NEXT_PWM_CYCLE`，而 SOCA ZERO、shadow PERIOD=5us 應為 `SAME_PWM_CYCLE`；CPU_OVERRUN 單獨以 FINISH 是否跨下一個 SOCA 判定。沒有真實硬體 TRM/示波 evidence 時不得宣稱實機時序準確。

- 上／中／進階至少各跑一個 keyboard + landmark smoke，確認 skip link 可到主要內容、可見輸入有標籤、按鈕有名稱，七個進階 SVG 圖形具標籤；這不是完整 WCAG 測試。
- README 的 71 節 KaTeX／120 條公式必須自動與 `formula-math.js` 實際資料一致，並防止 38＋34 節及 107＋52 頁數變動未被檢查。
- Pages artifact 的 release-sha.txt 必須使用 exact `workflow_run.head_sha`，發布完成後以公開網址查核與四個靜態資產 HTTP 200 作為額外部署證據；保留原本打包前、部署前雙重 latest-main SHA gate。頁面 JavaScript 的正式站實際互動仍需另行人工驗收。

## 中冊逐頁深入導讀（P.2–9）

- 每頁具不同的提問、白話直覺、至少三步工作流程、至少兩條可閱讀的公式及適用條件、逐步算例、易錯觀念和可揭曉的答案；不得以同一個模板段落替代每頁的工程內容。
- P.2 Topologies、P.3 PWM、P.4 Switching/LC、P.5 Resonance、P.6 Volt-second、P.7 CCM/DCM、P.8 BCM、P.9 Buck DCM 均應連回相符的既有課節，並保留原 PDF 本機選取與內容摘要。P.41 為下一階段，尚無此導讀。
- 數值 fixture 要獨立驗證 P.2 的三個轉壓例子、P.4 電感與電容漣波、P.5 LC f0/Q、P.6 正負伏秒、P.8 BCM 臨界 Io/R、P.9 DCM 電流面積與零電流區間。
- 新增逐頁 Chromium 驗收、Firefox/WebKit 320–390px 驗收；公式須 HTML escaping 且 KaTeX trust=false，KaTeX JS／CSS 失效時文字版本仍可閱讀，其他上冊與中冊頁面不得受到汙染。

## 中冊 Boost P.10–22 深化教學 Gate

- P.10–22 應有 13 個不同的頁面導讀，全部正確對應原有 Boost CCM、RL、Efficiency、Parasitic、DCM 課節，保留 P.2–9、原 PPTX 摘要與本機 PDF reader，P.41 為下一階段，尚未加入逐頁導讀。
- 對 P.10 的 CCM 伏秒／峰谷電流、P.11–12 的 RL 平均增益及輸出等效阻抗、P.13 的 gain peak、P.14 的 RL-only η、P.15–19 的寄生 KVL／KCL／導通能量帳、P.16 的電容電流充放電方向、P.20 的三角電流 RMS、P.21 BCM 臨界輸入／輸出與 D=1/3 峰值、P.22 Boost DCM 的輸出三角形面積與 ZERO 長度建立獨立數值 fixture。
- 假設值、寄生元件導通區間與工作模式必須講清楚；二極體只在 Boost OFF 向輸出供能，因此 Boost DCM 的 Io 不可沿用 Buck DCM 的 Ipk(D+Δ1)/2；若 ZERO≤0 必須拒絕標作有效 DCM。
- Chromium 訪問 P.10–22 全部 13 頁，驗證計算可讀性、可展開答案、原摘要、PDF 載入入口、互動連結及搜尋，並涵蓋 320px/390px；Firefox／WebKit 至少覆蓋 P.10/P.16/P.22。不得刪除既有 72 節及全站 PDF/數學 Regression。

## 中冊 P.23–32 深化導讀 Gate

- P.23–32 每頁須具獨立提問、至少 2 段物理直覺、3 步以上能量／訊號流、2 條以上附條件的公式、實際逐步算例、適用域與常見錯誤、可展開答案。不可用相同泛用段落冒充逐頁內容。
- 正確對應 23 反相 Buck-Boost CCM；24–25 BCM/DCM；26 Ćuk/SEPIC/ZETA；27 四開關；28 雙向；29 四象限；30 馬達；31 Bipolar；32 Unipolar。P.41 仍未有深入導讀，且上冊不得載入中冊專用資料。
- 獨立數值驗證 P.23 的反相有號 Vo／Iin、IL；P.24 BCM 輸出僅計 OFF 面積；P.25 DCM ZERO 正負、固定 R 電荷與伏秒平衡；P.26 三拓樸極性；P.27 兩中點 vL 的 PWM 伏秒；P.28 電池正負功率；P.29 四個 V/I 象限；P.30 馬達反電勢與 di/dt；P.31 Bipolar 兩態平均與電流漣波；P.32 Unipolar 三態與兩橋臂 Duty。
- Chromium 逐頁查 P.23–32 的說明、可閱讀公式、答案開啟、原有課節連結、PDF 選取入口、原摘要、搜尋與 320/390px 全頁無溢位；Firefox／WebKit 至少覆蓋 23、25、27、29、32。正式合併仍須 exact HEAD CI 與 Reviews Gate，部署依 exact main SHA 驗證。

## 中冊隔離式電源／Flyback P.33–40 的獨立驗收

- 原創逐頁導讀八頁全部含獨立提問、兩段白話直覺、三個以上具體訊號／能量階段、兩條以上標示假設的公式、逐步算例、誤解與可揭曉答案；必須正確連到既有中冊課節。P.41 不得冒稱已完成。
- P.33 Flyback vs Forward；P.34 次級 PWM 透過脈衝變壓器；P.35 二次側誤差透過光耦給一次側 PWM；P.36 多輸出整流與交叉調節；P.37 CCM 磁化能量差；P.38 CCM OFF 電壓與次級電流；P.39 DCM ON/DIODE/ZERO；P.40 假設 η=80% 與實際開關／磁芯／絕緣驗證分開。
- 物理 fixture 必須獨立驗證伏秒、磁通、光耦 CTR、二極體電流積分、CCM/ DCM 能量與 DCM 正 ZERO；**禁止 CCM 使用每圈全釋能 ½LmIpk²**。真實漏感、VDS 尖峰、EMI、安規、控制迴路不宣稱已由理想教材通過。
- Chromium 完整巡檢八頁的 PDF／公式 fallback／搜尋／原課節／答案與 320px／390px 無溢位，Firefox／WebKit 至少驗證 P.33、35、38、40；保持原全站回歸及最新 PR SHA 合併、最新 main SHA 部署 Gate。
