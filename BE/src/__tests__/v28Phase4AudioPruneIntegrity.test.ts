import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import {
  LocalAudioStorageAdapter,
  V28AudioCacheService,
  type AudioStorageAdapter,
} from '../services/v28/audioCacheService.js';

function makeValidMp3Buffer(label: string): Buffer {
  const header = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const body = Buffer.from(`MP3-${label}`.padEnd(256, 'A'), 'utf8');
  return Buffer.concat([header, body]);
}

function insertAudioRow(
  v28Db: V28CatalogDatabase,
  params: {
    audioId: string;
    entityType: 'product' | 'company' | 'booth';
    entityId: string;
    slotKey: string;
    logicalVoiceId: string;
    storageKey: string;
    isActive?: number;
    status?: string;
    sourceType?: string;
    createdAt?: string;
    updatedAt?: string;
  }
) {
  const now = params.createdAt || '2026-12-03T01:00:00.000Z';
  const upd = params.updatedAt || now;
  v28Db
    .getConnection()
    .prepare(
      `INSERT INTO audio_assets (
        audio_id, entity_type, entity_id, slot_key, content_hash,
        language, voice_id, model_id, provider, source_type, speed, style, config_version,
        logical_voice_id, style_hash, needs_update, is_active, original_filename, error_message,
        storage_key, mime_type, duration_sec, transcript, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'vi-VN', 'Aoede', 'gemini-3.8-flash-tts', 'gemini', ?, 1.0, '', 'v1', ?, 'sh1', 0, ?, '', '', ?, 'audio/mpeg', 3.0, 'Test transcript', ?, ?, ?)`
    )
    .run(
      params.audioId,
      params.entityType,
      params.entityId,
      params.slotKey,
      `ch-${params.audioId}`,
      params.sourceType || 'pre_generated',
      params.logicalVoiceId,
      params.isActive ?? 1,
      params.storageKey,
      params.status || 'ready',
      now,
      upd
    );
}

