import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import {
  PostgresAssetJobOutboxAdapter,
  V28ProductAssetLifecycleService,
  isAutoAssetWorkerEnabled,
  restoreOutboxFromPostgres,
  syncOutboxToPostgres,
  type PostgresQueryable,
} from '../services/v28ProductAssetLifecycleService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import { optimizeImageBufferToWebP } from '../services/v28ProductImageService.js';

function wrapPglite(pg: PGlite): PostgresQueryable {
  return {
    async query(sql: string, params: unknown[] = []) {
      const res = await pg.query(sql, params);
      return { rows: res.rows as Array<Record<string, unknown>> };
    },
  };
}

describe('Phase 8 — Storage, PostgreSQL BYTEA Durability, Redeploy & Baseline Migration', () => {
  let tmpDir: string;
  let pgDir: string;
  let pg: PGlite;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase8-'));
    pgDir = path.join(tmpDir, 'pgdata');
    pg = new PGlite(pgDir);
    await pg.waitReady;
  }, 30_000);

  afterEach(async () => {
    try {
      await pg.close();
    } catch {
      // ignore
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('G8.03-G8.14: verifies sharp WebP, audio & image BYTEA checksums, ephemeral disk loss restore, accounting persistence, and storage-failure safety', async () => {
    expect(isAutoAssetWorkerEnabled()).toBe(false);
    const dbPath = path.join(tmpDir, 'expo.db');
    let db: V28CatalogDatabase | null = new V28CatalogDatabase(dbPath);
    try {
    const company = db.createCompany({ name: 'Durable P8 Co', slug: 'durable-p8' });
    const lifecycle = new V28ProductAssetLifecycleService(db);

    const p1 = db.runInTransaction(() => {
      const prod = db.createProduct({
        companyId: company.id,
        boothId: null,
        name: 'SP Durable P8',
        sku: 'DP8-1',
        price: 150000,
        currency: 'VND',
        description: 'Mô tả P8',
        images: ['https://cdn.example.com/p8.png'],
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

    // Optimize a PNG via sharp and store in PG BYTEA + verify readback checksum
    const pngBuf = await sharp({
      create: { width: 800, height: 600, channels: 4, background: { r: 10, g: 100, b: 200, alpha: 0.8 } },
    })
      .png()
      .toBuffer();
    const optRes = await optimizeImageBufferToWebP(pngBuf);
    expect(optRes.ok).toBe(true);
    const webpBuf = Buffer.from(optRes.buffer!);
    const imgSha = crypto.createHash('sha256').update(webpBuf).digest('hex');

    const audioBuf = Buffer.from('RIFF_MOCK_AUDIO_BYTES_FOR_CHECKSUM', 'utf-8');
    const audioSha = crypto.createHash('sha256').update(audioBuf).digest('hex');

    await pg.exec(`
      CREATE TABLE IF NOT EXISTS expo_v28_product_images_test (
        filename TEXT PRIMARY KEY,
        data BYTEA NOT NULL,
        sha256 TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS expo_v28_audio_blobs_test (
        storage_key TEXT PRIMARY KEY,
        data BYTEA NOT NULL,
        sha256 TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS expo_sqlite_snapshots_test (
        db_key TEXT PRIMARY KEY,
        payload_gz BYTEA NOT NULL
      );
    `);

    await pg.query(
      `INSERT INTO expo_v28_product_images_test (filename, data, sha256) VALUES ($1, $2, $3)`,
      ['p8.webp', webpBuf, imgSha]
    );
    await pg.query(
      `INSERT INTO expo_v28_audio_blobs_test (storage_key, data, sha256) VALUES ($1, $2, $3)`,
      ['p8-north.mp3', audioBuf, audioSha]
    );

    // Record ai_usage_logs accounting
    db.rawDb
      .prepare(
        `INSERT INTO ai_usage_logs (id, booth_id, company_id, session_id, mode, provider, model_id, prompt_tokens, output_tokens, duration_sec, estimated_cost_usd)
         VALUES ('aiu-p8', '', ?, 's1', 'tts_auto_lifecycle', 'gemini-tts', 'gemini-3.8-flash-tts', 120, 0, 0, 0.00308)`
      )
      .run(company.id);

    const pgAdapter = new PostgresAssetJobOutboxAdapter(wrapPglite(pg));
    await syncOutboxToPostgres(db, pgAdapter, company.id);
    db.rawDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    await pg.query(`INSERT INTO expo_sqlite_snapshots_test (db_key, payload_gz) VALUES ($1, $2)`, [
      'v28',
      zlib.gzipSync(fs.readFileSync(dbPath)),
    ]);

    // Wipe local filesystem & restart PG
    db.close();
    fs.rmSync(dbPath, { force: true });
    await pg.close();

    pg = new PGlite(pgDir);
    await pg.waitReady;

    // Restore SQLite + Outbox + verify BYTEA checksums
    const snapRes = await pg.query<{ payload_gz: Uint8Array }>(
      `SELECT payload_gz FROM expo_sqlite_snapshots_test WHERE db_key = 'v28'`
    );
    fs.writeFileSync(dbPath, zlib.gunzipSync(Buffer.from(snapRes.rows[0].payload_gz)));
    db = new V28CatalogDatabase(dbPath);
    const restoredCount = await restoreOutboxFromPostgres(db, new PostgresAssetJobOutboxAdapter(wrapPglite(pg)));
    expect(restoredCount).toBe(3);

    const imgRow = await pg.query<{ data: Uint8Array; sha256: string }>(
      `SELECT data, sha256 FROM expo_v28_product_images_test WHERE filename = 'p8.webp'`
    );
    expect(crypto.createHash('sha256').update(Buffer.from(imgRow.rows[0].data)).digest('hex')).toBe(imgSha);

    const audRow = await pg.query<{ data: Uint8Array; sha256: string }>(
      `SELECT data, sha256 FROM expo_v28_audio_blobs_test WHERE storage_key = 'p8-north.mp3'`
    );
    expect(crypto.createHash('sha256').update(Buffer.from(audRow.rows[0].data)).digest('hex')).toBe(audioSha);

    // Accounting & product preserved
    const usage = db.rawDb
      .prepare(`SELECT COUNT(*) as c FROM ai_usage_logs WHERE company_id = ?`)
      .get(company.id) as { c: number };
    expect(usage.c).toBe(1);
    expect(db.getProductById(p1.id)?.name).toBe('SP Durable P8');

    // Storage failure never marks READY (LocalDiskProductImageStore quota check)
    const tinyStore = new LocalDiskProductImageStore(path.join(tmpDir, 'tiny'), 10);
    await expect(
      tinyStore.put({
        filename: `${imgSha.slice(0, 16)}.webp`,
        mimeType: 'image/webp',
        data: webpBuf,
        bytes: webpBuf.byteLength,
        sha256: imgSha,
      })
    ).rejects.toThrow('STORAGE_QUOTA_EXCEEDED');

    db.close();
    db = null;
    } finally {
      try {
        db?.close();
      } catch {
        // ignore
      }
    }
  }, 30_000);

  it('G8.15-G8.16: additive migration on baseline DB copy preserves all data and supports clean rollback', () => {
    const baselineSrc = path.resolve('BE/data/expo_v28_dev.db');
    if (!fs.existsSync(baselineSrc)) return;
    const copyPath = path.join(tmpDir, 'baseline_copy.db');
    fs.copyFileSync(baselineSrc, copyPath);

    const migrated = new V28CatalogDatabase(copyPath);
    expect(migrated.rawDb.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
    expect(migrated.rawDb.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(migrated.countActiveProductsByCompany('company-b646a2b5')).toBe(144);

    // Rollback plan: drop additive outbox table without harming baseline tables
    migrated.rawDb.exec('DROP TABLE IF EXISTS product_asset_jobs;');
    expect(migrated.rawDb.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
    expect(migrated.countActiveProductsByCompany('company-b646a2b5')).toBe(144);
    migrated.close();
  });
});
