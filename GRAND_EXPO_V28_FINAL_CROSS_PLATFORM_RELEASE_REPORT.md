# GRAND EXPO V28 — FINAL CROSS-PLATFORM RELEASE REPORT (PHASE U20–U21)

- **Date**: `2026-12-03`
- **Final Decision**: **`READY_WITH_LIMITATIONS`** (Technical acceptance, isolated 288/288 migration, 96/96 images, production build, and live voice switch PASS; pending user listening & optional 1800s soak test)
- **Additional Gemini Cost**: **`$0.00`** (`0` Gemini calls)

## 1. Source Changes to Sync Back to Windows

- [useNpcConsultationSession.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/hooks/useNpcConsultationSession.ts#L584-L590): U12 live voice-switch fix (`bypassSameProductCache` + `globalVoiceManager.markPlaying`).
- [audioCacheService.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/services/v28/audioCacheService.ts#L280-L284): Support `V28_AUDIO_DIR` / `AUDIO_DIR` env override in `createAudioStorageAdapterFromEnv`.
- [v28LiveVoiceSwitchRegression.test.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/__tests__/v28LiveVoiceSwitchRegression.test.ts): Dedicated Phase U19 regression tests.

## 2. User Acceptance Access (Isolated Production Runtime — Currently Running)

- **Visitor URL (Published `ver-9e7fbcfaca`)**: `http://127.0.0.1:4175/?world=dynamic`
- **Draft Preview URL (`ver-d21dad3b03`, 144 products / 288 audio — requires Admin session)**: `http://127.0.0.1:4175/?world=dynamic&previewVersionId=ver-d21dad3b03`
- **Admin Portal URL**: `http://127.0.0.1:4175/admin-v28`
- **Backend API**: `http://127.0.0.1:4100` (isolated DB `ubuntu_isolated_env/expo_v28_isolated.db`, isolated audio `ubuntu_isolated_env/v28_audio/`, isolated images `ubuntu_isolated_env/product-images/`).
- **How to Test Live Voice Switching**:
  1. Open Draft Preview (after Admin login) or Visitor URL, enter any occupied booth, click a product.
  2. Click `Miền Bắc` / `Miền Nam` on the top bar while audio is speaking — verify immediate switch to the other regional voice without getting stuck on *"Đang chuyển giọng"*.
- **Original Ubuntu Runtime**: Preserved untouched on `:4000` / `:5173` (`90` MP3, `599` WAV, `ver-855da84256`).
- **Stop Isolated Runtime**: Kill the background `:4100` (`node dist/server.js`) and `:4175` (`vite preview`) tasks, or close their terminals; original Ubuntu `:4000` / `:5173` remains unaffected.
