import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28ExcelImportService } from '../services/v28ExcelImportService.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import { issueAdminToken } from '../middleware/adminAuth.js';

describe('Phase 3 — Standee 3D & Booth Live Room (/live/:boothId)', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let server: ReturnType<express.Express['listen']>;
  let baseUrl: string;
  let adminAuthHeader: string;
  let boothId: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase3-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'v28.db'));
    const audioCache = new V28AudioCacheService(
      db,
      new LocalAudioStorageAdapter(path.join(tmpDir, 'audio')),
      new MultiProviderTtsService()
    );
    const exhSvc = new V28ExhibitionService(db);
    const excelSvc = new V28ExcelImportService(db);
    const imgSvc = new V28ProductImageService(new LocalDiskProductImageStore(path.join(tmpDir, 'images')));

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/v28', createV28ApiRoutes(db, excelSvc, exhSvc, undefined, audioCache, undefined, undefined, imgSvc));

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}/api/v28`;

    const token = issueAdminToken('admin', { role: 'admin' });
    adminAuthHeader = `Bearer ${token}`;

    const company = db.createCompany({ name: 'Nông Sản Vân Sơn' });
    const booths = db.listBooths();
    boothId = booths[0].id;
    db.assignBoothToCompany(boothId, company.id);
    db.createProduct({
      companyId: company.id,
      boothId,
      name: 'Quýt Ngọt Vân Sơn 10kg',
      sku: 'VS-10KG',
      price: 200000,
      currency: 'VND',
      description: 'Quýt sạch đặc sản Vân Sơn',
      status: 'active',
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('exposes liveConfig on /exhibitions/active after update and serves /live-room + sanitized /live-comments', async () => {
    const worldBefore = await fetch(`${baseUrl}/exhibitions/active`);
    expect(worldBefore.status).toBe(200);

    const putRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/live-config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: adminAuthHeader },
      body: JSON.stringify({
        livePlatform: 'facebook',
        liveStatus: 'live',
        liveUrl: 'https://www.facebook.com/watch/?v=123456789',
        liveTitle: 'Megalive Nông Sản Vân Sơn',
        backdropConfig: {
          shopName: 'Nông Sản Vân Sơn',
          promoTags: [{ label: '10kg', price: '200k' }],
        },
      }),
    });
    expect(putRes.status).toBe(200);
    const putData = (await putRes.json()) as { liveConfig: { liveStatus: string } };
    expect(putData.liveConfig.liveStatus).toBe('live');

    const worldAfter = await fetch(`${baseUrl}/exhibitions/active`);
    expect(worldAfter.status).toBe(200);
    const worldData = (await worldAfter.json()) as {
      world: { booths: Array<{ boothId: string; liveConfig?: { liveStatus: string; livePlatform: string } }> };
    };
    const placedBooth = worldData.world.booths.find((b) => b.boothId === boothId);
    expect(placedBooth?.liveConfig?.liveStatus).toBe('live');
    expect(placedBooth?.liveConfig?.livePlatform).toBe('facebook');

    const commentRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/live-comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorName: '<b>Khách A</b>',
        message: '<script>alert(1)</script>Quýt 10kg giá 200k còn không shop?',
      }),
    });
    expect(commentRes.status).toBe(201);
    const commentData = (await commentRes.json()) as {
      comment: { authorName: string; message: string };
    };
    expect(commentData.comment.authorName).toBe('Khách A');
    expect(commentData.comment.message).toBe('alert(1)Quýt 10kg giá 200k còn không shop?');

    const roomRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/live-room`);
    expect(roomRes.status).toBe(200);
    const roomData = (await roomRes.json()) as {
      booth: { id: string };
      company: { name: string };
      products: unknown[];
      comments: unknown[];
      liveConfig: { livePlatform: string };
    };
    expect(roomData.booth.id).toBe(boothId);
    expect(roomData.company.name).toBe('Nông Sản Vân Sơn');
    expect(roomData.products).toHaveLength(1);
    expect(roomData.comments).toHaveLength(1);
    expect(roomData.liveConfig.livePlatform).toBe('facebook');
  });
});
