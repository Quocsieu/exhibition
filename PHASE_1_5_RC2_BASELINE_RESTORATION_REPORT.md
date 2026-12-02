# GRAND EXPO V28 — PHASE 1.5: RC2 BASELINE RESTORATION & REGRESSION PROTECTION REPORT

**Date:** 2026-12-01  
**Primary Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)  
**RC2 Reference Workspace (Read-Only):** `E:\Lập trình\MatBaoWS\exhibition_backup` (`main` @ `9a0abe8` + 6 uncommitted FE files)  
**Untouched Workspace:** `E:\Lập trình\MatBaoWS\exhibition` (`main` @ `9ed4c7b`)

---

## 1. Executive Summary & Acceptance Gate

**Overall Status:** **PASS** (Ready to proceed to Phase 2)

All RC2 performance and GPU lifecycle optimizations (Phase 7.6–7.8) from `exhibition_backup` were selectively integrated hunk-by-hunk into `exhibition-github` while preserving:
- All commits `9a0abe8..9ed4c7b` (`b478d7a`, `6bcab56`, `f724598`, `e35ea28`, `9ed4c7b`, including integrated-GPU DPR 1.4, `preferLightweightNpc` LOD2 on weak/integrated GPUs, `mapProjectionUtils` split, `pointLight` removal, and `castShadow` only on Ring 0).
- All Phase 1 Dual Voice BE work (`regionalVoicePresets.ts`, `v28Database.ts`, `audioCacheService.ts`, `v28Routes.ts`, `v28Phase1DualVoiceConfig.test.ts`), verified byte-for-byte via SHA-256 checksums.

---

## 2. Task 1 — Workspace Protection & Recovery Checkpoint

Checkpoint created at `C:\Users\QUOC SIEU\.gemini\antigravity\brain\ce413185-e4e3-4e1a-80b0-8368947f31a0\scratch\phase1_5_checkpoint\` containing:
- `patches/phase1_exhibition_github.patch`
- `patches/rc2_exhibition_backup.patch`
- `patches/9a0abe8_to_9ed4c7b_6fe.patch`
- `phase1_be_untracked/` (`regionalVoicePresets.ts`, `v28Phase1DualVoiceConfig.test.ts`, `PHASE_1_DUAL_VOICE_CONFIGURATION_REPORT.md`)
- `fe_before_integration/` (copies of all 6 target FE files prior to integration)
- `SHA256SUMS.txt`

---

## 3. Tasks 2–5 — Selective RC2 Integration & Protection

| File | Integrated RC2 Hunks | Preserved `9ed4c7b` / Phase 1 Features |
|---|---|---|
| `FE/src/components/v28/InteractiveMap2D.tsx` | Removed `backdropFilter` / `WebkitBackdropFilter` blur on modal backdrop & card; darkened backdrop to `0.72` | `mapProjectionUtils` import/re-export |
| `FE/src/pages/DynamicExhibitionPage.tsx` | `ZERO_JOYSTICK_VECTOR`, `lastLodAnchorRef` (`< 2.5m` hysteresis), `350ms`/`220ms` timer, memoized callbacks (`handlePlayerMove`, `handleClickNpc`, `handleOpenDirectoryMap`, `handleClickWelcomeGuide`, `handleFloatingJoystickVisual`, `renderExpoRoof`) | `maxPromotionsPerTick: 1`, `didChange` early return, `disableBackdropBlur` (`v28-no-backdrop-blur`) |
| `FE/src/scene/SalesAssistantNpc.tsx` | `preloadSharedNpcMaster(lod)`, `useEffect` cleanup calling `skel.dispose()` on `clonedCharacter` unmount | `detectV28GpuTier()` -> `preferLightweightNpc` (LOD2 on integrated/software GPUs unless active) |
| `FE/src/scene/sceneTextures.ts` | `img.decoding = 'async'` + `img.decode()` before `drawLayout(img)` | Unchanged |
| `FE/src/scene/v28/DynamicBooth3D.tsx` | Ref-counted LRU caches (`MAX_PRODUCT_CARD_TEX_CACHE = 128`, `MAX_SIGN_TEX_CACHE = 64`), `getSharedSlotAccentMaterial`, `createBoothMaterialWarmupGroup`, `disposeBoothMaterialWarmupGroup`, `getBoothTexCacheStats`, `visibleSlotCap` (`2 -> 4 -> 6` over 2 rAFs) | `HighlightPulseDriver`, no dynamic `pointLight` on highlighted slots, `modelGroup` `castShadow = (lodTier === 0)`, `showSign = lodTier !== 2`, `handleSelectSlotProduct` |
| `FE/src/scene/v28/DynamicExhibitionScene.tsx` | `compileAsync` + `preloadSharedNpcMaster(0)` + `createBoothMaterialWarmupGroup` prewarm (`800ms`, `2200ms`), `setEvents({ enabled: false/true })` during camera orbit & `onLostCapture`/`onBlur`/`onVisibilityChange`, `programs` & `boothTexCache` telemetry, `React.memo(DynamicExhibitionScene)` + memoized Canvas props | `legacyBoothAdapterCache`, stable booth handlers, `getLivePlayerTransform`, quantized `V27VisualKitLayer` coords, `240ms` move report |

**Phase 1 Dual Voice BE SHA-256 Verification:** All 5 files (`regionalVoicePresets.ts`, `v28Database.ts`, `audioCacheService.ts`, `v28Routes.ts`, `v28Phase1DualVoiceConfig.test.ts`) matched their pre-integration SHA-256 hashes identically.

---

## 4. Task 6 — Static Verification & Regression

- `git diff --check`: 0 whitespace/conflict issues.
- `npm run typecheck`: **PASS** (`TC=0`, BE & FE).
- `npm run build -w BE`: **PASS** (`BE=0`).
- `npm run build -w FE`: **PASS** (`FE=0`).
- `npx vitest run BE/src/__tests__/v28Phase1DualVoiceConfig.test.ts`: **4/4 PASS** (`178ms`).
- Full `npx vitest run`: **68/68 test files PASS, 280/280 tests PASS** (`29.49s`), including `BE/src/__tests__/v28BatchImportPhase3.test.ts` (`1867ms`).

---

## 5. Tasks 7–9 — Hardware Benchmark, GPU Lifecycle & Functional QA (`http://127.0.0.1:4175/`)

