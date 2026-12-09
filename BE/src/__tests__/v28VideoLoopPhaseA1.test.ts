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
import { V28LiveVideoService } from '../services/v28LiveVideoService.js';
import { issueAdminToken } from '../middleware/adminAuth.js';

function createFakeMp4Buffer(): Buffer {
  // Minimal ISO BMFF header with 'ftyp' box at bytes 4..7
  return Buffer.from([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70, // 'ftyp'
    0x69, 0x73, 0x6f, 0x6d, // 'isom'
    0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d,
    0x6d, 0x70, 0x34, 0x31,
  ]);
}

describe('Phase A1 — Video Loop Manager, MP4 Upload, Range Stream & AI Video Generator', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let server: ReturnType<express.Express['listen']>;
  let baseUrl: string;
  let adminToken: string;
  let boothId: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase-a1-'));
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
    const company = db.createCompany({ name: 'Nông Sản Vân Sơn' });
    boothId = db.listBooths()[0].id;
    db.assignBoothToCompany(boothId, company.id);
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('uploads MP4, streams with 206 Range, updates URL playlist, rejects invalid payload, and mocks AI video generation', async () => {
    const fakeMp4 = createFakeMp4Buffer();

    // 1. Reject invalid video bytes
    const badRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/live-videos/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Bad file',
        base64: Buffer.from('<html>not a video</html>').toString('base64'),
      }),
    });
    expect(badRes.status).toBe(400);

    // 2. Upload valid MP4
    const upRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/live-videos/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Intro Quýt Ngọt',
        base64: `data:video/mp4;base64,${fakeMp4.toString('base64')}`,
        aspectRatio: '9:16',
      }),
    });
    expect(upRes.status).toBe(201);
    const upData = (await upRes.json()) as {
      video: { id: string; url: string; sourceType: string; aspectRatio: string };
      videos: unknown[];
    };
    expect(upData.video.sourceType).toBe('upload');
    expect(upData.video.aspectRatio).toBe('9:16');
    expect(upData.videos).toHaveLength(1);

    // 3. Stream with HTTP 206 Range header
    const fileUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}${upData.video.url}`;
    const rangeRes = await fetch(fileUrl, { headers: { Range: 'bytes=0-7' } });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-type')).toBe('video/mp4');
    const chunk = Buffer.from(await rangeRes.arrayBuffer());
    expect(chunk.length).toBe(8);

    // 4. Add URL clip + verify persisted playlist
    const putRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/live-videos`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videos: [
          upData.video,
          {
            id: 'vid-url-1',
            title: 'Clip Ngoài',
            url: 'https://cdn.example.com/demo.mp4',
            sourceType: 'url',
            aspectRatio: '16:9',
          },
        ],
      }),
    });
    expect(putRes.status).toBe(200);
    const listRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/live-videos`);
    const listData = (await listRes.json()) as { videos: Array<{ id: string }> };
    expect(listData.videos).toHaveLength(2);

    // 5. AI Video Generator (mocked fetchImpl, 0 real Gemini calls)
    const videoSvc = new V28LiveVideoService(path.join(tmpDir, 'live-videos-unit'));
    const aiVid = await videoSvc.generateProductIntroVideo(
      {
        boothId,
        shopName: 'Nông Sản Vân Sơn',
        productName: 'Quýt Ngọt 10kg',
        priceText: '200k',
        aspectRatio: '16:9',
      },
      {
        apiKey: 'fake-key-for-test',
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({ output_video: { data: fakeMp4.toString('base64') } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )) as typeof fetch,
      }
    );
    expect(aiVid.sourceType).toBe('ai_generated');
    expect(aiVid.title).toContain('Quýt Ngọt 10kg');
  });
});
