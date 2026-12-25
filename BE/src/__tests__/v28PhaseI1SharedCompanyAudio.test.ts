import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import {
  LocalAudioStorageAdapter,
  V28AudioCacheService,
  computeAudioContentHash,
} from '../services/v28/audioCacheService.js';
import { resolveRegionalVoicePreset, type RegionalVoiceId } from '../services/v28/tts/regionalVoicePresets.js';
import {
  dryRunImportAudioPackage,
  exportGeminiDualVoicePackage,
  importAudioPackage,
} from '../services/v28/audio/audioMigrationService.js';
import type { ExhibitionBoothPlacementView } from '../types/v28.js';

function makeValidMp3Buffer(tag: string): Buffer {
  // ID3v2 header + >= 256 bytes payload so isValidMp3Buffer passes cleanly
  const header = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const payload = Buffer.alloc(512, 0x55);
  Buffer.from(tag).copy(payload, 0);
  return Buffer.concat([header, payload]);
}

async function seedSharedCompanyAudio(
  db: V28CatalogDatabase,
  storage: LocalAudioStorageAdapter,
  companyId: string
): Promise<void> {
  const conn = db.getConnection();
  const now = new Date().toISOString();
  conn
    .prepare(
      `INSERT OR IGNORE INTO companies (id, name, slug, description, category, created_at, updated_at)
       VALUES (?, ?, ?, 'Shared company test', 'Nông sản', ?, ?)`
    )
    .run(companyId, `Company ${companyId}`, companyId, now, now);

  const slots: Array<{ slotKey: 'welcome' | 'company_intro' | 'closing'; text: string }> = [
    { slotKey: 'welcome', text: 'Chào mừng quý khách đến với gian hàng.' },
    { slotKey: 'company_intro', text: 'Triển lãm số Con đường nông sản.' },
    { slotKey: 'closing', text: 'Cảm ơn quý khách đã tham quan.' },
  ];
  const voices: RegionalVoiceId[] = ['vi-north', 'vi-south'];

  for (const slot of slots) {
    for (const voiceId of voices) {
      const preset = resolveRegionalVoicePreset(voiceId);
      const contentHash = computeAudioContentHash({
        text: slot.text,
        language: preset.language,
        voiceId: preset.providerVoiceId,
        modelId: preset.modelId,
        mimeType: 'auto',
        provider: 'gemini',
        speed: 1.0,
        style: preset.style,
        configVersion: 'v1',
        logicalVoiceId: preset.logicalVoiceId,
        styleHash: preset.styleHash,
        outputConfiguration: preset.outputConfiguration,
        pipelineVersion: 'p2-mp3',
      });
      const storageKey = `company_${companyId}_${slot.slotKey}_${voiceId}_${contentHash}.mp3`;
      await storage.put(storageKey, makeValidMp3Buffer(`${companyId}-${slot.slotKey}-${voiceId}`));
      const audioId = `aud-${crypto.createHash('md5').update(`${companyId}:${slot.slotKey}:${voiceId}`).digest('hex').slice(0, 12)}`;
      conn
        .prepare(
          `INSERT INTO audio_assets (
            audio_id, entity_type, entity_id, slot_key, content_hash,
            language, voice_id, model_id, provider, source_type, speed, style, config_version,
            needs_update, is_active, original_filename, error_message,
            storage_key, mime_type, duration_sec, transcript, status, created_at, updated_at,
            logical_voice_id, style_hash
          ) VALUES (?, 'company', ?, ?, ?, ?, ?, ?, 'gemini', 'pre_generated', 1.0, ?, 'v1', 0, 1, '', '', ?, 'audio/mpeg', 4.5, ?, 'ready', ?, ?, ?, ?)`
        )
        .run(
          audioId,
          companyId,
          slot.slotKey,
          contentHash,
          preset.language,
          preset.providerVoiceId,
          preset.modelId,
          preset.style,
          storageKey,
          slot.text,
          now,
          now,
          voiceId,
          preset.styleHash
        );
    }
  }
}

function makeBooth(boothId: string, companyId: string): ExhibitionBoothPlacementView {
  return {
    boothId,
    zoneId: 'zone-1',
    zoneName: 'Zone 1',
    boothIndex: 1,
    boothCode: boothId.toUpperCase(),
    boothName: `Gian hàng ${boothId}`,
    status: 'occupied',
    companyId,
    companyName: `Company ${companyId}`,
    companyDescription: 'Mô tả doanh nghiệp',
    logoUrl: '',
    bannerUrl: '',
    worldX: 0,
    worldZ: 0,
    rotationY: 0,
    slots: [],
  };
}

