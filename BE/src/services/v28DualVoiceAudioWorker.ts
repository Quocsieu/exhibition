import crypto from 'node:crypto';
import type { V28CatalogDatabase } from '../database/v28Database.js';
import {
  computeProductAudioHash,
  type ProductAssetJob,
} from './v28ProductAssetLifecycleService.js';
import { V28AudioCacheService } from './v28/audioCacheService.js';
import { resolveRegionalVoicePreset, type RegionalVoiceId } from './v28/tts/regionalVoicePresets.js';

export const AUDIO_WORKER_CONCURRENCY = 1;
export const DEFAULT_AUDIO_PACING_MS = 15_000;

export interface AudioWorkerBatchSummary {
  claimed: number;
  succeeded: number;
  skippedExisting: number;
  retried: number;
  paused: number;
  failed: number;
  cancelled: number;
  synthesizedCalls: number;
  maxObservedConcurrency: number;
}

export function classifyAudioError(err: unknown): {
  category: 'rate_limit' | 'transient' | 'quota_or_billing' | 'permanent';
  code: string;
  message: string;
  retryAfterMs?: number;
} {
  const e = err as {
    statusCode?: number;
    status?: number;
    code?: string;
    message?: string;
    retryAfterSeconds?: number;
    retryAfterMs?: number;
  } | null;
  const msg = String(e?.message || err || 'Lỗi tạo audio');
  const code = String(e?.code || '').toUpperCase();
  const status = Number(e?.statusCode || e?.status || 0);

  if (/quota_exhausted|insufficient_quota|billing|payment|credit|RESOURCE_EXHAUSTED/i.test(`${code} ${msg}`)) {
    return { category: 'quota_or_billing', code: 'QUOTA_EXHAUSTED', message: msg };
  }
  if (status === 429 || /429|rate.?limit|too many requests/i.test(`${code} ${msg}`)) {
    const retryAfterMs =
      typeof e?.retryAfterMs === 'number'
        ? e.retryAfterMs
        : typeof e?.retryAfterSeconds === 'number'
          ? e.retryAfterSeconds * 1000
          : 30_000;
    return { category: 'rate_limit', code: 'HTTP_429', message: msg, retryAfterMs };
  }
  if (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    /503|502|504|timeout|aborted|ECONNRESET|ETIMEDOUT|NETWORK/i.test(`${code} ${msg}`)
  ) {
    return { category: 'transient', code: code || `HTTP_${status || 503}`, message: msg };
  }
  return { category: 'permanent', code: code || `HTTP_${status || 400}`, message: msg };
}

export class V28DualVoiceAudioWorker {
  constructor(
    private readonly db: V28CatalogDatabase,
    private readonly audioCacheService: V28AudioCacheService
  ) {}

