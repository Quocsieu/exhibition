# GRAND EXPO V28 — PHASE 5: NPC INTEGRATION & GLOBAL VOICE SWITCHING UI REPORT

**Date:** 2026-12-01  
**Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)  
**Local QA URL (Live):** **http://127.0.0.1:4175/?dualVoice=on** (with local BE `http://localhost:4000`)  
**Status:** **PHASE 5 COMPLETE — USER ACCEPTANCE PENDING** (No Google batch, no production DB writes, no commit/push/deploy).

---

## 1. Source Audit & NPC Integration Matrix

| NPC Type / Entry Point | Audio Entry Point | Current Provider | Global Manager | Cache Integration | Phase 5 Changes |
|---|---|---|---|---|---|
| **Welcome / Onboarding (`OnboardingOverlay.tsx`)** | `piperBrowserTts` + `new Audio()` (legacy) | Piper (legacy) / Audio-First (Dual Voice) | Integrated (`globalVoiceManager`) | L1 + L2 + L3 via `npcAudioFirstService` + `npcWebAudioPlayer` | Uses `tryResolvePreexistingEntityAudio('welcome', 'welcome', 'welcome', voice)` + shared `npcWebAudioPlayer` in Dual Voice mode; stops on skip/close |
| **SalesAssistantNpc (`useNpcConsultationSession.ts`)** | `getBoothAudioCached` + `fetchAudioBlobFromUrl` | Gemini MP3 48k (`vi-north` / `vi-south`) | Integrated (`globalVoiceManager`) | L1 + L2 + L3 + Metadata cache (`60s`) | Added Paused voice-switch preservation (`PAUSED` stays paused, prepares new voice) + `resumeSession` new-voice resolution |
| **Product Narration (`startProductConsultation`)** | `v28Api.getProductConsultation(..., voice)` | Gemini MP3 48k | Integrated (`globalVoiceManager`) | L1 + L2 + L3 | Keeps active product & highlight on voice switch; strict error state if missing |
| **Global Voice UI (`GlobalVoiceSelector.tsx`)** | `globalVoiceManager.switchVoice` | — | Direct `useGlobalVoiceSnapshot` | — | Compact `Miền Bắc \| Miền Nam` pill + status pill in `DynamicWorldHud.tsx` |
| **Legacy `V28NpcConsultantPanel.tsx`** | `npcPanelOpen={false}` (unused in V28 HUD) | Legacy | Untouched | Untouched | Preserved without breaking legacy compatibility |

---

## 2. Global Voice UI, Screenshots & Multi-Viewport QA
- **Design (`FE/src/components/v28/GlobalVoiceSelector.tsx`):**
  - Segmented pill (`Miền Bắc` default | `Miền Nam`), SVG icon (`V28SvgIcon` `audio-on`), zero emojis, zero heavy animations, zero `backdrop-filter: blur`.
  - Stops pointer/click/wheel propagation so clicking UI never triggers 3D click-to-move, camera drag, or raycast.
  - Compact status pill (`Đang chuẩn bị`, `Đang giới thiệu`, `Đã tạm dừng`, `Đang chuyển giọng`, `Audio chưa sẵn sàng` + `Thử lại`), gated by `dualVoiceStrictMode` (`?dualVoice=on` / `localStorage` / `VITE_DUAL_VOICE_ENABLED`).
- **Screenshots:**
  - Desktop `1920x1080`: `C:\Users\QUOC SIEU\.gemini\antigravity\brain\ce413185-e4e3-4e1a-80b0-8368947f31a0\phase5_desktop_1920x1080.png`
  - Mobile `390x844`: `C:\Users\QUOC SIEU\.gemini\antigravity\brain\ce413185-e4e3-4e1a-80b0-8368947f31a0\phase5_mobile_390x844.png`
- **Multi-Viewport Layout & Overflow Results (`http://127.0.0.1:4175/?dualVoice=on`):**

| Viewport | Mode | `scrollWidth × scrollHeight` | Horizontal Overflow | Voice Selector Rect | Overlaps | Status |
|---|---|---|---:|---|---:|---|
| `1920×1080` | Desktop | `1920 × 1080` | `false` | `622.3, 19, 176.4 × 34` | `0` | **PASS** |
| `1366×768` | Desktop | `1366 × 768` | `false` | `622.3, 19, 176.4 × 34` | `0` | **PASS** |
| `1280×800` | Desktop | `1280 × 800` | `false` | `622.3, 19, 176.4 × 34` | `0` | **PASS** |
| `390×844` | Mobile (emulated) | `390 × 844` | `false` | `173.1, 15, 166.8 × 36` | `0` | **PASS** |
| `360×800` | Mobile (emulated) | `360 × 800` | `false` | `173.1, 15, 166.8 × 36` | `0` | **PASS** |

