# GRAND EXPO V28 — UBUNTU ISOLATED MIGRATION REPORT (PHASE U18)

- **Date**: `2026-12-03`
- **Isolated Directory**: `/home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/ubuntu_isolated_env`
- **Isolated Ports**: Backend `http://127.0.0.1:4100` | Frontend Preview `http://127.0.0.1:4175`
- **Gemini Calls**: **0** (`V28_ENABLE_LIVE_AI=false`)

## 1. Product Images & Audio Migration Results

| Step | Result | Details |
|---|---|---|
| **Product Images (`U18.2`)** | **PASS (`96/96`)** | Restored to `ubuntu_isolated_env/product-images/`; `96/96` HTTP `200 OK` from `:4100/api/v28/product-images/*` |
| **Migration Dry-Run (`U18.3`)** | **PASS** | `schemaValid: true`, `IMPORTABLE: 288`, `ALREADY_EXISTS: 0`, `OWNER_MISMATCH: 2` (`prod-aether-hub-x1`), `CHECKSUM_FAILED: 0`, `INVALID_AUDIO: 0` |
| **Confirmed Import (`U18.4`)** | **PASS (`288/288`)** | Imported into `expo_v28_isolated.db` + `ubuntu_isolated_env/v28_audio/`; `144` `vi-north` + `144` `vi-south`, `288/288` valid MP3 headers, `0` duplicates |
| **Idempotency Re-Check** | **PASS** | Re-running `dry-run` reports `IMPORTABLE: 0`, `ALREADY_EXISTS: 288`, `OWNER_MISMATCH: 2` |
| **Restart Persistence** | **PASS** | Restarted isolated `BE/dist/server.js` on `:4100` → `HTTP 200` on audio & FE, `0` data loss |
| **SQLite Integrity** | **PASS** | `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` |