- **Environment Note:** Chrome DevTools MCP WebGL context reported `ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)` (software rasterizer fallback in the MCP browser session), so absolute FPS (~16–25 FPS) reflects software rasterizer throughput rather than native Intel Iris Xe hardware throughput.
- **10-Round Benchmark (Idle, Walk WASD, Orbit, Walk+Rotate, Focus/Exit):**
  - **Zero `799.7ms`-class frame spikes** across all 50 scenario rounds.
  - Max Walk+Rotate frame time across all 10 rounds: **75.0 ms** (p95: `50.1–75.0 ms`).
- **20-Booth GPU Lifecycle & Leak Check:**
  - Baseline (Booth #1): `textures: 46`, `geometries: 234`, `programs: 23`, `jsHeapMB: 35.7`, `boothTexCache: { productCards: 6, productCardRefs: 6, signs: 17, signRefs: 7 }`.
  - Final at Spawn after visiting 20 booths: `textures: 51`, `geometries: 234` (0 growth), `programs: 22` (0 growth), `jsHeapMB: 35.7` (exact baseline), `boothTexCache: { productCards: 12, productCardRefs: 0, signs: 21, signRefs: 1 }`.
  - *Note:* Extended 30-minute soak test was not run in this session; 50-round benchmark + 20-booth lifecycle traversal passed with zero leaks.
- **Functional QA (Desktop `1280x800` & Mobile `390x844`):**
  - Desktop 2D Map, Teleport, Focus/Exit, NPC consultation audio & chat modal all worked cleanly; 0 WebGL/API errors (1 benign `favicon.ico` 404).
  - Mobile `390x844` (`dpr=2`, touch): `scrollWidth === 390` (0 horizontal overflow), 2D Map modal fit viewport (`378.4 x 793.4`), 0 console errors.
