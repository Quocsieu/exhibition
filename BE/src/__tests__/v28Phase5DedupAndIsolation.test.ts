import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { V28ImageAssetWorker } from '../services/v28ImageAssetWorker.js';
import { V28DualVoiceAudioWorker } from '../services/v28DualVoiceAudioWorker.js';
import { V28ProductAssetLifecycleService } from '../services/v28ProductAssetLifecycleService.js';

async function makePng(r: number): Promise<Buffer> {
  return sharp({ create: { width: 400, height: 300, channels: 3, background: { r, g: 120, b: 80 } } })
    .png()
    .toBuffer();
}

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

describe('Phase 5 — Dedup, Stale Job Guard, Prune Protection & Published Isolation', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let audioStorage: LocalAudioStorageAdapter;
  let audioCache: V28AudioCacheService;
  let imageWorker: V28ImageAssetWorker;
  let audioWorker: V28DualVoiceAudioWorker;
  let lifecycle: V28ProductAssetLifecycleService;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase5-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'test.db'));
    audioStorage = new LocalAudioStorageAdapter(path.join(tmpDir, 'audio'));
    audioCache = new V28AudioCacheService(db, audioStorage, new MultiProviderTtsService());
    const imgService = new V28ProductImageService(new LocalDiskProductImageStore(path.join(tmpDir, 'img')));
    imageWorker = new V28ImageAssetWorker(db, imgService);
    audioWorker = new V28DualVoiceAudioWorker(db, audioCache);
    lifecycle = new V28ProductAssetLifecycleService(db);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('G5.01: stale image job guard prevents old download from overwriting newer product image edit', async () => {
    const company = db.createCompany({ name: 'Stale Img Co', slug: 'stale-img' });
    const p1 = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP Stale Image',
      sku: 'ST-IMG-1',
      price: 100000,
      currency: 'VND',
      description: 'Desc',
      images: ['https://cdn.example.com/v1.png'],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });
    const jobsV1 = lifecycle.enqueueIntentsForProductChange({ product: p1 });
    const imgJobV1 = jobsV1.find((j) => j.assetType === 'image')!;

    const pngV1 = await makePng(200);
    const pngV2 = await makePng(50);

    // While v1 image download is in-flight, admin updates product images to v2
    const res1 = await imageWorker.processPendingBatch({
      companyId: company.id,
      limit: 1,
      deps: {
        validateUrl: async (u) => ({ url: new URL(u), resolvedAddresses: ['93.184.216.34'] }),
        fetchFn: async () => {
          // Simulate concurrent admin edit to v2 during v1 fetch
          const updated = db.updateProduct(p1.id, { images: ['https://cdn.example.com/v2.png'] })!;
          lifecycle.enqueueIntentsForProductChange({ product: updated, prevProduct: p1 });
          return new Response(new Uint8Array(pngV1), { status: 200 });
        },
      },
    });

    expect(res1.cancelled).toBe(1);
    expect(lifecycle.getJobById(imgJobV1.id)?.status).toBe('cancelled');
    expect(lifecycle.getJobById(imgJobV1.id)?.lastErrorCode).toBe('STALE_CONTENT_HASH');
    // Product still points to v2.png (not overwritten by v1 WebP)
    expect(db.getProductById(p1.id)?.images[0]).toBe('https://cdn.example.com/v2.png');

    // Now v2 job runs and succeeds cleanly
    const res2 = await imageWorker.processPendingBatch({
      companyId: company.id,
      limit: 1,
      deps: {
        validateUrl: async (u) => ({ url: new URL(u), resolvedAddresses: ['93.184.216.34'] }),
        fetchFn: async () => new Response(new Uint8Array(pngV2), { status: 200 }),
      },
    });
    expect(res2.succeeded).toBe(1);
    expect(db.getProductById(p1.id)?.images[0]).toMatch(/\.webp$/);
  });

  it('G5.02-G5.04: stale audio job guard, company/product job cancellation, and pruneStaleAudioCache protection for pending/processing jobs', async () => {
    const company = db.createCompany({ name: 'Prune Guard Co', slug: 'prune-guard' });
    const p1 = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP Prune Protected',
      sku: 'PR-1',
      price: 150000,
      currency: 'VND',
      description: 'Desc 1',
      images: [],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });

    const jobs = lifecycle.enqueueIntentsForProductChange({ product: p1 });
    const northJob = jobs.find((j) => j.assetType === 'audio_north')!;

    // Seed an audio_assets row for p1 and verify pruneStaleAudioCache protects it while job is pending/processing
    const sk = `prune/${p1.id}.wav`;
    await audioStorage.put(sk, createTinyWav(), 'audio/wav');
    db.rawDb
      .prepare(
        `INSERT INTO audio_assets (
          audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
          language, provider, model_id, voice_id, logical_voice_id, storage_key,
          mime_type, source_type, status, is_active, needs_update
        ) VALUES ('aud-prot', 'product', ?, 'intro', 'h-prot', 'Desc 1', 'vi-VN', 'gemini-tts', 'gemini-3.8-flash-tts', 'Aoede', 'vi-north', ?, 'audio/wav', 'pre_generated', 'ready', 1, 0)`
      )
      .run(p1.id, sk);

    const pruneRes = await audioCache.pruneStaleAudioCache(0);
    expect(pruneRes.deletedCount).toBe(0);
    expect(pruneRes.protectedCount).toBeGreaterThanOrEqual(1);

    // Stale audio job guard: edit product name during synthesis -> old job cancelled
    vi.spyOn(audioCache, 'generateAdminAudio').mockImplementation(async (params) => {
      const updated = db.updateProduct(p1.id, { name: 'SP Prune Protected V2' })!;
      lifecycle.enqueueIntentsForProductChange({ product: updated, prevProduct: p1 });
      const newSk = `stale/${params.entityId}.wav`;
      await audioStorage.put(newSk, createTinyWav(), 'audio/wav');
      return {
        asset: {
          audioId: 'aud-stale',
          entityType: 'product',
          entityId: params.entityId,
          slotKey: 'intro',
          contentHash: 'h-stale',
          transcript: params.transcript,
          language: 'vi-VN',
          provider: 'gemini-tts',
          modelId: 'gemini-3.8-flash-tts',
          voiceId: 'Aoede',
          logicalVoiceId: params.logicalVoiceId,
          storageKey: newSk,
          mimeType: 'audio/wav',
          sourceType: 'pre_generated',
          status: 'ready',
          isActive: true,
          needsUpdate: false,
        } as never,
        fallbackUsed: false,
      };
    });

    // Clear existing ready row so generateAdminAudio runs for northJob
    db.rawDb.prepare(`DELETE FROM audio_assets WHERE audio_id = 'aud-prot'`).run();
    const audioSummary = await audioWorker.processPendingBatch({
      companyId: company.id,
      limit: 1,
      requestPacingMs: 0,
    });
    expect(audioSummary.cancelled).toBe(1);
    expect(lifecycle.getJobById(northJob.id)?.lastErrorCode).toBe('STALE_CONTENT_HASH');

    // cancelJobsForCompany cancels all remaining active jobs cleanly
    const cancelledCount = lifecycle.cancelJobsForCompany(company.id);
    expect(cancelledCount).toBeGreaterThanOrEqual(1);
    const counts = lifecycle.countJobsByStatus(company.id);
    expect(counts.pending).toBe(0);
    expect(counts.processing).toBe(0);
  });
});