  async processPendingBatch(opts?: {
    companyId?: string;
    limit?: number;
    requestPacingMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
    backoffBaseMs?: number;
  }): Promise<AudioWorkerBatchSummary> {
    const limit = Math.max(1, Math.min(100, opts?.limit ?? 10));
    const requestPacingMs =
      typeof opts?.requestPacingMs === 'number' && Number.isFinite(opts.requestPacingMs)
        ? Math.max(0, opts.requestPacingMs)
        : DEFAULT_AUDIO_PACING_MS;
    const sleepFn = opts?.sleepFn ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const backoffBaseMs = opts?.backoffBaseMs ?? 5_000;
    const workerId = `audio-worker-${crypto.randomUUID().slice(0, 8)}`;

    const claimedJobs = this.claimPendingAudioJobs(workerId, limit, opts?.companyId);
    const summary: AudioWorkerBatchSummary = {
      claimed: claimedJobs.length,
      succeeded: 0,
      skippedExisting: 0,
      retried: 0,
      paused: 0,
      failed: 0,
      cancelled: 0,
      synthesizedCalls: 0,
      maxObservedConcurrency: claimedJobs.length > 0 ? AUDIO_WORKER_CONCURRENCY : 0,
    };

    let activeCalls = 0;
    let needsPacingBeforeNextSynth = false;

    for (const job of claimedJobs) {
      const product = this.db.getProductById(job.productId);
      if (!product || product.status !== 'active') {
        this.updateJobStatus(job.id, 'cancelled');
        summary.cancelled++;
        continue;
      }

      const logicalVoiceId: RegionalVoiceId = job.assetType === 'audio_south' ? 'vi-south' : 'vi-north';
      const item = this.audioCacheService.getAdminAudioItem('product', product.id, 'intro', logicalVoiceId);
      const existingRow = this.db.rawDb
        .prepare(
          `SELECT storage_key, source_type, status, needs_update
           FROM audio_assets
           WHERE entity_type = 'product' AND entity_id = ? AND slot_key = 'intro'
             AND logical_voice_id = ? AND is_active = 1
           ORDER BY updated_at DESC LIMIT 1`
        )
        .get(product.id, logicalVoiceId) as
        | { storage_key?: string; source_type?: string; status?: string; needs_update?: number }
        | undefined;

      // Preserve RECORDED / uploaded audio (never overwrite admin recordings)
      if (
        item?.audioMode === 'RECORDED' ||
        item?.sourceType === 'uploaded' ||
        existingRow?.source_type === 'uploaded'
      ) {
        this.markJobReady(job.id, existingRow?.storage_key || 'recorded');
        summary.skippedExisting++;
        summary.succeeded++;
        continue;
      }

      // Skip synthesis if active ready audio already exists and its blob is verified in storage
      if (
        existingRow &&
        existingRow.status === 'ready' &&
        !existingRow.needs_update &&
        existingRow.storage_key &&
        (await this.audioCacheService.verifyAssetBlobExists(existingRow.storage_key))
      ) {
        this.markJobReady(job.id, existingRow.storage_key);
        summary.skippedExisting++;
        summary.succeeded++;
        continue;
      }

      const transcript = String(item?.transcript || item?.defaultTranscript || '').trim();
      if (!transcript) {
        this.markJobFailed(job.id, 'EMPTY_TRANSCRIPT', 'Nội dung giới thiệu sản phẩm trống.');
        summary.failed++;
        continue;
      }

      if (needsPacingBeforeNextSynth && requestPacingMs > 0) {
        await sleepFn(requestPacingMs);
      }

      const preset = resolveRegionalVoicePreset(logicalVoiceId);
      activeCalls++;
      if (activeCalls > summary.maxObservedConcurrency) {
        summary.maxObservedConcurrency = activeCalls;
      }

      try {
        const res = await this.audioCacheService.generateAdminAudio({
          entityType: 'product',
          entityId: product.id,
          slotKey: 'intro',
          transcript,
          preferredProvider: preset.provider,
          modelId: preset.modelId,
          voiceId: preset.providerVoiceId,
          speed: 1.0,
          style: preset.style,
          logicalVoiceId,
          allowFallback: false,
        });
        summary.synthesizedCalls++;
        needsPacingBeforeNextSynth = true;

        // Persistent AI usage accounting (best-effort inside try, never fails valid audio)
        try {
          this.db.rawDb
            .prepare(
              `INSERT INTO ai_usage_logs (
                id, booth_id, company_id, session_id, mode, provider, model_id,
                prompt_tokens, output_tokens, duration_sec, estimated_cost_usd
              ) VALUES (?, '', ?, ?, 'tts_auto_lifecycle', 'gemini-tts', ?, ?, 0, 0, ?)`
            )
            .run(
              `aiu-${crypto.randomUUID().slice(0, 12)}`,
              job.companyId,
              job.id,
              preset.modelId,
              transcript.length,
              0.00308
            );
        } catch {
          // Non-fatal if ai_usage_logs unavailable
        }

        const blobExists = await this.audioCacheService.verifyAssetBlobExists(res.asset.storageKey);
        if (res.asset.status !== 'ready' || !blobExists) {
          this.markJobFailed(job.id, 'AUDIO_BLOB_MISSING', 'Không xác minh được tệp audio trong kho lưu trữ.');
          summary.failed++;
          continue;
        }

        // Stale contentHash guard: if product speech fields changed while synthesis ran, cancel stale job
        const latestProd = this.db.getProductById(job.productId);
        if (!latestProd || latestProd.status !== 'active' || computeProductAudioHash(latestProd) !== job.contentHash) {
          this.db.rawDb
            .prepare(
              `UPDATE product_asset_jobs
               SET status = 'cancelled',
                   lease_owner = NULL,
                   lease_expires_at = NULL,
                   last_error_code = 'STALE_CONTENT_HASH',
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`
            )
            .run(job.id);
          summary.cancelled++;
          continue;
        }

        this.markJobReady(job.id, res.asset.storageKey);
        summary.succeeded++;
      } catch (err) {
        needsPacingBeforeNextSynth = true;
        const classified = classifyAudioError(err);
        if (classified.category === 'quota_or_billing') {
          this.db.rawDb
            .prepare(
              `UPDATE product_asset_jobs
               SET status = 'paused',
                   lease_owner = NULL,
                   lease_expires_at = NULL,
                   last_error_code = ?,
                   last_error_message = ?,
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`
            )
            .run(classified.code, classified.message, job.id);
          summary.paused++;
          // Pause remaining claimed jobs on quota/billing exhaustion
          for (const rem of claimedJobs.slice(claimedJobs.indexOf(job) + 1)) {
            this.db.rawDb
              .prepare(
                `UPDATE product_asset_jobs
                 SET status = 'paused',
                     lease_owner = NULL,
                     lease_expires_at = NULL,
                     last_error_code = ?,
                     last_error_message = ?,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ? AND status = 'processing'`
              )
              .run(classified.code, classified.message, rem.id);
            summary.paused++;
          }
          break;
        }

        if (
          (classified.category === 'rate_limit' || classified.category === 'transient') &&
          job.attemptCount < job.maxAttempts
        ) {
          const delayMs =
            classified.retryAfterMs ?? backoffBaseMs * Math.pow(2, Math.max(0, job.attemptCount - 1));
          const nextRetryAt = new Date(Date.now() + delayMs).toISOString();
          this.db.rawDb
            .prepare(
              `UPDATE product_asset_jobs
               SET status = 'pending',
                   next_retry_at = ?,
                   lease_owner = NULL,
                   lease_expires_at = NULL,
                   last_error_code = ?,
                   last_error_message = ?,
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`
            )
            .run(nextRetryAt, classified.code, classified.message, job.id);
          summary.retried++;
        } else {
          this.markJobFailed(job.id, classified.code, classified.message);
          summary.failed++;
        }
      } finally {
        activeCalls--;
      }
    }

    return summary;
  }

