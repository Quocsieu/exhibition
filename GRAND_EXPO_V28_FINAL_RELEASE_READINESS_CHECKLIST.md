# GRAND EXPO V28 — FINAL RELEASE READINESS CHECKLIST

- **Current Status**: `HANDOFF_REQUIRED` (Ubuntu Phases I0–I3, J1–J2, DEV0–DEV6, K1 = **PASS**; J3 = **WAIVED_BY_USER**; Windows K2–K3, Live Staging PG, L, 8B = **PENDING**)

| Criterion | Status | Evidence / Notes |
|---|---|---|
| Ubuntu Shared Architecture (I1) | **PASS** | `331/331` tests, `typecheck` 0 errors |
| 6 Shared Company MP3s (I2) | **PASS** | `6/6` Gemini MP3s (`878` chars, `ffmpeg-static` decoded, `$0.0185`) |
| NPC & Admin Inventory (I3) | **PASS** | Session-once `company_intro`, Chrome live `vi-north ↔ vi-south` PASS |
| Functional & Security Regression (J1) | **PASS** | `333/333` tests (`86/86` files), `401/404/200` Draft security, `30/30` Chrome cycles |
| Performance Acceptance (J2) | **PASS** | Cold `135.0ms`, Warm `96.4ms`, mean A/B FPS degradation `0.94%` (`<= 2%`) |
| Stability Soak (J3) | **WAIVED_BY_USER** | Safely stopped at `443s` (`76` cycles, `76/76` streams OK, heap `42.07 MB`, `0` errors) |
| Local Dev Sync & Portability (DEV0–DEV6) | **PASS** | `:5173`/`:4000` synced (`v28_synced_dev`), original DB untouched, Chrome `:5173` PASS |
| Windows Transfer Package (K1) | **PASS** | `GRAND_EXPO_V28_FINAL_WINDOWS_SYNC.zip` (`23M`, `393` files, `git apply --check` PASS) |
| Windows Dev & Prod Acceptance (K2–K3) | **PENDING** | Requires execution on Windows using K1 package |
| Live Test PostgreSQL BYTEA Migration | **PENDING** | Adapters audited (`TieredAudioStorageAdapter`, `TieredProductImageStore`); no local PG daemon on Ubuntu |
| Human Voice Acceptance | **PENDING** | 54-sample HTML ready for user review |
| Production Deploy & Publish (8B) | **PENDING** | Blocked until all pending gates pass & user explicitly approves |
