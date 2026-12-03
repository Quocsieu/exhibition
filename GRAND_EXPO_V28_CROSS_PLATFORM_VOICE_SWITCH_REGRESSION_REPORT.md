# GRAND EXPO V28 — CROSS-PLATFORM VOICE SWITCH REGRESSION REPORT (PHASE U19)

- **Date**: `2026-12-03`
- **Status**: **PASS** (`FE/src/hooks/useNpcConsultationSession.ts` U12 fix preserved & verified)
- **New Regression Test**: [v28LiveVoiceSwitchRegression.test.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/__tests__/v28LiveVoiceSwitchRegression.test.ts) (**2/2 PASS**)
- **Full Suite**: **83/83 test files, 329/329 tests PASS** (`0` failed, `0` skipped)

## Verified Behaviors

1. **U12 Fix Preserved**: `bypassSameProductCache` in `startProductConsultation` (`L1104`, `L1134`) + clearing `audioPackRef.current = null` in `registerSwitchHandler` (`L1331`) & `resumeSession` (`L1034`) + `globalVoiceManager.markPlaying(...)` (`L587`).
2. **State Machine Matrix**:
   - `LOADING → PLAYING` via `markPlaying`
   - `PLAYING` `vi-north ↔ vi-south` switches without getting stuck in `SWITCHING`
   - Rapid switching (`vi-south → vi-north → vi-south`) settles on latest token & rejects stale tokens
   - `IDLE` switch updates preference only (`0` auto-play)
   - `PAUSED` switch preserves `PAUSED` and fetches target voice on resume
   - Target voice missing → `markError` exits `SWITCHING` cleanly
   - Reload persistence (`grand-expo.voice-preference.v1`) & `0` Gemini calls verified in real Chrome (`u12_verify_voice_switch.json`).
