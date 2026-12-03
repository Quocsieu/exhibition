# GRAND EXPO V28 — UBUNTU FULL REAL DATASET ACCEPTANCE REPORT (PHASE U14)

- **Date**: `2026-12-03`
- **Production Build Verified**: `BE/dist/server.js` (`:4100`) + `FE/dist` (`/assets/index-FlgsPOwr.js`, `VITE_API_URL=http://127.0.0.1:4100`) on `http://127.0.0.1:4175`
- **Hardware GPU**: `ANGLE (Intel, Mesa Intel(R) UHD Graphics 730 (ADL-S GT1), OpenGL ES 3.2)`

## 1. Audio, Image & Build Acceptance

- **288/288 Product Audio HTTP Delivery**: `288/288` `HTTP 200`, `Content-Type: audio/mpeg`, valid MP3 payload; `10/10` ETag `If-None-Match` → **`HTTP 304`**; `0` errors.
- **96/96 Product Images**: `96/96` `HTTP 200`.
- **Published / Draft Isolation**: Published `ver-9e7fbcfaca` (`20` booths); unauthenticated Draft `ver-d21dad3b03` returns `404`.
- **Typecheck / Build / Vitest / Diff**: `npm run typecheck` **0 errors**, `BE` & `FE` builds **PASS**, `npx vitest run --maxWorkers=2` **83/83 files, 329/329 tests PASS**, `git diff --check` **clean**.

## 2. Production Build Performance Benchmark (Chrome, Intel UHD 730)

| Metric | Measured on Ubuntu (`FE/dist`) |
|---|---|
| **usesProdAssets / usesViteDevMain** | `true` / `false` (`/assets/index-FlgsPOwr.js`) |
| **5× Cold Load** | `[319.3, 162, 180.2, 181.8, 196.8]` ms → Median **`181.8 ms`**, P95 **`319.3 ms`** |
| **5× Warm Load** | `[142.5, 141.5, 141.9, 104.3, 113.9]` ms → Median **`141.5 ms`**, P95 **`142.5 ms`** |
| **FPS (Without Audio)** | `46.96 FPS`, P95 `16.8 ms` |
| **FPS (With MP3 Audio Playing)** | **`60.12 FPS`**, P95 **`16.7 ms`**, P99 **`16.8 ms`** |
| **WebAudio Decode & Scheduling** | `aud-88b06728f58d` (`61,821B`, `10.3s`, `ctxState = running`, `49.6 ms`) |
| **Voice Switch UI Latency** | `[64.33, 66.47, 66.41, 66.74]` ms → P95 **`66.74 ms`** |
| **JS Heap Memory** | **`53.66 MB`** used / `83.32 MB` total |
| **Console / Page Errors / Gemini Calls** | `0` / `0` / `0` |

## 3. Limitations

- **1800s (30-Minute) Soak Test**: Deferred in this turn so the live isolated runtime remains immediately available for user listening & manual QA.
- **Booth `welcome` / `company_intro` / `closing`**: Not in the 288 product audio package (`0` Dual Voice MP3s; `0` Gemini calls made).
- **Human Voice Acceptance**: `PENDING_USER_LISTENING`.
