import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { V28ImageAssetWorker } from '../services/v28ImageAssetWorker.js';
import { V28DualVoiceAudioWorker } from '../services/v28DualVoiceAudioWorker.js';
import { V28ProductAssetLifecycleService } from '../services/v28ProductAssetLifecycleService.js';
import { V28AssetLifecycleCoordinator } from '../services/v28AssetLifecycleCoordinator.js';

function createTinyWav(): Buffer {
  const buf = Buffer.alloc(44 + 32);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + 32, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(24000, 24);
  buf.writeUInt32LE(48000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(32, 40);
  return buf;
}

describe('Phase 4 — Crash Recovery, Lease Reclamation & AI Accounting', () => {
  let tmpDir: string;
  let dbPath: string;
  let db: V28CatalogDatabase;
  let audioStorage: LocalAudioStorageAdapter;
  let audioCache: V28AudioCacheService;
  let imageWorker: V28ImageAssetWorker;
  let audioWorker: V28DualVoiceAudioWorker;
  let coordinator: V28AssetLifecycleCoordinator;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase4-'));
    dbPath = path.join(tmpDir, 'test.db');
    db = new V28CatalogDatabase(dbPath);
    audioStorage = new LocalAudioStorageAdapter(path.join(tmpDir, 'audio'));
    const ttsService = new MultiProviderTtsService();
    audioCache = new V28AudioCacheService(db, audioStorage, ttsService);
    const imgService = new V28ProductImageService(new LocalDiskProductImageStore(path.join(tmpDir, 'img')));
    imageWorker = new V28ImageAssetWorker(db, imgService);
    audioWorker = new V28DualVoiceAudioWorker(db, audioCache);
    coordinator = new V28AssetLifecycleCoordinator(db, imageWorker, audioWorker);
  });

  afterEach(async () => {
    await coordinator.shutdown();
    vi.restoreAllMocks();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('G4.01-G4.03: reclaims expired leases, enforces max_attempts on lease expiry, and recovers crash point 6 with 0 extra Gemini calls', async () => {
    const company = db.createCompany({ name: 'Crash Co', slug: 'crash-co' });
    const prod = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'Sản phẩm Crash',
      sku: 'CR-1',
      price: 100000,
      currency: 'VND',
      description: 'Mô tả crash recovery',
      images: [],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });

    const lifecycle = new V28ProductAssetLifecycleService(db);
    const jobs = lifecycle.enqueueIntentsForProductChange({ product: prod });
    expect(jobs).toHaveLength(2);
    const [northJob, southJob] = jobs;

    // Simulate expired lease on northJob (attempt 1 < 3) and max-attempts expired lease on southJob (attempt 3 >= 3)
    const pastIso = new Date(Date.now() - 120_000).toISOString();
    db.rawDb
      .prepare(
        `UPDATE product_asset_jobs SET status = 'processing', attempt_count = 1, lease_owner = 'dead-1', lease_expires_at = ? WHERE id = ?`
      )
      .run(pastIso, northJob.id);
    db.rawDb
      .prepare(
        `UPDATE product_asset_jobs SET status = 'processing', attempt_count = 3, lease_owner = 'dead-2', lease_expires_at = ? WHERE id = ?`
      )
      .run(pastIso, southJob.id);

    const leaseRes = coordinator.reclaimExpiredLeases();
    expect(leaseRes.reclaimedToPending).toBe(1);
    expect(leaseRes.markedFailedMaxAttempts).toBe(1);
    expect(lifecycle.getJobById(northJob.id)?.status).toBe('pending');
    expect(lifecycle.getJobById(southJob.id)?.status).toBe('failed');

    // Crash Point 6: audio blob + audio_assets written, job crashed in 'processing' before marked 'ready'
    const storageKey = `crash/${prod.id}-vi-north.wav`;
    await audioStorage.put(storageKey, createTinyWav(), 'audio/wav');
    db.rawDb
      .prepare(
        `INSERT INTO audio_assets (
          audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
          language, provider, model_id, voice_id, logical_voice_id, storage_key,
          mime_type, source_type, status, is_active, needs_update
        ) VALUES (?, 'product', ?, 'intro', 'h-cp6', 'Desc', 'vi-VN', 'gemini-tts', 'gemini-3.8-flash-tts', 'Aoede', 'vi-north', ?, 'audio/wav', 'pre_generated', 'ready', 1, 0)`
      )
      .run('aud-cp6', prod.id, storageKey);
    db.rawDb
      .prepare(`UPDATE product_asset_jobs SET status = 'processing', lease_owner = 'crashed-proc' WHERE id = ?`)
      .run(northJob.id);

    const startupRes = coordinator.recoverInterruptedJobsOnStartup();
    expect(startupRes.reclaimedToPending).toBe(1);

    const synthSpy = vi.spyOn(audioCache, 'generateAdminAudio');
    const batchRes = await audioWorker.processPendingBatch({ companyId: company.id, requestPacingMs: 0 });
    expect(batchRes.skippedExisting).toBe(1);
    expect(batchRes.succeeded).toBe(1);
    expect(synthSpy).not.toHaveBeenCalled();
    expect(lifecycle.getJobById(northJob.id)?.status).toBe('ready');
  });

  it('G4.04-G4.06: persists ai_usage_logs across restart, supports kill switch, resumePausedJobs, and avoids busy-loop', async () => {
    const company = db.createCompany({ name: 'Usage Co', slug: 'usage-co' });
    const prod = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'Sản phẩm Usage',
      sku: 'US-1',
      price: 200000,
      currency: 'VND',
      description: 'Mô tả usage',
      images: [],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });

    const lifecycle = new V28ProductAssetLifecycleService(db);
    lifecycle.enqueueIntentsForProductChange({ product: prod });

    // Pause one job and test resumePausedJobs
    const jobs = lifecycle.listJobsForProduct(prod.id);
    db.rawDb.prepare(`UPDATE product_asset_jobs SET status = 'paused' WHERE id = ?`).run(jobs[0].id);
    expect(coordinator.resumePausedJobs(company.id)).toBe(1);

    // Mock synthesis to trigger ai_usage_logs recording
    vi.spyOn(audioCache, 'generateAdminAudio').mockImplementation(async (params) => {
      const storageKey = `usage/${params.entityId}-${params.logicalVoiceId}.wav`;
      await audioStorage.put(storageKey, createTinyWav(), 'audio/wav');
      return {
        asset: {
          audioId: `aud-${params.logicalVoiceId}`,
          entityType: 'product',
          entityId: params.entityId,
          slotKey: 'intro',
          contentHash: `h-${params.logicalVoiceId}`,
          transcript: params.transcript,
          language: 'vi-VN',
          provider: 'gemini-tts',
          modelId: 'gemini-3.8-flash-tts',
          voiceId: 'Aoede',
          logicalVoiceId: params.logicalVoiceId,
          storageKey,
          mimeType: 'audio/wav',
          sourceType: 'pre_generated',
          status: 'ready',
          isActive: true,
          needsUpdate: false,
        } as never,
        fallbackUsed: false,
      };
    });

    await audioWorker.processPendingBatch({ companyId: company.id, requestPacingMs: 0 });
    const usageBeforeClose = coordinator.getCompanyAiUsageSummary(company.id);
    expect(usageBeforeClose.totalCalls).toBe(2);
    expect(usageBeforeClose.totalEstimatedCostUsd).toBeGreaterThan(0);

    // Reopen DB and verify ai_usage_logs persisted
    db.close();
    db = new V28CatalogDatabase(dbPath);
    const reopenedCoordinator = new V28AssetLifecycleCoordinator(db, imageWorker, audioWorker);
    const usageAfterReopen = reopenedCoordinator.getCompanyAiUsageSummary(company.id);
    expect(usageAfterReopen.totalCalls).toBe(2);

    // Kill switch blocks runTick and notifyNewWork
    reopenedCoordinator.pauseAll();
    expect(reopenedCoordinator.isKilled()).toBe(true);
    const tickRes = await reopenedCoordinator.runTick({ companyId: company.id });
    expect(tickRes.skippedDueToKillOrShutdown).toBe(true);
    expect(reopenedCoordinator.notifyNewWork()).toBe(false);

    // Empty queue triggers 0 scheduled timers (no busy-loop)
    reopenedCoordinator.resume();
    expect(reopenedCoordinator.notifyNewWork()).toBe(false);
    await reopenedCoordinator.shutdown();
  });
});
