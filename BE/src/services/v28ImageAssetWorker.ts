import crypto from 'node:crypto';
import type { V28CatalogDatabase } from '../database/v28Database.js';
import {
  computeProductImageHash,
  type ProductAssetJob,
} from './v28ProductAssetLifecycleService.js';
import type { ImageFetchDeps, V28ProductImageService } from './v28ProductImageService.js';

export const IMAGE_WORKER_MAX_CONCURRENCY = 2;

const PERMANENT_ERROR_CODES = new Set([
  'SSRF_BLOCKED',
  'UNSUPPORTED_CONTENT',
  'INVALID_URL',
  'DECOMPRESSION_BOMB',
  'SIZE_LIMIT',
  'INVALID_IMAGE',
  'HTTP_403',
]);

function isTransientImageError(errorCode?: string, errorMessage?: string): boolean {
  if (!errorCode) return false;
  if (PERMANENT_ERROR_CODES.has(errorCode)) return false;
  if (errorCode === 'TIMEOUT' || errorCode === 'NETWORK_ERROR') return true;
  if (errorCode === 'HTTP_ERROR' && errorMessage && /HTTP 5\d\d/.test(errorMessage)) return true;
  return false;
}

export interface ImageWorkerBatchSummary {
  claimed: number;
  succeeded: number;
  retried: number;
  failed: number;
  cancelled: number;
  maxObservedConcurrency: number;
}

export class V28ImageAssetWorker {
  constructor(
    private readonly db: V28CatalogDatabase,
    private readonly imageService: V28ProductImageService
  ) {}

  /**
   * Checks whether a stored image filename is referenced by any Published exhibition version.
   */
  isImageProtectedByPublishedVersion(filename: string): boolean {
    const target = `/api/v28/product-images/${filename}`;
    const publishedRows = this.db.rawDb
      .prepare(
        `SELECT vb.slots_json, vb.booth_logo_url
         FROM exhibition_version_booths vb
         JOIN exhibition_versions ev ON ev.id = vb.version_id
         WHERE ev.status = 'published'`
      )
      .all() as Array<{ slots_json?: string; booth_logo_url?: string }>;
    for (const row of publishedRows) {
      if (row.booth_logo_url && row.booth_logo_url.includes(target)) return true;
      if (row.slots_json && row.slots_json.includes(target)) return true;
    }
    return false;
  }

  /**
   * Processes pending image asset jobs with bounded concurrency <= 2, exponential retry, and readback verification.
   */
  async processPendingBatch(opts?: {
    companyId?: string;
    limit?: number;
    concurrency?: number;
    deps?: ImageFetchDeps;
    backoffBaseMs?: number;
  }): Promise<ImageWorkerBatchSummary> {
    const limit = Math.max(1, Math.min(100, opts?.limit ?? 20));
    const concurrency = Math.max(1, Math.min(IMAGE_WORKER_MAX_CONCURRENCY, opts?.concurrency ?? 2));
    const backoffBaseMs = opts?.backoffBaseMs ?? 1000;
    const workerId = `img-worker-${crypto.randomUUID().slice(0, 8)}`;

    const claimedJobs = this.claimPendingImageJobs(workerId, limit, opts?.companyId);
    const summary: ImageWorkerBatchSummary = {
      claimed: claimedJobs.length,
      succeeded: 0,
      retried: 0,
      failed: 0,
      cancelled: 0,
      maxObservedConcurrency: 0,
    };

    if (claimedJobs.length === 0) return summary;

    let activeCount = 0;
    let nextIdx = 0;

    const runOne = async (): Promise<void> => {
      while (nextIdx < claimedJobs.length) {
        const job = claimedJobs[nextIdx++];
        activeCount++;
        if (activeCount > summary.maxObservedConcurrency) {
          summary.maxObservedConcurrency = activeCount;
        }
        try {
          const outcome = await this.processSingleJob(job, opts?.deps, backoffBaseMs);
          summary[outcome]++;
        } finally {
          activeCount--;
        }
      }
    };

    const runners = Array.from({ length: Math.min(concurrency, claimedJobs.length) }, () => runOne());
    await Promise.all(runners);
    return summary;
  }

