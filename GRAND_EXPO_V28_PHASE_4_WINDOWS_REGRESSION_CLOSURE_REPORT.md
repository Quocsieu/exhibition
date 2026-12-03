# GRAND EXPO V28 — PHASE 4 WINDOWS REGRESSION CLOSURE REPORT

- **Date:** `2026-12-02 15:02 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3`)
- **OS / Runtime:** `Microsoft Windows NT 10.0.26300.0` (`DESKTOP-N2I732A`), Node.js `v22.20.0`

---

## 1. ROOT CAUSE

1. **Primary Failure (`EPERM` at `BE/src/__tests__/v28Phase4AudioMigration.test.ts:328`):**
   - Test `Negative & Security Tests` called `fs.symlinkSync(symTarget, symLinkPath)` unconditionally to create a file symbolic link inside the temporary package.
   - On Windows, standard non-admin user accounts without Developer Mode lack `SeCreateSymbolicLinkPrivilege`, causing `fs.symlinkSync` for files to throw `EPERM: operation not permitted, symlink`.
   - Production code in [`audioMigrationService.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/services/v28/tts/audioMigrationService.ts#L145-L152) (`fs.lstatSync(...).isSymbolicLink()`) was **not** buggy and was **not** modified.
2. **Secondary Failure (`EBUSY` at `afterAll` line `76`):**
   - Because the uncaught `EPERM` aborted `Negative & Security Tests` before reaching `negDb.close()`, `neg_dst.db` remained open by `node:sqlite`, causing `fs.rmSync(tmpRoot, { recursive: true, force: true })` in `afterAll` to fail with `EBUSY: resource busy or locked`.

---

## 2. MODIFIED FILE & MINIMAL FIX

- **File modified (test fixture only):** [`BE/src/__tests__/v28Phase4AudioMigration.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28Phase4AudioMigration.test.ts) (`+54 / -19` lines; `0` changes to production code).
- **Solution:**
  1. **Guaranteed SQLite Handle Cleanup:** Wrapped `srcDb`, `reopenedDb`, and `negDb` lifecycles in `try { ... } finally { db.close(); }` so database handles are always closed before `afterAll` cleanup even if an assertion throws.
  2. **Cross-Platform Symlink Security Test:** Attempt `fs.symlinkSync(symTarget, symLinkPath)` first (preserving real filesystem symlink testing on Linux/macOS and elevated Windows). Only if `fs.symlinkSync` throws `EPERM` on non-admin Windows, keep a regular file at `symLinkPath` and use a scoped `vi.spyOn(fs, 'lstatSync')` for `resolvedSymLinkPath` returning `{ isSymbolicLink: () => true }` inside `try/finally`, keeping `expect(travDry.counts.INVALID_AUDIO).toBe(2)` completely intact.

---

## 3. BEFORE / AFTER VERIFICATION

### Targeted Test (`v28Phase4AudioMigration.test.ts`)
- **Before:** `1 failed | 1 passed (2)` (`EPERM` at line 328 + `EBUSY` at `afterAll:76`).
- **After (3 consecutive runs):**
  - **Run 1:** `1 passed (1)` file, **`2/2` tests PASS** (`573ms`, `0` EPERM/EBUSY).
  - **Run 2:** `1 passed (1)` file, **`2/2` tests PASS** (`1074ms`, `0` EPERM/EBUSY).
  - **Run 3:** `1 passed (1)` file, **`2/2` tests PASS** (`547ms`, `0` EPERM/EBUSY).
- **Security & Migration Coverage Verified:** Export (`8` Gemini MP3, excludes legacy WAV), Dry-run (`0` DB writes), Canonical `sourceUrl` mapping, Idempotent re-import (`0` dupes), HTTP `200`/`304` + `ETag` + SHA-256, Restart persistence, Bad schema, Path traversal, Symlink rejection logic, Checksum mismatch, Corrupt MP3, Owner/Content/Style mismatch, Duplicate canonical URL conflict, Storage write rollback, `TieredAudioStorageAdapter` + `postgres-mock` self-heal, and `0` Gemini calls.

### Full Regression & Data Integrity
- `npm run typecheck` (`BE` + `FE`): **PASS** (`0` errors).
- `npm run build -w BE`: **PASS** (`exit 0`).
- `npm run build -w FE`: **PASS** (`built in 10.12s`).
- `npx vitest run --maxWorkers=2`: **`80/80` test files PASS, `321/321` tests PASS** (`0` failed, `0` skipped, `78.48s`).
- `git diff --check`: **PASS** (clean, only `BE/src/__tests__/v28Phase4AudioMigration.test.ts` modified).
- `BE/data/expo_v28_dev.db`: `PRAGMA integrity_check: ok`, `PRAGMA foreign_key_check: []` (`13` Gemini MP3 & `12` Legacy WAV untouched, `0` Gemini calls).

---

## 4. PHASE 4 ACCEPTANCE & KNOWN TEST LIMITS

| Scope | Status | Notes |
|---|---|---|
| **Windows Compatibility** | **PASS (with OS caveat)** | `321/321` PASS; `0` EPERM/EBUSY. **Caveat:** Real OS file symlink creation requires Linux or Windows Admin/Developer Mode; on standard Windows, symlink rejection is verified via `fs.lstatSync` metadata simulation. |
| **Linux Compatibility** | **PASS (by code path)** | `fs.symlinkSync` real-filesystem path remains primary and unchanged. |
| **Local Migration (Export/Dry-Run/Import)** | **PASS** | Full isolated E2E + negative/rollback suite PASS with `0` Gemini calls. |
| **PostgreSQL Mock (`TieredAudioStorageAdapter`)** | **PASS** | Verified read-through self-heal on disk cache miss using `postgres-mock`. |
| **Real PostgreSQL (Phase 8A)** | **NOT STARTED** | Real PostgreSQL connection & `expo_v28_audio_blobs` import remain in Phase 8A. |

**Next Step:** Stopped after Phase 4 PASS, awaiting user direction for **Phase 6** (or commit/push if desired).
