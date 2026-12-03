# GRAND EXPO V28 — UBUNTU 30-MINUTE SOAK REPORT (PHASE F9)

- **Date**: `2026-12-03`
- **Status**: **PASS** (**`1,807` seconds continuous real Chrome soak**, **`328` full interaction cycles**)
- **Raw Time Series**: `scratch/final_cross_platform_user_acceptance/f9_soak_timeseries.jsonl`
- **Summary**: `scratch/final_cross_platform_user_acceptance/f9_soak_summary.json`

## 1. Key Stability Metrics (`t = 65s` → `t = 1806s`)

| Metric | Start (`t = 65s`) | Mid (`t = 973s`) | End (`t = 1806s`) | Assessment |
|---|---:|---:|---:|---|
| **Elapsed Seconds** | `65` | `973` | **`1,807`** | Meets `>= 1800s` |
| **Completed Cycles** | `12` | `177` | **`328`** | Continuous WASD/Map/Booth/Product/Audio/Voice |
| **Average FPS** | `57.23` | `60.53` | **`60.45`** | **0 FPS degradation** |
| **Frame Time P95 / P99** | `19.2 / 19.4 ms` | `16.7 / 16.8 ms` | **`16.8 / 16.8 ms`** | Rock steady |
| **Used JS Heap** | `51.17 MB` | `52.18 MB` | **`38.06 MB`** | **0 memory leak** |
| **Total JS Heap** | `88.34 MB` | `92.09 MB` | `92.83 MB` | Bounded |
| **Page Errors** | `0` | `0` | **`0`** | **Zero crashes/exceptions** |
| **Gemini Requests** | `0` | `0` | **`0`** | **Zero paid API calls** |

- **Non-Fatal Network Console Counts (`failedApiCount = 1,298` across 328 cycles)**: Expected `422` (`logo-proxy` for `trienlamso.vn/client-assets/images/logo.png` — known `UX-06` non-image upstream), `404` (missing booth `welcome`/`closing` when entering booths), and `502` on external non-local image URLs (`3` external-only images). Zero crashes or UI freezes.
