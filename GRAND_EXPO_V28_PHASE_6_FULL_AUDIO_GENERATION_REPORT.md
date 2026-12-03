# GRAND EXPO V28 — PHASE 6 FULL AUDIO GENERATION REPORT

- **Date:** `2026-12-03 00:48 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes)
- **Active Company:** `Triển lãm số Con đường nông sản` (`company-b646a2b5`, `https://trienlamso.vn/`)
- **Draft Version:** `ver-d21dad3b03` (`8` zones, `48` booths, `144` allocated product slots across `27` booths, `0` overflow)
- **Published Version Preserved:** `ver-9e7fbcfaca` (`20` booths, untouched)

---

## 1. PHASE 6B IMPORT & AUDIO INVENTORY SUMMARY

- **Official Batch Import:** `144/144` products imported (`0` failed, `0` duplicates, `8` categories).
- **Narration & Payload Check:**
  - Single-voice narration total: **`21,995` ký tự** (`144` products).
  - Dual-voice total sent to Gemini: **`43,990` ký tự** (`288` targets = `21,995 × 2`).
- **Configuration Locked (6C.1):**
  - Model: `gemini-3.8-flash-tts`, Voice: `Aoede`, Logical voices: `vi-north` (V2 North) & `vi-south` (V1 South).
  - Output: MP3 `48 kbps` mono via `ffmpeg-static`.
  - Concurrency: Gemini `1`, FFmpeg `1`, Pacing: `15,000 ms`, Retry: `0`, Fallback: `OFF`.

---

## 2. HTTP 503 INCIDENT TIMELINE & RECOVERY AUDIT (6C-R0 / 6C-R1)

1. **Run 1 (`task-1497`, `15:53:47Z` – `15:56:58Z`):** `10` requests dispatched (`9` succeeded, `1` interrupted mid-flight when progress script hit SQL query error before DB commit).
2. **Run 2 (`task-1510`, `15:57:52Z` – `17:20:32Z`):** Resumed remaining `278` targets. At `259/288` cumulative dispatched (`256` succeeded), Gemini API returned **`HTTP 503 UNAVAILABLE`** (*"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later."*) at `2026-12-02T17:20:24.513Z`, followed by a `20000ms` timeout on the aborted in-flight call at `17:20:25.509Z`. Batch stopped immediately per **6C.5** (zero auto-retry, zero fallback).
3. **Recovery Audit (`6C-R0`):**
   - Confirmed `0` running tasks/workers (`worker_pid = 0`).
   - Reconciled ledger: `259 dispatched = 256 succeeded + 2 failed + 1 interrupted`.
   - Reconciled DB inventory: `129/144` North READY, `127/144` South READY, **`32` missing targets** (`0` invalid, `0` duplicate).
   - Created WAL-safe backup at `scratch/phase6c_r0_recovery_backup/expo_v28_dev.db` (`integrity_check: ok`, `foreign_key_check: []`).
4. **Provider Recovery Gate (`6C-R1`) & Resume (`task-1558`, `17:35:41Z` – `17:46:59Z`):**
   - Enforced `> 15 phút` cooldown (`17:20:25Z` → `17:35:41Z`) before resuming `32` missing targets under authorized cumulative `hardLimit = 291`.
   - Completed all `32/32` remaining targets in `649s` with `0` errors.

---

## 3. FINAL CUMULATIVE REQUEST LEDGER & COST

- **Cumulative Dispatched Requests:** **`291 / 291`** (`288` succeeded, `2` failed, `1` interrupted)
- **Total Input Characters Dispatched:** **`44,445` ký tự** (bao gồm `3` lượt retry/interrupted)
- **Estimated Cumulative Cost:** **`$0.8963 USD`** (`~22,856 VND`, nằm trong ngân sách mục tiêu `$1.00 USD`)
- **Actual Billing:** `UNKNOWN` (chưa có dữ liệu billing chính thức từ Google Cloud Billing API trong phiên này; không coi estimated cost là actual billing).

---

## 4. FULL AUDIO ACCEPTANCE (288/288) & STORAGE BREAKDOWN

| Chỉ số nghiệm thu | Kết quả thực tế |
|---|---|
| **North READY (`vi-north`)** | **`144 / 144`** (`0` missing) |
| **South READY (`vi-south`)** | **`144 / 144`** (`0` missing) |
| **Complete Product Pairs** | **`144 / 144`** (`288 / 288` READY) |
| **Stale / Invalid / Duplicate / Fallback** | **`0` / `0` / `0` / `0`** |
| **MP3 Decode & File Existence** | **`288 / 288` (`100%`)** |
| **Legacy Audio Preserved** | `13` Gemini demo MP3 + `12` legacy WAV (`local-fallback`) nguyên vẹn |

### Storage Breakdown (`BE/data/v28_audio`)
- **288 New Product MP3:** `17.62 MB` (`18,479,664 bytes`)
- **13 Existing Demo MP3:** `0.95 MB` (`997,785 bytes`)
- **12 Legacy WAV:** `1.32 MB` (`1,382,928 bytes`)
- **11 Temp Files:** `1.21 MB` (`1,267,684 bytes`)
- **1,567 Pre-existing Orphan Files:** `164.32 MB` (`172,303,188 bytes`, giữ nguyên không xóa)
- **Total `v28_audio` Directory:** `185.42 MB` (`1,891` files)

### HTTP Serving Verification
- `GET /api/v28/audio/aud-88b06728f58d/stream` (`vi-north`): `HTTP 200`, `Content-Type: audio/mpeg`, `ETag`, `Cache-Control: public, max-age=31536000, immutable`, `If-None-Match` → **`HTTP 304`**.
- `GET /api/v28/audio/aud-7d042cb7c4f7/stream` (`vi-south`): `HTTP 200`, `Content-Type: audio/mpeg`, `ETag`, `Cache-Control: public, max-age=31536000, immutable`, `If-None-Match` → **`HTTP 304`**.

### Migration Package & SHA256 Manifest
- **Audio Migration Package:** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase6c_audio_migration_package` (`290` exported items, `schemaValid: true`, `dry-run` `ALREADY_EXISTS: 288`, `OWNER_MISMATCH: 2` cho 2 demo audio không thuộc `company-b646a2b5`, `CHECKSUM_FAILED: 0`).
- **SHA256 Manifest (288 files):** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase6c_final_sha256_manifest.json`.

---

## 5. HUMAN LISTENING ACCEPTANCE STATUS

- **Technical Audio Acceptance:** **PASS** (`288/288` READY, MP3 decode & HTTP 200/304 verified).
- **Human Listening Acceptance:** **PENDING_USER_LISTENING** — Chưa tự tuyên bố chất lượng nghe chủ quan; cần người dùng nghe kiểm tra thực tế trên Draft `ver-d21dad3b03` để xác nhận.
