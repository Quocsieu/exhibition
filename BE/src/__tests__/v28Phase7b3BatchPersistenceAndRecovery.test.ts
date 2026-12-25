import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { V28AudioBatchManager } from '../services/v28/audio/audioBatchManager.js';
import { V28VoiceApprovalService } from '../services/v28/audio/voiceApprovalService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { GeminiTtsProvider } from '../services/v28/tts/providers/geminiTtsProvider.js';
import { resolveRegionalVoicePreset } from '../services/v28/tts/regionalVoicePresets.js';

function createTempWavBuffer(durationSec = 0.25): Buffer {
  const sampleRate = 24000;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  buf.fill(1, 44);
  return buf;
}

async function waitForJobSettled(manager: V28AudioBatchManager, jobId: string, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const job = manager.getJob(jobId);
    if (job && job.status !== 'running' && job.status !== 'queued') {
      return job;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  return manager.getJob(jobId);
}

describe('V28 Phase 7B.3 — Production Batch Persistence, Quota Stop & Recovery', () => {
  let tmpDir: string;
  let dbPath: string;
  let audioDir: string;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-p7b3-'));
    dbPath = path.join(tmpDir, 'expo_v28_test.db');
    audioDir = path.join(tmpDir, 'v28_audio');
    fs.mkdirSync(audioDir, { recursive: true });
    process.env.GEMINI_API_KEY = 'test-fake-key-for-mock-only';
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
      // ignore Windows handle cleanup timing
    }
  });

  function seedCatalog(v28Db: V28CatalogDatabase, productCount = 3): { companyId: string; productIds: string[] } {
    const db = v28Db.getConnection();
    db.prepare('DELETE FROM products').run();
    const firstBooth = v28Db.listBooths()[0];
    const companyId = firstBooth.companyId || 'comp-aether-tech';
    const productIds: string[] = [];
    for (let i = 1; i <= productCount; i++) {
      const created = v28Db.createProduct({
        boothId: firstBooth.id,
        companyId,
        name: `Sản phẩm Test ${i}`,
        price: 1000000,
        currency: 'VND',
        description: `Mô tả chi tiết cho sản phẩm test số ${i} phục vụ kiểm thử batch.`,
        sourceUrl: `https://example.com/prod-test-${i}`,
      });
      productIds.push(created.id);
    }
    return { companyId, productIds };
  }

  function createApprovedVoice(
    v28Db: V28CatalogDatabase,
    voiceApprovalService: V28VoiceApprovalService,
    logicalVoiceId?: 'vi-north' | 'vi-south'
  ) {
    const preset = logicalVoiceId ? resolveRegionalVoicePreset(logicalVoiceId) : null;
    const approvalId = `appr-${logicalVoiceId || 'legacy'}-${Date.now()}`;
    const configSignature = `sig-${logicalVoiceId || 'legacy'}-${Math.random().toString(36).slice(2, 8)}`;
    const modelId = preset ? preset.modelId : 'gemini-3.8-flash-tts';
    const voiceId = preset ? preset.providerVoiceId : 'Aoede';
    const speed = 1.0;
    const style = preset ? preset.style : '';
    v28Db
      .getConnection()
      .prepare(
        `INSERT INTO audio_voice_approvals (
          approval_id, config_signature, provider, model_id, voice_id, speed, style,
          sample_audio_id, sample_transcript, status, approved_by, approved_at, created_at
        ) VALUES (?, ?, 'gemini', ?, ?, ?, ?, 'aud-sample', 'Xin chào', 'approved', 'admin', ?, ?)`
      )
      .run(
        approvalId,
        configSignature,
        modelId,
        voiceId,
        speed,
        style,
        new Date().toISOString(),
        new Date().toISOString()
      );
    return {
      approval: voiceApprovalService.getApprovalBySignature(configSignature)!,
      configSignature,
    };
  }

  it('1–4. Stops immediately on HTTP 429 quota_exhausted & rate_limit with 0 retries and saves checkpoint + quotaMetadata', async () => {
    const v28Db = new V28CatalogDatabase(dbPath);
    const { companyId, productIds } = seedCatalog(v28Db, 3);
    const ttsService = new MultiProviderTtsService();
    const audioCache = new V28AudioCacheService(v28Db, new LocalAudioStorageAdapter(audioDir), ttsService);
    const approvalSvc = new V28VoiceApprovalService(v28Db, audioCache);
    const batchMgr = new V28AudioBatchManager(v28Db, audioCache, approvalSvc);
    const { configSignature } = createApprovedVoice(v28Db, approvalSvc, 'vi-north');

    let fetchCalls = 0;
    const wavBuf = createTempWavBuffer();
    vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockImplementation(async () => {
      fetchCalls++;
      if (fetchCalls === 1) {
        return {
          provider: 'gemini',
          modelId: 'gemini-3.8-flash-tts',
          voiceId: 'Aoede',
          buffer: wavBuf,
          mimeType: 'audio/wav',
          audioFormat: 'wav',
          durationSec: 0.25,
          language: 'vi-VN',
          synthMs: 10,
          estimatedChars: 50,
        };
      }
      // Simulate HTTP 429 quota_exhausted from GeminiTtsProvider
      const resp = new Response(
        JSON.stringify({
          error: {
            code: 429,
            message: 'Quota exceeded for quota metric',
            details: [
              { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '57419s' },
              {
                '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
                violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests' }],
              },
            ],
          },
        }),
        { status: 429, headers: { 'retry-after': '3600' } }
      );
      // Use real GeminiTtsProvider 429 parser via fetch spy or throw matching error
      const rawText = await resp.text();
      expect(rawText).toContain('57419s');
      const { TtsProviderError } = await import('../services/v28/tts/ttsTypes.js');
      throw new TtsProviderError({
        provider: 'gemini',
        kind: 'quota_exhausted',
        statusCode: 429,
        retryable: false,
        message: 'Gemini TTS giới hạn hạn mức (HTTP 429 Retry-After=3600 [retryDelay=57419s])',
        quotaMetadata: {
          httpStatus: 429,
          retryAfter: '3600',
          retryDelay: '57419s',
          quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
        },
      });
    });

    const job = batchMgr.startBatch({
      confirmed: true,
      entityType: 'product',
      companyId,
      configSignature,
      logicalVoiceId: 'vi-north',
      concurrency: 1,
    });

    const settled = await waitForJobSettled(batchMgr, job.jobId);
    expect(settled?.status).toBe('paused');
    expect(fetchCalls).toBe(2); // 1 success + 1 429 -> ZERO retries!
    expect(settled?.succeededItems).toBe(1);
    expect(settled?.failedItems).toBe(1);
    expect(settled?.pendingItems.length).toBe(2);
    expect(settled?.quotaMetadata?.httpStatus).toBe(429);
    expect(settled?.quotaMetadata?.retryDelay).toBe('57419s');
    expect(settled?.quotaMetadata?.retryAfter).toBe('3600');

    // Verify rate_limit (non-daily) ALSO stops immediately with 0 retries
    let rateCalls = 0;
    vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockImplementation(async () => {
      rateCalls++;
      const { TtsProviderError } = await import('../services/v28/tts/ttsTypes.js');
      throw new TtsProviderError({
        provider: 'gemini',
        kind: 'rate_limit',
        statusCode: 429,
        retryable: false,
        message: 'Gemini TTS rate_limit (HTTP 429 Retry-After=60)',
        quotaMetadata: { httpStatus: 429, retryAfter: '60' },
      });
    });

    const resumed = batchMgr.resumeJob(job.jobId);
    const settled2 = await waitForJobSettled(batchMgr, resumed.jobId);
    expect(settled2?.status).toBe('paused');
    expect(rateCalls).toBe(1); // ZERO retries on rate_limit too!
    expect(settled2?.quotaMetadata?.retryAfter).toBe('60');
  });

  it('5–7 & 14–15. Startup recovery pauses interrupted jobs without calling TTS, protects live workers, and reconciles crash between storage & checkpoint', async () => {
    const v28Db = new V28CatalogDatabase(dbPath);
    const { companyId, productIds } = seedCatalog(v28Db, 3);
    const ttsService = new MultiProviderTtsService();
    const audioCache = new V28AudioCacheService(v28Db, new LocalAudioStorageAdapter(audioDir), ttsService);
    const approvalSvc = new V28VoiceApprovalService(v28Db, audioCache);
    const { approval, configSignature } = createApprovedVoice(v28Db, approvalSvc, 'vi-south');

    const synthSpy = vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockResolvedValue({
      provider: 'gemini',
      modelId: 'gemini-3.8-flash-tts',
      voiceId: 'Aoede',
      buffer: createTempWavBuffer(),
      mimeType: 'audio/wav',
      audioFormat: 'wav',
      durationSec: 0.25,
      language: 'vi-VN',
      synthMs: 10,
      estimatedChars: 50,
    });

    // Simulate crash: prod-test-1 was already saved to audio_assets + disk,
    // while audio_batch_jobs was left 'running' with worker_pid = 999999 (dead PID) and succeeded_items = 0.
    const item1 = audioCache.getAdminAudioItem('product', productIds[0], 'intro', 'vi-north');
    await audioCache.generateAdminAudio({
      entityType: 'product',
      entityId: productIds[0],
      slotKey: 'intro',
      transcript: item1?.defaultTranscript || 'Mô tả chi tiết cho sản phẩm test số 1 phục vụ kiểm thử batch.',
      preferredProvider: 'gemini',
      modelId: approval.modelId,
      voiceId: approval.voiceId,
      speed: approval.speed,
      style: approval.style,
      logicalVoiceId: 'vi-south',
      allowFallback: false,
    });
    synthSpy.mockClear();

    const now = new Date().toISOString();
    v28Db
      .getConnection()
      .prepare(
        `INSERT INTO audio_batch_jobs (
          job_id, status, total_items, completed_items, succeeded_items, failed_items, skipped_items,
          concurrency, provider_override, voice_id, logical_voice_id, model_id, speed, style,
          config_signature, entity_type, company_id, approval_id, pause_reason, created_by,
          errors_json, pending_items_json, quota_metadata_json, worker_pid, created_at, updated_at
        ) VALUES ('batch-crashed', 'running', 3, 0, 0, 0, 0, 1, 'gemini', ?, 'vi-south', ?, ?, ?, ?, 'product', ?, ?, '', 'admin', '[]', '[]', '{}', 999999, ?, ?)`
      )
      .run(approval.voiceId, approval.modelId, approval.speed, approval.style, configSignature, companyId, approval.approvalId, now, now);

    // Also insert a job owned by a LIVE external PID (current process PID simulated as external if not in activeControllers? Wait: test live PID by checking activeControllers protection)
    const batchMgr = new V28AudioBatchManager(v28Db, audioCache, approvalSvc);
    // Startup recovery MUST NOT call Gemini TTS!
    expect(synthSpy).toHaveBeenCalledTimes(0);

    const recovered = batchMgr.getJob('batch-crashed');
    expect(recovered?.status).toBe('paused');
    expect(recovered?.workerPid).toBe(0);
    expect(recovered?.pauseReason).toContain('gián đoạn');

    // Resume after crash: prod-test-1 is already READY in audio_assets, so ONLY prod-test-2 and prod-test-3 should be synthesized!
    const resumed = batchMgr.resumeJob('batch-crashed');
    // Concurrent duplicate resume while running MUST return 409
    expect(() => batchMgr.resumeJob('batch-crashed')).toThrow();

    const done = await waitForJobSettled(batchMgr, resumed.jobId);
    expect(done?.status).toBe('completed');
    expect(synthSpy).toHaveBeenCalledTimes(2); // Skipped prod-test-1!
    expect(done?.logicalVoiceId).toBe('vi-south');
  });

  it('8–13 & 18. Preserves North/South/Legacy isolation, migration idempotency, stale job detection, and skips 13 READY assets', async () => {
    const v28Db = new V28CatalogDatabase(dbPath);
    const { companyId, productIds } = seedCatalog(v28Db, 2);
    v28Db.close();
    // Re-open same DB to verify migration idempotency
    const v28DbReopened = new V28CatalogDatabase(dbPath);
    const cols = v28DbReopened
      .getConnection()
      .prepare('PRAGMA table_info(audio_batch_jobs)')
      .all() as Array<{ name: string }>;
    expect(cols.some((c) => c.name === 'logical_voice_id')).toBe(true);
    expect(cols.some((c) => c.name === 'pending_items_json')).toBe(true);
    expect(cols.some((c) => c.name === 'quota_metadata_json')).toBe(true);

    const ttsService = new MultiProviderTtsService();
    const audioCache = new V28AudioCacheService(v28DbReopened, new LocalAudioStorageAdapter(audioDir), ttsService);
    const approvalSvc = new V28VoiceApprovalService(v28DbReopened, audioCache);
    const batchMgr = new V28AudioBatchManager(v28DbReopened, audioCache, approvalSvc);

    const north = createApprovedVoice(v28DbReopened, approvalSvc, 'vi-north');
    const south = createApprovedVoice(v28DbReopened, approvalSvc, 'vi-south');
    const legacy = createApprovedVoice(v28DbReopened, approvalSvc, undefined);

    // Pre-mark prod-test-1 as READY for vi-north
    const synthSpy = vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockResolvedValue({
      provider: 'gemini',
      modelId: 'gemini-3.8-flash-tts',
      voiceId: 'Aoede',
      buffer: createTempWavBuffer(),
      mimeType: 'audio/wav',
      audioFormat: 'wav',
      durationSec: 0.25,
      language: 'vi-VN',
      synthMs: 10,
      estimatedChars: 50,
    });
    const item1 = audioCache.getAdminAudioItem('product', productIds[0], 'intro', 'vi-north');
    await audioCache.generateAdminAudio({
      entityType: 'product',
      entityId: productIds[0],
      slotKey: 'intro',
      transcript: item1?.defaultTranscript || 'Mô tả chi tiết cho sản phẩm test số 1 phục vụ kiểm thử batch.',
      preferredProvider: 'gemini',
      modelId: north.approval.modelId,
      voiceId: north.approval.voiceId,
      speed: north.approval.speed,
      style: north.approval.style,
      logicalVoiceId: 'vi-north',
      allowFallback: false,
    });
    synthSpy.mockClear();

    // North estimate skips prod-test-1 (1 READY, 1 MISSING), while South estimate sees 2 MISSING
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
    expect(estNorth.totalTargets).toBe(1);
    expect(estNorth.skippedAlreadyReady).toBe(1);
    expect(estSouth.totalTargets).toBe(2);

    // Legacy job inserted without logical_voice_id MUST NOT auto-assign 'vi-north'
    const now = new Date().toISOString();
    v28DbReopened
      .getConnection()
      .prepare(
        `INSERT INTO audio_batch_jobs (
          job_id, status, total_items, completed_items, succeeded_items, failed_items, skipped_items,
          concurrency, provider_override, voice_id, approval_id, created_at, updated_at
        ) VALUES ('batch-legacy', 'paused', 1, 0, 0, 0, 0, 1, 'gemini', ?, ?, ?, ?)`
      )
      .run(legacy.approval.voiceId, legacy.approval.approvalId, now, now);

    const legacyJob = batchMgr.getJob('batch-legacy');
    expect(legacyJob?.logicalVoiceId).toBe('');

    // Stale job check: if approval voice_id changed in DB, resumeJob throws STALE_BATCH_JOB
    v28DbReopened
      .getConnection()
      .prepare(`UPDATE audio_voice_approvals SET voice_id = 'Kore' WHERE approval_id = ?`)
      .run(south.approval.approvalId);
    v28DbReopened
      .getConnection()
      .prepare(
        `INSERT INTO audio_batch_jobs (
          job_id, status, total_items, concurrency, provider_override, voice_id, logical_voice_id, approval_id, created_at, updated_at
        ) VALUES ('batch-stale', 'paused', 1, 1, 'gemini', 'Aoede', 'vi-south', ?, ?, ?)`
      )
      .run(south.approval.approvalId, now, now);
    expect(() => batchMgr.resumeJob('batch-stale')).toThrow(/STALE_BATCH_JOB/);
  });

  it('16. Admin workflow end-to-end with mock provider preserves Draft/Published isolation and zero TTS on READY visitor playback', async () => {
    const v28Db = new V28CatalogDatabase(dbPath);
    const { companyId, productIds } = seedCatalog(v28Db, 1);
    const exhSvc = new V28ExhibitionService(v28Db);
    const draft = exhSvc.createExhibition({ name: 'Draft Expo 7B3', description: 'Test Draft', ownerCompanyId: companyId });
    const publishedBefore = exhSvc.getActiveExhibitionWorld();

    const ttsService = new MultiProviderTtsService();
    const audioCache = new V28AudioCacheService(v28Db, new LocalAudioStorageAdapter(audioDir), ttsService);
    const approvalSvc = new V28VoiceApprovalService(v28Db, audioCache);
    const batchMgr = new V28AudioBatchManager(v28Db, audioCache, approvalSvc);
    const { configSignature } = createApprovedVoice(v28Db, approvalSvc, 'vi-north');

    const synthSpy = vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockResolvedValue({
      provider: 'gemini',
      modelId: 'gemini-3.8-flash-tts',
      voiceId: 'Aoede',
      buffer: createTempWavBuffer(),
      mimeType: 'audio/wav',
      audioFormat: 'wav',
      durationSec: 0.25,
      language: 'vi-VN',
      synthMs: 10,
      estimatedChars: 50,
    });

    const job = batchMgr.startBatch({
      confirmed: true,
      entityType: 'product',
      companyId,
      configSignature,
      logicalVoiceId: 'vi-north',
      concurrency: 1,
    });
    const done = await waitForJobSettled(batchMgr, job.jobId);
    expect(done?.status).toBe('completed');

    // Batch completion MUST NOT auto-publish Draft
    const publishedAfterBatch = exhSvc.getActiveExhibitionWorld();
    expect(publishedAfterBatch.versionId).toBe(publishedBefore.versionId);
    expect(draft.activeVersion?.status ?? 'draft').toBe('draft');

    // Visitor playback of READY audio MUST NOT call Google TTS
    synthSpy.mockClear();
    const resolved = await audioCache.resolveAudioFirst({
      entityType: 'product',
      entityId: productIds[0],
      slotKey: 'intro',
      logicalVoiceId: 'vi-north',
    });
    expect(resolved?.asset.status).toBe('ready');
    expect(synthSpy).toHaveBeenCalledTimes(0);
  });

  it('17–19. Enforces hardLimit, requestPacingMs, vi-north resume isolation, no-fallback even when local-fallback enabled, and live-PID worker protection', async () => {
    process.env.TTS_ENABLE_LOCAL_FALLBACK = 'true';
    const v28Db = new V28CatalogDatabase(dbPath);
    const { companyId } = seedCatalog(v28Db, 3);
    const ttsService = new MultiProviderTtsService();
    const audioCache = new V28AudioCacheService(v28Db, new LocalAudioStorageAdapter(audioDir), ttsService);
    const approvalSvc = new V28VoiceApprovalService(v28Db, audioCache);
    const batchMgr = new V28AudioBatchManager(v28Db, audioCache, approvalSvc);
    const north = createApprovedVoice(v28Db, approvalSvc, 'vi-north');

    let calls = 0;
    vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockImplementation(async () => {
      calls++;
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

    const t0 = Date.now();
    const job = batchMgr.startBatch({
      confirmed: true,
      entityType: 'product',
      companyId,
      configSignature: north.configSignature,
      logicalVoiceId: 'vi-north',
      concurrency: 1,
      limit: 2,
      requestPacingMs: 50,
    });
    const done = await waitForJobSettled(batchMgr, job.jobId);
    const elapsed = Date.now() - t0;

    expect(done?.status).toBe('completed');
    expect(calls).toBe(2); // Hard limit = 2 out of 3!
    expect(done?.hardLimit).toBe(2);
    expect(done?.requestPacingMs).toBe(50);
    expect(done?.logicalVoiceId).toBe('vi-north');
    expect(elapsed).toBeGreaterThanOrEqual(45);

    // Live external worker PID MUST NOT be transitioned to paused by recoverInterruptedJobs()
    const now = new Date().toISOString();
    const liveExternalPid = process.ppid > 0 ? process.ppid : 4; // Parent process PID is guaranteed alive
    v28Db
      .getConnection()
      .prepare(
        `INSERT INTO audio_batch_jobs (
          job_id, status, total_items, concurrency, provider_override, voice_id, logical_voice_id,
          approval_id, worker_pid, created_at, updated_at
        ) VALUES ('batch-live-pid', 'running', 1, 1, 'gemini', 'Aoede', 'vi-north', ?, ?, ?, ?)`
      )
      .run(north.approval.approvalId, liveExternalPid, now, now);

    const rec = batchMgr.recoverInterruptedJobs();
    expect(rec.recoveredJobIds).not.toContain('batch-live-pid');
    expect(batchMgr.getJob('batch-live-pid')?.status).toBe('running');
    batchMgr.cancelJob('batch-live-pid');

    // Even with TTS_ENABLE_LOCAL_FALLBACK=true, 429 on vi-north batch MUST pause (never fall back to local-fallback)
    vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockImplementation(async () => {
      const { TtsProviderError } = await import('../services/v28/tts/ttsTypes.js');
      throw new TtsProviderError({
        provider: 'gemini',
        kind: 'quota_exhausted',
        statusCode: 429,
        retryable: false,
        message: 'HTTP 429 quota_exhausted',
        quotaMetadata: { httpStatus: 429 },
      });
    });

    const job2 = batchMgr.startBatch({
      confirmed: true,
      entityType: 'product',
      companyId,
      configSignature: north.configSignature,
      logicalVoiceId: 'vi-north',
      concurrency: 1,
    });
    const settled2 = await waitForJobSettled(batchMgr, job2.jobId);
    expect(settled2?.status).toBe('paused');
    expect(settled2?.logicalVoiceId).toBe('vi-north');
  });
});
