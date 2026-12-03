import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import {
  PostgresAssetJobOutboxAdapter,
  V28ProductAssetLifecycleService,
  restoreOutboxFromPostgres,
  syncOutboxToPostgres,
} from '../services/v28ProductAssetLifecycleService.js';
import { optimizeImageBufferToWebP, V28ProductImageService } from '../services/v28ProductImageService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import { V28ImageAssetWorker } from '../services/v28ImageAssetWorker.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28DualVoiceAudioWorker } from '../services/v28DualVoiceAudioWorker.js';
import { V28AssetLifecycleCoordinator } from '../services/v28AssetLifecycleCoordinator.js';

const PG_TEST_URL =
  process.env.A1_TEST_PG_URL || 'postgres://expo_test:expo_test_pw@127.0.0.1:55432/expo_v28_test';

describe('A1.1 — Real PostgreSQL 16 Network Durability (grand-expo-pg-test)', () => {
  let tmpDir: string;
  let pool: pg.Pool;
  let schemaName: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-a11-pg-'));
    schemaName = `a11_${crypto.randomUUID().slice(0, 8)}`;
    pool = new pg.Pool({ connectionString: PG_TEST_URL, max: 4 });
    await pool.query(`CREATE SCHEMA IF NOT EXISTS ${schemaName}`);
  });

  afterEach(async () => {
    try {
      await pool.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
      await pool.end();
    } catch {
      // ignore
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('verifies SQLite commit, real PG 16 outbox over TCP, crash before snapshot sync, disk loss restore, BYTEA checksums, lease recovery & accounting', async () => {
    const client = await pool.connect();
    let db: V28CatalogDatabase | null = null;
    try {
      await client.query(`SET search_path TO ${schemaName}, public`);
      await client.query(`
        CREATE TABLE IF NOT EXISTS expo_sqlite_snapshots_a11 (
          db_key TEXT PRIMARY KEY,
          payload_gz BYTEA NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS expo_v28_audio_blobs_a11 (
          storage_key TEXT PRIMARY KEY,
          data BYTEA NOT NULL,
          sha256 TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS expo_v28_image_blobs_a11 (
          filename TEXT PRIMARY KEY,
          data BYTEA NOT NULL,
          sha256 TEXT NOT NULL
        );
      `);

      const dbPath = path.join(tmpDir, 'expo.db');
      db = new V28CatalogDatabase(dbPath);
      const company = db.createCompany({ name: 'Real PG Co', slug: 'real-pg-co' });
      const lifecycle = new V28ProductAssetLifecycleService(db);

      // 1. Initial product + outbox commit + snapshot sync
      const p1 = db.runInTransaction(() => {
        const prod = db.createProduct({
          companyId: company.id,
          boothId: null,
          name: 'SP PG Server 1',
          sku: 'PG16-1',
          price: 100000,
          currency: 'VND',
          description: 'Mô tả PG16 1',
          images: ['https://cdn.example.com/pg16-1.png'],
          videoUrl: '',
          modelUrl: '',
          sourceUrl: '',
          contactUrl: '',
          inStock: true,
          status: 'active',
        });
        lifecycle.enqueueIntentsForProductChange({ product: prod });
        return prod;
      });

      const outboxAdapter = new PostgresAssetJobOutboxAdapter(client);
      await syncOutboxToPostgres(db, outboxAdapter, company.id);
      db.rawDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      await client.query(
        `INSERT INTO expo_sqlite_snapshots_a11 (db_key, payload_gz) VALUES ($1, $2)
         ON CONFLICT (db_key) DO UPDATE SET payload_gz = EXCLUDED.payload_gz`,
        ['v28', zlib.gzipSync(fs.readFileSync(dbPath))]
      );

      // 2. Store real WebP + audio BYTEA blobs & verify SHA-256 readback over TCP
      const pngBuf = await sharp({
        create: { width: 512, height: 512, channels: 4, background: { r: 10, g: 180, b: 90, alpha: 0.7 } },
      })
        .png()
        .toBuffer();
      const webpRes = await optimizeImageBufferToWebP(pngBuf);
      expect(webpRes.ok).toBe(true);
      const webpBuf = Buffer.from(webpRes.buffer!);
      const webpSha = crypto.createHash('sha256').update(webpBuf).digest('hex');
      const audBuf = Buffer.from('REAL_PG16_MP3_PAYLOAD_CHECK', 'utf-8');
      const audSha = crypto.createHash('sha256').update(audBuf).digest('hex');

      await client.query(
        `INSERT INTO expo_v28_image_blobs_a11 (filename, data, sha256) VALUES ($1, $2, $3)`,
        [`${webpSha.slice(0, 16)}.webp`, webpBuf, webpSha]
      );
      await client.query(
        `INSERT INTO expo_v28_audio_blobs_a11 (storage_key, data, sha256) VALUES ($1, $2, $3)`,
        ['pg16/p1-north.mp3', audBuf, audSha]
      );

      // 3. Simulate expired lease + accounting + p2 committed BEFORE snapshot sync (crash before snapshot sync)
      const p1ImgJob = lifecycle.listJobsForProduct(p1.id).find((j) => j.assetType === 'image')!;
      db.rawDb
        .prepare(
          `UPDATE product_asset_jobs SET status = 'processing', attempt_count = 1, lease_owner = 'crashed-pod', lease_expires_at = ? WHERE id = ?`
        )
        .run(new Date(Date.now() - 60_000).toISOString(), p1ImgJob.id);

      db.rawDb
        .prepare(
          `INSERT INTO ai_usage_logs (id, booth_id, company_id, session_id, mode, provider, model_id, prompt_tokens, output_tokens, duration_sec, estimated_cost_usd)
           VALUES ('aiu-pg16', '', ?, 's1', 'tts_auto_lifecycle', 'gemini-tts', 'gemini-3.8-flash-tts', 88, 0, 0, 0.00308)`
        )
        .run(company.id);

      const p2 = db.runInTransaction(() => {
        const prod = db.createProduct({
          companyId: company.id,
          boothId: null,
          name: 'SP PG Server 2',
          sku: 'PG16-2',
          price: 200000,
          currency: 'VND',
          description: 'Mô tả PG16 2',
          images: ['https://cdn.example.com/pg16-2.png'],
          videoUrl: '',
          modelUrl: '',
          sourceUrl: '',
          contactUrl: '',
          inStock: true,
          status: 'active',
        });
        lifecycle.enqueueIntentsForProductChange({ product: prod });
        return prod;
      });
      await syncOutboxToPostgres(db, outboxAdapter, company.id);

      // 4. Wipe local SQLite file completely (simulate ephemeral Render disk loss)
      db.close();
      fs.rmSync(dbPath, { force: true });

      // 5. Restore SQLite from stale snapshot + restore outbox from real PostgreSQL 16
      const snapRow = await client.query<{ payload_gz: Buffer }>(
        `SELECT payload_gz FROM expo_sqlite_snapshots_a11 WHERE db_key = 'v28'`
      );
      fs.writeFileSync(dbPath, zlib.gunzipSync(snapRow.rows[0].payload_gz));

      db = new V28CatalogDatabase(dbPath);
      const restoredCount = await restoreOutboxFromPostgres(db, outboxAdapter);
      expect(restoredCount).toBe(6);

      // 6. Lease recovery on restored DB -> expired processing job reclaimed to pending, no duplicate dispatch
      const imgWorker = new V28ImageAssetWorker(
        db,
        new V28ProductImageService(new LocalDiskProductImageStore(path.join(tmpDir, 'img')))
      );
      const audWorker = new V28DualVoiceAudioWorker(
        db,
        new V28AudioCacheService(
          db,
          new LocalAudioStorageAdapter(path.join(tmpDir, 'aud')),
          new MultiProviderTtsService()
        )
      );
      const coordinator = new V28AssetLifecycleCoordinator(db, imgWorker, audWorker);
      const rec = coordinator.reclaimExpiredLeases();
      expect(rec.reclaimedToPending).toBe(1);

      const restoredLifecycle = new V28ProductAssetLifecycleService(db);
      const p1Jobs = restoredLifecycle.listJobsForProduct(p1.id);
      const p2Jobs = restoredLifecycle.listJobsForProduct(p2.id);
      expect(p1Jobs).toHaveLength(3);
      expect(p2Jobs).toHaveLength(3);
      expect(new Set([...p1Jobs, ...p2Jobs].map((j) => j.id)).size).toBe(6);

      // Verify BYTEA checksums over TCP
      const imgCheck = await client.query<{ data: Buffer }>(`SELECT data FROM expo_v28_image_blobs_a11 LIMIT 1`);
      expect(crypto.createHash('sha256').update(imgCheck.rows[0].data).digest('hex')).toBe(webpSha);
      const audCheck = await client.query<{ data: Buffer }>(`SELECT data FROM expo_v28_audio_blobs_a11 LIMIT 1`);
      expect(crypto.createHash('sha256').update(audCheck.rows[0].data).digest('hex')).toBe(audSha);

      db.close();
      db = null;
    } finally {
      try {
        db?.close();
      } catch {
        // ignore
      }
      client.release();
    }
  });
});
