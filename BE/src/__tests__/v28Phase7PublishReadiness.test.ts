import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { V28ExcelImportService } from '../services/v28ExcelImportService.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { issueAdminToken } from '../middleware/adminAuth.js';
import { V28ProductAssetLifecycleService, computeProductAudioHash } from '../services/v28ProductAssetLifecycleService.js';
import { V28PublishReadinessService } from '../services/v28PublishReadinessService.js';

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

describe('Phase 7 — Publish Readiness & Visitor Safety (Quality Gate 7)', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let storage: LocalAudioStorageAdapter;
  let audioCache: V28AudioCacheService;
  let exhSvc: V28ExhibitionService;
  let readinessSvc: V28PublishReadinessService;
  let server: ReturnType<express.Express['listen']> | null = null;
  let baseUrl = '';
  let adminToken = '';

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase7-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'test.db'));
    storage = new LocalAudioStorageAdapter(path.join(tmpDir, 'audio'));
    audioCache = new V28AudioCacheService(db, storage, new MultiProviderTtsService());
    exhSvc = new V28ExhibitionService(db);
    readinessSvc = new V28PublishReadinessService(db, exhSvc, audioCache);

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
    adminToken = issueAdminToken('admin-phase7');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function seedReadyAudio(
    entityType: 'company' | 'product',
    entityId: string,
    slotKey: string,
    voice: 'vi-north' | 'vi-south',
    writeBlob = true
  ) {
    const sk = `p7/${entityType}-${entityId}-${slotKey}-${voice}.mp3`;
    if (writeBlob) {
      await storage.put(sk, createTinyWav(), 'audio/mpeg');
    }
    db.rawDb
      .prepare(
        `INSERT OR REPLACE INTO audio_assets (
          audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
          language, provider, model_id, voice_id, logical_voice_id, storage_key,
          mime_type, source_type, status, is_active, needs_update
        ) VALUES (?, ?, ?, ?, ?, 'Ready', 'vi-VN', 'gemini-tts', 'gemini-3.8-flash-tts', 'Aoede', ?, ?, 'audio/mpeg', 'pre_generated', 'ready', 1, 0)`
      )
      .run(`aud-${entityType}-${entityId}-${slotKey}-${voice}`, entityType, entityId, slotKey, `h-${slotKey}-${voice}`, voice, sk);
  }

  it('G7.01-G7.10 & G7.14-G7.16: blocks missing/stale/missing-blob/owner-mismatch audio, preserves Published on failure, allows image-failed placeholder, and ignores overflow', async () => {
    const company = db.createCompany({ name: 'Readiness Co', slug: 'readiness-co' });
    const exh = exhSvc.createExhibition({ name: 'Expo P7', targetBoothCount: 4, preferredZoneCapacity: 4 });
    // Publish initial version so we verify Published isolation on later failed publish
    const d0 = exhSvc.createDraftVersion(exh.id, { ownerCompanyId: company.id, zoneCount: 1, boothsPerZone: 4 });
    exhSvc.publishVersion(exh.id, d0.versionId);

    // Create Draft d1 with 2 assigned products + 1 overflow product
    const p1 = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP Đủ Tài Nguyên',
      sku: 'P7-1',
      price: 100000,
      currency: 'VND',
      description: 'Desc 1',
      images: ['https://cdn.example.com/bad.jpg'],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });
    const pOverflow = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP Overflow Chưa Gán',
      sku: 'P7-OVF',
      price: 200000,
      currency: 'VND',
      description: 'Overflow missing audio must NOT block publish',
      images: [],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });
    const lifecycle = new V28ProductAssetLifecycleService(db);
    const p1Jobs = lifecycle.enqueueIntentsForProductChange({ product: p1 });
    lifecycle.enqueueIntentsForProductChange({ product: pOverflow });
    // Mark p1 image as failed (placeholder warning only), mark audio jobs ready
    db.rawDb
      .prepare(`UPDATE product_asset_jobs SET status = 'failed', last_error_code = 'HTTP_404' WHERE id = ?`)
      .run(p1Jobs.find((j) => j.assetType === 'image')!.id);
    db.rawDb
      .prepare(`UPDATE product_asset_jobs SET status = 'ready' WHERE product_id = ? AND asset_type IN ('audio_north','audio_south')`)
      .run(p1.id);

    const d1 = exhSvc.createDraftVersion(exh.id, { ownerCompanyId: company.id, zoneCount: 1, boothsPerZone: 4 });
    exhSvc.assignDraftBoothSlot(d1.versionId, d1.booths[0].boothId, 'slot_01', p1.id, exh.id);

    // 1. Missing shared company audio & product audio -> blocked with 409, Published stays d0!
    const synthSpy = vi.spyOn(audioCache, 'generateAdminAudio');
    const failPubRes = await fetch(`${baseUrl}/exhibitions/${exh.id}/versions/${d1.versionId}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(failPubRes.status).toBe(409);
    expect(exhSvc.getActiveExhibitionWorld().versionId).toBe(d0.versionId);
    expect(synthSpy).not.toHaveBeenCalled();

    // 2. Seed shared company audio + p1 north/south (but missing south blob!) -> AUDIO_BLOB_MISSING
    for (const slot of ['welcome', 'company_intro', 'closing']) {
      await seedReadyAudio('company', company.id, slot, 'vi-north', true);
      await seedReadyAudio('company', company.id, slot, 'vi-south', true);
    }
    await seedReadyAudio('product', p1.id, 'intro', 'vi-north', true);
    await seedReadyAudio('product', p1.id, 'intro', 'vi-south', false); // missing blob!
    const rMissingBlob = await readinessSvc.evaluateDraftReadiness(exh.id, d1.versionId);
    expect(rMissingBlob.ready).toBe(false);
    expect(rMissingBlob.blockers.some((b) => b.code === 'AUDIO_BLOB_MISSING')).toBe(true);

    // 3. Fix south blob, check stale content hash -> blocked, then align hash -> READY + image warning!
    await seedReadyAudio('product', p1.id, 'intro', 'vi-south', true);
    db.rawDb
      .prepare(`UPDATE product_asset_jobs SET content_hash = 'stale-old-hash' WHERE product_id = ? AND asset_type = 'audio_north'`)
      .run(p1.id);
    const rStale = await readinessSvc.evaluateDraftReadiness(exh.id, d1.versionId);
    expect(rStale.ready).toBe(false);
    expect(rStale.blockers.some((b) => b.code === 'AUDIO_CONTENT_STALE')).toBe(true);

    db.rawDb
      .prepare(`UPDATE product_asset_jobs SET content_hash = ? WHERE product_id = ? AND asset_type IN ('audio_north','audio_south')`)
      .run(computeProductAudioHash(p1), p1.id);

    const rOk = await readinessSvc.evaluateDraftReadiness(exh.id, d1.versionId);
    expect(rOk.ready).toBe(true);
    expect(rOk.warnings.some((w) => w.code === 'IMAGE_FAILED_PLACEHOLDER')).toBe(true);

    // 4. Publish succeeds via API with 0 Gemini calls
    const okPubRes = await fetch(`${baseUrl}/exhibitions/${exh.id}/versions/${d1.versionId}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(okPubRes.status).toBe(200);
    expect(exhSvc.getActiveExhibitionWorld().versionId).toBe(d1.versionId);
    expect(synthSpy).not.toHaveBeenCalled();
  });

  it('G7.11-G7.13: evaluates 50 booths / 300 products completely without 20-booth truncation', async () => {
    const company = db.createCompany({ name: 'Scale 50 Co', slug: 'scale-50-co' });
    const exh = exhSvc.createExhibition({ name: 'Expo 50', targetBoothCount: 50, preferredZoneCapacity: 10 });
    const draft = exhSvc.createDraftVersion(exh.id, { ownerCompanyId: company.id, zoneCount: 5, boothsPerZone: 10 });
    expect(draft.booths).toHaveLength(50);

    for (const slot of ['welcome', 'company_intro', 'closing']) {
      await seedReadyAudio('company', company.id, slot, 'vi-north', true);
      await seedReadyAudio('company', company.id, slot, 'vi-south', true);
    }

    // Create 300 products & assign 6 per booth = 300 slots across all 50 booths
    const productIds: string[] = [];
    db.runInTransaction(() => {
      for (let i = 1; i <= 300; i++) {
        const p = db.createProduct({
          companyId: company.id,
          boothId: null,
          name: `SP50-${i}`,
          sku: `S50-${i}`,
          price: 10000 + i,
          currency: 'VND',
          description: `Desc ${i}`,
          images: [],
          videoUrl: '',
          modelUrl: '',
          sourceUrl: '',
          contactUrl: '',
          inStock: true,
          status: 'active',
        });
        productIds.push(p.id);
      }
    });

    // Seed ready audio for all 300 products (single shared blob key on disk for speed)
    const sharedSk = 'p7/shared-300.mp3';
    await storage.put(sharedSk, createTinyWav(), 'audio/mpeg');
    db.runInTransaction(() => {
      const stmt = db.rawDb.prepare(
        `INSERT INTO audio_assets (
          audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
          language, provider, model_id, voice_id, logical_voice_id, storage_key,
          mime_type, source_type, status, is_active, needs_update
        ) VALUES (?, 'product', ?, 'intro', ?, 'Ready', 'vi-VN', 'gemini-tts', 'gemini-3.8-flash-tts', 'Aoede', ?, ?, 'audio/mpeg', 'pre_generated', 'ready', 1, 0)`
      );
      for (const pid of productIds) {
        stmt.run(`a-n-${pid}`, pid, 'hn', 'vi-north', sharedSk);
        stmt.run(`a-s-${pid}`, pid, 'hs', 'vi-south', sharedSk);
      }
    });

    const alloc = exhSvc.autoAllocateDraftProducts(draft.versionId, {
      expectedExhibitionId: exh.id,
      companyId: company.id,
      productIds,
    });
    expect(alloc.assignedSlots).toBe(250);

    const readiness = await readinessSvc.evaluateDraftReadiness(exh.id, draft.versionId);
    expect(readiness.totalBooths).toBe(50);
    expect(readiness.occupiedBooths).toBe(alloc.boothsFilled);
    expect(readiness.occupiedBooths).toBeGreaterThan(20);
    expect(readiness.totalAssignedProducts).toBe(250);
    expect(readiness.ready).toBe(true);
  }, 30_000);
});
