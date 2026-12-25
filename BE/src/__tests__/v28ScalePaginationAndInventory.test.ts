import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { V28AudioBatchManager } from '../services/v28/audio/audioBatchManager.js';
import { V28VoiceApprovalService } from '../services/v28/audio/voiceApprovalService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { GeminiTtsProvider } from '../services/v28/tts/providers/geminiTtsProvider.js';
import { resolveRegionalVoicePreset } from '../services/v28/tts/regionalVoicePresets.js';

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

function seedProductsBulk(v28Db: V28CatalogDatabase, count: number): { companyId: string; productIds: string[] } {
  const db = v28Db.getConnection();
  db.prepare('DELETE FROM products').run();
  const company = v28Db.createCompany({
    name: `Scale Test Co ${count}`,
    slug: `scale-test-${count}`,
  });
  const productIds: string[] = [];
  const insertStmt = db.prepare(
    `INSERT INTO products (
      id, company_id, booth_id, name, price, currency, description, images_json,
      video_url, model_url, source_url, contact_url, sku, in_stock, status, created_at, updated_at
    ) VALUES (?, ?, NULL, ?, ?, 'VND', ?, '[]', '', '', ?, '', ?, 1, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
  );
  v28Db.runInTransaction(() => {
    for (let i = 1; i <= count; i++) {
      const id = `prod-scale-${count}-${i}`;
      insertStmt.run(
        id,
        company.id,
        `Sản phẩm Scale #${i}`,
        100_000 + i * 1000,
        `Mô tả sản phẩm quy mô lớn số ${i} chưa gán gian hàng.`,
        `https://mock-expo.local/sp/${i}`,
        `SKU-${String(i).padStart(4, '0')}`
      );
      productIds.push(id);
    }
  });
  return { companyId: company.id, productIds };
}

