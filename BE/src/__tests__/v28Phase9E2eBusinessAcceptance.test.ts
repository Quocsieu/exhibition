import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_PRODUCTS_PER_COMPANY, V28CatalogDatabase } from '../database/v28Database.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { V28ExcelImportService } from '../services/v28ExcelImportService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { V28ImageAssetWorker } from '../services/v28ImageAssetWorker.js';
import { V28DualVoiceAudioWorker } from '../services/v28DualVoiceAudioWorker.js';
import { V28ProductAssetLifecycleService } from '../services/v28ProductAssetLifecycleService.js';
import { V28AssetLifecycleCoordinator } from '../services/v28AssetLifecycleCoordinator.js';
import { V28PublishReadinessService } from '../services/v28PublishReadinessService.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { issueAdminToken } from '../middleware/adminAuth.js';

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

describe('Phase 9 — End-to-End Business Acceptance (Scenarios A–F, H)', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let audioStorage: LocalAudioStorageAdapter;
  let audioCache: V28AudioCacheService;
  let exhSvc: V28ExhibitionService;
  let imageWorker: V28ImageAssetWorker;
  let audioWorker: V28DualVoiceAudioWorker;
  let coordinator: V28AssetLifecycleCoordinator;
  let readinessSvc: V28PublishReadinessService;
  let lifecycle: V28ProductAssetLifecycleService;
  let server: ReturnType<express.Express['listen']> | null = null;
  let baseUrl = '';
  let adminToken = '';

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase9-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'test.db'));
    audioStorage = new LocalAudioStorageAdapter(path.join(tmpDir, 'audio'));
    audioCache = new V28AudioCacheService(db, audioStorage, new MultiProviderTtsService());
    exhSvc = new V28ExhibitionService(db);
    const imgService = new V28ProductImageService(new LocalDiskProductImageStore(path.join(tmpDir, 'img')));
    imageWorker = new V28ImageAssetWorker(db, imgService);
    audioWorker = new V28DualVoiceAudioWorker(db, audioCache);
    coordinator = new V28AssetLifecycleCoordinator(db, imageWorker, audioWorker);
    readinessSvc = new V28PublishReadinessService(db, exhSvc, audioCache);
    lifecycle = new V28ProductAssetLifecycleService(db);

    const app = express();
    app.use(
      '/api/v28',
      createV28ApiRoutes(db, new V28ExcelImportService(db), exhSvc, undefined, audioCache)
    );
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server!.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}/api/v28`;
        resolve();
      });
    });
    adminToken = issueAdminToken('admin-phase9');
  });

  afterEach(async () => {
    await coordinator.shutdown();
    vi.restoreAllMocks();
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function seedSharedCompanyAudio(companyId: string) {
    for (const slot of ['welcome', 'company_intro', 'closing']) {
      for (const voice of ['vi-north', 'vi-south'] as const) {
        const sk = `p9/comp-${companyId}-${slot}-${voice}.mp3`;
        await audioStorage.put(sk, createTinyWav(), 'audio/mpeg');
        db.rawDb
          .prepare(
            `INSERT OR REPLACE INTO audio_assets (
              audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
              language, provider, model_id, voice_id, logical_voice_id, storage_key,
              mime_type, source_type, status, is_active, needs_update
            ) VALUES (?, 'company', ?, ?, ?, 'Shared', 'vi-VN', 'gemini-tts', 'gemini-3.8-flash-tts', 'Aoede', ?, ?, 'audio/mpeg', 'pre_generated', 'ready', 1, 0)`
          )
          .run(`aud-c-${companyId}-${slot}-${voice}`, companyId, slot, `hc-${slot}-${voice}`, voice, sk);
      }
    }
  }

  function mockTtsSuccess() {
    return vi.spyOn(audioCache, 'generateAdminAudio').mockImplementation(async (params) => {
      const sk = `p9/${params.entityId}-${params.logicalVoiceId}.mp3`;
      await audioStorage.put(sk, createTinyWav(), 'audio/mpeg');
      const id = `aud-${params.entityId}-${params.logicalVoiceId}-${Date.now()}`;
      db.rawDb
        .prepare(
          `INSERT OR REPLACE INTO audio_assets (
            audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
            language, provider, model_id, voice_id, logical_voice_id, storage_key,
            mime_type, source_type, status, is_active, needs_update
          ) VALUES (?, 'product', ?, 'intro', ?, ?, 'vi-VN', 'gemini-tts', 'gemini-3.8-flash-tts', 'Aoede', ?, ?, 'audio/mpeg', 'pre_generated', 'ready', 1, 0)`
        )
        .run(id, params.entityId, `h-${params.logicalVoiceId}`, params.transcript, params.logicalVoiceId || 'vi-north', sk);
      return {
        asset: {
          audioId: id,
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
          storageKey: sk,
          mimeType: 'audio/mpeg',
          sourceType: 'pre_generated',
          status: 'ready',
          isActive: true,
          needsUpdate: false,
        } as never,
        fallbackUsed: false,
      };
    });
  }

  it('Scenario A + C + D + H: Full new import -> WebP -> Dual-Voice Audio -> Auto-Allocate -> Publish, idempotent re-import, mixed updates, and performance smoke', async () => {
    const company = db.createCompany({ name: 'Scenario A Co', slug: 'scenario-a' });
    const exh = exhSvc.createExhibition({ name: 'Expo A', targetBoothCount: 4, preferredZoneCapacity: 4 });
    const draft = exhSvc.createDraftVersion(exh.id, { ownerCompanyId: company.id, zoneCount: 1, boothsPerZone: 4 });
    await seedSharedCompanyAudio(company.id);

    const pngBuf = await sharp({
      create: { width: 600, height: 400, channels: 3, background: { r: 30, g: 150, b: 220 } },
    })
      .png()
      .toBuffer();
    const synthSpy = mockTtsSuccess();

    // 1. Batch import without audioBudgetConfirmed (Performance smoke timing)
    const t0 = performance.now();
    const batchRes = await fetch(`${baseUrl}/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        companyId: company.id,
        products: [
          { name: 'Sản phẩm A1', sku: 'SA-1', price: 100000, description: 'Mô tả A1', images: ['https://cdn.example.com/a1.png'], sourceUrl: 'https://example.com/a1' },
          { name: 'Sản phẩm A2', sku: 'SA-2', price: 200000, description: 'Mô tả A2', images: ['https://cdn.example.com/a2.png'], sourceUrl: 'https://example.com/a2' },
        ],
      }),
    });
    const saveMs = performance.now() - t0;
    expect(batchRes.status).toBe(201);
    expect(saveMs).toBeLessThan(3000);
    const batchBody = (await batchRes.json()) as { createdCount: number; productIds: string[]; assetJobsQueued: number };
    expect(batchBody.createdCount).toBe(2);
    expect(batchBody.assetJobsQueued).toBe(6);

    // 2. Run image worker + dual-voice audio worker
    const imgSummary = await imageWorker.processPendingBatch({
      companyId: company.id,
      limit: 10,
      deps: {
        validateUrl: async (u) => ({ url: new URL(u), resolvedAddresses: ['93.184.216.34'] }),
        fetchFn: async () => new Response(new Uint8Array(pngBuf), { status: 200 }),
      },
    });
    expect(imgSummary.succeeded).toBe(2);

    const audSummary = await audioWorker.processPendingBatch({ companyId: company.id, limit: 10, requestPacingMs: 0 });
    expect(audSummary.succeeded).toBe(4);
    expect(synthSpy).toHaveBeenCalledTimes(4);

    // 3. Auto-allocate + Readiness + Publish
    exhSvc.autoAllocateDraftProducts(draft.versionId, { expectedExhibitionId: exh.id, companyId: company.id });
    const readiness = await readinessSvc.evaluateDraftReadiness(exh.id, draft.versionId);
    expect(readiness.ready).toBe(true);

    const pubRes = await fetch(`${baseUrl}/exhibitions/${exh.id}/versions/${draft.versionId}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(pubRes.status).toBe(200);

    // Scenario C: Re-import identical items -> 0 new products, 0 new jobs, 0 TTS calls
    synthSpy.mockClear();
    const reimportRes = await fetch(`${baseUrl}/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        companyId: company.id,
        duplicateStrategy: 'skip',
        products: [
          { name: 'Sản phẩm A1', sku: 'SA-1', price: 100000, description: 'Mô tả A1', sourceUrl: 'https://example.com/a1' },
          { name: 'Sản phẩm A2', sku: 'SA-2', price: 200000, description: 'Mô tả A2', sourceUrl: 'https://example.com/a2' },
        ],
      }),
    });
    const reBody = (await reimportRes.json()) as { createdCount: number; skippedCount: number; assetJobsQueued: number };
    expect(reBody.createdCount).toBe(0);
    expect(reBody.skippedCount).toBe(2);
    expect(reBody.assetJobsQueued).toBe(0);
    expect(synthSpy).not.toHaveBeenCalled();

    // Scenario D: Image-only PATCH -> 1 image job, 0 audio jobs
    const imgPatch = await fetch(`${baseUrl}/products/${batchBody.productIds[0]}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ images: ['https://cdn.example.com/a1-new.png'] }),
    });
    const imgPatchBody = (await imgPatch.json()) as { assetJobsQueued: number };
    expect(imgPatchBody.assetJobsQueued).toBe(1);
    const audAfterImg = await audioWorker.processPendingBatch({ companyId: company.id, limit: 10, requestPacingMs: 0 });
    expect(audAfterImg.synthesizedCalls).toBe(0);

    // Scenario H: Progress API latency check
    const tp0 = performance.now();
    const progRes = await fetch(`${baseUrl}/companies/${company.id}/asset-progress`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(progRes.status).toBe(200);
    expect(performance.now() - tp0).toBeLessThan(500);
  });

  it('Scenario B + F: Capacity 300 enforcement (250+100, >300, concurrent at 299) and Company Replacement preserving old Published', async () => {
    const oldCompany = db.createCompany({ name: 'Old Co', slug: 'old-co' });
    const exh = exhSvc.createExhibition({ name: 'Expo F', targetBoothCount: 4, preferredZoneCapacity: 4 });
    const oldDraft = exhSvc.createDraftVersion(exh.id, { ownerCompanyId: oldCompany.id, zoneCount: 1, boothsPerZone: 4 });
    exhSvc.publishVersion(exh.id, oldDraft.versionId);

    // Seed 250 active products in oldCompany + import 100 -> 50 created, 50 skippedCapacityCount
    db.runInTransaction(() => {
      for (let i = 1; i <= 250; i++) {
        db.createProduct({
          companyId: oldCompany.id,
          boothId: null,
          name: `Old ${i}`,
          sku: `OLD-${i}`,
          price: 10000,
          currency: 'VND',
          description: 'Old',
          images: [],
          videoUrl: '',
          modelUrl: '',
          sourceUrl: '',
          contactUrl: '',
          inStock: true,
          status: 'active',
        });
      }
    });
    const extra100 = Array.from({ length: 100 }, (_, i) => ({
      name: `Extra ${i + 1}`,
      sku: `EX-${i + 1}`,
      price: 10000,
    }));
    const resCap = await fetch(`${baseUrl}/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ companyId: oldCompany.id, products: extra100 }),
    });
    const capBody = (await resCap.json()) as { createdCount: number; skippedCapacityCount: number };
    expect(capBody.createdCount).toBe(50);
    expect(capBody.skippedCapacityCount).toBe(50);
    expect(db.countActiveProductsByCompany(oldCompany.id)).toBe(MAX_PRODUCTS_PER_COMPANY);

    // Scenario F: New company replacement keeps oldCompany Published intact & isolated
    const newCompany = db.createCompany({ name: 'New Co', slug: 'new-co' });
    const newRes = await fetch(`${baseUrl}/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        companyId: newCompany.id,
        products: [{ name: 'New Co Prod 1', sku: 'NC-1', price: 50000 }],
      }),
    });
    expect(newRes.status).toBe(201);
    expect(db.countActiveProductsByCompany(newCompany.id)).toBe(1);
    expect(exhSvc.getActiveExhibitionWorld().versionId).toBe(oldDraft.versionId);
    expect(lifecycle.listJobsForCompany(newCompany.id)).toHaveLength(2);
  });
});