- **E2E Observations (`Gian #1 — Aether Tech Lab`):**
  - `Miền Bắc` selected by default (`aria-pressed="true"`).
  - Switching to `Miền Nam` updated `aria-pressed="true"` & `localStorage['grand-expo.voice-preference.v1'] = "vi-south"` without auto-playing while `IDLE`.
  - Switching back to `Miền Bắc` + `F5` reload preserved `"vi-north"`.
  - `0` console errors, `0` console warnings across all viewports and interactions.

---

## 3. Animation, Product Narration & Cache Integration
- **Animation Sync:** `SalesAssistantNpc.tsx` reads `npcWebAudioPlayer.getAudioAmplitude()` inside `useFrame` (0 React state updates per frame). `SWITCHING`, `PAUSED`, `IDLE`, and `ERROR` return `animState` to `'idle'`; speaking animation activates only after playback starts.
- **Metadata Invalidation:** Added `npcAudioFirstService.invalidateBoothMetaCache(boothId?)` so Admin edits/publishes never leave stale 60s booth metadata.

---

## 4. Benchmarks, 3D Performance & Acceptance Gate Status
- **3D Re-render Protection:** `GlobalVoiceSelector` uses `useGlobalVoiceSnapshot()` (`useSyncExternalStore`) — `DynamicExhibitionScene` / `<Canvas>` does not subscribe and does not re-render or recreate textures/materials/NPCs/AudioContext on voice switch.
- **Newly Measured Browser Benchmarks (F5 IndexedDB, 3G throttling, Walk+Rotate playback, Hardware GPU `Intel Iris Xe`, 30-min Soak):**
  - **BLOCKED / NOT TESTED** in this session (same environment constraints: `evaluate_script` permission timeout for automated F5/3G playback metrics; MCP WebGL uses `Microsoft Basic Render Driver`). Kept in Production Deployment Acceptance Gate.

---

## 5. Build & Full Regression Results
- `npm run typecheck`: **PASS (`TC=0`)**
- `npm run build -w BE`: **PASS (`BE=0`)**
- `npm run build -w FE` (and `dist-local-qa`): **PASS (`FE=0`, `QA=0`)**
- `npx vitest run --maxWorkers=2`: **72/72 test files PASS, 295/295 tests PASS** (`75.13s`), including [v28Phase5NpcIntegrationAndVoiceUi.test.ts](file:///E:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/FE/src/__tests__/v28Phase5NpcIntegrationAndVoiceUi.test.ts) (**3/3 PASS**).

---

## 6. Files Changed, Remaining Coverage & Rollback Strategy
- **Phase 5 Files Changed / Added:**
  - `FE/src/components/v28/GlobalVoiceSelector.tsx` (new)
  - `FE/src/components/v28/DynamicWorldHud.tsx` (integrated `GlobalVoiceSelector` in desktop/mobile focus bars)
  - `FE/src/components/v28/OnboardingOverlay.tsx` (integrated Dual Voice `welcome` audio via `npcAudioFirstService` + `npcWebAudioPlayer`)
  - `FE/src/services/globalVoiceManager.ts` (`resolveDualVoiceEnabled()`)
  - `FE/src/services/npcAudioFirstService.ts` (`invalidateBoothMetaCache()`)
  - `FE/src/hooks/useNpcConsultationSession.ts` (paused voice-switch preservation + `resumeSession` new-voice resolution)
  - `FE/src/__tests__/v28Phase5NpcIntegrationAndVoiceUi.test.ts` (new, 3 tests)
- **Remaining Audio Coverage:** `5` ready pilot clips (`welcome` North/South, `booth-aether-tech` North/South, `prod-aether-hub-x1` North); `141` remaining on local dev DB.
- **Rollback Strategy:** `dualVoiceStrictMode` defaults to `false` in production; `GlobalVoiceSelector` returns `null` when `dualVoiceStrictMode` is `false`, preserving 100% legacy mode.
