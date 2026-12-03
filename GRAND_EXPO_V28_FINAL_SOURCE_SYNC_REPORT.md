# GRAND EXPO V28 — FINAL SOURCE SYNC REPORT (PHASE G6)

- **Date**: `2026-12-03`
- **Base Commit**: `release/v28-dual-voice-audio` @ `37e417f95274f413a0c08088513dcc11898be5b2`
- **Patch**: `scratch/final_cross_platform_user_acceptance/ubuntu_u12_u18_source.patch` (`0` DB, audio, images, or `.env` secrets)

## Audited Source Changes

1. [audioCacheService.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/services/v28/audioCacheService.ts#L280-L284) *(Modified in Phase U18)*:
   - **Why**: `createAudioStorageAdapterFromEnv` ignored `V28_AUDIO_DIR`/`AUDIO_DIR`, preventing isolated BE runtime testing without touching `BE/data/v28_audio/`.
   - **Impact**: Falls back to `DEFAULT_AUDIO_DIR` when env vars are unset; zero effect on cache eviction, deduplication, cancellation, or playback lifecycle.
2. [useNpcConsultationSession.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/hooks/useNpcConsultationSession.ts#L584-L590) *(Modified in Phase U12)*:
   - **Why**: Live voice switch on the same product hit the early replay fast-path (`audioPackRef.current` stale voice) and never called `globalVoiceManager.markPlaying(...)`, sticking UI in `SWITCHING`.
   - **Impact**: Fixes live voice switching without touching shared WebAudio player architecture or cache eviction.
3. [v28LiveVoiceSwitchRegression.test.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/__tests__/v28LiveVoiceSwitchRegression.test.ts) *(Added in Phase U19)*:
   - **Why**: Regression coverage (`2/2 PASS`, `83/83` files / `329/329` tests PASS).
- **Windows Compatibility**: `NOT_VERIFIED` until applied and tested on Windows.
