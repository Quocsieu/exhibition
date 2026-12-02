# GRAND EXPO V28 — END-TO-END LOCAL ACCEPTANCE & DUAL VOICE EXPERIENCE REPORT

- **Official Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Date:** `2026-12-02`
- **Localhost Links for User Verification:**
  - **Visitor Exhibition (Default):** `http://127.0.0.1:4175/`
  - **Visitor Exhibition (Dual Voice Enabled):** `http://127.0.0.1:4175/?dualVoice=on`
  - **Admin Portal:** `http://127.0.0.1:4175/admin`
  - **Backend API:** `http://localhost:4000/api/v28/health`
  - **Listening QA:** `http://127.0.0.1:4176/`

---

## ACCEPTANCE SUMMARY MATRIX

| Task / Feature | Status | Key Evidence & Notes |
|---|---|---|
| **Task 0 — Environment & Baseline** | **PASS** | BE `4000`, FE `4175` (rebuilt w/ `VITE_API_URL=http://localhost:4000`), QA `4176`, SQLite `integrity_check: ok`, backup created, `0` Neon/Render calls. |
| **Task 1 — Admin Website Import (`trienlamso.vn`)** | **BLOCKED** | Admin login & UI work (`POST /api/v28/imports/website` -> HTTP `400` `HTTP_ERROR: fetch failed`); `trienlamso.vn` (`203.205.31.252:443/80`) unreachable from host. |
| **Task 2 — Automatic Product Audio Workflow** | **PARTIAL PASS** | Backend API (`/admin/audio/batch/*`, `V28AudioBatchManager`) supports full product-level North/South batching, estimate, pause, cancel, resume. **Gap:** Admin UI (`AudioManagementPanel.tsx`) lacks North/South selector and estimate/pause/cancel controls when idle. |
| **Task 3 — Visitor Voice Selector UI** | **PARTIAL PASS** | Clean, non-obstructive `Miền Bắc` / `Miền Nam` selector in booth focus mode across all 5 viewports when `?dualVoice=on`. **Gap:** Hidden on plain `/` (flag-gated) and hidden in overview/explore mode. |
| **Task 4 — Real Dual Voice Playback** | **PASS** | Verified in Chrome on `booth-aether-tech` + `prod-aether-hub-x1`: default `vi-north`, switch `vi-south` (`aud-e54c8561d7eb/stream` 200), mute/pause/resume, 6x rapid switch, unready graceful state (`prod-aether-glass-ar`), F5 `localStorage` persistence, `0` JS errors. |
| **Task 5 — Audio URL & Storage Validation** | **PASS** | All `13/13` Dual Voice MP3 READY return `200 OK` + `304 Not Modified`, `ETag`, `Cache-Control: public, max-age=31536000, immutable`, `audio/mpeg`, exact disk byte match, `0` API keys in URLs. Stored in local `BE/data/v28_audio/` (Backend API, no external CDN). |
| **Task 6 — Cache & Preloading Benchmark** | **PASS** | Cold `P95=423.2ms` (≤1000ms), Warm RAM `P95=0.3ms` (≤100ms, `0` net), IndexedDB `P95=194.0ms` (≤200ms), Voice Switch `P95=0.6ms` (≤200ms) across 10 samples each. |
| **Task 7 — Zero Gemini Call During Visitor Playback** | **PASS** | `0` `generativelanguage.googleapis.com` requests in Chrome, Playwright bench, 30m soak, and `ai_usage_logs = 0` in SQLite. |
| **Task 8 — Real Hardware GPU Performance** | **PASS** | `Intel(R) Iris(R) Xe Graphics (Direct3D11)`: Idle `55.02 FPS`, WASD `50.42 FPS`, Audio+Moving `57.39 FPS` (`P95=16.8ms`, `0` long frames, `0%` audio FPS penalty). |
| **Task 9 — 30-Minute Real Browser Soak Test** | **PARTIAL PASS** | Ran `1,803s` (`57` cycles): `0` console/page errors, `0` Gemini requests, heap `11.35 -> 33.47 MB`. **Note:** Headless soak loop did not enter booth audio `/stream` triggers (`audioStreamRequests: 0`); real `/stream` playback was verified in Task 4. |
| **Task 11 — Final Regression** | **PASS** | `typecheck`, `BE build`, `FE build`, and `npx vitest run --maxWorkers=2` (`76/76` files, `312/312` tests) ALL PASS. `13/146` READY & `12/12` Legacy WAV preserved. |

