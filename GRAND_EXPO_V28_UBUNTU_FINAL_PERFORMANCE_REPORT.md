# GRAND EXPO V28 — UBUNTU FINAL PERFORMANCE REPORT (PHASE F8)

- **Date**: `2026-12-03`
- **Hardware**: `Intel Core i5-13400`, `14Gi RAM`, `ANGLE (Intel, Mesa Intel(R) UHD Graphics 730 (ADL-S GT1), OpenGL ES 3.2)`
- **Bundle**: `FE/dist` (`/assets/index-FlgsPOwr.js`, `VITE_API_URL=http://127.0.0.1:4100`)

## 1. Loading Breakdown (`f4_f8_perf_and_voice.json`)

| Metric | Raw Samples (ms) | Median (ms) | P95 (ms) |
|---|---|---:|---:|
| **5× Cold HTML Response** | `[6.4, 6.5, 12.8, 6.9, 12.4]` | `6.9` | `12.8` |
| **5× Cold DOM Interactive** | `[17.0, 18.0, 22.8, 15.2, 20.9]` | `18.0` | `22.8` |
| **5× Cold HUD / World Ready** | `[310.3, 198.0, 150.3, 176.1, 176.4]` | **`176.4`** | **`310.3`** |
| **5× Warm HUD / World Ready** | `[186.4, 204.1, 211.2, 160.7, 165.6]` | **`186.4`** | **`211.2`** |

## 2. 5-Pair A/B FPS & Audio Latency

| Pair | No-Audio FPS (P95 / P99 ms) | With-Audio FPS (P95 / P99 ms) | Audio Sched (ms) |
|---:|---|---|---:|
| 1 | `60.55` (`16.8 / 16.8`) | `59.99` (`16.8 / 19.1`) | `65.8` (uncached) |
| 2 | `57.28` (`19.0 / 19.5`) | `54.35` (`34.6 / 35.7`) | `25.9` (warm) |
| 3 | `57.36` (`18.8 / 19.6`) | `56.40` (`19.4 / 34.4`) | `25.1` (warm) |
| 4 | `60.88` (`19.1 / 21.8`) | `54.82` (`19.8 / 36.3`) | `23.7` (warm) |
| 5 | `57.20` (`19.1 / 19.4`) | `55.76` (`19.3 / 36.4`) | `22.0` (warm) |
| **Mean** | **`58.65 FPS`** | **`56.26 FPS`** (`-4.08%` incl. decode) | `65.8` cold / `24.2` warm |

- **Note**: In the 2s A/B window including `decodeAudioData`, mean delta was `4.08%`; in steady-state playback (`u14_prod_browser_qa.json` & 30m soak), FPS held at **`60.12–60.54 FPS`** (`P95 = 16.7–16.8 ms`).
- **Voice Switch UI P95**: `66.74 ms` (`< 200 ms` threshold). Max concurrent audio nodes = `1`.
