import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { V28AudioCacheService, type AudioStorageAdapter } from '../services/v28/audioCacheService.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';

describe('V28 Phase 6.1 — Strict Voice Isolation Across All Audio Resolution Entry Points', () => {
  let tmpDir = '';
  let db: V28CatalogDatabase;
  let server: http.Server;
  let baseUrl = '';
  let targetBoothId = '';
  let targetProductId = '';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-p61-iso-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const audioDir = path.join(tmpDir, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });

    db = new V28CatalogDatabase(dbPath);
    const exService = new V28ExhibitionService(db);
    const world = exService.getActiveExhibitionWorld();
    const boothWithProd = world.booths.find((b) => b.slots.some((s) => Boolean(s.product)));
    if (!boothWithProd) throw new Error('No booth with product in active world');
    const prod = boothWithProd.slots.find((s) => Boolean(s.product))!.product!;
    targetBoothId = boothWithProd.boothId;
    targetProductId = prod.id;

    const testStorage: AudioStorageAdapter = {
      driverName: 'test-fs',
      async exists(key) { return fs.existsSync(path.join(audioDir, key)); },
      async get(key) {
        const p = path.join(audioDir, key);
        return fs.existsSync(p) ? fs.readFileSync(p) : null;
      },
      async put(key, buf) { fs.writeFileSync(path.join(audioDir, key), buf); },
      async delete(key) {
        const p = path.join(audioDir, key);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      },
      async getFileStreamInfo(key, mimeType) {
        const p = path.join(audioDir, key);
        return fs.existsSync(p) ? { kind: 'file', filePath: p, size: fs.statSync(p).size, mimeType } : null;
      },
    };
    const cacheService = new V28AudioCacheService(db, testStorage);

    const fakeWav = Buffer.alloc(2048, 1);
    fakeWav.write('RIFF', 0, 'ascii');
    fakeWav.writeUInt32LE(2040, 4);
    fakeWav.write('WAVEfmt ', 8, 'ascii');

    vi.spyOn(cacheService.ttsService, 'synthesizeWithFallback').mockImplementation(async (req) => ({
      result: {
        buffer: Buffer.from(fakeWav),
        mimeType: 'audio/wav',
        durationSec: 2.5,
        provider: 'gemini',
        modelId: req.modelId || 'gemini-3.8-flash-tts',
        voiceId: req.voiceId || 'Aoede',
        language: 'vi-VN',
      },
      fallbackUsed: false,
    }));

    // Seed ONLY vi-north for welcome, booth welcome/company_intro/closing, and product
    await cacheService.synthesizeRealtimeCached({
      text: 'Chào mừng đến với triển lãm.',
      entityType: 'welcome',
      entityId: 'welcome',
      slotKey: 'welcome',
      logicalVoiceId: 'vi-north',
      sourceType: 'pre_generated',
    });
    await cacheService.synthesizeRealtimeCached({
      text: 'Chào mừng đến gian hàng.',
      entityType: 'booth',
      entityId: targetBoothId,
      slotKey: 'welcome',
      logicalVoiceId: 'vi-north',
      sourceType: 'pre_generated',
    });
    await cacheService.synthesizeRealtimeCached({
      text: 'Giới thiệu công ty.',
      entityType: 'booth',
      entityId: targetBoothId,
      slotKey: 'company_intro',
      logicalVoiceId: 'vi-north',
      sourceType: 'pre_generated',
    });
    await cacheService.synthesizeRealtimeCached({
      text: 'Cảm ơn quý khách.',
      entityType: 'booth',
      entityId: targetBoothId,
      slotKey: 'closing',
      logicalVoiceId: 'vi-north',
      sourceType: 'pre_generated',
    });
    await cacheService.synthesizeRealtimeCached({
      text: `Sản phẩm ${prod.name}.`,
      entityType: 'product',
      entityId: targetProductId,
      slotKey: 'intro',
      logicalVoiceId: 'vi-north',
      sourceType: 'pre_generated',
    });

    const app = express();
    app.use(express.json());
    app.use('/api/v28', createV28ApiRoutes(db, undefined, exService, undefined, cacheService));

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}/api/v28`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try { db.close(); } catch { /* ignore */ }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns vi-north for explicit ?voice=vi-north and null/not-found for missing ?voice=vi-south across resolve-first & consultation', async () => {
    // 1. Welcome resolve
    const wNorth = await fetch(`${baseUrl}/audio/resolve?entityType=welcome&entityId=welcome&voice=vi-north`).then((r) => r.json());
    expect(wNorth.found).toBe(true);
    expect(wNorth.asset.logicalVoiceId).toBe('vi-north');

    const wSouth = await fetch(`${baseUrl}/audio/resolve?entityType=welcome&entityId=welcome&voice=vi-south`).then((r) => r.json());
    expect(wSouth.found).toBe(false);
    expect(wSouth.asset).toBeNull();

    // 2. Booth welcome / company_intro / closing resolve
    for (const slotKey of ['welcome', 'company_intro', 'closing']) {
      const bNorth = await fetch(`${baseUrl}/audio/resolve?entityType=booth&entityId=${encodeURIComponent(targetBoothId)}&slotKey=${slotKey}&voice=vi-north`).then((r) => r.json());
      expect(bNorth.found).toBe(true);
      expect(bNorth.asset.logicalVoiceId).toBe('vi-north');

      const bSouth = await fetch(`${baseUrl}/audio/resolve?entityType=booth&entityId=${encodeURIComponent(targetBoothId)}&slotKey=${slotKey}&voice=vi-south`).then((r) => r.json());
      expect(bSouth.found).toBe(false);
      expect(bSouth.asset).toBeNull();
    }

    // 3. Product consultation endpoint (regression for Phase 6 bug)
    const cNorth = await fetch(`${baseUrl}/booths/${encodeURIComponent(targetBoothId)}/products/${encodeURIComponent(targetProductId)}/consultation?voice=vi-north`).then((r) => r.json());
    expect(cNorth.audio).not.toBeNull();
    expect(cNorth.audio.logicalVoiceId).toBe('vi-north');

    const cSouth = await fetch(`${baseUrl}/booths/${encodeURIComponent(targetBoothId)}/products/${encodeURIComponent(targetProductId)}/consultation?voice=vi-south`).then((r) => r.json());
    expect(cSouth.audio).toBeNull();
    expect(cSouth.source).toBeNull();
    expect(cSouth.cacheHit).toBe(false);

    // 4. Booth audio pack endpoint
    const pSouth = await fetch(`${baseUrl}/booths/${encodeURIComponent(targetBoothId)}/audio?voice=vi-south`).then((r) => r.json());
    expect(pSouth.voiceReadiness.ready).toBe(false);
    expect(pSouth.clips.some((c: { logicalVoiceId?: string; status?: string }) => c.logicalVoiceId === 'vi-north' && c.status === 'ready')).toBe(false);

    // 5. Legacy mode (no voice parameter) continues to resolve existing audio
    const cLegacy = await fetch(`${baseUrl}/booths/${encodeURIComponent(targetBoothId)}/products/${encodeURIComponent(targetProductId)}/consultation`).then((r) => r.json());
    expect(cLegacy.audio).not.toBeNull();
  });
});
