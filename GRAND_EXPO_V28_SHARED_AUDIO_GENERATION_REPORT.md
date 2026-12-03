# GRAND EXPO V28 — PHASE I2: CONTROLLED SHARED AUDIO GENERATION REPORT

- **Timestamp (UTC)**: `2026-12-03T03:42:40Z`
- **Company ID**: `company-b646a2b5`
- **Gate Result**: **PASS**
- **Dispatched Gemini Requests**: `6 / 6` (hard cap `6`)
- **Total Characters**: `878`
- **Model / Voice / Codec**: `gemini-3.8-flash-tts` / `Aoede` / `audio/mpeg` (MP3 48 kbps mono)
- **Concurrency / Pacing / Retry / Fallback**: `1` / `15,500ms` / `OFF (0)` / `OFF (false)`
- **54-Sample Review HTML**: [index.html](file:///home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/master_final_phase_gated_execution/voice_review_54/index.html) (`6` shared + `48` product clips from 24 N/S pairs)

## Generated Shared Company Assets (6 / 6)

| # | Slot | Voice | Audio ID | Duration | Size (Bytes) | SHA-256 | FFmpeg Decode |
|---|---|---|---|---:|---:|---|---|
| 1 | `welcome` | `vi-north` | `aud-40a07357afa0` | `6.8s` | `39,932` | `2ac1af408252e0a0664e3174e8636443c2ba279caa5f8959624b8e721ef0a68f` | PASS |
| 2 | `welcome` | `vi-south` | `aud-d504b10bba75` | `7.1s` | `41,948` | `5c3d012a0e173a2b76489f3627b8234613cc008bbe1f18ebe257a6dc614d4df5` | PASS |
| 3 | `company_intro` | `vi-north` | `aud-cb37dba8efa0` | `7.0s` | `41,228` | `4320a8027f3ea01727386f8430055e962980c2357a1048eca102d4fc55cdc76a` | PASS |
| 4 | `company_intro` | `vi-south` | `aud-3a59b637afe5` | `7.5s` | `44,684` | `f4b453126f4b4c52d53ed71c6b3d752809bacbae2eaa21c19ec132c375b6a84a` | PASS |
| 5 | `closing` | `vi-north` | `aud-c2d7276e5f44` | `9.5s` | `56,204` | `fd0c1e6180a6b8680c1cfaf22f2bbc46279ece33bf50902b1afe62dd920bb3f3` | PASS |
| 6 | `closing` | `vi-south` | `aud-4609f678a35b` | `8.5s` | `50,300` | `8fa15c327f6c16283063e84cce36529e542080a5e7bf9ce7e2e1e61735e480c6` | PASS |

## Isolated Database Verification

- `PRAGMA integrity_check`: `ok`
- `PRAGMA foreign_key_check`: `0` violations
- Active READY Gemini MP3 counts: `product = 290` (`145` N + `145` S, covering all `144` active exhibition products = `288` target MP3s), `company = 6` (`3` N + `3` S).
- Zero product MP3s regenerated; original Ubuntu DB untouched.