describe('Grand Expo V28 Phase I1 — Shared Company Audio Architecture & Migration', () => {
  it('reuses 6 shared company MP3s across 27 booths with cross-company isolation and 0 Gemini calls', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-i1-shared-'));
    const db = new V28CatalogDatabase(path.join(tmpDir, 'src.db'));
    const storage = new LocalAudioStorageAdapter(path.join(tmpDir, 'audio'));
    const audioService = new V28AudioCacheService(db, storage);

    await seedSharedCompanyAudio(db, storage, 'company-b646a2b5');

    // Verify 27 booths of company-b646a2b5 reuse the 6 shared assets for both vi-north & vi-south
    for (let i = 1; i <= 27; i++) {
      const booth = makeBooth(`booth-${i}`, 'company-b646a2b5');
      for (const voice of ['vi-north', 'vi-south'] as const) {
        const pack = await audioService.getOrPrepareBoothAudioPack(booth, {
          logicalVoiceId: voice,
          skipFallbackSynthesis: true,
        });
        expect(pack.generatedCount).toBe(0);
        expect(pack.cacheHits).toBe(3);
        expect(pack.clips).toHaveLength(3);
        expect(pack.clips.map((c) => c.slotKey)).toEqual(['welcome', 'company_intro', 'closing']);
        expect(pack.clips.every((c) => c.logicalVoiceId === voice && c.entityType === 'company')).toBe(true);
        expect(pack.voiceReadiness.ready).toBe(true);
        expect(pack.voiceReadiness.reason).toBe('consistent_ready');
      }
    }

    // Verify cross-company isolation: another company must NOT receive company-b646a2b5's shared clips
    const foreignBooth = makeBooth('booth-foreign', 'company-other');
    const foreignPack = await audioService.getOrPrepareBoothAudioPack(foreignBooth, {
      logicalVoiceId: 'vi-north',
      skipFallbackSynthesis: true,
    });
    expect(foreignPack.clips).toHaveLength(0);
    expect(foreignPack.cacheHits).toBe(0);
    expect(foreignPack.voiceReadiness.ready).toBe(false);

    // Verify Admin overview counts 6 sharedCompanyReadyCount separately from productReadyCount
    const overview = audioService.getAdminAudioOverview();
    expect(overview.sharedCompanyReadyCount).toBe(6);
    expect(overview.productReadyCount).toBe(0);
    expect(overview.realReadyCount).toBe(6);
    expect(overview.usage.providerCalls.gemini ?? 0).toBe(0);

    // Verify Migration export -> dry-run -> cross-company rejection -> import -> idempotent re-run
    const pkgDir = path.join(tmpDir, 'pkg');
    const exported = await exportGeminiDualVoicePackage({ db, storage, outputDir: pkgDir });
    expect(exported.exportedCount).toBe(6);
    expect(exported.manifest.items.every((i) => i.entityType === 'company')).toBe(true);

    const targetDb = new V28CatalogDatabase(path.join(tmpDir, 'target.db'));
    const targetStorage = new LocalAudioStorageAdapter(path.join(tmpDir, 'target-audio'));
    const now = new Date().toISOString();
    targetDb
      .getConnection()
      .prepare(
        `INSERT INTO companies (id, name, slug, description, category, created_at, updated_at)
         VALUES ('company-b646a2b5', 'Target Co', 'target-co', 'Target', 'Nông sản', ?, ?)`
      )
      .run(now, now);

    // Cross-company rejection on dry-run
    const mismatchDry = await dryRunImportAudioPackage({
      db: targetDb,
      storage: targetStorage,
      packageDir: pkgDir,
      targetCompanyId: 'company-wrong',
    });
    expect(mismatchDry.counts.OWNER_MISMATCH).toBe(6);

    // Valid dry-run + import
    const dryRun1 = await dryRunImportAudioPackage({
      db: targetDb,
      storage: targetStorage,
      packageDir: pkgDir,
      targetCompanyId: 'company-b646a2b5',
    });
    expect(dryRun1.counts.IMPORTABLE).toBe(6);

    const imported = await importAudioPackage({
      db: targetDb,
      storage: targetStorage,
      packageDir: pkgDir,
      targetCompanyId: 'company-b646a2b5',
      confirmImport: true,
    });
    expect(imported.importedCount).toBe(6);
    expect(imported.failedDuringWrite).toHaveLength(0);

    // Idempotent second import
    const importedAgain = await importAudioPackage({
      db: targetDb,
      storage: targetStorage,
      packageDir: pkgDir,
      targetCompanyId: 'company-b646a2b5',
      confirmImport: true,
    });
    expect(importedAgain.importedCount).toBe(0);
    expect(importedAgain.skippedAlreadyExists).toBe(6);
  });
});
