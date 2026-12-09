import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_EXHIBITOR_MAX_PRODUCTS, V28CatalogDatabase } from '../database/v28Database.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28ExcelImportService } from '../services/v28ExcelImportService.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import { V28DomainOnboardingService } from '../services/v28DomainOnboardingService.js';
import { V28ProductAssetLifecycleService } from '../services/v28ProductAssetLifecycleService.js';
import { issueAdminToken } from '../middleware/adminAuth.js';

describe('Phase 5 — Domain Onboarding (Crawler + Fallback Extractor) & Pending Approval Queue', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let server: ReturnType<express.Express['listen']>;
  let baseUrl: string;
  let assetLifecycle: V28ProductAssetLifecycleService;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase5-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'v28.db'));
    const audioCache = new V28AudioCacheService(
      db,
      new LocalAudioStorageAdapter(path.join(tmpDir, 'audio')),
      new MultiProviderTtsService()
    );
    const exhSvc = new V28ExhibitionService(db);
    const excelSvc = new V28ExcelImportService(db);
    const imgSvc = new V28ProductImageService(new LocalDiskProductImageStore(path.join(tmpDir, 'images')));
    assetLifecycle = new V28ProductAssetLifecycleService(db);

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/v28', createV28ApiRoutes(db, excelSvc, exhSvc, undefined, audioCache, undefined, undefined, imgSvc));

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}/api/v28`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('scans domain into pending_approval queue without inserting live products, then creates products + enqueues WebP/audio on admin approve', async () => {
    const onboarding = new V28DomainOnboardingService(db, assetLifecycle);
    const booths = db.listBooths();
    const targetBooth = booths[0];
    const initialTotal = db.listProducts({ limit: 100 }).total;

    const sampleHtml = `
      <html>
        <head>
          <title>Nông Sản Sạch Mắt Bão</title>
          <meta name="description" content="Chuyên cung cấp đặc sản OCOP chất lượng cao.">
        </head>
        <body>
          <div>Xoài Cát Hòa Lộc 120.000đ Túi 2kg</div>
          <div>Mật Ong Rừng U Minh 350.000đ Chai 500ml</div>
        </body>
      </html>
    `;

    // 1. Scan domain -> creates pending_approval request (0 products created yet)
    const reqRecord = await onboarding.scanDomain(
      {
        domainUrl: 'nongsanmatbao.vn',
        targetCount: 50,
        boothId: targetBooth.id,
        submittedBy: 'exhibitor_demo',
      },
      {
        crawlerDeps: {
          fetchHtml: async () => ({
            html: sampleHtml,
            finalUrl: 'https://nongsanmatbao.vn/',
            status: 200,
            contentType: 'text/html',
            byteLength: Buffer.byteLength(sampleHtml),
          }),
        },
        fetchFallbackHtml: async () => sampleHtml,
      }
    );

    expect(reqRecord.status).toBe('pending_approval');
    expect(reqRecord.requestedProductsCount).toBe(DEFAULT_EXHIBITOR_MAX_PRODUCTS);
    expect(reqRecord.extractedProducts.length).toBe(2);
    expect(reqRecord.companyName).toContain('Nông Sản Sạch Mắt Bão');
    expect(db.listProducts({ limit: 100 }).total).toBe(initialTotal);

    // 2. Admin lists pending queue via HTTP
    const adminToken = issueAdminToken('admin', { role: 'admin' });
    const listRes = await fetch(`${baseUrl}/admin/onboarding?status=pending_approval`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as { requests: Array<{ id: string }> };
    expect(listData.requests.some((r) => r.id === reqRecord.id)).toBe(true);

    // 3. Exhibitor cannot approve
    const comp = db.createCompany({ name: 'Other' });
    const exhToken = issueAdminToken('exh', { role: 'exhibitor', companyId: comp.id, boothId: booths[1].id });
    const forbiddenRes = await fetch(`${baseUrl}/admin/onboarding/${reqRecord.id}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${exhToken}` },
    });
    expect(forbiddenRes.status).toBe(403);

    // 4. Admin approves -> creates company (quota 50), assigns booth, creates 2 products, enqueues image + dual-voice audio
    const approveRes = await fetch(`${baseUrl}/admin/onboarding/${reqRecord.id}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewNote: 'Duyệt gian hàng mới' }),
    });
    expect(approveRes.status).toBe(200);
    const approveData = (await approveRes.json()) as {
      createdCount: number;
      companyId: string;
      boothId: string;
    };
    expect(approveData.createdCount).toBe(2);
    expect(db.getCompanyMaxProducts(approveData.companyId)).toBe(50);

    const createdProducts = db.listProducts({ companyId: approveData.companyId, status: 'active' }).items;
    expect(createdProducts).toHaveLength(2);

    const jobsCount = Number(
      (
        db.rawDb
          .prepare('SELECT COUNT(*) as c FROM product_asset_jobs WHERE company_id = ?')
          .get(approveData.companyId) as { c: number }
      ).c
    );
    // 2 products * 2 dual-voice audio jobs = 4 jobs queued (images: [] skips image job)
    expect(jobsCount).toBe(4);

    // 5. Reject flow on a second request leaves 0 products created
    const req2 = await onboarding.scanDomain(
      { domainUrl: 'https://test-reject.vn', submittedBy: 'user2' },
      {
        crawlerDeps: {
          fetchHtml: async () => ({
            html: sampleHtml,
            finalUrl: 'https://test-reject.vn/',
            status: 200,
            contentType: 'text/html',
            byteLength: Buffer.byteLength(sampleHtml),
          }),
        },
        fetchFallbackHtml: async () => sampleHtml,
      }
    );
    const rejectRes = await fetch(`${baseUrl}/admin/onboarding/${req2.id}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewNote: 'Thiếu giấy phép' }),
    });
    expect(rejectRes.status).toBe(200);
    const rejectData = (await rejectRes.json()) as { request: { status: string } };
    expect(rejectData.request.status).toBe('rejected');
  });
});
