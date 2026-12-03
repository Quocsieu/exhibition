# GRAND EXPO V28 — FINAL WINDOWS SOURCE SYNC HANDOVER (PHASE H8)

- **Date**: `2026-12-03`
- **Base Commit**: `release/v28-dual-voice-audio` @ `37e417f95274f413a0c08088513dcc11898be5b2`
- **Patch File**: `/home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/final_cross_platform_user_acceptance/ubuntu_final_windows_sync_37e417f.patch`
- **Patch Size**: `20,051` bytes
- **Patch SHA-256**: `530e8d5335b2538a8270b02b94e0fdaa115af758b24178413e623fb278ec66d4`
- **Verified**: `git apply --check` **PASS** on clean `37e417f` worktree (`0` DB/audio/image/secret files).

## Files Included (5 Modified + 2 New Test Files)

1. `BE/src/routes/v28Routes.ts` (H1: `resolveExhibitionWorldForAudioRequest` for Draft Preview audio/consultation)
2. `BE/src/services/v28/audioCacheService.ts` (U18: `V28_AUDIO_DIR`/`AUDIO_DIR` env override)
3. `FE/src/hooks/useNpcConsultationSession.ts` (U12: live voice switch fix)
4. `FE/src/services/v28Api.ts` (H1: forward `previewVersionId` on booth audio/consultation calls)
5. `FE/src/pages/DynamicExhibitionPage.tsx` (H2: suppress `startVisitEngagement` in Draft Preview)
6. `FE/src/__tests__/v28LiveVoiceSwitchRegression.test.ts` (U19 regression tests)
7. `BE/src/__tests__/v28PhaseH4PreviewApiSecurity.test.ts` (H4 preview API security tests)

- **Windows Status**: `NOT_VERIFIED` until applied and tested on Windows (`git apply ubuntu_final_windows_sync_37e417f.patch && npm test`).
