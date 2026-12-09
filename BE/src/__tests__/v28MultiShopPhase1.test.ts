import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_EXHIBITOR_MAX_PRODUCTS,
  MAX_PRODUCTS_PER_COMPANY,
  V28CatalogDatabase,
} from '../database/v28Database.js';
import { createApiRoutes } from '../routes/apiRoutes.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { ExpoController } from '../controllers/expoController.js';
import type { ExpoService } from '../services/expoService.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28DualVoiceAudioWorker } from '../services/v28DualVoiceAudioWorker.js';
import { V28ExcelImportService } from '../services/v28ExcelImportService.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import { issueAdminToken, resetAdminLoginRateLimitForTests } from '../middleware/adminAuth.js';

describe('Multi-Shop Phase 1 — Exhibitor Accounts, 50-Product Quota, Tenant Isolation, Fair Queue & Booth Submissions', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let app: express.Express;
  let server: ReturnType<express.Express['listen']>;
  let baseUrl: string;
  let audioStorage: LocalAudioStorageAdapter;
  let audioCache: V28AudioCacheService;

  beforeEach(async () => {
    resetAdminLoginRateLimitForTests();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-multishop-p1-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'v28.db'));
    const controller = new ExpoController({} as ExpoService);

    audioStorage = new LocalAudioStorageAdapter(path.join(tmpDir, 'audio'));
    const tts = new MultiProviderTtsService();
    audioCache = new V28AudioCacheService(db, audioStorage, tts);
    const exhSvc = new V28ExhibitionService(db);
    const excelSvc = new V28ExcelImportService(db);
    const imgSvc = new V28ProductImageService(new LocalDiskProductImageStore(path.join(tmpDir, 'images')));

    app = express();
    app.use(express.json({ limit: '5mb' }));
    app.locals.v28Db = db;
    app.use('/api', createApiRoutes(controller));
    app.use('/api/v28', createV28ApiRoutes(db, excelSvc, exhSvc, undefined, audioCache, undefined, undefined, imgSvc));

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('G1.01-G1.08: enforces exhibitor login, tenant isolation, 50-product quota, fair queue, and per-booth submission approval', async () => {
    const adminToken = issueAdminToken('admin', { role: 'admin' });
    const booths = db.listBooths();
    expect(booths.length).toBeGreaterThanOrEqual(2);
    const boothA = booths[0];
    const boothB = booths[1];

    // G1.02: Admin creates two exhibitor accounts with default 50-product quota
    const createARes = await fetch(`${baseUrl}/api/v28/admin/exhibitors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        companyName: 'Nông Sản Vân Sơn',
        category: 'Nông sản',
        boothId: boothA.id,
        username: 'shop_vanson',
        password: 'password123',
      }),
    });
    expect(createARes.status).toBe(201);
    const accA = (await createARes.json()).account;
    expect(accA.maxProducts).toBe(DEFAULT_EXHIBITOR_MAX_PRODUCTS);

    const createBRes = await fetch(`${baseUrl}/api/v28/admin/exhibitors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        companyName: 'Đặc Sản Vĩnh Long',
        category: 'OCOP',
        boothId: boothB.id,
        username: 'shop_vinhlong',
        password: 'password123',
      }),
    });
    expect(createBRes.status).toBe(201);
    const accB = (await createBRes.json()).account;

    // G1.03: Exhibitor logs in and /api/admin/me returns role=exhibitor + companyId + boothId
    const loginARes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'shop_vanson', password: 'password123' }),
    });
    expect(loginARes.status).toBe(200);
    const loginAJson = await loginARes.json();
    expect(loginAJson.role).toBe('exhibitor');
    expect(loginAJson.companyId).toBe(accA.companyId);
    expect(loginAJson.boothId).toBe(boothA.id);

    const meRes = await fetch(`${baseUrl}/api/admin/me`, {
      headers: { Authorization: `Bearer ${loginAJson.token}` },
    });
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();
    expect(meJson).toMatchObject({
      authenticated: true,
      role: 'exhibitor',
      companyId: accA.companyId,
      boothId: boothA.id,
    });

    // G1.04: Tenant isolation (shopA cannot access shopB or admin-only routes)
    const crossProgress = await fetch(
      `${baseUrl}/api/v28/companies/${accB.companyId}/asset-progress`,
      { headers: { Authorization: `Bearer ${loginAJson.token}` } }
    );
    expect(crossProgress.status).toBe(403);

    const crossAdminCreate = await fetch(`${baseUrl}/api/v28/admin/exhibitors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginAJson.token}` },
      body: JSON.stringify({ companyName: 'Hack', username: 'hack1', password: 'password123' }),
    });
    expect(crossAdminCreate.status).toBe(403);

    // G1.05-G1.06: Quota 50 products enforced on batch import + single POST, legacy company stays 300
    const batch52 = Array.from({ length: 52 }, (_, i) => ({
      name: `Quýt Vân Sơn ${i + 1}`,
      price: 50_000 + i * 1000,
      description: `Sản phẩm sạch số ${i + 1}`,
    }));
    const importARes = await fetch(`${baseUrl}/api/v28/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginAJson.token}` },
      body: JSON.stringify({ companyId: accA.companyId, products: batch52 }),
    });
    expect(importARes.status).toBe(201);
    const importAJson = await importARes.json();
    expect(importAJson.createdCount).toBe(50);
    expect(importAJson.skippedCapacityCount).toBe(2);
    expect(importAJson.quota).toEqual({ max: 50, activeCount: 50, remaining: 0 });
    expect(importAJson.assetJobsQueued).toBe(100); // 50 * (audio_north + audio_south), no budget confirm needed

    const post51Res = await fetch(`${baseUrl}/api/v28/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginAJson.token}` },
      body: JSON.stringify({ companyId: accA.companyId, name: 'Sản phẩm thứ 51', price: 10000 }),
    });
    expect(post51Res.status).toBe(409);

    // Legacy company without max_products keeps MAX_PRODUCTS_PER_COMPANY = 300
    const legacyComp = db.createCompany({ name: 'Legacy Owner Co' });
    expect(db.getCompanyMaxProducts(legacyComp.id)).toBe(MAX_PRODUCTS_PER_COMPANY);

    // G1.07: Fair Queue (Round-Robin) across shopA and shopB in DualVoiceAudioWorker
    const loginBRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'shop_vinhlong', password: 'password123' }),
    });
    const loginBJson = await loginBRes.json();
    await fetch(`${baseUrl}/api/v28/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginBJson.token}` },
      body: JSON.stringify({
        companyId: accB.companyId,
        products: [{ name: 'Bưởi Năm Roi', price: 75000 }],
      }),
    });

    const claimedCompanies: string[] = [];
    vi.spyOn(audioCache, 'generateAdminAudio').mockImplementation(async (input) => {
      const prod = db.getProductById(input.entityId);
      if (prod) claimedCompanies.push(prod.companyId);
      const storageKey = `${input.entityType}_${input.entityId}_${input.slotKey}_${input.logicalVoiceId}_mock.mp3`;
      await audioStorage.put(storageKey, Buffer.from('ID3mock'));
      return {
        asset: {
          audioId: `aud-${Math.random().toString(36).slice(2, 10)}`,
          entityType: input.entityType,
          entityId: input.entityId,
          slotKey: input.slotKey,
          contentHash: 'mock',
          language: 'vi-VN',
          voiceId: 'Aoede',
          modelId: 'gemini-3.8-flash-tts',
          storageKey,
          mimeType: 'audio/mpeg',
          durationSec: 2,
          transcript: input.transcript,
          status: 'ready',
          createdAt: new Date().toISOString(),
          sourceType: 'pre_generated',
          provider: 'gemini',
          speed: 1,
          style: '',
          configVersion: 'v1',
          needsUpdate: false,
          isActive: true,
          originalFilename: '',
          errorMessage: '',
          updatedAt: new Date().toISOString(),
          logicalVoiceId: input.logicalVoiceId || 'vi-south',
          styleHash: 'mock',
        },
        cached: false,
      };
    });

    const audioWorker = new V28DualVoiceAudioWorker(db, audioCache);
    const batchSummary = await audioWorker.processPendingBatch({ limit: 4, requestPacingMs: 0 });
    expect(batchSummary.claimed).toBe(4);
    // Round-robin alternates shopA and shopB instead of draining all 100 of shopA first!
    expect(claimedCompanies).toContain(accA.companyId);
    expect(claimedCompanies).toContain(accB.companyId);

    // G1.08: Booth-level submission & Admin approval updates ONLY boothA without touching boothB
    const firstProdId = importAJson.createdProductIds[0];
    const submitRes = await fetch(`${baseUrl}/api/v28/exhibitor/booth/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginAJson.token}` },
      body: JSON.stringify({
        boothName: 'Gian Hàng Vân Sơn Chính Thức',
        tagline: 'Đặc sản sạch Tây Bắc',
        slotProductIds: [firstProdId, null, null, null, null, null],
      }),
    });
    expect(submitRes.status).toBe(201);
    const subJson = await submitRes.json();

    const reviewRes = await fetch(`${baseUrl}/api/v28/admin/submissions/${subJson.submission.id}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ decision: 'approved', reviewerNote: 'Đạt chuẩn' }),
    });
    expect(reviewRes.status).toBe(200);
    const updatedBoothA = db.getBoothById(boothA.id);
    const untouchedBoothB = db.getBoothById(boothB.id);
    expect(updatedBoothA?.name).toBe('Gian Hàng Vân Sơn Chính Thức');
    expect(updatedBoothA?.companyId).toBe(accA.companyId);
    expect(untouchedBoothB?.companyId).toBe(accB.companyId);
    expect(untouchedBoothB?.name).toBe(boothB.name);

    // Integrity check
    expect(db.rawDb.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
    expect(db.rawDb.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
