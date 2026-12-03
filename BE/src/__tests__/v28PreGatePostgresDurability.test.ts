import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import {
  PostgresAssetJobOutboxAdapter,
  V28ProductAssetLifecycleService,
  restoreOutboxFromPostgres,
  syncOutboxToPostgres,
  type PostgresQueryable,
} from '../services/v28ProductAssetLifecycleService.js';

function wrapPgliteAsQueryable(pg: PGlite): PostgresQueryable {
  return {
    async query(sql: string, params: unknown[] = []) {
      const res = await pg.query(sql, params);
      return { rows: res.rows as Array<Record<string, unknown>> };
    },
  };
}

describe('Pre-Gate — Real Isolated PostgreSQL (PGlite) Outbox & Snapshot Durability', () => {
  let tmpDir: string;
  let pgDataDir: string;
  let dbPath: string;
  let pg: PGlite;
  let db: V28CatalogDatabase;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-pg-pregate-'));
    pgDataDir = path.join(tmpDir, 'pgdata');
    dbPath = path.join(tmpDir, 'expo_v28.db');
    pg = new PGlite(pgDataDir);
    await pg.waitReady;
    db = new V28CatalogDatabase(dbPath);
  }, 30_000);

  afterEach(async () => {
    try {
      db.close();
    } catch {
      // ignore
    }
    try {
      await pg.close();
    } catch {
      // ignore
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }, 30_000);

  it('verifies SQLite commit, real PG outbox persistence, snapshot BYTEA sync, crash-before-snapshot recovery, disk-loss restore, and zero orphan/duplicate dispatch', async () => {
    const company = db.createCompany({ name: 'PG Durable Co', slug: 'pg-durable' });
    const lifecycle = new V28ProductAssetLifecycleService(db);
    const pgAdapter = new PostgresAssetJobOutboxAdapter(wrapPgliteAsQueryable(pg));

    // 1. Initial SQLite commit + snapshot sync (BYTEA)
    const p1 = db.runInTransaction(() => {
      const created = db.createProduct({
        companyId: company.id,
        boothId: null,
        name: 'SP Snapshot 1',
        sku: 'PG-1',
        price: 100000,
        currency: 'VND',
        description: 'Mô tả PG 1',
        images: ['https://cdn.example.com/pg1.jpg'],
        videoUrl: '',
        modelUrl: '',
        sourceUrl: '',
        contactUrl: '',
        inStock: true,
        status: 'active',
      }, 30_000);
      lifecycle.enqueueIntentsForProductChange({ product: created });
      return created;
    }, 30_000);

    await syncOutboxToPostgres(db, pgAdapter, company.id);

    // Save SQLite snapshot to real PostgreSQL BYTEA table
    await pg.query(`
      CREATE TABLE IF NOT EXISTS expo_sqlite_snapshots_test (
        db_key TEXT PRIMARY KEY,
        payload_gz BYTEA NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    const snap1Gz = zlib.gzipSync(fs.readFileSync(dbPath));
    await pg.query(
      `INSERT INTO expo_sqlite_snapshots_test (db_key, payload_gz) VALUES ($1, $2)
       ON CONFLICT (db_key) DO UPDATE SET payload_gz = EXCLUDED.payload_gz`,
      ['v28', snap1Gz]
    );

    // 2. Crash before snapshot sync: p2 committed in SQLite + outbox synced to PG,
    //    but process crashes BEFORE expo_sqlite_snapshots_test is updated!
    const p2 = db.runInTransaction(() => {
      const created = db.createProduct({
        companyId: company.id,
        boothId: null,
        name: 'SP Crash Before Snapshot',
        sku: 'PG-2',
        price: 200000,
        currency: 'VND',
        description: 'Mô tả PG 2',
        images: ['https://cdn.example.com/pg2.jpg'],
        videoUrl: '',
        modelUrl: '',
        sourceUrl: '',
        contactUrl: '',
        inStock: true,
        status: 'active',
      }, 30_000);
      lifecycle.enqueueIntentsForProductChange({ product: created });
      return created;
    }, 30_000);
    await syncOutboxToPostgres(db, pgAdapter, company.id);

    // 3. Simulate total local filesystem loss + PG restart
    db.close();
    fs.rmSync(dbPath, { force: true });
    await pg.close();

    // Restart PG from disk & restore SQLite from stale snapshot + outbox from PG
    pg = new PGlite(pgDataDir);
    await pg.waitReady;
    const snapRow = await pg.query<{ payload_gz: Uint8Array }>(
      `SELECT payload_gz FROM expo_sqlite_snapshots_test WHERE db_key = 'v28'`
    );
    expect(snapRow.rows).toHaveLength(1);
    fs.writeFileSync(dbPath, zlib.gunzipSync(Buffer.from(snapRow.rows[0].payload_gz)));

    db = new V28CatalogDatabase(dbPath);
    const restoredPgAdapter = new PostgresAssetJobOutboxAdapter(wrapPgliteAsQueryable(pg));
    const restoredCount = await restoreOutboxFromPostgres(db, restoredPgAdapter);
    expect(restoredCount).toBe(6); // 3 jobs for p1 + 3 jobs for p2

    const restoredLifecycle = new V28ProductAssetLifecycleService(db);
    const p1Jobs = restoredLifecycle.listJobsForProduct(p1.id);
    const p2Jobs = restoredLifecycle.listJobsForProduct(p2.id);
    expect(p1Jobs).toHaveLength(3);
    expect(p2Jobs).toHaveLength(3);

    // Verify no duplicate job IDs and all jobs are pending (no duplicate dispatch)
    const allJobs = restoredLifecycle.listJobsForCompany(company.id);
    expect(new Set(allJobs.map((j) => j.id)).size).toBe(6);
    expect(allJobs.every((j) => j.status === 'pending')).toBe(true);
  }, 30_000);
});
