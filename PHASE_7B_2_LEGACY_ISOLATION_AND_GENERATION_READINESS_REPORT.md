# GRAND EXPO V28 — PHASE 7B.2: LEGACY ISOLATION FIX & GENERATION READINESS REPORT

- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Date:** 2026-12-01
- **Execution Mode:** Minimal fix + targeted recovery + read-only pricing/workflow audit (0 Google TTS calls, 0 billing activation, 0 production DB changes, 0 commit/push/deploy).
- **Status:** **`PASS`** (Legacy isolation fixed, `12/12` legacy WAV active, `12/146` Dual Voice MP3 READY, `74/74` test files / `297/297` tests PASS).

---

## 1. ROOT CAUSE

Audited all 4 `is_active = 0` deactivation sites in [audioCacheService.ts](file:///E:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/audioCacheService.ts):
1. **`ensureCachedAudio` (lines 841–859):** Used `AND (logical_voice_id = ? OR logical_voice_id = '')` when `logicalVoiceId` was set, and omitted `logical_voice_id` entirely when unset — causing Dual Voice (`vi-north`/`vi-south`) generation to deactivate legacy (`logical_voice_id = ''`) rows, and legacy generation to deactivate Dual Voice rows.
2. **`generateAdminAudio` cross-entity cache hit link (lines 1296–1332):** Ran `UPDATE audio_assets SET is_active = 0 ... WHERE entity_type = ? AND entity_id = ? AND slot_key = ?` without scoping by `COALESCE(logical_voice_id, '')` and inserted cloned rows without `logical_voice_id` / `style_hash`.
3. **`uploadAdminAudio` (line 1188):** Intentionally deactivates TTS rows when Admin uploads a manual recording (`RECORDED` mode); kept unchanged.

---

## 2. CODE CHANGES & 3. BEFORE / AFTER SQL BEHAVIOR

Modified [audioCacheService.ts](file:///E:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/audioCacheService.ts):
- **Before (`ensureCachedAudio`):**
  `WHERE entity_type = ? AND entity_id = ? AND slot_key = ? AND source_type != 'uploaded' AND (logical_voice_id = ? OR logical_voice_id = '')`
- **After (`ensureCachedAudio` & `generateAdminAudio` link):**
  `WHERE entity_type = ? AND entity_id = ? AND slot_key = ? AND source_type != 'uploaded' AND COALESCE(logical_voice_id, '') = ?`
  - `vi-north` only deactivates old `vi-north`.
  - `vi-south` only deactivates old `vi-south`.
  - Legacy (`''`) only deactivates old legacy (`''`).

---

## 4. LEGACY RECOVERY RESULT (`aud-2553fc87b57c`)

- Verified `booth_booth-ecovita-craft_welcome_a1664c0e1c7e8da28f81c628db33cd35.wav` (`115,244 B`) exists on disk with valid RIFF/WAVE header, `status = 'ready'`, `needs_update = 0`, and zero conflicting active legacy rows.
- Executed targeted `BEGIN IMMEDIATE` transaction setting `is_active = 1` on `aud-2553fc87b57c`.

---

## 5. AUDIO COVERAGE

- **Legacy WAV Files:** `12 / 12` intact on disk | **Legacy Active Metadata:** **`12 / 12`**
- **Dual Voice MP3 (`gemini-3.8-flash-tts`):** **`12 / 146` READY** (`6` `vi-north`, `6` `vi-south`, `925,308 B`, `155.4 s` total duration, `12.95 s` avg/clip)
- **Dual Voice MISSING:** **`134 / 146`** (`67` `vi-north`, `67` `vi-south`)

---

## 6. REGRESSION RESULTS (AFTER FINAL EDIT)

Added [v28Phase7b2LegacyIsolation.test.ts](file:///E:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28Phase7b2LegacyIsolation.test.ts) covering all 12 isolation, regeneration, fallback, immutability, and batch-skipping cases:
- `npm run typecheck`: **PASS** (`TC=0`)
- `npm run build -w BE`: **PASS** (`BE=0`)
- `npm run build -w FE`: **PASS** (`FE=0`)
- `VITE_API_URL=http://localhost:4000 npx vite build --outDir dist-local-qa`: **PASS** (`QA=0`)
- `npx vitest run --maxWorkers=2`: **PASS** (**74/74 test files**, **297/297 tests passed**, `147.51s`)

---

## 7. BATCH RESUME READINESS

- **Status:** **`READY`** — `batch_progress.json` + SQLite `isReady()` skip all `12` READY clips and resume cleanly at `booth:booth-nordic-living:welcome` (`vi-north`), preserving all `12` legacy WAVs.

---

## 8. VERIFIED PAID TIER PRICING, 9. QUOTA & 10. COST ESTIMATE

- **Official Published Pricing (`ai.google.dev` for `gemini-3.8-flash-tts`):**
  - Free Tier: `$0` (verified `10 RPD` limit on current project).
  - Paid Tier 1: **`$0.50 / 1M`** text input tokens; **`$9.00 / 1M`** audio output tokens (~`25` tokens/sec of audio).
- **Project-Specific Paid Tier 1 Quota:** **`UNKNOWN`** *(requires viewing user's Google Cloud / AI Studio quota dashboard after billing link; published Tier 1 specialized TTS limits are typically `~100 RPD`, `10–60 RPM`, `10k–100k TPM`; billing alerts & spend caps can be configured in Google Cloud Billing).*
- **Estimated Cost for `134` Remaining Clips** (based on `12` actual READY clips averaging `12.95 s` -> `~1,735.3 s` audio):
  - Audio output: `~43,383` tokens × `$9.00/1M` ≈ **`$0.39` USD**
  - Text input: `~40,200` tokens × `$0.50/1M` ≈ **`$0.02` USD**
  - **Total Estimated One-Time Generation Cost:** **`~$0.41 USD`** (`~$0.35–$0.55` range; **estimated**, not actual billed cost). **Visitor playback cost: `$0`**.

---

## 11. ADMIN GENERATION READINESS

- **Supported:** Import company/products, edit product/booth/narration, Draft vs Published isolation, incremental `needs_update` regeneration, pause/resume on 429, Published snapshot protection.

---

## 12. REMAINING BLOCKERS & 13. ROLLBACK INSTRUCTIONS

- **Remaining Blocker:** Google Free Tier `10 RPD` limit (`134` clips remaining -> either 14 Free Tier daily batches or Paid Tier 1 approval).
- **Rollback:** Restore `BE/src/services/v28/audioCacheService.ts` from `phase7b2_checkpoint/audioCacheService.ts` (`SHA256: 1B620BA8708F33DB08F5247756936B1D28E07BC3B9E77E8A1256CB1BF69D1F44`) and remove `BE/src/__tests__/v28Phase7b2LegacyIsolation.test.ts`.
