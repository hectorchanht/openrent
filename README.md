# OpenRent

**[繁體中文](README.md) | [English](README.en.md)**

OpenRent 是 Dawn Studio 項目，創立於 2026-11-21。線上版本：https://openrent.dawnstudio.app/

狀態：已上線。Dogfood #1，監察 Livingston（Calgary）的 basement suite 放租。

## 檔案
- `index.html`：頁面（EN／繁中）。創立時的各個 sections 保留；監察結果 render 至 `#watch`。
- `watch/core.js`：共用規則（browser + Node）：trust labels、flags、cross-post 配對、feed 驗證、URL state。
- `watch/sources.js`：來源 adapters：RentFaster（JSON API）、Kijiji（`__NEXT_DATA__`）、REW（server-rendered cards）。Zumper 及 Rentals.ca 會被探測並報告為 blocked（bot challenge），絕不顯示為空白。
- `watch/sweep.js`：`node watch/sweep.js` 抓取每個來源並寫入 `watch/listings.json`。firstSeen 在各次 sweep 之間保留；失敗的來源會保留上次成功取得的 listings 並標為 stale，待其上次成功的 sweep 超過 72 h 後便移除（並如實說明）。
- `watch/photos.js`：照片指紋（64-bit dHash，使用 sharp），供 OpenRent 自行核查；按照片 URL 在各次 sweep 之間 cache。Deps 位於 `watch/package.json`（`cd watch && npm ci`），不放在 repo root，令 static Pages deploy 絕不安裝它們。
- `watch/alerts.json`：alert outbox：新出現、合法、租金為 $1,350 或以下而非 Suspect 的 suite，會記錄一次。`delivered` 維持 `null`：目前仍沒有共用的 Dawn push／語音 alert 途徑（HuntSteals 唯一的途徑是其 production D1 內的會員 cascade，並非為此而設）。
- `watch/run-local.sh` + `watch/launchd/install.sh`：住宅 runner：同一 sweep + 同一 test gate，由住宅 IP 執行（REW 對 GitHub runners 回應 403），在自己的 clone 內（`~/.local/share/openrent-runner`），經 LaunchAgent 每 3 h 執行一次。`OPENRENT_DRY_RUN=1` 只執行 sweep 及 gate，不會 push。
- `watch/ui.js`：render feed；filters 存於 URL（`?max=1350&beds=2&label=verified&pets=1&new=1&lang=zh`）。
- `test.js`：`node test.js`；以 `test/fixtures/` 內經裁剪的真實 responses 執行 seam tests。
- `.github/workflows/sweep.yml`：後備 runner：每 3 h 執行 sweep，對新 feed 執行 `test.js`，通過才 commit。Push 至 `main` 會重新 deploy。

## Trust labels（每個 listing 只有一個）
- **OpenRent checked**：來源為刊登者作證，而且 OpenRent 自己的核查在該次 sweep 通過：listing 的照片已取指紋，沒有任何一張出現在另一刊登者名下或以另一價格出現（同一照片 + 同一價格出現在另一來源 = cross-post，沒有問題），而且價格不低於 feed 中位數的 70%。同一照片若由 4 個或以上 listings 共用，即視為 placeholder，不作證據。這仍不等於實地視察。
- **Verified poster**：來源本身證明刊登者身分：RentFaster 身分核查、Kijiji verified poster，或 MLS 號碼（持牌 brokerage）。OpenRent 並未看過該單位。
- **Unverified**：沒有上述證明，亦沒有 red flag。
- **Suspect**：有 red flag（符合騙案模式的措辭、整個 suite 價格低於 $650、照片被另一刊登者重用或以另一價格出現、價格屬 outlier）。優先於所有其他 label。

Flags 與 label 並列：cross-posted（附其他副本的連結）、地區只取自文字、只租房間、沒有門牌號碼、沒有照片。
房東的電話號碼及電郵絕不轉載；聯絡方式由來源連結提供。