describe('Grand Expo V28 — Phase 4 Audio Storage Integrity & Prune Protection', () => {
  it('reproduces 534-asset old bug, preserves all 294 dual-voice MP3s, cleans orphans, protects Published/shared keys, and handles 1000/2000 scale', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase4-prune-'));
    const dbPath = path.join(tmpDir, 'v28.db');
    const audioDir = path.join(tmpDir, 'audio');
    let v28Db = new V28CatalogDatabase(dbPath);
    const storage = new LocalAudioStorageAdapter(audioDir);
    const audioSvc = new V28AudioCacheService(v28Db, storage);

    try {
      const company = v28Db.createCompany({
        name: 'Test Agri Co',
        industry: 'Agri',
        description: 'Test',
      });

      // Seed 144 active products x 2 voices (288) + 6 shared company MP3s = 294 target MP3s
      const productIds: string[] = [];
      for (let i = 0; i < 144; i++) {
        const p = v28Db.createProduct({
          companyId: company.id,
          name: `Product ${i}`,
          price: 10000 + i,
          currency: 'VND',
          category: 'Cat',
          description: `Desc ${i}`,
        });
        productIds.push(p.id);

        for (const [voice, ts] of [
          ['vi-north', '2026-12-03T01:00:00.000Z'],
          ['vi-south', '2026-12-03T02:00:00.000Z'],
        ] as const) {
          const sk = `product_${p.id}_intro_${voice}_h${i}.mp3`;
          await storage.put(sk, makeValidMp3Buffer(sk));
          insertAudioRow(v28Db, {
            audioId: `aud-p-${i}-${voice}`,
            entityType: 'product',
            entityId: p.id,
            slotKey: 'intro',
            logicalVoiceId: voice,
            storageKey: sk,
            createdAt: ts,
            updatedAt: ts,
          });
        }
      }

      for (const slot of ['welcome', 'company_intro', 'closing']) {
        for (const [voice, ts] of [
          ['vi-north', '2026-12-03T01:00:00.000Z'],
          ['vi-south', '2026-12-03T02:00:00.000Z'],
        ] as const) {
          const sk = `company_${company.id}_${slot}_${voice}.mp3`;
          await storage.put(sk, makeValidMp3Buffer(sk));
          insertAudioRow(v28Db, {
            audioId: `aud-c-${slot}-${voice}`,
            entityType: 'company',
            entityId: company.id,
            slotKey: slot,
            logicalVoiceId: voice,
            storageKey: sk,
            createdAt: ts,
            updatedAt: ts,
          });
        }
      }

      // Add 240 obsolete/orphan rows -> total 534 rows (exact 534 vs maxAssets=500 reproduction)
      for (let j = 0; j < 240; j++) {
        const sk = `orphan_${j}.mp3`;
        await storage.put(sk, makeValidMp3Buffer(sk));
        insertAudioRow(v28Db, {
          audioId: `aud-orphan-${j}`,
          entityType: 'product',
          entityId: `deleted-prod-${j}`,
          slotKey: 'intro',
          logicalVoiceId: 'vi-north',
          storageKey: sk,
          isActive: 0,
          createdAt: '2026-11-01T00:00:00.000Z',
        });
      }

      // 1. Prove OLD query (missing logical_voice_id) would wrongly select vi-north product rows when limiting to 34
      const oldBuggyRows = v28Db
        .getConnection()
        .prepare(
          `SELECT a.audio_id, a.logical_voice_id
           FROM audio_assets a
           WHERE a.source_type != 'uploaded'
             AND a.audio_id NOT IN (
               SELECT latest.audio_id FROM (
                 SELECT audio_id, ROW_NUMBER() OVER (
                   PARTITION BY entity_type, entity_id, slot_key
                   ORDER BY updated_at DESC, created_at DESC, rowid DESC
                 ) AS rn
                 FROM audio_assets WHERE status = 'ready' AND is_active = 1
               ) latest WHERE latest.rn = 1
             )
           ORDER BY a.created_at ASC`
        )
        .all() as Array<{ audio_id: string; logical_voice_id: string }>;
      expect(oldBuggyRows.some((r) => r.audio_id.startsWith('aud-p-') && r.logical_voice_id === 'vi-north')).toBe(true);

      // 2. Run NEW pruneStaleAudioCache(500) -> cleans 34 orphans, preserves 100% of 294 target MP3s
      const pruneRes = await audioSvc.pruneStaleAudioCache(500);
      expect(pruneRes.deletedCount).toBe(34);
      expect(pruneRes.protectedCount).toBe(294);

      const remainingTargets = v28Db
        .getConnection()
        .prepare(
          `SELECT audio_id, storage_key FROM audio_assets
           WHERE (audio_id LIKE 'aud-p-%' OR audio_id LIKE 'aud-c-%') AND status = 'ready' AND is_active = 1`
        )
        .all() as Array<{ audio_id: string; storage_key: string }>;
      expect(remainingTargets.length).toBe(294);
      for (const r of remainingTargets) {
        expect(await storage.exists(r.storage_key)).toBe(true);
      }

      // 3. Shared storage_key protection: obsolete metadata row deleted, blob preserved because active row shares key
      const sharedKey = `product_${productIds[0]}_intro_vi-north_h0.mp3`;
      insertAudioRow(v28Db, {
        audioId: 'aud-dup-obsolete',
        entityType: 'product',
        entityId: productIds[0],
        slotKey: 'intro',
        logicalVoiceId: 'vi-north',
        storageKey: sharedKey,
        isActive: 0,
        createdAt: '2026-10-01T00:00:00.000Z',
      });
      await audioSvc.pruneStaleAudioCache(0);
      const dupStillThere = v28Db
        .getConnection()
        .prepare(`SELECT 1 FROM audio_assets WHERE audio_id = 'aud-dup-obsolete'`)
        .get();
      expect(dupStillThere).toBeUndefined();
      expect(await storage.exists(sharedKey)).toBe(true);

      // 4. Published protection even when Draft changes and product becomes inactive
      const exhSvc = new V28ExhibitionService(v28Db);
      const exh = exhSvc.createExhibition({ name: 'Expo', targetBoothCount: 2, ownerCompanyId: company.id });
      const d1 = exhSvc.createDraftVersion(exh.id, { ownerCompanyId: company.id, zoneCount: 1, boothsPerZone: 2 });
      exhSvc.autoAllocateDraftProducts(d1.versionId, { companyId: company.id });
      exhSvc.publishVersion(exh.id, d1.versionId);

      // Create a new draft without productIds[0] and mark productIds[0] inactive
      exhSvc.createDraftVersion(exh.id, { ownerCompanyId: company.id, zoneCount: 1, boothsPerZone: 2 });
      v28Db.getConnection().prepare(`UPDATE products SET status = 'archived' WHERE id = ?`).run(productIds[0]);

      await audioSvc.pruneStaleAudioCache(0);
      expect(await storage.exists(sharedKey)).toBe(true);

      // 5. Scale fixture: 1000 & 2000 active dual-voice assets with maxAssets=500 -> 0 valid assets deleted
      const scaleCo1 = v28Db.createCompany({ name: 'Scale Co 1', slug: 'scale-co-1' });
      const scaleCo2 = v28Db.createCompany({ name: 'Scale Co 2', slug: 'scale-co-2' });
      for (let k = 0; k < 400; k++) {
        const p = v28Db.createProduct({
          companyId: k < 200 ? scaleCo1.id : scaleCo2.id,
          name: `Scale ${k}`,
          price: 5000,
          currency: 'VND',
          category: 'Cat',
          description: 'Scale',
        });
        for (const voice of ['vi-north', 'vi-south']) {
          const sk = `scale_${p.id}_${voice}.mp3`;
          insertAudioRow(v28Db, {
            audioId: `aud-scale-${k}-${voice}`,
            entityType: 'product',
            entityId: p.id,
            slotKey: 'intro',
            logicalVoiceId: voice,
            storageKey: sk,
          });
        }
      }
      const scale1k = await audioSvc.pruneStaleAudioCache(500);
      expect(scale1k.exceededMaxAssets).toBe(true);
      expect(scale1k.protectedCount).toBeGreaterThanOrEqual(1000);

      const scaleCo3 = v28Db.createCompany({ name: 'Scale Co 3', slug: 'scale-co-3' });
      const scaleCo4 = v28Db.createCompany({ name: 'Scale Co 4', slug: 'scale-co-4' });
      const scaleCo5 = v28Db.createCompany({ name: 'Scale Co 5', slug: 'scale-co-5' });
      for (let k = 400; k < 900; k++) {
        const p = v28Db.createProduct({
          companyId: k < 600 ? scaleCo3.id : k < 800 ? scaleCo4.id : scaleCo5.id,
          name: `Scale ${k}`,
          price: 5000,
          currency: 'VND',
          category: 'Cat',
          description: 'Scale',
        });
        for (const voice of ['vi-north', 'vi-south']) {
          const sk = `scale_${p.id}_${voice}.mp3`;
          insertAudioRow(v28Db, {
            audioId: `aud-scale-${k}-${voice}`,
            entityType: 'product',
            entityId: p.id,
            slotKey: 'intro',
            logicalVoiceId: voice,
            storageKey: sk,
          });
        }
      }
      const scale2k = await audioSvc.pruneStaleAudioCache(500);
      expect(scale2k.exceededMaxAssets).toBe(true);
      expect(scale2k.protectedCount).toBeGreaterThanOrEqual(2000);
      expect(scale2k.deletedCount).toBe(0);

      // 6. Restart persistence check: close DB, reopen, verify 294 target rows intact
      v28Db.close();
      v28Db = new V28CatalogDatabase(dbPath);
      const afterRestartCount = v28Db
        .getConnection()
        .prepare(
          `SELECT COUNT(*) as c FROM audio_assets
           WHERE (audio_id LIKE 'aud-p-%' OR audio_id LIKE 'aud-c-%') AND status = 'ready' AND is_active = 1`
        )
        .get() as { c: number };
      expect(afterRestartCount.c).toBe(294);
    } finally {
      v28Db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 45_000);

  it('never marks audio READY when storage.put fails', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase4-storage-fail-'));
    const v28Db = new V28CatalogDatabase(path.join(tmpDir, 'v28.db'));
    const failingStorage: AudioStorageAdapter = {
      driverName: 'failing-mock',
      put: async () => {
        throw new Error('Simulated PostgreSQL/disk write failure');
      },
      get: async () => null,
      exists: async () => false,
    };
    const audioSvc = new V28AudioCacheService(v28Db, failingStorage);

    try {
      await expect(
        audioSvc.ensureCachedAudio({
          entityType: 'booth',
          entityId: 'booth-fail-test',
          slotKey: 'welcome',
          transcript: 'Test storage failure',
        })
      ).rejects.toThrow();

      const readyRows = v28Db
        .getConnection()
        .prepare(`SELECT COUNT(*) as c FROM audio_assets WHERE status = 'ready'`)
        .get() as { c: number };
      expect(readyRows.c).toBe(0);
    } finally {
      v28Db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
