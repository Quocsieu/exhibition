import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_PRODUCTS_PER_COMPANY, V28CatalogDatabase } from '../database/v28Database.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { issueAdminToken } from '../middleware/adminAuth.js';
import {
  PostgresAssetJobOutboxAdapter,
  V28ProductAssetLifecycleService,
  isAutoAssetWorkerEnabled,
  restoreOutboxFromPostgres,
  syncOutboxToPostgres,
  type PostgresQueryable,
} from '../services/v28ProductAssetLifecycleService.js';

function createMockPgOutbox(): PostgresQueryable & { rows: Map<string, Record<string, unknown>> } {
  const rows = new Map<string, Record<string, unknown>>();
  return {
    rows,
    async query(sql: string, params: unknown[] = []) {
      if (/CREATE TABLE IF NOT EXISTS/i.test(sql)) {
        return { rows: [] };
      }
      if (/INSERT INTO expo_v28_product_asset_jobs/i.test(sql)) {
        const [
          id,
          company_id,
          product_id,
          asset_type,
          status,
          content_hash,
          source_url,
          target_key,
          priority,
          attempt_count,
          max_attempts,
          next_retry_at,
          lease_owner,
          lease_expires_at,
          last_error_code,
          last_error_message,
          created_at,
          updated_at,
          completed_at,
        ] = params;
        rows.set(String(id), {
          id,
          company_id,
          product_id,
          asset_type,
          status,
          content_hash,
          source_url,
          target_key,
          priority,
          attempt_count,
          max_attempts,
          next_retry_at,
          lease_owner,
          lease_expires_at,
          last_error_code,
          last_error_message,
          created_at,
          updated_at,
          completed_at,
        });
        return { rows: [] };
      }
      if (/SELECT \* FROM expo_v28_product_asset_jobs/i.test(sql)) {
        const list = Array.from(rows.values()).filter((r) =>
          ['pending', 'processing', 'paused'].includes(String(r.status))
        );
        return { rows: list };
      }
      return { rows: [] };
    },
  };
}

async function createExcelBase64(
  rows: Array<{ name: string; sku: string; price: number; description?: string; imageUrl?: string }>
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Products');
  ws.addRow(['name', 'sku', 'price', 'currency', 'description', 'image_url', 'source_url', 'in_stock']);
  for (const r of rows) {
    ws.addRow([
      r.name,
      r.sku,
      r.price,
      'VND',
      r.description || 'Mô tả sản phẩm chuẩn',
      r.imageUrl || 'https://cdn.example.com/item.jpg',
      `https://example.com/${r.sku.toLowerCase()}`,
      'true',
    ]);
  }
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf).toString('base64');
}

