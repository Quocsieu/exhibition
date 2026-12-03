# GRAND EXPO V28 — PHASE I1: SHARED COMPANY AUDIO ARCHITECTURE REPORT

- **Timestamp (UTC)**: `2026-12-03T03:39:30Z`
- **Gate Result**: **PASS**
- **Gemini Requests / Cost**: `0` / `$0.00`

## 1. Architecture Summary

Instead of generating `3 × 2 × 27 = 162` duplicate booth MP3s for the single-company Grand Expo dataset (`company-b646a2b5`), shared booth lifecycle clips (`welcome`, `company_intro`, `closing`) are stored once at the company level:

- `entity_type = 'company'`
- `entity_id = companyId` (e.g. `company-b646a2b5`)
- `slot_key IN ('welcome', 'company_intro', 'closing')`
- `logical_voice_id IN ('vi-north', 'vi-south')`
- Storage key convention: `company_<companyId>_<slotKey>_<logicalVoiceId>_<contentHash>.mp3`

## 2. Files Modified / Added

1. [audioCacheService.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/services/v28/audioCacheService.ts)
   - Extended `AudioEntityType` to include `'company'`.
   - Updated `getOrPrepareBoothAudioPack`: for `booth` slots (`welcome`, `company_intro`, `closing`), resolves booth-level asset first and falls back to `entityType: 'company', entityId: booth.companyId` both in cache-only (`skipFallback`) and live modes before any synthesis, preventing duplicate per-booth generation.
   - Updated `getAdminAudioOverview`: added `sharedCompanyReadyCount` (`entity_type = 'company'`) alongside `productReadyCount` and `boothReadyCount`, summed into `realReadyCount`.
2. [audioMigrationService.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/services/v28/tts/audioMigrationService.ts)
   - Extended `AudioMigrationManifestItem` and `DryRunAudioItemResult` with `entityType: 'product' | 'company'` and `entityId?` (preserving 100% backward compatibility with existing product manifests).
   - Updated `exportGeminiDualVoicePackage`: exports valid READY Gemini Dual-Voice MP3s for both `entity_type = 'product'` and `entity_type = 'company'` (`welcome`, `company_intro`, `closing`).
   - Updated `dryRunImportAudioPackage` & `importAudioPackage`: validates `company` manifest items (slot check, `OWNER_MISMATCH` cross-company rejection, `companies` table existence, `content_hash` verification, `ALREADY_EXISTS` idempotency, storage/DB collision checks) and imports atomically with `entity_type = 'company'`.
3. [v28PhaseI1SharedCompanyAudio.test.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/__tests__/v28PhaseI1SharedCompanyAudio.test.ts)
   - Verifies 27 booths of `company-b646a2b5` reuse 6 shared company MP3s (`vi-north` / `vi-south`) with `cacheHits = 3`, `generatedCount = 0`, `voiceReadiness.ready = true`.
   - Verifies cross-company isolation (`company-other` booth receives 0 clips; migration dry-run flags `OWNER_MISMATCH`).
   - Verifies `getAdminAudioOverview()` reports `sharedCompanyReadyCount = 6`, `productReadyCount = 0`, `realReadyCount = 6`.
   - Verifies migration export, dry-run, import, and idempotent second import (`0` Gemini calls).

## 3. Verification Results

- `npm run typecheck`: **0 errors** (`BE` & `FE`).
- `npx vitest run --maxWorkers=2`: **85/85 test files passed, 331/331 tests passed** (`25.20s`).
