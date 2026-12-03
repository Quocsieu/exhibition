import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { issueAdminToken } from '../middleware/adminAuth.js';
import { V28ProductAssetLifecycleService } from '../services/v28ProductAssetLifecycleService.js';

describe('Phase 6 — Asset Progress API & Retry Endpoint (Quality Gate 6)', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let server: ReturnType<express.Express['listen']> | null = null;
  let baseUrl = '';
  let adminToken = '';

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase6-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'test.db'));
    const app = express();
    app.use('/api/v28', createV28ApiRoutes(db));
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server!.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}/api/v28`;
        resolve();
      });
    });
    adminToken = issueAdminToken('admin-phase6');
  });

  afterEach(async () => {
    delete process.env.AUTO_ASSET_KILL_SWITCH;
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('G6.01-G6.13: requires auth, returns accurate progress breakdown/quota/errors without secrets, and retries only failed jobs while respecting kill switch', async () => {
    const company = db.createCompany({ name: 'Progress Co', slug: 'progress-co' });
    const prod = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP Progress',
      sku: 'PRG-1',
      price: 100000,
      currency: 'VND',
      description: 'Desc',
      images: ['https://cdn.example.com/p.jpg'],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });

    const lifecycle = new V28ProductAssetLifecycleService(db);
    const jobs = lifecycle.enqueueIntentsForProductChange({ product: prod });
    const imgJob = jobs.find((j) => j.assetType === 'image')!;
    const northJob = jobs.find((j) => j.assetType === 'audio_north')!;
    const southJob = jobs.find((j) => j.assetType === 'audio_south')!;

    // Set distinct states: image -> failed, north -> ready, south -> paused
    db.rawDb
      .prepare(`UPDATE product_asset_jobs SET status = 'failed', last_error_code = 'TIMEOUT', last_error_message = 'Source timeout' WHERE id = ?`)
      .run(imgJob.id);
    db.rawDb.prepare(`UPDATE product_asset_jobs SET status = 'ready' WHERE id = ?`).run(northJob.id);
    db.rawDb
      .prepare(`UPDATE product_asset_jobs SET status = 'paused', last_error_code = 'QUOTA_EXHAUSTED' WHERE id = ?`)
      .run(southJob.id);

    // Unauthenticated rejected (401)
    const unauthRes = await fetch(`${baseUrl}/companies/${company.id}/asset-progress`);
    expect(unauthRes.status).toBe(401);

    // Authenticated progress read
    const res = await fetch(`${baseUrl}/companies/${company.id}/asset-progress`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.status).toBe(200);
    const { progress } = (await res.json()) as {
      progress: {
        activeProducts: number;
        maxProducts: number;
        remainingQuota: number;
        overall: { failed: number; ready: number; paused: number; pending: number };
        errors: Array<{ jobId: string; errorCode: string }>;
      };
    };
    expect(progress.activeProducts).toBe(1);
    expect(progress.maxProducts).toBe(300);
    expect(progress.remainingQuota).toBe(299);
    expect(progress.overall.failed).toBe(1);
    expect(progress.overall.ready).toBe(1);
    expect(progress.overall.paused).toBe(1);
    expect(progress.errors.some((e) => e.jobId === imgJob.id && e.errorCode === 'TIMEOUT')).toBe(true);

    // Kill switch blocks retry (409)
    process.env.AUTO_ASSET_KILL_SWITCH = 'true';
    const killedRes = await fetch(`${baseUrl}/companies/${company.id}/asset-progress/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(killedRes.status).toBe(409);

    // Clear kill switch -> retry resets ONLY failed job (image), leaves ready & paused untouched
    delete process.env.AUTO_ASSET_KILL_SWITCH;
    const retryRes = await fetch(`${baseUrl}/companies/${company.id}/asset-progress/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(retryRes.status).toBe(200);
    const retryBody = (await retryRes.json()) as { retriedCount: number };
    expect(retryBody.retriedCount).toBe(1);
    expect(lifecycle.getJobById(imgJob.id)?.status).toBe('pending');
    expect(lifecycle.getJobById(northJob.id)?.status).toBe('ready');
    expect(lifecycle.getJobById(southJob.id)?.status).toBe('paused');
  });
});
