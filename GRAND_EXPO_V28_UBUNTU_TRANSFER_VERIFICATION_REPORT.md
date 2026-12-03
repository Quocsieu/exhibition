# GRAND EXPO V28 — UBUNTU TRANSFER VERIFICATION REPORT (PHASE U16–U17)

- **Date**: `2026-12-03`
- **Package Path**: `/home/binhphan/Downloads/GRAND_EXPO_V28_UBUNTU_TRANSFER.zip`
- **Extracted Root**: `/home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/ubuntu_transfer_extract`

## 1. Archive & Checksum Verification (U16)

| Item | Expected | Actual | Result |
|---|---|---|---|
| **ZIP Size** | `23,537,476` bytes | `23,537,476` bytes | **PASS** |
| **ZIP SHA-256** | `5f936d9932b2fee4723c2f783d616c50b0ec3edb30ccd0e14888129495af83df` | `5f936d9932b2fee4723c2f783d616c50b0ec3edb30ccd0e14888129495af83df` | **PASS** |
| **Path Traversal / Symlinks** | `0` unsafe entries | `392` entries, `0` unsafe (normalized Windows `\` → `/` on extract) | **PASS** |
| **`SHA256SUMS.txt` Verification** | All files OK | `sha256sum -c` (with `\` → `/` normalization): **ALL OK** | **PASS** |
| **`win_expo_v28_snapshot.db` Size** | `1,712,128` bytes | `1,712,128` bytes | **PASS** |
| **`win_expo_v28_snapshot.db` SHA-256** | `f67b0be710bbef0a673812512609fed295b85c1ed2dbb5702d5b9d2d5d3b4b83` | `f67b0be710bbef0a673812512609fed295b85c1ed2dbb5702d5b9d2d5d3b4b83` | **PASS** |
| **Snapshot SQLite Integrity** | `ok`, `FK=0` | `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` | **PASS** |
| **Manifest Items** | `290` (`288` target + `2` demo) | `288` `company-b646a2b5` product MP3 + `2` `company-booth-aether-tech` demo MP3 | **PASS** |
| **Product Images** | `96` `.webp` | `96` `.webp` files | **PASS** |

## 2. Original Ubuntu Data Preservation (U17)

- Original DB (`/home/binhphan/Downloads/exhibition-github/BE/data/expo_v28_dev.db`) **untouched**: `PRAGMA integrity_check = ok`, `90` READY MP3, `599` legacy WAV, `ver-855da84256`, `company-booth-aether-tech`, `batch-8c3a49aaf14b` paused.
- WAL-safe backup verified: `expo_v28_dev_u11_backup_20261203T015015Z.db` (`PRAGMA integrity_check = ok`).
