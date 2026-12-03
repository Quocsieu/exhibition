# GRAND EXPO V28 — UBUNTU SOURCE RECONCILIATION REPORT (PHASE U10)

- **Date**: `2026-12-03`
- **Ubuntu Workspace**: `/home/binhphan/Downloads/exhibition-github`
- **Git Branch / HEAD**: `release/v28-dual-voice-audio` @ `37e417f`
- **Regression Verification**: `npm run typecheck` **0 errors**, `git diff --check` **clean**, `npm test` **82/82 test files, 327/327 tests PASS**

## 1. Source Version Comparison (U10.1)

| Item | Windows Accepted Baseline | Ubuntu Actual | Status |
|---|---|---|---|
| **Branch / HEAD** | `main` @ `2bc78d3` + local fixes → pushed to `release/v28-dual-voice-audio` @ `37e417f` | `release/v28-dual-voice-audio` @ `37e417f` | **MATCHED** (+ local U12 fix in `useNpcConsultationSession.ts`) |
| **Test Suite** | `82/82` files, `327/327` tests PASS | `82/82` files, `327/327` tests PASS | **MATCHED** |
| **Runtime Mode** | `FE/dist` (`:4175`) + `BE/dist` (`:4000`) | Vite dev (`:5173`) + `tsx watch` (`:4000`) | Different runtime mode (dev vs prod preview) |

## 2. Version & Dataset Reconciliation (U10.2 & U10.3)

| Version ID | Environment | Company ID | Status | Booths | Products | Dual Voice MP3 |
|---|---|---|---|---:|---:|---:|
| `ver-9e7fbcfaca` | Windows | `company-b646a2b5` | Published | 20 | — | Preserved |
| `ver-d21dad3b03` | Windows | `company-b646a2b5` (`Triển lãm số Con đường nông sản`) | Draft | 48 (27 occupied, 21 empty, 8 zones) | 144 | **288 / 288 READY** (144 North + 144 South) |
| `ver-855da84256` | Ubuntu | `company-booth-aether-tech` (`Con Đường Nông Sản`) | Published (`v4`) | 30 (30 occupied, 26 zones) | 144 slot-assigned (154 active) | **90 / 288 READY** (45 North, 45 South, 198 MISSING) |

- **Key Finding (U10.3)**: Although both environments have `144` products for *"Con đường nông sản"*, they use **different `company_id`s** (`company-b646a2b5` vs `company-booth-aether-tech`), **different `version_id`s** (`ver-d21dad3b03` vs `ver-855da84256`), and **different `product_id`s**. Therefore, `v28AudioMigrationCli` (`schemaVersion: v28-audio-migration/v1`, which enforces strict `company_id` + `product_id` ownership) requires migrating **both** the Windows business dataset/SQLite snapshot and the Windows 288-MP3 migration package together.
