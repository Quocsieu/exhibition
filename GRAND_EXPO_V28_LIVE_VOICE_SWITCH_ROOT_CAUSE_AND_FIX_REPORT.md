# GRAND EXPO V28 — LIVE VOICE SWITCH ROOT CAUSE & FIX REPORT (PHASE U12)

- **Date**: `2026-12-03`
- **Status**: **FIXED & VERIFIED ON REAL CHROME** (`0` Gemini calls, `0` console/page errors)

## 1. Root Cause (U12.1–U12.3)

- **Affected File**: [useNpcConsultationSession.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/hooks/useNpcConsultationSession.ts#L584-L590) (`L587`, `L1031-L1038`, `L1100-L1152`, `L1319-L1326`).
- **Exact Bug**:
  1. When playing a product (`prod-0498d24f-6` in `vi-north`, `aud-bf7dd8b86e7f`), `audioPackRef.current` held the `vi-north` pack.
  2. Clicking `Miền Nam` called `globalVoiceManager.switchVoice('vi-south')` (setting `playbackState = 'SWITCHING'`) and invoked `registerSwitchHandler` → `startProductConsultation(..., { forceReplay: true })`.
  3. At `L1131`, the same-product fast-path (`isSameProduct && options?.forceReplay && (lockedDirect || audioPackRef.current)`) triggered an early `return`, **replaying the stale `vi-north` pack** and **skipping** `globalVoiceManager.beginSession(...)` and `v28Api.getProductConsultation(..., 'vi-south')`!
  4. Additionally, `playFromCursor` never called `globalVoiceManager.markPlaying(...)`, leaving `playbackState` stuck in `SWITCHING` / `LOADING`.
- **Cross-Version Scope**: Present in `release/v28-dual-voice-audio` (`37e417f`) on both dev and prod builds.

## 2. Minimal Surgical Fix (U12.4)

- Added `bypassSameProductCache?: boolean` to `startProductConsultation` (`L1102`, `L1134`) so `registerSwitchHandler` (`L1320`) and `resumeSession` after a `PAUSED` voice switch (`L1034`) clear `audioPackRef.current = null` and fetch/resolve the target voice.
- Added `globalVoiceManager.markPlaying(globalVoiceManager.getSnapshot().generationToken)` at `L587` when `onStartPlayback` fires.

## 3. Chrome & Regression Verification (U12.5–U12.6)

- **Product Used**: `prod-0498d24f-6` (`aud-bf7dd8b86e7f` `vi-north` `60,524B` ↔ `aud-cab0e3e49315` `vi-south` `65,132B`).
- **Chrome Trace (`u12_verify_voice_switch.json`)**:
  - `Miền Bắc` → plays `aud-bf7dd8b86e7f` (`vi-north`), `hasSwitchingText = false`.
  - Switch to `Miền Nam` while playing → fetches `consultation?voice=vi-south` & `aud-cab0e3e49315/stream` (`200 OK`), plays `vi-south`, `hasSwitchingText = false`.
  - Switch back to `Miền Bắc` → RAM cache hit (`0` extra `/stream` fetch), plays `aud-bf7dd8b86e7f` (`vi-north`), `hasSwitchingText = false`.
  - Rapid switch (`Nam → Bắc → Nam`) → settles cleanly on `aud-cab0e3e49315` (`vi-south`), `hasSwitchingText = false`.
  - Reload → `grand-expo.voice-preference.v1 = "vi-south"` preserved.
  - `consoleErrors = []`, `pageErrors = []`, **0 Gemini requests**.
- **Regression**: `npm run typecheck` **0 errors**, `npm test` **82/82 files, 327/327 tests PASS**.