---

## 1. ENVIRONMENT & DISCOVERY FINDINGS (TASKS 0 & 1)

- **Important Discovery Fixed During Acceptance:** `FE/dist-local-qa/` initially pointed to `https://exhibition-xl20.onrender.com` because `VITE_API_URL` was unset during build. Rebuilt `FE/dist-local-qa` with `VITE_API_URL=http://localhost:4000` (no source edit) and restarted Backend port `4000` with latest `BE/dist/server.js`.
- **SQLite WAL-Safe Backup:** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase7d_backup\expo_v28_dev_pre_acceptance.db` (`421,888 B`, SHA-256 `02737dba99802b242fc02a13dac2d8ba127c39c62e3bc172fe3fa685be9f8260`, `integrity_check: ok`).
- **Website Import (`https://trienlamso.vn/`):** Admin UI logged in (`admin` / `expo-admin-2026`), triggered `POST http://localhost:4000/api/v28/imports/website` -> HTTP `400` (`{"error":"Không thể kết nối tới website nguồn: fetch failed.","errorCode":"HTTP_ERROR"}`).

---

## 2–4. AUTOMATIC AUDIO WORKFLOW & VOICE SELECTOR SCREENSHOTS (TASKS 2 & 3)

- **Admin UI (`AudioManagementPanel.tsx`):**
  - Does **not** require per-product manual generation (has 3-step AI flow: Preview -> Approve -> Batch).
  - **Missing in Admin UI:** No `vi-north` / `vi-south` Dual-Voice selector in `Âm thanh & Giọng đọc` (combobox only shows `Giọng nữ tiêu chuẩn`, `Giọng nam tiêu chuẩn`, `Giọng nữ thân thiện`), no pre-start batch cost/time estimate display, and no unassigned product list in the audio tab (though Backend `/admin/audio/batch/*` supports all of these).
- **Visitor Voice Selector UI (`?dualVoice=on`, inside `booth-aether-tech`):**
  - Defaulted to `Miền Bắc` (`aria-pressed="true"`, `localStorage['grand-expo.voice-preference.v1'] = "vi-north"`).
  - Cleanly positioned in top booth header (`y ≈ 17.8px, height 30px`), zero overlap with 3D canvas or bottom controls.
  - **Screenshots Captured:**
    - `1920x1080`: `C:\Users\QUOC SIEU\.gemini\antigravity\brain\80ac6768-83b4-4157-8e17-65618908e603\.system_generated\steps\165\media_0.png`
    - `1366x768`: `C:\Users\QUOC SIEU\.gemini\antigravity\brain\80ac6768-83b4-4157-8e17-65618908e603\.system_generated\steps\171\media_0.png`
    - `768x1024`: `C:\Users\QUOC SIEU\.gemini\antigravity\brain\80ac6768-83b4-4157-8e17-65618908e603\.system_generated\steps\177\media_0.png`
    - `390x844`: `C:\Users\QUOC SIEU\.gemini\antigravity\brain\80ac6768-83b4-4157-8e17-65618908e603\.system_generated\steps\183\media_0.png`
    - `360x800`: `C:\Users\QUOC SIEU\.gemini\antigravity\brain\80ac6768-83b4-4157-8e17-65618908e603\.system_generated\steps\189\media_0.png` *(Chrome on Windows enforced min-width ~502px)*.

---

## 5–7. DUAL VOICE PLAYBACK, AUDIO URLS & ZERO GEMINI CALLS (TASKS 4, 5 & 7)

- **Storage Location:** Local filesystem `BE/data/v28_audio/` served via `GET http://localhost:4000/api/v28/audio/:audioId/stream` (Backend Audio API; **no** external CDN configured).
- **All `13/13` Dual Voice MP3 READY Verified:**
  - `200 OK` + `304 Not Modified` on `If-None-Match`
  - `Content-Type: audio/mpeg`, `Cache-Control: public, max-age=31536000, immutable`, `ETag` present
  - Exact byte match (`50,589 B` – `118,701 B`), `0` API keys in URLs.