  private claimPendingImageJobs(
    workerId: string,
    limit: number,
    companyId?: string
  ): ProductAssetJob[] {
    const nowIso = new Date().toISOString();
    const leaseExpiresIso = new Date(Date.now() + 60_000).toISOString();

    return this.db.runInTransaction(() => {
      const candidates = companyId
        ? (this.db.rawDb
            .prepare(
              `SELECT id FROM product_asset_jobs
               WHERE asset_type = 'image' AND company_id = ? AND status = 'pending'
                 AND (next_retry_at IS NULL OR next_retry_at <= ?)
               ORDER BY priority ASC, created_at ASC
               LIMIT ?`
            )
            .all(companyId, nowIso, limit) as Array<{ id: string }>)
        : (this.db.rawDb
            .prepare(
              `SELECT id FROM product_asset_jobs
               WHERE asset_type = 'image' AND status = 'pending'
                 AND (next_retry_at IS NULL OR next_retry_at <= ?)
               ORDER BY priority ASC, created_at ASC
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
            assetType: 'image',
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

  private async processSingleJob(
    job: ProductAssetJob,
    deps: ImageFetchDeps | undefined,
    backoffBaseMs: number
  ): Promise<'succeeded' | 'retried' | 'failed' | 'cancelled'> {
    const product = this.db.getProductById(job.productId);
    if (!product || product.status !== 'active') {
      this.db.rawDb
        .prepare(
          `UPDATE product_asset_jobs
           SET status = 'cancelled', lease_owner = NULL, lease_expires_at = NULL, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        )
        .run(job.id);
      return 'cancelled';
    }

    const currentImages = Array.isArray(product.images) ? [...product.images] : [];
    const primaryUrl = String(currentImages[0] || job.sourceUrl || '').trim();
    if (!primaryUrl) {
      this.markJobFailed(job.id, 'INVALID_URL', 'Sản phẩm không có URL ảnh nguồn.');
      return 'failed';
    }

    const primaryRes = await this.imageService.ingestImageUrl(primaryUrl, deps, {
      optimizeToWebp: true,
    });
    if (!primaryRes.ok || !primaryRes.storedUrl) {
      if (isTransientImageError(primaryRes.errorCode, primaryRes.errorMessage) && job.attemptCount < job.maxAttempts) {
        const delayMs = backoffBaseMs * Math.pow(2, Math.max(0, job.attemptCount - 1));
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
          .run(nextRetryAt, primaryRes.errorCode || 'TRANSIENT', primaryRes.errorMessage || '', job.id);
        return 'retried';
      }
      this.markJobFailed(
        job.id,
        primaryRes.errorCode || 'IMAGE_FAILED',
        primaryRes.errorMessage || 'Không thể tải hoặc tối ưu ảnh.'
      );
      return 'failed';
    }

    // Optimize secondary images in images[] best-effort (never fail primary if secondary fails)
    const updatedImages: string[] = [primaryRes.storedUrl];
    for (let i = 1; i < currentImages.length; i++) {
      const secUrl = String(currentImages[i] || '').trim();
      if (!secUrl) continue;
      if (/^https?:\/\//i.test(secUrl)) {
        const secRes = await this.imageService.ingestImageUrl(secUrl, deps, { optimizeToWebp: true });
        updatedImages.push(secRes.ok && secRes.storedUrl ? secRes.storedUrl : secUrl);
      } else {
        updatedImages.push(secUrl);
      }
    }

    // Re-check product still active and contentHash not stale before committing images
    let outcome: 'succeeded' | 'cancelled' = 'succeeded';
    this.db.runInTransaction(() => {
      const latest = this.db.getProductById(job.productId);
      if (!latest || latest.status !== 'active') {
        this.db.rawDb
          .prepare(
            `UPDATE product_asset_jobs
             SET status = 'cancelled', lease_owner = NULL, lease_expires_at = NULL, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`
          )
          .run(job.id);
        outcome = 'cancelled';
        return;
      }
      if (computeProductImageHash(latest.images) !== job.contentHash) {
        this.db.rawDb
          .prepare(
            `UPDATE product_asset_jobs
             SET status = 'cancelled',
                 lease_owner = NULL,
                 lease_expires_at = NULL,
                 last_error_code = 'STALE_CONTENT_HASH',
                 last_error_message = 'Ảnh sản phẩm đã thay đổi trong lúc tải; bỏ qua kết quả cũ.',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`
          )
          .run(job.id);
        outcome = 'cancelled';
        return;
      }
      this.db.updateProduct(latest.id, { images: updatedImages });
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
        .run(primaryRes.filename || '', job.id);
    });

    return outcome;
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
