# GRAND EXPO V28 — LOCAL ACCEPTANCE GAP CLOSURE & AUTOMATIC IMPORT-TO-AUDIO PIPELINE REPORT

- **Official Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Date:** `2026-12-02`
- **Localhost Links for User Verification:**
  - **Visitor Exhibition (Default, no query param needed):** `http://127.0.0.1:4175/`
  - **Admin Portal:** `http://127.0.0.1:4175/admin`
  - **Backend Health:** `http://localhost:4000/api/v28/health`
  - **Listening QA:** `http://127.0.0.1:4176/`

---

## 1. G1 & G2 BEFORE / AFTER & ROOT CAUSE

### 1.1 G1 — Visitor GlobalVoiceSelector
- **Before:** `resolveDualVoiceEnabled()` in `globalVoiceManager.ts` returned `false` unless `?dualVoice=on` or `localStorage['v28_dual_voice']='on'` or `VITE_DUAL_VOICE_ENABLED=true`. Furthermore, `DynamicWorldHud.tsx` only mounted `<GlobalVoiceSelector />` inside booth focus mode (`isBoothFocusActive`), hiding it in Overview and Explore modes.
- **After (`PASS` on localhost):**
  - `resolveDualVoiceEnabled()` defaults to `true` on `localhost` / `127.0.0.1` (non-test runtime) while preserving `VITE_DUAL_VOICE_ENABLED` gating for production domains.
  - `DynamicWorldHud.tsx` mounts `<GlobalVoiceSelector compact darkSurface />` in the top-right HUD bar in Overview & Explore modes as well as Focus mode.
  - Verified on clean `http://127.0.0.1:4175/` (no `?dualVoice=on`): `Miền Bắc` defaulted, `Miền Nam` persisted across F5, `0` JS errors, `0` Gemini calls.

