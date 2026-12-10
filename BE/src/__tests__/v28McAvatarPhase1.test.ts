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

function createFakeMp4Buffer(): Buffer {
  return Buffer.from([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70, // 'ftyp'
    0x69, 0x73, 0x6f, 0x6d, // 'isom'
    0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d,
    0x6d, 0x70, 0x34, 0x31,
  ]);
}

function createFakePngBuffer(): Buffer {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
}

describe('Phase 1 — Human AI Avatar MC Config, Portrait/IDLE/TALKING Upload & Rollback', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let server: ReturnType<express.Express['listen']>;
  let baseUrl: string;
  let adminToken: string;
  let boothId: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-mc-avatar-p1-'));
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
    app.use('/api/v28', createV28ApiRoutes(db, excelSvc, exhSvc, undefined, audioCache, undefined, undefined, imgSvc));

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}/api/v28`;

    adminToken = issueAdminToken('admin', { role: 'admin' });
    const company = db.createCompany({ name: 'Nông Sản Phase 1' });
    boothId = db.listBooths()[0].id;
    db.assignBoothToCompany(boothId, company.id);
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('defaults to 3d_npc, uploads portrait/idle/talking, switches to human_avatar, preserves across live-config updates, and supports instant rollback', async () => {
    // 1. Default mode is 3d_npc
    const initRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/mc-avatar`);
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as { mcAvatarConfig: { mode: string } };
    expect(initJson.mcAvatarConfig.mode).toBe('3d_npc');

    // 2. Reject unauthenticated PUT and invalid upload payload
    const unauthRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/mc-avatar`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'human_avatar' }),
    });
    expect(unauthRes.status).toBe(401);

    const badImgRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/mc-avatar/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slot: 'portrait',
        base64: Buffer.from('not-an-image').toString('base64'),
      }),
    });
    expect(badImgRes.status).toBe(400);

    // 3. Upload valid portrait, IDLE MP4, TALKING MP4
    const portraitRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/mc-avatar/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slot: 'portrait',
        base64: `data:image/png;base64,${createFakePngBuffer().toString('base64')}`,
      }),
    });
    expect(portraitRes.status).toBe(201);
    const portraitJson = (await portraitRes.json()) as { url: string };
    expect(portraitJson.url).toContain('/mc-avatar/portrait/');

    // Verify portrait image is served
    const portraitFilePath = portraitJson.url.replace('/api/v28', '');
    const getImgRes = await fetch(`${baseUrl}${portraitFilePath}`);
    expect(getImgRes.status).toBe(200);
    expect(getImgRes.headers.get('content-type')).toBe('image/png');

    const mp4B64 = createFakeMp4Buffer().toString('base64');
    const idleRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/mc-avatar/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot: 'idle', base64: mp4B64 }),
    });
    expect(idleRes.status).toBe(201);
    const idleJson = (await idleRes.json()) as { url: string };

    const talkingRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/mc-avatar/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot: 'talking', base64: mp4B64 }),
    });
    expect(talkingRes.status).toBe(201);
    const talkingJson = (await talkingRes.json()) as { url: string };

    // 4. Switch mode to human_avatar
    const switchRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/mc-avatar`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'human_avatar' }),
    });
    expect(switchRes.status).toBe(200);
    const switchJson = (await switchRes.json()) as {
      mcAvatarConfig: { mode: string; portraitUrl: string; idleVideoUrl: string; talkingVideoUrl: string };
    };
    expect(switchJson.mcAvatarConfig.mode).toBe('human_avatar');
    expect(switchJson.mcAvatarConfig.portraitUrl).toBe(portraitJson.url);
    expect(switchJson.mcAvatarConfig.idleVideoUrl).toBe(idleJson.url);
    expect(switchJson.mcAvatarConfig.talkingVideoUrl).toBe(talkingJson.url);

    // 5. Updating unrelated backdropConfig preserves mcAvatarConfig
    const liveCfgRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/live-config`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ liveTitle: 'Updated Title', liveStatus: 'live' }),
    });
    expect(liveCfgRes.status).toBe(200);
    const liveCfgJson = (await liveCfgRes.json()) as {
      liveConfig: { mcAvatarConfig: { mode: string; idleVideoUrl: string } };
    };
    expect(liveCfgJson.liveConfig.mcAvatarConfig.mode).toBe('human_avatar');
    expect(liveCfgJson.liveConfig.mcAvatarConfig.idleVideoUrl).toBe(idleJson.url);

    // 6. Instant rollback to 3d_npc preserves uploaded URLs
    const rollbackRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/mc-avatar`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: '3d_npc' }),
    });
    expect(rollbackRes.status).toBe(200);
    const rollbackJson = (await rollbackRes.json()) as {
      mcAvatarConfig: { mode: string; idleVideoUrl: string; talkingVideoUrl: string };
    };
    expect(rollbackJson.mcAvatarConfig.mode).toBe('3d_npc');
    expect(rollbackJson.mcAvatarConfig.idleVideoUrl).toBe(idleJson.url);
    expect(rollbackJson.mcAvatarConfig.talkingVideoUrl).toBe(talkingJson.url);
  });
});
