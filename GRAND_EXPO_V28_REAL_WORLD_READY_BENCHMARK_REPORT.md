# GRAND EXPO V28 — REAL WORLD READY BENCHMARK REPORT (PHASE G4)

- **Date**: `2026-12-03`
- **Evidence**: `scratch/final_cross_platform_user_acceptance/g3_g4_profiler.json`
- **Bundle**: `FE/dist` (`:4175`) + `BE/dist` (`:4100`), `Intel UHD 730`

## 1. 5× Cold Load & 5× Warm Load Breakdown

| Stage | Cold Median (ms) | Cold P95 (ms) | Warm Median (ms) | Warm P95 (ms) |
|---|---:|---:|---:|---:|
| **HTML Response** | `6.8` | — | `4.1` | — |
| **DOM Interactive** | `18.6` | — | `21.8` | — |
| **Critical API (`/exhibitions/active`)** | `141.8` | — | `98.4` | — |
| **HUD Ready (`Bản đồ` visible)** | `356.5` | — | `135.7` | — |
| **World Ready (3D canvas + rAF settled)** | **`446.1`** | **`493.4`** | **`170.0`** | **`352.8`** |
| **Player Controls Usable (`KeyW` verified)** | **`529.8`** | **`575.9`** | **`293.3`** | **`437.4`** |