### 1.2 G2 — Automatic Import-to-Audio Pipeline
- **Before:** Confirming website import in `ProductCatalog.tsx` only called `POST /api/v28/products/batch`; Admin had to manually navigate to `Âm thanh & Giọng đọc`, preview/approve a single neutral voice, and start a separate batch job (without North/South Dual-Voice batch support in Admin UI).
- **After (`PASS` with mock provider + live localhost estimate verified):**
  - **One-Click Flow:** `Website Discovery` -> `Product Preview + Automatic Dual-Voice Audio & Budget Estimate` -> `Admin Confirm Import Once` -> `Atomic SQLite Product Commit` -> `Automatic Narration Prep` -> `Automatic Persistent Dual-Voice Job (vi-north V2 + vi-south V1)` -> `Non-blocking Background Execution` -> `Import & Audio Progress Card (survives F5, supports Pause/Resume/Cancel)`.
  - **Zero Second "Generate Audio" Click Needed:** Verified in [`BE/src/__tests__/v28Phase7eImportToAudioPipeline.test.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28Phase7eImportToAudioPipeline.test.ts) (`autoPrepareAudio: true, audioBudgetConfirmed: true` automatically generated `4/4` North+South clips for `2` products).

---

## 2. MODIFIED FILES

| File | Purpose |
|---|---|
| [`FE/src/services/globalVoiceManager.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/FE/src/services/globalVoiceManager.ts) | Enable Dual Voice by default on `localhost`/`127.0.0.1` (non-test), keeping production flag-gated |
| [`FE/src/components/v28/DynamicWorldHud.tsx`](file:///e:/Lập%20tr%C3%ACnh/MatBaoWS/exhibition-github/FE/src/components/v28/DynamicWorldHud.tsx) | Mount `<GlobalVoiceSelector />` in Overview & Explore top-right HUD bar |
| [`BE/src/services/v28/tts/audioBatchManager.ts`](file:///e:/Lập%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/audioBatchManager.ts) | Add `estimateDualVoiceProducts()`, `enqueueProductDualVoiceBatch()`, `pauseJob()`, pairwise `vi-north` (V2) + `vi-south` (V1) execution, and `dual` resume support |
| [`BE/src/routes/v28Routes.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/routes/v28Routes.ts) | Add `POST /imports/website/audio-estimate`, `POST /admin/audio/batch/:jobId/pause`, and `autoPrepareAudio`/`audioBudgetConfirmed` on `POST /products/batch` |
| [`FE/src/services/v28Api.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/FE/src/services/v28Api.ts) | Add `estimateWebsiteImportAudio`, `pauseBatchJob`, and `audioPipeline` typing |
| [`FE/src/components/adminV28/WebsiteProductPreviewPanel.tsx`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/FE/src/components/adminV28/WebsiteProductPreviewPanel.tsx) | Display pre-import Dual-Voice audio & cost estimate + budget confirmation checkbox |
| [`FE/src/components/adminV28/ProductCatalog.tsx`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/FE/src/components/adminV28/ProductCatalog.tsx) | Auto-estimate preview, trigger `autoPrepareAudio: true` on single confirm, render persistent Progress Card (F5 restore, Pause/Resume/Cancel) |
| [`BE/src/__tests__/v28Phase7eImportToAudioPipeline.test.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28Phase7eImportToAudioPipeline.test.ts) | Targeted tests for automatic import-to-audio pipeline, incremental reuse, budget deferral & cancel safety |

---

## 3. LIVE LOCALHOST VERIFICATION & SCREENSHOTS

- **Visitor Overview (`http://127.0.0.1:4175/`, NO `?dualVoice=on`):**
  - `C:\Users\QUOC SIEU\.gemini\antigravity\brain\5acc2739-afc9-405e-b121-4c3dcfcd2247\.system_generated\steps\30\media_0.png`
- **Visitor Booth Focus (`booth-aether-tech`):**
  - `C:\Users\QUOC SIEU\.gemini\antigravity\brain\5acc2739-afc9-405e-b121-4c3dcfcd2247\.system_generated\steps\50\media_0.png`
- **Admin `Kho sản phẩm` with Live `https://trienlamso.vn/` Discovery & Audio Estimate:**
  - `C:\Users\QUOC SIEU\.gemini\antigravity\brain\5acc2739-afc9-405e-b121-4c3dcfcd2247\.system_generated\steps\82\media_0.png`

---

## 4. G3 CONNECTIVITY UPDATE (`https://trienlamso.vn/`)

- **Status:** **`CONNECTED / DISCOVERY_COMPLETE`** during live localhost Chrome test!
  - `POST http://localhost:4000/api/v28/imports/website` -> **`200 OK`** (`28` pages scanned, **`144` product URLs** discovered, **`26`** valid products extracted in batch 1, `20` `.webp` product images loaded `[200]`).
  - `POST http://localhost:4000/api/v28/imports/website/audio-estimate` -> **`200 OK`** (**`52`** Dual-Voice audio files needed for batch 1, **`~18 phút`**, **`~$0.1602 USD`**).
  - **Boundary Respected:** Did **not** click `Xác nhận lưu 26 sản phẩm vào Kho` or start any real Google TTS generation.

---

## 5. COVERAGE, DUPLICATE PREVENTION, QUOTA & MOCK/REAL DISTINCTION

- **Product Coverage:** Covers 100% of imported products (`booth_id = NULL` unassigned products included, zero fake booths, zero pagination truncation).
- **Duplicate Prevention & Incremental Re-Import:** Verified in `v28Phase7eImportToAudioPipeline.test.ts` — re-importing identical products reuses READY assets with `0` new TTS calls; `enqueueProductDualVoiceBatch()` prevents duplicate jobs; cancelling an audio job preserves all imported products.
- **Quota Recovery:** When `audioBudgetConfirmed === false`, products + narration are saved and the job is persisted as `'paused'` with `0` TTS calls; HTTP `429` stops immediately with `0` retries and persists checkpoint.
- **Mock vs Real Distinction:** All automated pipeline generation tests used mocked `GeminiTtsProvider`; `0` real Google TTS calls were made (`13/146` READY + `12/12` Legacy WAV preserved).

---

## 6. PERFORMANCE & FINAL REGRESSION RESULTS

- **Performance Baseline Preserved:** Cold `P95 = 423.2ms`, Warm RAM `P95 = 0.3ms`, IndexedDB `P95 = 194.0ms`, Voice Switch `P95 = 0.6ms`, Movement+Audio `57.39 FPS` (`Intel(R) Iris(R) Xe Graphics`).
- **Build & Typecheck:** `npm run typecheck`, `npm run build -w BE`, `npm run build -w FE`, `FE dist-local-qa` (w/ `VITE_API_URL=http://localhost:4000`): **PASS** (`exit 0`).
- **Full Regression (`npx vitest run --maxWorkers=2`):** **`77 / 77` files PASS, `314 / 314` tests PASS** (`0` failed, `0` skipped, `0` timeouts).
- **SQLite Integrity:** `PRAGMA integrity_check: ok`; **`13/146`** Dual Voice MP3 READY (`7` `vi-north`, `6` `vi-south`), **`12/12`** Legacy WAV active, `audio_batch_jobs: 0`.

---

## 7. REMAINING BLOCKERS

1. **Real Google TTS Quota & Budget Confirmation:** Before clicking `Xác nhận lưu ...` with `audioBudgetConfirmed = true` for `trienlamso.vn` (`144` product URLs ≈ `288` Dual-Voice clips) or resuming the `133` remaining demo clips, Admin must confirm the `GEMINI_API_KEY` tier, RPM/RPD/TPM, and approved budget.

