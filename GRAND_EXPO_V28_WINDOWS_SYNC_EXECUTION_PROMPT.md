# GRAND EXPO V28 — WINDOWS SYNC EXECUTION PROMPT (PHASES K2 → K3 → L → 8B)

Execute the following strictly on **Windows** after copying `GRAND_EXPO_V28_FINAL_WINDOWS_SYNC.zip`:

1. **Verify ZIP & Checksums (K2)**:
   - Verify ZIP SHA-256 equals `68b1a9ebe518f3022acf9e0130ef68c22d6fd1843c8accbe74f6b89ca562c783`.
   - Extract to a staging directory and verify all `394` entries in `SHA256SUMS.txt`.
   - Verify `git apply --check final_source.patch` on Windows repo (`release/v28-dual-voice-audio`), then `git apply final_source.patch`.
2. **Import Audio & Images Safely (K2)**:
   - Run `dryRunImportAudioPackage` against Windows DB (`targetCompanyId = 'company-b646a2b5'`), confirm `0` errors/conflicts, then run `importAudioPackage(..., { confirmImport: true })` (0 Gemini calls).
   - Copy `product_images/*.webp` to Windows `V28_PRODUCT_IMAGES_DIR`.
3. **Windows Acceptance (K3)**:
   - Run `npm run typecheck`, `npx vitest run --maxWorkers=2`, `npm run build -w BE`, `npm run build -w FE`.
   - Verify Windows production & dev (`:5173` / `:4000`) in real Chrome (Admin `Dùng chung: 6`, `294` MP3s, `96` images, live `vi-north ↔ vi-south` switch, 0 errors).
4. **Release Readiness & Phase 8B (L → 8B)** — ONLY after explicit user approval:
   - Execute Neon staging PostgreSQL `BYTEA` migration dry-run & readback (`294` MP3s + `96` images).
   - Follow [GRAND_EXPO_V28_PHASE_8B_PRODUCTION_RUNBOOK.md](file:///home/binhphan/Downloads/exhibition-github/GRAND_EXPO_V28_PHASE_8B_PRODUCTION_RUNBOOK.md) for GitHub commit/push, Neon migration, Render BE deploy, Plesk FE deploy, and Draft → Published acceptance.
