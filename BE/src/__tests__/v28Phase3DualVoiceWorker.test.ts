import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28ProductAssetLifecycleService } from '../services/v28ProductAssetLifecycleService.js';
import {
  AUDIO_WORKER_CONCURRENCY,
  DEFAULT_AUDIO_PACING_MS,
  V28DualVoiceAudioWorker,
} from '../services/v28DualVoiceAudioWorker.js';

function createTinyWavBuffer(): Buffer {
  const buf = Buffer.alloc(44 + 64);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + 64, 4);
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
  buf.writeUInt32LE(64, 40);
  return buf;
}

describe('Phase 3 — Dual-Voice Audio Worker (vi-north + vi-south)', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let audioDir: string;
  let storage: LocalAudioStorageAdapter;
  let audioCache: V28AudioCacheService;
  let worker: V28DualVoiceAudioWorker;
  let origLiveAi: string | undefined;

  beforeEach(() => {
    origLiveAi = process.env.V28_ENABLE_LIVE_AI;
    process.env.V28_ENABLE_LIVE_AI = 'true';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase3-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'test.db'));
    audioDir = path.join(tmpDir, 'audio');
    storage = new LocalAudioStorageAdapter(audioDir);
    const ttsService = new MultiProviderTtsService();
    audioCache = new V28AudioCacheService(db, storage, ttsService);
    worker = new V28DualVoiceAudioWorker(db, audioCache);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (origLiveAi === undefined) delete process.env.V28_ENABLE_LIVE_AI;
    else process.env.V28_ENABLE_LIVE_AI = origLiveAi;
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('G3.01-G3.02: synthesizes vi-north + vi-south serially with 15000ms pacing, verifies blob existence before ready', async () => {
    expect(AUDIO_WORKER_CONCURRENCY).toBe(1);
    expect(DEFAULT_AUDIO_PACING_MS).toBe(15_000);

    const company = db.createCompany({ name: 'Voice Co', slug: 'voice-co' });
    const p1 = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'Robot Hút Bụi',
      sku: 'RHB-1',
      price: 5500000,
      currency: 'VND',
      description: 'Tự động lau nhà thông minh',
      images: [],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });
    const lifecycle = new V28ProductAssetLifecycleService(db);
    lifecycle.enqueueIntentsForProductChange({ product: p1 });

    const synthSpy = vi.spyOn(audioCache, 'generateAdminAudio').mockImplementation(async (params) => {
      const storageKey = `mock/${params.entityId}-${params.logicalVoiceId}.wav`;
      const wav = createTinyWavBuffer();
      await storage.put(storageKey, wav, 'audio/wav');
      const id = `aud-${params.entityId}-${params.logicalVoiceId}`;
      db.rawDb
        .prepare(
          `INSERT INTO audio_assets (
            audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
            language, provider, model_id, voice_id, logical_voice_id, storage_key,
            mime_type, source_type, status, is_active, needs_update
          ) VALUES (?, ?, ?, ?, ?, ?, 'vi-VN', 'gemini-tts', ?, ?, ?, ?, 'audio/wav', 'pre_generated', 'ready', 1, 0)`
        )
        .run(
          id,
          params.entityType,
          params.entityId,
          params.slotKey || 'intro',
          `hash-${params.logicalVoiceId}`,
          params.transcript,
          params.modelId || 'gemini-3.8-flash-tts',
          params.voiceId || 'Aoede',
          params.logicalVoiceId || 'vi-north',
          storageKey
        );
      return {
        asset: {
          id,
          entityType: params.entityType,
          entityId: params.entityId,
          slotKey: params.slotKey || 'intro',
          contentHash: `hash-${params.logicalVoiceId}`,
          transcriptText: params.transcript,
          language: 'vi-VN',
          provider: 'gemini-tts',
          modelId: params.modelId || 'gemini-3.8-flash-tts',
          voiceId: params.voiceId || 'Aoede',
          logicalVoiceId: params.logicalVoiceId,
          storageKey,
          mimeType: 'audio/wav',
          fileSizeBytes: wav.byteLength,
          sourceType: 'pre_generated',
          status: 'ready',
          isActive: true,
          needsUpdate: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as never,
        fallbackUsed: false,
      };
    });

    const sleepCalls: number[] = [];
    const summary = await worker.processPendingBatch({
      companyId: company.id,
      limit: 10,
      sleepFn: async (ms) => {
        sleepCalls.push(ms);
      },
    });

    expect(summary.maxObservedConcurrency).toBe(1);
    expect(summary.synthesizedCalls).toBe(2);
    expect(summary.succeeded).toBe(2);
    expect(sleepCalls).toEqual([15_000]);
    expect(synthSpy).toHaveBeenCalledTimes(2);

    const jobs = lifecycle.listJobsForProduct(p1.id);
    expect(jobs.every((j) => j.status === 'ready')).toBe(true);
  });

  it('G3.03-G3.06: skips existing ready/RECORDED audio, pauses on quota exhaustion, and retries on 429', async () => {
    const company = db.createCompany({ name: 'Voice Edge Co', slug: 'voice-edge' });
    const pReady = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP Đã Có Audio',
      sku: 'RDY-1',
      price: 100000,
      currency: 'VND',
      description: 'Đã thu âm',
      images: [],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });
    const pQuota = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP Quota',
      sku: 'QT-1',
      price: 200000,
      currency: 'VND',
      description: 'Mô tả quota',
      images: [],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });

    // Seed RECORDED north + south for pReady
    for (const lv of ['vi-north', 'vi-south'] as const) {
      const storageKey = `recorded/${pReady.id}-${lv}.wav`;
      const fullPath = path.join(audioDir, storageKey);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, createTinyWavBuffer());
      db.rawDb
        .prepare(
          `INSERT INTO audio_assets (
            audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
            language, provider, model_id, voice_id, logical_voice_id, storage_key,
            mime_type, source_type, status, is_active, needs_update
          ) VALUES (?, 'product', ?, 'intro', ?, 'Custom recording', 'vi-VN', 'admin', 'uploaded', 'recorded', ?, ?, 'audio/wav', 'uploaded', 'ready', 1, 0)`
        )
        .run(`rec-${lv}`, pReady.id, `h-${lv}`, lv, storageKey);
    }

    const lifecycle = new V28ProductAssetLifecycleService(db);
    lifecycle.enqueueIntentsForProductChange({ product: pReady });
    lifecycle.enqueueIntentsForProductChange({ product: pQuota });

    const synthSpy = vi.spyOn(audioCache, 'generateAdminAudio').mockRejectedValue(
      Object.assign(new Error('RESOURCE_EXHAUSTED: quota exceeded'), { statusCode: 429 })
    );

    const summary = await worker.processPendingBatch({
      companyId: company.id,
      limit: 10,
      requestPacingMs: 0,
    });

    // pReady's 2 jobs skipped synthesis (preserved RECORDED), pQuota's 2 jobs paused on quota_exhausted
    expect(summary.skippedExisting).toBe(2);
    expect(summary.succeeded).toBe(2);
    expect(summary.paused).toBe(2);
    expect(synthSpy).toHaveBeenCalledTimes(1);
  });
});
