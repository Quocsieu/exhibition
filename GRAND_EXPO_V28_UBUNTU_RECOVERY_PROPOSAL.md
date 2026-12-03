# GRAND EXPO V28 — UBUNTU RECOVERY PROPOSAL

- **Goal**: Restore `288/288` Dual Voice audio & dataset parity on Ubuntu with **0 Gemini requests / \$0 cost**, then fix live voice-switch replay.

## Recommended Recovery Plan (No Execution Yet — Awaiting User Approval)

1. **Backup Ubuntu State**
   - Run WAL-safe `VACUUM INTO` backup of `BE/data/expo_v28_dev.db` and snapshot `BE/data/v28_audio/` before any import.
2. **Verify Source & Target Datasets**
   - Decide whether Ubuntu should keep `company-booth-aether-tech` (`ver-855da84256`) or sync Windows's `company-b646a2b5` (`ver-9e7fbcfaca`).
   - Note: `audio_assets` binds to `entity_id` (`product_id`) + `content_hash` + `logical_voice_id`. If Windows `ver-9e7fbcfaca` has different `product_id`s, import both the Windows SQLite/exhibition dataset and the 288-audio migration package together.
3. **Export Audio Package from Windows**
   - On Windows, run `v28AudioMigrationCli` `export` to generate the portable 288-MP3 package + SHA-256 `manifest.json`.
4. **Validate Manifest & SHA-256 on Ubuntu**
   - Transfer package to Ubuntu and run `v28AudioMigrationCli` `validate` / `dry-run` (verifies all `288` SHA-256 checksums, `vi-north`/`vi-south` logical voices, and zero duplicates).
5. **Import Officially (0 Gemini Cost)**
   - Run `v28AudioMigrationCli` `import` on Ubuntu after user approval (`288/288` READY, `0` Gemini calls).
6. **Minimal FE Fix (Optional/Recommended)**
   - Fix live voice switch while a product consultation is active so clicking `Miền Nam`/`Miền Bắc` immediately fetches and plays the target voice instead of staying in `SWITCHING`.
7. **Post-Recovery Verification**
   - Verify HTTP `200/304` `audio/mpeg` across booths, Chrome `AudioContext` playback + voice switching, `321+/321+` Vitest PASS, and `PRAGMA integrity_check = ok`.
