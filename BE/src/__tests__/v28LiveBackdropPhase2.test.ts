import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import sharp from 'sharp';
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

describe('Phase 2 — Live Backdrop Studio (Auto-Generate, Customize, Render 16:9/9:16, Download & Isolation)', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let app: express.Express;
  let server: ReturnType<express.Express['listen']>;
  let baseUrl: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-backdrop-p2-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'v28.db'));
    const audioCache = new V28AudioCacheService(
      db,
      new LocalAudioStorageAdapter(path.join(tmpDir, 'audio')),
      new MultiProviderTtsService()
    );
    const exhSvc = new V28ExhibitionService(db);
    const excelSvc = new V28ExcelImportService(db);
    const imgSvc = new V28ProductImageService(new LocalDiskProductImageStore(path.join(tmpDir, 'images')));

    app = express();
    app.use(express.json({ limit: '5mb' }));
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

  it('G2.01-G2.08: generates default backdrop, customizes config, renders 16:9 & 9:16 PNG/WebP, and enforces tenant isolation', async () => {
    const adminToken = issueAdminToken('admin', { role: 'admin' });
    const booths = db.listBooths();
    const boothA = booths[0];
    const boothB = booths[1];

    const compA = db.createCompany({ name: 'Nông Sản Vân Sơn' });
    db.setCompanyMaxProducts(compA.id, 50);
    const accA = db.createCompanyAccount({
      username: 'backdrop_a',
      password: 'password123',
      companyId: compA.id,
      boothId: boothA.id,
    });
    const compB = db.createCompany({ name: 'Shop B' });
    db.createCompanyAccount({
      username: 'backdrop_b',
      password: 'password123',
      companyId: compB.id,
      boothId: boothB.id,
    });

    const tokenA = issueAdminToken(accA.username, {
      role: 'exhibitor',
      companyId: compA.id,
      boothId: boothA.id,
    });
    const tokenB = issueAdminToken('backdrop_b', {
      role: 'exhibitor',
      companyId: compB.id,
      boothId: boothB.id,
    });

    // G2.02: Auto-default live config exists for boothA
    const defRes = await fetch(`${baseUrl}/api/v28/booths/${boothA.id}/live-config`);
    expect(defRes.status).toBe(200);
    const defJson = await defRes.json();
    expect(defJson.liveConfig.backdropConfig.shopName).toBe('Nông Sản Vân Sơn');

    // G2.04: Tenant isolation (tokenB cannot edit boothA)
    const crossPut = await fetch(`${baseUrl}/api/v28/booths/${boothA.id}/live-config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ liveStatus: 'live' }),
    });
    expect(crossPut.status).toBe(403);

    // Customize & save
    const putRes = await fetch(`${baseUrl}/api/v28/booths/${boothA.id}/live-config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        livePlatform: 'facebook',
        liveStatus: 'live',
        liveTitle: 'Mega Live Quýt Sạch',
        liveUrl: 'https://www.facebook.com/watch/?v=123456',
        backdropConfig: {
          templateStyle: 'agri_green',
          campaignTitle: 'MEGA LIVE NÔNG SẢN',
          hotline: '0909123456',
          promoTags: [
            { label: 'Quýt Vân Sơn', price: '200k/10kg' },
            { label: 'Củ cải trắng', price: '380k/20kg' },
          ],
        },
      }),
    });
    expect(putRes.status).toBe(200);

    // G2.03: Render 16:9 WebP and serve over HTTP
    const renderRes = await fetch(`${baseUrl}/api/v28/booths/${boothA.id}/backdrop/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({}),
    });
    expect(renderRes.status).toBe(200);
    const renderJson = await renderRes.json();
    expect(renderJson.rendered.imageUrl).toMatch(/^\/api\/v28\/product-images\/.+\.webp$/);

    const imgHttp = await fetch(`${baseUrl}${renderJson.rendered.imageUrl}`);
    expect(imgHttp.status).toBe(200);
    const webpBuf = Buffer.from(await imgHttp.arrayBuffer());
    const meta169 = await sharp(webpBuf).metadata();
    expect(meta169.format).toBe('webp');
    expect(meta169.width).toBe(1280);
    expect(meta169.height).toBe(720);

    // G2.05: Download 9:16 PNG for TikTok Live Studio
    const dlRes = await fetch(`${baseUrl}/api/v28/booths/${boothA.id}/backdrop/download?ratio=9:16&format=png`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-type')).toBe('image/png');
    const pngBuf = Buffer.from(await dlRes.arrayBuffer());
    const meta916 = await sharp(pngBuf).metadata();
    expect(meta916.format).toBe('png');
    expect(meta916.width).toBe(720);
    expect(meta916.height).toBe(1280);

    // Admin token also works cleanly
    const adminGet = await fetch(`${baseUrl}/api/v28/booths/${boothA.id}/live-config`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminGet.status).toBe(200);
    expect(db.rawDb.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
  });
});