- **Chrome Playback Verification:**
  - `booth-aether-tech` welcome (`aud-695143e4b469/stream`) + `prod-aether-hub-x1` (`vi-north` & `vi-south` `aud-e54c8561d7eb/stream` 200 OK).
  - Mute/pause/resume, 6x rapid switch, leave/return/F5 persistence (`vi-south` retained), and unready `prod-aether-glass-ar` (`Audio chưa sẵn sàng`, zero fallback, zero Gemini call) all verified.
  - **Google Provider Call Counter:** `0` requests (`ai_usage_logs = 0`, `0` network calls to `generativelanguage.googleapis.com`).

---

## 8–10. LATENCY BENCHMARK, HARDWARE GPU PERFORMANCE & 30-MIN SOAK (TASKS 6, 8 & 9)

- **Latency Benchmark (10 samples each, scheduling + decode):**
  - **Cold Load:** `min 127.1ms`, `median 219.75ms`, **`P95 423.2ms`**, `max 423.2ms`
  - **Warm RAM Cache:** `min 0.1ms`, `median 0.1ms`, **`P95 0.3ms`**, `0` network calls
  - **IndexedDB Cache:** `min 86.3ms`, `median 146.65ms`, **`P95 194.0ms`**
  - **Preloaded Voice Switch:** `min 0.1ms`, `median 0.2ms`, **`P95 0.6ms`**
- **Hardware GPU Performance (`Intel(R) Iris(R) Xe Graphics Direct3D11`):**
  - **Idle:** `55.02 FPS`, `P95=33.3ms`, `P99=33.4ms`, `1` long frame, `heap 11.35 MB`
  - **WASD Movement:** `50.42 FPS`, `P95=33.3ms`, `P99=83.4ms`, `7` long frames
  - **Audio + Movement:** `57.39 FPS`, `P95=16.8ms`, `P99=33.4ms`, `0` long frames, `0` long tasks (`0%` audio FPS penalty).
- **30-Minute Soak Test (`1,803s`, `57` cycles):**
  - `0` console errors, `0` page errors, `0` Gemini requests, `heap 11.35 -> 33.47 MB` (`+22.12 MB`).

---

## 11. FINAL REGRESSION & DATA INTEGRITY (TASK 11)

- `npm run typecheck`, `npm run build -w BE`, `npm run build -w FE`: **PASS** (`exit 0`)
- `npx vitest run --maxWorkers=2`: **`76/76` files PASS, `312/312` tests PASS** (`0` failed, `0` skipped, `0` timeouts)
- `BE/data/expo_v28_dev.db`: `PRAGMA integrity_check: ok`; **`13/146`** Dual Voice MP3 READY (`7` `vi-north`, `6` `vi-south`), **`12/12`** Legacy WAV active.

---

## 12. REAL DEFECTS, MISSING FEATURES & ACCEPTANCE CONCLUSION

1. **Identified Defects / Gaps (for User Approval before fixing):**
   - **G1:** `GlobalVoiceSelector` is gated behind `?dualVoice=on` and only renders inside booth focus mode (hidden on plain `/` and overview mode).
   - **G2:** Admin `AudioManagementPanel.tsx` lacks a `vi-north` / `vi-south` Dual-Voice batch selector and pre-start estimate/pause/cancel UI when no job is running.
   - **G3:** `https://trienlamso.vn/` is unreachable from this host (`ERR_CONNECTION_TIMED_OUT` on `203.205.31.252:443/80`).
2. **Conclusion:** Core Dual-Voice playback, Backend batch persistence/recovery, multi-tier caching, hardware GPU performance, and `312/312` regression tests are **verified PASS on localhost**. Recommend approving minimal fixes for **G1** (enable `GlobalVoiceSelector` by default + overview mode) and **G2** (expose North/South batch selector in Admin UI) once `trienlamso.vn` connectivity and Google TTS quota/budget are confirmed.
