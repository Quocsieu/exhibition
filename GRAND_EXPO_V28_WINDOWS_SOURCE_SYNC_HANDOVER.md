# GRAND EXPO V28 — WINDOWS SOURCE SYNC HANDOVER (PHASE F13)

- **Date**: `2026-12-03`
- **Base Branch / Commit**: `release/v28-dual-voice-audio` @ `37e417f95274f413a0c08088513dcc11898be5b2`
- **Patch File**: `scratch/final_cross_platform_user_acceptance/ubuntu_u12_u18_source.patch` (`0` DB/audio/image/secret files)

## Source Changes to Sync to Windows

1. [useNpcConsultationSession.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/hooks/useNpcConsultationSession.ts#L584-L590): Fixes U12 live voice switch bug (`bypassSameProductCache` in `startProductConsultation`, clearing `audioPackRef.current = null` on switch/resume, and calling `globalVoiceManager.markPlaying(...)`).
2. [audioCacheService.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/services/v28/audioCacheService.ts#L280-L284): Adds `V28_AUDIO_DIR` / `AUDIO_DIR` env override support in `createAudioStorageAdapterFromEnv`.
3. [v28LiveVoiceSwitchRegression.test.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/__tests__/v28LiveVoiceSwitchRegression.test.ts): Dedicated regression tests (`2/2 PASS`).

- **Note**: Windows has **not** yet executed these 3 changes (`NOT_VERIFIED` on Windows until applied and `npm test` run on Windows).