describe('Phase 1 — Automatic Lifecycle Foundation, Quota 300 & Outbox Durability', () => {
  let tmpDir: string;
  let dbPath: string;
  let db: V28CatalogDatabase;
  let server: ReturnType<express.Express['listen']> | null = null;
  let baseUrl = '';
  let adminToken = '';

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase1-'));
    dbPath = path.join(tmpDir, 'test.db');
    db = new V28CatalogDatabase(dbPath);
    const app = express();
    app.use('/api/v28', createV28ApiRoutes(db));
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server!.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}/api/v28`;
        resolve();
      });
    });
    adminToken = issueAdminToken('admin-test');
  });

  afterEach(async () => {
    delete process.env.AUTO_ASSET_WORKER_ENABLED;
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    try {
      db.close();
    } catch {
      // ignore if already closed by test
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function seedCompany(name = 'Công ty Test', slugSuffix = crypto.randomUUID().slice(0, 6)) {
    return db.createCompany({
      name,
      slug: `test-${slugSuffix}`,
      description: 'Desc',
      status: 'active',
    });
  }

  function seedActiveProducts(companyId: string, count: number, prefix = 'SP') {
    db.runInTransaction(() => {
      for (let i = 1; i <= count; i++) {
        db.createProduct({
          companyId,
          boothId: null,
          name: `${prefix} ${i}`,
          sku: `${prefix}-${i}`,
          price: 100000 + i,
          currency: 'VND',
          description: `Mô tả ${i}`,
          images: [`https://cdn.example.com/${prefix}-${i}.jpg`],
          videoUrl: '',
          modelUrl: '',
          sourceUrl: `https://example.com/${prefix}-${i}`,
          contactUrl: '',
          inStock: true,
          status: 'active',
        });
      }
    });
  }

  it('G1.01-G1.04: enforces MAX_PRODUCTS_PER_COMPANY=300 on POST, reactivation PATCH, and allows active updates at 300', async () => {
    expect(MAX_PRODUCTS_PER_COMPANY).toBe(300);
    const company = seedCompany();
    seedActiveProducts(company.id, 299, 'INIT');

    // 300th active product succeeds and queues 3 intents automatically without audioBudgetConfirmed
    const res300 = await fetch(`${baseUrl}/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        companyId: company.id,
        name: 'Sản phẩm thứ 300',
        sku: 'SKU-300',
        price: 250000,
        currency: 'VND',
        description: 'Mô tả sản phẩm 300',
        images: ['https://cdn.example.com/300.jpg'],
        status: 'active',
      }),
    });
    expect(res300.status).toBe(201);
    const body300 = (await res300.json()) as { product: { id: string }; assetJobsQueued: number };
    expect(body300.assetJobsQueued).toBe(3);

    const lifecycle = new V28ProductAssetLifecycleService(db);
    const jobs300 = lifecycle.listJobsForProduct(body300.product.id);
    expect(jobs300.map((j) => j.assetType).sort()).toEqual(['audio_north', 'audio_south', 'image']);

    // 301st active product blocked with 409
    const res301 = await fetch(`${baseUrl}/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        companyId: company.id,
        name: 'Sản phẩm thứ 301',
        sku: 'SKU-301',
        price: 300000,
        currency: 'VND',
        status: 'active',
      }),
    });
    expect(res301.status).toBe(409);
    expect(db.countActiveProductsByCompany(company.id)).toBe(300);

    // Inactive product can still be created, but reactivating it at 300 is blocked with 409
    const inactiveProd = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'Sản phẩm nháp',
      sku: 'SKU-INACTIVE',
      price: 10000,
      currency: 'VND',
      description: '',
      images: [],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'inactive',
    });
    const resReactivate = await fetch(`${baseUrl}/products/${inactiveProd.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'active' }),
    });
    expect(resReactivate.status).toBe(409);

    // Updating an already-active product at 300 succeeds
    const resUpdateActive = await fetch(`${baseUrl}/products/${body300.product.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ name: 'Sản phẩm 300 Đã Sửa' }),
    });
    expect(resUpdateActive.status).toBe(200);
    expect(db.countActiveProductsByCompany(company.id)).toBe(300);
  });

  it('G1.05: image-only PATCH queues only image job; slot-only PATCH queues 0 jobs', async () => {
    const company = seedCompany();
    const firstBooth = db.listBooths()[0];
    const booth = db.assignBoothCompany(firstBooth.id, company.id)!;
    const createdRes = await fetch(`${baseUrl}/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        companyId: company.id,
        name: 'Máy lọc không khí',
        sku: 'AIR-01',
        price: 1500000,
        currency: 'VND',
        description: 'Lọc bụi mịn PM2.5',
        images: ['https://cdn.example.com/air1.jpg'],
      }),
    });
    const { product } = (await createdRes.json()) as { product: { id: string } };
    const lifecycle = new V28ProductAssetLifecycleService(db);
    expect(lifecycle.listJobsForProduct(product.id)).toHaveLength(3);

    // Image-only PATCH -> only 1 new image job, 0 new audio jobs
    const imgPatch = await fetch(`${baseUrl}/products/${product.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        images: ['https://cdn.example.com/air2.jpg'],
      }),
    });
    expect(imgPatch.status).toBe(200);
    const imgBody = (await imgPatch.json()) as { assetJobsQueued: number };
    expect(imgBody.assetJobsQueued).toBe(1);

    // Slot-only (boothId) PATCH -> 0 new jobs
    const slotPatch = await fetch(`${baseUrl}/products/${product.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        boothId: booth.id,
      }),
    });
    expect(slotPatch.status).toBe(200);
    const slotBody = (await slotPatch.json()) as { assetJobsQueued: number };
    expect(slotBody.assetJobsQueued).toBe(0);
  });

  it('G1.06-G1.08: batch import enforces 300 cap (skippedCapacityCount), updates at 300, and replaceCompanyCatalog works up to 300', async () => {
    const company = seedCompany();
    seedActiveProducts(company.id, 295, 'BATCH');

    // 295 + 10 incoming -> 5 created, 5 skippedCapacity, auto-queued without audioBudgetConfirmed
    const batchItems = Array.from({ length: 10 }, (_, idx) => ({
      name: `New Item ${idx + 1}`,
      sku: `NEW-${idx + 1}`,
      price: 50000,
      images: [`https://cdn.example.com/new-${idx + 1}.jpg`],
      sourceUrl: `https://example.com/new-${idx + 1}`,
    }));
    const res1 = await fetch(`${baseUrl}/products/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        companyId: company.id,
        products: batchItems,
      }),
    });
    expect(res1.status).toBe(201);
    const b1 = (await res1.json()) as {
      createdCount: number;
      skippedCapacityCount: number;
      assetJobsQueued: number;
      quota: { activeCount: number; remaining: number };
    };
    expect(b1.createdCount).toBe(5);
    expect(b1.skippedCapacityCount).toBe(5);
    expect(b1.assetJobsQueued).toBe(15);
    expect(b1.quota.activeCount).toBe(300);
    expect(b1.quota.remaining).toBe(0);

    // At 300 active, duplicateStrategy: 'update' updates existing without exceeding 300
    const resUpdate = await fetch(`${baseUrl}/products/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        companyId: company.id,
        duplicateStrategy: 'update',
        products: [
          {
            name: 'Updated BATCH 1',
            sku: 'BATCH-1',
            price: 999999,
            images: ['https://cdn.example.com/batch-1-v2.jpg'],
          },
        ],
      }),
    });
    expect(resUpdate.status).toBe(201);
    const bUpd = (await resUpdate.json()) as { updatedCount: number; quota: { activeCount: number } };
    expect(bUpd.updatedCount).toBe(1);
    expect(bUpd.quota.activeCount).toBe(300);

    // replaceCompanyCatalog with 280 brand-new products deactivates old 300 first and creates 280 cleanly
    const replacementItems = Array.from({ length: 280 }, (_, idx) => ({
      name: `Replaced Item ${idx + 1}`,
      sku: `REP-${idx + 1}`,
      price: 70000,
      images: [`https://cdn.example.com/rep-${idx + 1}.jpg`],
      sourceUrl: `https://example.com/rep-${idx + 1}`,
    }));
    const resReplace = await fetch(`${baseUrl}/products/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        companyId: company.id,
        replaceCompanyCatalog: true,
        products: replacementItems,
      }),
    });
    expect(resReplace.status).toBe(201);
    const bRep = (await resReplace.json()) as { createdCount: number; quota: { activeCount: number } };
    expect(bRep.createdCount).toBe(280);
    expect(bRep.quota.activeCount).toBe(280);
  });

  it('G1.09-G1.11: Excel preview creates 0 intents; Excel commit enforces 300 quota and multi-company isolation', async () => {
    const companyA = seedCompany('Company A', 'comp-a');
    const companyB = seedCompany('Company B', 'comp-b');
    seedActiveProducts(companyA.id, 298, 'EXA');

    const fileBase64 = await createExcelBase64([
      { name: 'Excel 1', sku: 'EX-1', price: 10000 },
      { name: 'Excel 2', sku: 'EX-2', price: 20000 },
      { name: 'Excel 3', sku: 'EX-3', price: 30000 },
      { name: 'Excel 4', sku: 'EX-4', price: 40000 },
    ]);

    const prevRes = await fetch(`${baseUrl}/imports/excel/preview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        companyId: companyA.id,
        filename: 'test.xlsx',
        fileBase64,
      }),
    });
    expect(prevRes.status).toBe(200);
    const preview = (await prevRes.json()) as { previewToken: string };

    const lifecycle = new V28ProductAssetLifecycleService(db);
    expect(lifecycle.listJobsForCompany(companyA.id)).toHaveLength(0);

    const commitRes = await fetch(`${baseUrl}/imports/excel/commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        previewToken: preview.previewToken,
        duplicateStrategy: 'skip',
      }),
    });
    expect(commitRes.status).toBe(200);
    const { report } = (await commitRes.json()) as {
      report: { createdCount: number; skippedCapacityCount: number };
    };
    expect(report.createdCount).toBe(2);
    expect(report.skippedCapacityCount).toBe(2);
    expect(db.countActiveProductsByCompany(companyA.id)).toBe(300);
    expect(lifecycle.listJobsForCompany(companyA.id)).toHaveLength(6);

    // Company B is completely isolated from Company A's 300 limit
    const resB = await fetch(`${baseUrl}/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        companyId: companyB.id,
        name: 'Company B Product',
        sku: 'B-1',
        price: 10000,
      }),
    });
    expect(resB.status).toBe(201);
  });

  it('G1.12-G1.15: atomic rollback, SQLite restart persistence, Postgres outbox sync/restore, and safe default worker flag', async () => {
    expect(isAutoAssetWorkerEnabled()).toBe(false);
    const company = seedCompany();
    const lifecycle = new V28ProductAssetLifecycleService(db);

    // Atomic rollback: throwing inside runInTransaction leaves 0 products and 0 jobs
    expect(() =>
      db.runInTransaction(() => {
        const p = db.createProduct({
          companyId: company.id,
          boothId: null,
          name: 'Rollback Product',
          sku: 'RB-1',
          price: 1000,
          currency: 'VND',
          description: '',
          images: ['https://cdn.example.com/rb.jpg'],
          videoUrl: '',
          modelUrl: '',
          sourceUrl: '',
          contactUrl: '',
          inStock: true,
          status: 'active',
        });
        lifecycle.enqueueIntentsForProductChange({ product: p });
        throw new Error('SIMULATED_TX_FAILURE');
      })
    ).toThrow('SIMULATED_TX_FAILURE');
    expect(db.countActiveProductsByCompany(company.id)).toBe(0);
    expect(lifecycle.listJobsForCompany(company.id)).toHaveLength(0);

    // Commit valid product + intents, sync to PG outbox, close SQLite, reopen SQLite, and test PG restore
    const committed = db.runInTransaction(() => {
      const p = db.createProduct({
        companyId: company.id,
        boothId: null,
        name: 'Durable Product',
        sku: 'DUR-1',
        price: 55000,
        currency: 'VND',
        description: 'Bền vững',
        images: ['https://cdn.example.com/dur.jpg'],
        videoUrl: '',
        modelUrl: '',
        sourceUrl: '',
        contactUrl: '',
        inStock: true,
        status: 'active',
      });
      lifecycle.enqueueIntentsForProductChange({ product: p });
      return p;
    });

    const mockPg = createMockPgOutbox();
    const pgAdapter = new PostgresAssetJobOutboxAdapter(mockPg);
    const syncedCount = await syncOutboxToPostgres(db, pgAdapter, company.id);
    expect(syncedCount).toBe(3);

    // Close & reopen SQLite
    db.close();
    db = new V28CatalogDatabase(dbPath);
    const reopenedLifecycle = new V28ProductAssetLifecycleService(db);
    expect(reopenedLifecycle.listJobsForProduct(committed.id)).toHaveLength(3);

    // Simulate ephemeral disk loss on a fresh SQLite DB and restore outbox from Postgres
    const freshDbPath = path.join(tmpDir, 'fresh.db');
    const freshDb = new V28CatalogDatabase(freshDbPath);
    const restoredCount = await restoreOutboxFromPostgres(freshDb, pgAdapter);
    expect(restoredCount).toBe(3);
    const freshLifecycle = new V28ProductAssetLifecycleService(freshDb);
    expect(freshLifecycle.listJobsForProduct(committed.id)).toHaveLength(3);
    freshDb.close();
  });
});
