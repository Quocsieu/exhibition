import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { issueAdminToken } from '../middleware/adminAuth.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { GeminiTtsProvider } from '../services/v28/tts/providers/geminiTtsProvider.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';

function createTempWavBuffer(): Buffer {
  const buf = Buffer.alloc(44 + 4096, 1);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + 4096, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(24000, 24);
  buf.writeUInt32LE(48000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(4096, 40);
  return buf;
}

describe('V28 Phase 7E — Automatic Import-to-Audio Dual-Voice Pipeline (G2)', () => {
  let tmpDir: string;
  let dbPath: string;
  let audioDir: string;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-p7e-'));
    dbPath = path.join(tmpDir, 'expo.db');
    audioDir = path.join(tmpDir, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });
    process.env.GEMINI_API_KEY = 'test-fake-key-for-p7e';
    process.env.TTS_ENABLE_GEMINI = 'true';
    process.env.TTS_ENABLE_EDGE = 'false';
    process.env.TTS_ENABLE_LOCAL_FALLBACK = 'false';
    vi.spyOn(V28ProductImageService.prototype, 'ingestImageUrl').mockResolvedValue({
      ok: false,
      error: 'mocked-offline',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  async function startServer() {
    const db = new V28CatalogDatabase(dbPath);
    db.getConnection().prepare('DELETE FROM products').run();
    const ttsService = new MultiProviderTtsService();
    const audioCache = new V28AudioCacheService(db, new LocalAudioStorageAdapter(audioDir), ttsService);
    const exhService = new V28ExhibitionService(db);
    const app = express();
    app.use('/api/v28', createV28ApiRoutes(db, exhService, undefined, audioCache));
    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = (server.address() as { port: number }).port;
    const token = issueAdminToken('admin');
    return { db, audioCache, server, baseUrl: `http://127.0.0.1:${port}/api/v28`, token };
  }

  it('1–3. Estimates Dual-Voice audio, commits products atomically, and auto-generates North + South without a second Generate Audio click', async () => {
    const { db, server, baseUrl, token } = await startServer();
    try {
      const company = db.createCompany({ name: 'HTX Auto Audio', status: 'active' });
      const productsPayload = [
        {
          name: 'Cà phê Arabica Cầu Đất',
          sku: 'CF-01',
          price: 250000,
          description: 'Hạt cà phê rang mộc vùng cao.',
          sourceUrl: 'https://mock-site.local/cf-01',
        },
        {
          name: 'Trà Ô Long Bảo Lộc',
          sku: 'TR-02',
          price: null,
          priceStatus: 'contact',
          description: 'Trà xanh hương tự nhiên.',
          sourceUrl: 'https://mock-site.local/tr-02',
        },
      ];

      // 1. Estimate before import
      const estRes = await fetch(`${baseUrl}/imports/website/audio-estimate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ companyId: company.id, products: productsPayload }),
      });
      expect(estRes.status).toBe(200);
      const est = (await estRes.json()) as {
        totalProducts: number;
        totalAudioIdentities: number;
        totalAudioNeeded: number;
      };
      expect(est.totalProducts).toBe(2);
      expect(est.totalAudioIdentities).toBe(4);
      expect(est.totalAudioNeeded).toBe(4);

      // 2. Confirm import ONCE -> auto-generates both North & South via mock provider
      let synthCalls = 0;
      vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockImplementation(async () => {
        synthCalls++;
        return {
          provider: 'gemini',
          modelId: 'gemini-3.8-flash-tts',
          voiceId: 'Aoede',
          buffer: createTempWavBuffer(),
          mimeType: 'audio/wav',
          audioFormat: 'wav',
          durationSec: 0.25,
          language: 'vi-VN',
          synthMs: 5,
          estimatedChars: 50,
        };
      });

      const batchRes = await fetch(`${baseUrl}/products/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          companyId: company.id,
          duplicateStrategy: 'skip',
          autoPrepareAudio: true,
          audioBudgetConfirmed: true,
          audioRequestPacingMs: 0,
          products: productsPayload,
        }),
      });
      expect(batchRes.status).toBe(201);
      const batchData = (await batchRes.json()) as {
        createdCount: number;
        productIds: string[];
        audioPipeline: { narrationPrepared: number; job: { jobId: string; logicalVoiceId: string; totalItems: number } };
      };
      expect(batchData.createdCount).toBe(2);
      expect(batchData.audioPipeline.narrationPrepared).toBe(2);
      expect(batchData.audioPipeline.job.logicalVoiceId).toBe('dual');
      expect(batchData.audioPipeline.job.totalItems).toBe(4);

      // Poll until job completes
      const jobId = batchData.audioPipeline.job.jobId;
      let jobStatus = '';
      for (let i = 0; i < 40; i++) {
        const jr = await fetch(`${baseUrl}/admin/audio/batch/${jobId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const jd = (await jr.json()) as { job: { status: string; succeededItems: number } };
        jobStatus = jd.job.status;
        if (jobStatus === 'completed') break;
        await new Promise((r) => setTimeout(r, 30));
      }
      expect(jobStatus).toBe('completed');
      expect(synthCalls).toBe(4); // 2 products x 2 voices (North + South)!

      // 3. Re-import same products -> 0 new TTS calls (READY assets reused!)
      synthCalls = 0;
      const reimportRes = await fetch(`${baseUrl}/products/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          companyId: company.id,
          duplicateStrategy: 'skip',
          autoPrepareAudio: true,
          audioBudgetConfirmed: true,
          audioRequestPacingMs: 0,
          products: productsPayload,
        }),
      });
      expect(reimportRes.status).toBe(201);
      const reimportData = (await reimportRes.json()) as {
        skippedCount: number;
        audioPipeline: { job: { status: string; totalItems: number } };
      };
      expect(reimportData.skippedCount).toBe(2);
      expect(reimportData.audioPipeline.job.totalItems).toBe(0);
      expect(reimportData.audioPipeline.job.status).toBe('completed');
      expect(synthCalls).toBe(0);
    } finally {
      server.close();
      db.close();
    }
  });

  it('4–5. Defers audio job as paused when budget unconfirmed (0 TTS calls) and preserves products on cancel', async () => {
    const { db, server, baseUrl, token } = await startServer();
    try {
      const company = db.createCompany({ name: 'HTX Deferred Audio', status: 'active' });
      const synthSpy = vi.spyOn(GeminiTtsProvider.prototype, 'synthesize');

      const res = await fetch(`${baseUrl}/products/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          companyId: company.id,
          autoPrepareAudio: true,
          audioBudgetConfirmed: false,
          products: [
            { name: 'Mật ong rừng', sku: 'MO-01', price: 180000, sourceUrl: 'https://mock-site.local/mo-01' },
          ],
        }),
      });
      expect(res.status).toBe(201);
      const data = (await res.json()) as {
        createdCount: number;
        audioPipeline: { job: { jobId: string; status: string; totalItems: number; pauseReason: string } };
      };
      expect(data.createdCount).toBe(1);
      expect(data.audioPipeline.job.status).toBe('paused');
      expect(data.audioPipeline.job.totalItems).toBe(2);
      expect(synthSpy).toHaveBeenCalledTimes(0);

      // Cancel audio job -> products remain intact in DB!
      const cancelRes = await fetch(`${baseUrl}/admin/audio/batch/${data.audioPipeline.job.jobId}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(cancelRes.status).toBe(200);
      expect(db.listProducts({ companyId: company.id, status: 'active' }).total).toBe(1);
    } finally {
      server.close();
      db.close();
    }
  });
});

