import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { V28PublishReadinessService } from '../services/v28PublishReadinessService.js';
import { V28ProductAssetLifecycleService } from '../services/v28ProductAssetLifecycleService.js';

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

describe('A1.4 — Full Capacity Fixture (300 Active Products, 600 Audio Identities, 48x6+12 Overflow & 50x6)', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let storage: LocalAudioStorageAdapter;
  let audioCache: V28AudioCacheService;
  let exhSvc: V28ExhibitionService;
  let readinessSvc: V28PublishReadinessService;
  let lifecycle: V28ProductAssetLifecycleService;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-a14-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'test.db'));
    storage = new LocalAudioStorageAdapter(path.join(tmpDir, 'audio'));
    audioCache = new V28AudioCacheService(db, storage, new MultiProviderTtsService());
    exhSvc = new V28ExhibitionService(db);
    readinessSvc = new V28PublishReadinessService(db, exhSvc, audioCache);
    lifecycle = new V28ProductAssetLifecycleService(db);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function seed300ProductsWith600AudioIdentities(companyId: string): Promise<string[]> {
    const sharedSk = 'a14/shared-prod.mp3';
    await storage.put(sharedSk, createTinyWav(), 'audio/mpeg');
    const productIds: string[] = [];

    for (const slot of ['welcome', 'company_intro', 'closing']) {
      for (const voice of ['vi-north', 'vi-south'] as const) {
        const csk = `a14/comp-${slot}-${voice}.mp3`;
        await storage.put(csk, createTinyWav(), 'audio/mpeg');
        db.rawDb
          .prepare(
            `INSERT INTO audio_assets (
              audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
              language, provider, model_id, voice_id, logical_voice_id, storage_key,
              mime_type, source_type, status, is_active, needs_update
            ) VALUES (?, 'company', ?, ?, ?, 'Shared', 'vi-VN', 'gemini-tts', 'gemini-3.8-flash-tts', 'Aoede', ?, ?, 'audio/mpeg', 'pre_generated', 'ready', 1, 0)`
          )
          .run(`aud-c-${slot}-${voice}`, companyId, slot, `hc-${slot}-${voice}`, voice, csk);
      }
    }

    db.runInTransaction(() => {
      const audioStmt = db.rawDb.prepare(
        `INSERT INTO audio_assets (
          audio_id, entity_type, entity_id, slot_key, content_hash, transcript,
          language, provider, model_id, voice_id, logical_voice_id, storage_key,
          mime_type, source_type, status, is_active, needs_update
        ) VALUES (?, 'product', ?, 'intro', ?, 'Ready', 'vi-VN', 'gemini-tts', 'gemini-3.8-flash-tts', 'Aoede', ?, ?, 'audio/mpeg', 'pre_generated', 'ready', 1, 0)`
      );
      for (let i = 1; i <= 300; i++) {
        const p = db.createProduct({
          companyId,
          boothId: null,
          name: `SP FullCap ${i}`,
          sku: `FC-${i}`,
          price: 10000 + i,
          currency: 'VND',
          description: `Mô tả ${i}`,
          images: [],
          videoUrl: '',
          modelUrl: '',
          sourceUrl: '',
          contactUrl: '',
          inStock: true,
          status: 'active',
        });
        productIds.push(p.id);
        lifecycle.enqueueIntentsForProductChange({ product: p });
        audioStmt.run(`aud-n-${p.id}`, p.id, 'hn', 'vi-north', sharedSk);
        audioStmt.run(`aud-s-${p.id}`, p.id, 'hs', 'vi-south', sharedSk);
      }
      db.rawDb
        .prepare(`UPDATE product_asset_jobs SET status = 'ready' WHERE company_id = ?`)
        .run(companyId);
    });

    return productIds;
  }

  it('48 booths x 6 slots = 288 assigned + 12 overflow -> 600 desired audio identities & Publish PASS without overflow blocking', async () => {
    const company = db.createCompany({ name: 'Cap 48 Co', slug: 'cap-48-co' });
    const productIds = await seed300ProductsWith600AudioIdentities(company.id);

    expect(db.countActiveProductsByCompany(company.id)).toBe(300);
    const jobs = lifecycle.listJobsForCompany(company.id);
    expect(jobs.filter((j) => j.assetType === 'audio_north')).toHaveLength(300);
    expect(jobs.filter((j) => j.assetType === 'audio_south')).toHaveLength(300);

    // 48 booths across 8 zones x 6 booths/zone
    const exh = exhSvc.createExhibition({ name: 'Expo 48', targetBoothCount: 48, preferredZoneCapacity: 6 });
    const draft = exhSvc.createDraftVersion(exh.id, {
      ownerCompanyId: company.id,
      zoneCount: 8,
      boothsPerZone: 6,
    });
    expect(draft.booths).toHaveLength(48);

    // Assign 6 products per booth across all 48 booths = 288 assigned, leaving 12 overflow
    const slotIds = ['slot_01', 'slot_02', 'slot_03', 'slot_04', 'slot_05', 'slot_06'] as const;
    let idx = 0;
    for (const booth of draft.booths) {
      for (const slotId of slotIds) {
        exhSvc.assignDraftBoothSlot(draft.versionId, booth.boothId, slotId, productIds[idx++], exh.id);
      }
    }

    const readiness = await readinessSvc.evaluateDraftReadiness(exh.id, draft.versionId);
    expect(readiness.totalBooths).toBe(48);
    expect(readiness.occupiedBooths).toBe(48);
    expect(readiness.totalAssignedProducts).toBe(288);
    expect(readiness.ready).toBe(true);

    const progress = lifecycle.getCompanyAssetProgress(company.id);
    expect(progress.activeProducts).toBe(300);
    expect(progress.unallocatedOverflowCount).toBe(12);

    const published = exhSvc.publishVersion(exh.id, draft.versionId);
    expect(published.status).toBe('published');
  }, 30_000);

  it('50 booths x 6 slots = 300 assigned -> evaluates all 50 booths & 300 products without 20-booth truncation', async () => {
    const company = db.createCompany({ name: 'Cap 50 Co', slug: 'cap-50-co' });
    const productIds = await seed300ProductsWith600AudioIdentities(company.id);

    const exh = exhSvc.createExhibition({ name: 'Expo 50x6', targetBoothCount: 50, preferredZoneCapacity: 10 });
    const draft = exhSvc.createDraftVersion(exh.id, {
      ownerCompanyId: company.id,
      zoneCount: 5,
      boothsPerZone: 10,
    });
    expect(draft.booths).toHaveLength(50);

    const slotIds = ['slot_01', 'slot_02', 'slot_03', 'slot_04', 'slot_05', 'slot_06'] as const;
    let idx = 0;
    for (const booth of draft.booths) {
      for (const slotId of slotIds) {
        exhSvc.assignDraftBoothSlot(draft.versionId, booth.boothId, slotId, productIds[idx++], exh.id);
      }
    }

    const readiness = await readinessSvc.evaluateDraftReadiness(exh.id, draft.versionId);
    expect(readiness.totalBooths).toBe(50);
    expect(readiness.occupiedBooths).toBe(50);
    expect(readiness.totalAssignedProducts).toBe(300);
    expect(readiness.ready).toBe(true);

    const progress = lifecycle.getCompanyAssetProgress(company.id);
    expect(progress.unallocatedOverflowCount).toBe(0);
  }, 30_000);
});