describe('V28 Offline Scale & Pagination Readiness (199 to 1,000 Products)', () => {
  let tmpDir: string;
  let audioDir: string;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-scale-'));
    audioDir = path.join(tmpDir, 'v28_audio');
    fs.mkdirSync(audioDir, { recursive: true });
    process.env.GEMINI_API_KEY = 'test-fake-key-for-scale';
    process.env.TTS_ENABLE_GEMINI = 'true';
    process.env.TTS_ENABLE_EDGE = 'false';
    process.env.TTS_ENABLE_LOCAL_FALLBACK = 'false';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup timing
    }
  });

  it.each([199, 200, 201, 250, 251, 300, 301, 500, 1000])(
    'inventories 100% of %i unassigned products across both vi-north and vi-south (%i x 2 identities) with zero missing or duplicate items',
    (n) => {
      const dbPath = path.join(tmpDir, `scale-${n}.db`);
      const v28Db = new V28CatalogDatabase(dbPath);
      const { companyId, productIds } = seedProductsBulk(v28Db, n);

      const ttsService = new MultiProviderTtsService();
      const audioCache = new V28AudioCacheService(v28Db, new LocalAudioStorageAdapter(audioDir), ttsService);
      const approvalSvc = new V28VoiceApprovalService(v28Db, audioCache);
      const batchMgr = new V28AudioBatchManager(v28Db, audioCache, approvalSvc);

      // 1. Verify UI pagination boundaries on listAdminAudioItems (limit 200/page)
      const collectedIds = new Set<string>();
      let page = 1;
      let totalPages = 1;
      do {
        const res = audioCache.listAdminAudioItems({
          entityType: 'product',
          companyId,
          logicalVoiceId: 'vi-north',
          page,
          limit: 200,
        });
        expect(res.total).toBe(n);
        totalPages = res.totalPages;
        for (const item of res.items) {
          collectedIds.add(item.entityId);
        }
        page++;
      } while (page <= totalPages);
      expect(collectedIds.size).toBe(n);
      expect([...collectedIds].sort()).toEqual([...productIds].sort());

      // 2. Verify estimateBatch returns ALL N targets for both North and South (2 x N identities)
      const estNorth = batchMgr.estimateBatch({
        entityType: 'product',
        companyId,
        logicalVoiceId: 'vi-north',
      });
      const estSouth = batchMgr.estimateBatch({
        entityType: 'product',
        companyId,
        logicalVoiceId: 'vi-south',
      });

      expect(estNorth.totalTargets).toBe(n);
      expect(estSouth.totalTargets).toBe(n);
      expect(new Set(estNorth.targets.map((t) => t.entityId)).size).toBe(n);
      expect(new Set(estSouth.targets.map((t) => t.entityId)).size).toBe(n);
      expect(estNorth.totalTargets + estSouth.totalTargets).toBe(n * 2);

      v28Db.close();
    }
  );

  it('reconciles 250 READY vi-north assets out of 1,000 products and executes controlled limited batch + resume without regenerating READY', async () => {
    const dbPath = path.join(tmpDir, 'scale-reconcile-1000.db');
    const v28Db = new V28CatalogDatabase(dbPath);
    const { companyId, productIds } = seedProductsBulk(v28Db, 1000);

    const ttsService = new MultiProviderTtsService();
    const audioCache = new V28AudioCacheService(v28Db, new LocalAudioStorageAdapter(audioDir), ttsService);
    const approvalSvc = new V28VoiceApprovalService(v28Db, audioCache);
    const batchMgr = new V28AudioBatchManager(v28Db, audioCache, approvalSvc);

    const presetNorth = resolveRegionalVoicePreset('vi-north');
    const now = new Date().toISOString();
    const conn = v28Db.getConnection();
    const approvalId = 'appr-scale-north';
    const configSignature = 'sig-scale-north';
    conn
      .prepare(
        `INSERT INTO audio_voice_approvals (
          approval_id, config_signature, provider, model_id, voice_id, speed, style,
          sample_audio_id, sample_transcript, status, approved_by, approved_at, created_at
        ) VALUES (?, ?, 'gemini', ?, ?, 1.0, ?, 'aud-sample', 'Xin chào', 'approved', 'admin', ?, ?)`
      )
      .run(approvalId, configSignature, presetNorth.modelId, presetNorth.providerVoiceId, presetNorth.style, now, now);

    // Pre-seed 250 READY vi-north audio_assets rows directly in SQLite (no 2,000 real TTS calls)
    const insertAsset = conn.prepare(
      `INSERT INTO audio_assets (
        audio_id, entity_type, entity_id, slot_key, content_hash, language, voice_id, model_id,
        storage_key, mime_type, duration_sec, transcript, status, created_at, source_type, provider,
        speed, style, config_version, needs_update, is_active, original_filename, error_message, updated_at,
        logical_voice_id, style_hash
      ) VALUES (?, 'product', ?, 'intro', 'hash-scale', 'vi-VN', ?, ?, 'scale.mp3', 'audio/mpeg', 10, 't', 'ready', ?, 'pre_generated', 'gemini', 1.0, ?, 'v1', 0, 1, '', '', ?, 'vi-north', ?)`
    );
    v28Db.runInTransaction(() => {
      for (let i = 0; i < 250; i++) {
        insertAsset.run(
          `aud-scale-${i}`,
          productIds[i],
          presetNorth.providerVoiceId,
          presetNorth.modelId,
          now,
          presetNorth.style,
          now,
          presetNorth.styleHash
        );
      }
    });

    const estNorth = batchMgr.estimateBatch({
      entityType: 'product',
      companyId,
      logicalVoiceId: 'vi-north',
    });
    const estSouth = batchMgr.estimateBatch({
      entityType: 'product',
      companyId,
      logicalVoiceId: 'vi-south',
    });

    expect(estNorth.skippedAlreadyReady).toBe(250);
    expect(estNorth.totalTargets).toBe(750);
    expect(estSouth.skippedAlreadyReady).toBe(0);
    expect(estSouth.totalTargets).toBe(1000);

    // Run a hard-limited batch (limit: 3) with mock provider -> verifies only 3 items synthesized & READY skipped
    let synthCalls = 0;
    vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockImplementation(async () => {
      synthCalls++;
      return {
        provider: 'gemini',
        modelId: presetNorth.modelId,
        voiceId: presetNorth.providerVoiceId,
        buffer: createTempWavBuffer(),
        mimeType: 'audio/wav',
        audioFormat: 'wav',
        durationSec: 0.25,
        language: 'vi-VN',
        synthMs: 5,
        estimatedChars: 50,
      };
    });

    const job = batchMgr.startBatch({
      confirmed: true,
      entityType: 'product',
      companyId,
      configSignature,
      logicalVoiceId: 'vi-north',
      concurrency: 1,
      limit: 3,
    });
    const deadline = Date.now() + 4000;
    let settled = batchMgr.getJob(job.jobId);
    while (Date.now() < deadline && settled && (settled.status === 'running' || settled.status === 'queued')) {
      await new Promise((r) => setTimeout(r, 25));
      settled = batchMgr.getJob(job.jobId);
    }
    expect(settled?.status).toBe('completed');
    expect(synthCalls).toBe(3);

    // Re-estimate after 3 generated -> 253 READY, 747 MISSING
    const estNorthAfter = batchMgr.estimateBatch({
      entityType: 'product',
      companyId,
      logicalVoiceId: 'vi-north',
    });
    expect(estNorthAfter.skippedAlreadyReady).toBe(253);
    expect(estNorthAfter.totalTargets).toBe(747);

    v28Db.close();
  });
});
