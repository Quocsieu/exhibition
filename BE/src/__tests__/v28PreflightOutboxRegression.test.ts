import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import {
  PostgresAssetJobOutboxAdapter,
  V28ProductAssetLifecycleService,
  restoreOutboxFromPostgres,
  syncOutboxToPostgres,
} from '../services/v28ProductAssetLifecycleService.js';

const PG_TEST_URL =
  process.env.A1_TEST_PG_URL || 'postgres://expo_test:expo_test_pw@127.0.0.1:55432/expo_v28_test';

describe('Preflight — restoreOutboxFromPostgres Conflict & Terminal Protection Regression', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let pool: pg.Pool;
  let schemaName: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-preflight-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'preflight.db'));
    schemaName = `pf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    pool = new pg.Pool({ connectionString: PG_TEST_URL, max: 2 });
    await pool.query(`CREATE SCHEMA IF NOT EXISTS ${schemaName}`);
  });

  afterEach(async () => {
    try {
      db.close();
    } catch {
      // ignore
    }
    try {
      await pool.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
      await pool.end();
    } catch {
      // ignore
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('PG newer state wins over stale SQLite snapshot, while older PG state never overwrites newer SQLite or resurrects terminal/cancelled/superseded jobs', async () => {
    const client = await pool.connect();
    try {
      await client.query(`SET search_path TO ${schemaName}, public`);
      const adapter = new PostgresAssetJobOutboxAdapter(client);
      await adapter.ensureTable();

      const company = db.createCompany({ name: 'Preflight Co', slug: 'preflight-co' });
      const prod = db.createProduct({
        companyId: company.id,
        boothId: null,
        name: 'SP Preflight',
        sku: 'PF-1',
        price: 100000,
        currency: 'VND',
        description: 'Mô tả preflight',
        images: ['https://cdn.example.com/pf.jpg'],
        videoUrl: '',
        modelUrl: '',
        sourceUrl: '',
        contactUrl: '',
        inStock: true,
        status: 'active',
      });

      const lifecycle = new V28ProductAssetLifecycleService(db);
      const jobs = lifecycle.enqueueIntentsForProductChange({ product: prod });
      expect(jobs).toHaveLength(3);
      const imgJob = jobs.find((j) => j.assetType === 'image')!;
      const northJob = jobs.find((j) => j.assetType === 'audio_north')!;
      const southJob = jobs.find((j) => j.assetType === 'audio_south')!;

      // Sync initial pending state to PG
      await syncOutboxToPostgres(db, adapter, company.id);

      // Case 1: PG has newer processing state for imgJob -> wins over stale SQLite pending
      const newerTs = '2099-01-01T00:00:00.000Z';
      await client.query(
        `UPDATE expo_v28_product_asset_jobs SET status = 'processing', attempt_count = 2, updated_at = $1 WHERE id = $2`,
        [newerTs, imgJob.id]
      );

      // Case 2: SQLite has terminal 'ready' on northJob and superseded 'cancelled' on southJob;
      // PG still has old 'pending' with older timestamp -> MUST NOT resurrect!
      db.rawDb
        .prepare(`UPDATE product_asset_jobs SET status = 'ready', updated_at = '2099-01-01 00:00:00' WHERE id = ?`)
        .run(northJob.id);
      db.rawDb
        .prepare(
          `UPDATE product_asset_jobs SET status = 'cancelled', last_error_code = 'STALE_CONTENT_HASH', updated_at = '2099-01-01 00:00:00' WHERE id = ?`
        )
        .run(southJob.id);

      // Even if PG row has future timestamp, terminal ready/cancelled in SQLite MUST NOT be overwritten
      await client.query(
        `UPDATE expo_v28_product_asset_jobs SET status = 'pending', updated_at = $1 WHERE id IN ($2, $3)`,
        [newerTs, northJob.id, southJob.id]
      );

      await restoreOutboxFromPostgres(db, adapter);

      expect(lifecycle.getJobById(imgJob.id)?.status).toBe('processing');
      expect(lifecycle.getJobById(imgJob.id)?.attemptCount).toBe(2);
      expect(lifecycle.getJobById(northJob.id)?.status).toBe('ready');
      expect(lifecycle.getJobById(southJob.id)?.status).toBe('cancelled');
      expect(lifecycle.getJobById(southJob.id)?.lastErrorCode).toBe('STALE_CONTENT_HASH');
    } finally {
      client.release();
    }
  });
});