  private claimPendingAudioJobs(
    workerId: string,
    limit: number,
    companyId?: string
  ): ProductAssetJob[] {
    const nowIso = new Date().toISOString();
    const leaseExpiresIso = new Date(Date.now() + 120_000).toISOString();

    return this.db.runInTransaction(() => {
      const candidates = companyId
        ? (this.db.rawDb
            .prepare(
              `SELECT id FROM product_asset_jobs
               WHERE asset_type IN ('audio_north', 'audio_south') AND company_id = ? AND status = 'pending'
                 AND (next_retry_at IS NULL OR next_retry_at <= ?)
               ORDER BY priority ASC, created_at ASC
               LIMIT ?`
            )
            .all(companyId, nowIso, limit) as Array<{ id: string }>)
        : (this.db.rawDb
            .prepare(
              `SELECT id FROM (
                 SELECT id, priority, created_at,
                        ROW_NUMBER() OVER (PARTITION BY company_id ORDER BY priority ASC, created_at ASC, id ASC) AS company_rn
                 FROM product_asset_jobs
                 WHERE asset_type IN ('audio_north', 'audio_south') AND status = 'pending'
                   AND (next_retry_at IS NULL OR next_retry_at <= ?)
               )
               ORDER BY company_rn ASC, priority ASC, created_at ASC, id ASC
               LIMIT ?`
            )
            .all(nowIso, limit) as Array<{ id: string }>);

      const claimed: ProductAssetJob[] = [];
      for (const { id } of candidates) {
        const upd = this.db.rawDb
          .prepare(
            `UPDATE product_asset_jobs
             SET status = 'processing',
                 attempt_count = attempt_count + 1,
                 lease_owner = ?,
                 lease_expires_at = ?,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ? AND status = 'pending'`
          )
          .run(workerId, leaseExpiresIso, id);
        if (upd.changes > 0) {
          const row = this.db.rawDb
            .prepare('SELECT * FROM product_asset_jobs WHERE id = ?')
            .get(id) as Record<string, unknown>;
          claimed.push({
            id: String(row.id),
            companyId: String(row.company_id),
            productId: String(row.product_id),
            assetType: String(row.asset_type) as 'audio_north' | 'audio_south',
            status: 'processing',
            contentHash: String(row.content_hash),
            sourceUrl: String(row.source_url || ''),
            targetKey: String(row.target_key || ''),
            priority: Number(row.priority ?? 100),
            attemptCount: Number(row.attempt_count ?? 1),
            maxAttempts: Number(row.max_attempts ?? 3),
            nextRetryAt: row.next_retry_at ? String(row.next_retry_at) : null,
            leaseOwner: row.lease_owner ? String(row.lease_owner) : null,
            leaseExpiresAt: row.lease_expires_at ? String(row.lease_expires_at) : null,
            lastErrorCode: row.last_error_code ? String(row.last_error_code) : null,
            lastErrorMessage: row.last_error_message ? String(row.last_error_message) : null,
            createdAt: String(row.created_at || ''),
            updatedAt: String(row.updated_at || ''),
            completedAt: row.completed_at ? String(row.completed_at) : null,
          });
        }
      }
      return claimed;
    });
  }

  private updateJobStatus(jobId: string, status: 'cancelled'): void {
    this.db.rawDb
      .prepare(
        `UPDATE product_asset_jobs
         SET status = ?, lease_owner = NULL, lease_expires_at = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .run(status, jobId);
  }

  private markJobReady(jobId: string, targetKey: string): void {
    this.db.rawDb
      .prepare(
        `UPDATE product_asset_jobs
         SET status = 'ready',
             target_key = ?,
             lease_owner = NULL,
             lease_expires_at = NULL,
             last_error_code = NULL,
             last_error_message = NULL,
             completed_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .run(targetKey, jobId);
  }

  private markJobFailed(jobId: string, code: string, message: string): void {
    this.db.rawDb
      .prepare(
        `UPDATE product_asset_jobs
         SET status = 'failed',
             lease_owner = NULL,
             lease_expires_at = NULL,
             last_error_code = ?,
             last_error_message = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .run(code, message, jobId);
  }
}
