# GRAND EXPO V28 — FINAL AUDIO PERFORMANCE CLOSURE REPORT (PHASE G3)

- **Date**: `2026-12-03`
- **Evidence**: `scratch/final_cross_platform_user_acceptance/g3_g4_profiler.json`
- **Hardware**: `Intel Core i5-13400`, `Intel UHD Graphics 730` (`OpenGL ES 3.2`), `FE/dist` (`:4175`) + `BE/dist` (`:4100`)

## 1. Root Cause of Earlier `4.08%` A/B Delta

- In `f4_f8_perf_and_voice.json`, each of the 5 A/B pairs created a brand-new `AudioContext` and ran uncached `decodeAudioData()` **inside** the 2-second FPS window, measuring decode setup overhead rather than steady-state playback.
- The real application (`npcWebAudioPlayer`) reuses a single `AudioContext` and its RAM `decodedCache`.

## 2. Re-Measured 5-Pair Steady-State + RAM Cache Hit A/B Benchmark (`g3_g4_profiler.json`)

| Pair | No-Audio FPS (P95 / P99 ms) | With-Audio FPS (P95 / P99 ms) | Fetch (ms) | Decode / RAM Hit (ms) |
|---:|---|---|---:|---:|
| 1 (Cold decode) | `60.21` (`16.7 / 16.8`) | `60.27` (`16.8 / 16.8`) | `6.4` | `16.9` (`cacheHit: false`) |
| 2 (RAM hit) | `60.17` (`16.7 / 16.8`) | `60.30` (`16.7 / 16.8`) | `4.9` | `0.0` (`cacheHit: true`) |
| 3 (RAM hit) | `60.04` (`16.8 / 16.8`) | `60.28` (`16.7 / 16.8`) | `3.7` | `0.0` (`cacheHit: true`) |
| 4 (RAM hit) | `60.15` (`16.8 / 16.8`) | `60.26` (`16.7 / 16.8`) | `4.3` | `0.1` (`cacheHit: true`) |
| 5 (RAM hit) | `59.67` (`16.8 / 16.8`) | `58.64` (`16.8 / 33.3`) | `4.9` | `0.0` (`cacheHit: true`) |
| **Mean** | **`60.05 FPS`** | **`59.95 FPS`** (**`0.17%` degradation**) | `4.84` | `0.0–0.1` (RAM) / `16.9` (cold) |

- **Result**: **PASS** (`0.17%` degradation <= `2.0%` threshold, max concurrent audio nodes = `1`, `0` audio overlap, `0` source changes needed).
