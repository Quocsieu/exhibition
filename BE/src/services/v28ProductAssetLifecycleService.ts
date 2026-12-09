import crypto from 'node:crypto';
import { MAX_PRODUCTS_PER_COMPANY, type V28CatalogDatabase } from '../database/v28Database.js';
import type { V28Product } from '../schemas/v28Schemas.js';

export type ProductAssetType = 'image' | 'audio_north' | 'audio_south';
export type ProductAssetJobStatus =
  | 'pending'
  | 'processing'
  | 'ready'
  | 'failed'
  | 'paused'
  | 'cancelled';

export interface ProductAssetJob {
  id: string;
  companyId: string;
  productId: string;
  assetType: ProductAssetType;
  status: ProductAssetJobStatus;
  contentHash: string;
  sourceUrl: string;
  targetKey: string;
  priority: number;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface AssetProgressStatusBreakdown {
  pending: number;
  processing: number;
  retryWait: number;
  ready: number;
  failed: number;
  paused: number;
  cancelled: number;
  superseded: number;
}

export interface CompanyAssetProgressSnapshot {
  companyId: string;
  maxProducts: number;
  activeProducts: number;
  remainingQuota: number;
  unallocatedOverflowCount: number;
  overall: AssetProgressStatusBreakdown;
  byAssetType: Record<ProductAssetType, AssetProgressStatusBreakdown>;
  productCounts: {
    totalActive: number;
    ready: number;
    processing: number;
    failed: number;
  };
  errors: Array<{
    jobId: string;
    productId: string;
    productName: string;
    assetType: ProductAssetType;
    status: 'failed' | 'paused';
    errorCode: string;
    errorMessage: string;
    attemptCount: number;
    maxAttempts: number;
    updatedAt: string;
  }>;
}

function emptyBreakdown(): AssetProgressStatusBreakdown {
  return {
    pending: 0,
    processing: 0,
    retryWait: 0,
    ready: 0,
    failed: 0,
    paused: 0,
    cancelled: 0,
    superseded: 0,
  };
}

export interface PostgresQueryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

export function isAutoAssetWorkerEnabled(): boolean {
  return process.env.AUTO_ASSET_WORKER_ENABLED === 'true';
}

export function computeProductImageHash(images: string[] | undefined): string {
  const normalized = (Array.isArray(images) ? images : [])
    .map((u) => String(u || '').trim())
    .filter(Boolean);
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(normalized))
    .digest('hex')
    .slice(0, 24);
}

export function computeProductAudioHash(
  product: Pick<V28Product, 'name' | 'price' | 'currency' | 'description' | 'inStock'>
): string {
  const payload = {
    name: String(product.name || '').trim(),
    price: Number(product.price || 0),
    currency: String(product.currency || 'VND').trim(),
    description: String(product.description || '').trim(),
    inStock: Boolean(product.inStock),
  };
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex')
    .slice(0, 24);
}

function mapJobRow(row: Record<string, unknown>): ProductAssetJob {
  return {
    id: String(row.id),
    companyId: String(row.company_id),
    productId: String(row.product_id),
    assetType: String(row.asset_type) as ProductAssetType,
    status: String(row.status) as ProductAssetJobStatus,
    contentHash: String(row.content_hash),
    sourceUrl: String(row.source_url || ''),
    targetKey: String(row.target_key || ''),
    priority: Number(row.priority ?? 100),
    attemptCount: Number(row.attempt_count ?? 0),
    maxAttempts: Number(row.max_attempts ?? 3),
    nextRetryAt: row.next_retry_at ? String(row.next_retry_at) : null,
    leaseOwner: row.lease_owner ? String(row.lease_owner) : null,
    leaseExpiresAt: row.lease_expires_at ? String(row.lease_expires_at) : null,
    lastErrorCode: row.last_error_code ? String(row.last_error_code) : null,
    lastErrorMessage: row.last_error_message ? String(row.last_error_message) : null,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

export class V28ProductAssetLifecycleService {
  constructor(private readonly db: V28CatalogDatabase) {}

  /**
   * Synchronously enqueues persistent asset intents inside the caller's SQLite transaction.
   * - 0 intents on Preview (only call on actual DB mutations).
   * - No manual budget confirmation required.
   * - Image-only edits only enqueue 'image' (0 audio intents).
   * - Slot-only / boothId-only edits enqueue 0 intents.
   */
  enqueueIntentsForProductChange(opts: {
    product: V28Product;
    prevProduct?: V28Product | null;
    priority?: number;
  }): ProductAssetJob[] {
    const { product, prevProduct } = opts;
    const priority = Number.isFinite(opts.priority) ? Number(opts.priority) : 100;
    const raw = this.db.rawDb;

    if (product.status !== 'active') {
      raw
        .prepare(
          `UPDATE product_asset_jobs
           SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
           WHERE product_id = ? AND status IN ('pending', 'paused')`
        )
        .run(product.id);
      return [];
    }

    const createdJobs: ProductAssetJob[] = [];
    const primaryImage = String(product.images?.[0] || '').trim();
    const imageHash = computeProductImageHash(product.images);
    const prevImageHash = prevProduct ? computeProductImageHash(prevProduct.images) : null;
    const imageChanged = !prevProduct || prevProduct.status !== 'active' || prevImageHash !== imageHash;

    if (primaryImage && /^https?:\/\//i.test(primaryImage) && imageChanged) {
      const job = this.upsertIntent({
        companyId: product.companyId,
        productId: product.id,
        assetType: 'image',
        contentHash: imageHash,
        sourceUrl: primaryImage,
        priority,
      });
      if (job) createdJobs.push(job);
    }

    const audioHash = computeProductAudioHash(product);
    const prevAudioHash = prevProduct ? computeProductAudioHash(prevProduct) : null;
    const speechChanged = !prevProduct || prevProduct.status !== 'active' || prevAudioHash !== audioHash;

    if (speechChanged) {
      for (const assetType of ['audio_north', 'audio_south'] as const) {
        const job = this.upsertIntent({
          companyId: product.companyId,
          productId: product.id,
          assetType,
          contentHash: audioHash,
          sourceUrl: '',
          priority,
        });
        if (job) createdJobs.push(job);
      }
    }

    return createdJobs;
  }

  private upsertIntent(input: {
    companyId: string;
    productId: string;
    assetType: ProductAssetType;
    contentHash: string;
    sourceUrl: string;
    priority: number;
  }): ProductAssetJob | null {
    const raw = this.db.rawDb;

    // Cancel stale pending/paused jobs for same product & assetType with different hash
    raw
      .prepare(
        `UPDATE product_asset_jobs
         SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
         WHERE product_id = ? AND asset_type = ? AND content_hash != ?
           AND status IN ('pending', 'paused')`
      )
      .run(input.productId, input.assetType, input.contentHash);

    // Avoid duplicate active/completed job for the exact same contentHash
    const existing = raw
      .prepare(
        `SELECT * FROM product_asset_jobs
         WHERE product_id = ? AND asset_type = ? AND content_hash = ?
           AND status IN ('pending', 'processing', 'ready')
         LIMIT 1`
      )
      .get(input.productId, input.assetType, input.contentHash) as Record<string, unknown> | undefined;

    if (existing) {
      return null;
    }

    const id = `paj-${crypto.randomUUID().slice(0, 12)}`;
    raw
      .prepare(
        `INSERT INTO product_asset_jobs (
          id, company_id, product_id, asset_type, status, content_hash,
          source_url, target_key, priority, attempt_count, max_attempts,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'pending', ?, ?, '', ?, 0, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
      )
      .run(
        id,
        input.companyId,
        input.productId,
        input.assetType,
        input.contentHash,
        input.sourceUrl,
        input.priority
      );

    return this.getJobById(id);
  }

  cancelJobsForProduct(productId: string): number {
    const res = this.db.rawDb
      .prepare(
        `UPDATE product_asset_jobs
         SET status = 'cancelled', lease_owner = NULL, lease_expires_at = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE product_id = ? AND status IN ('pending', 'processing', 'paused')`
      )
      .run(productId);
    return Number(res.changes || 0);
  }

  cancelJobsForCompany(companyId: string): number {
    const res = this.db.rawDb
      .prepare(
        `UPDATE product_asset_jobs
         SET status = 'cancelled', lease_owner = NULL, lease_expires_at = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE company_id = ? AND status IN ('pending', 'processing', 'paused')`
      )
      .run(companyId);
    return Number(res.changes || 0);
  }

  getJobById(id: string): ProductAssetJob | null {
    const row = this.db.rawDb
      .prepare('SELECT * FROM product_asset_jobs WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? mapJobRow(row) : null;
  }

  listJobsForProduct(productId: string): ProductAssetJob[] {
    const rows = this.db.rawDb
      .prepare('SELECT * FROM product_asset_jobs WHERE product_id = ? ORDER BY created_at ASC, id ASC')
      .all(productId) as Array<Record<string, unknown>>;
    return rows.map(mapJobRow);
  }

  listJobsForCompany(companyId: string, status?: ProductAssetJobStatus): ProductAssetJob[] {
    const rows = status
      ? (this.db.rawDb
          .prepare(
            'SELECT * FROM product_asset_jobs WHERE company_id = ? AND status = ? ORDER BY priority ASC, created_at ASC'
          )
          .all(companyId, status) as Array<Record<string, unknown>>)
      : (this.db.rawDb
          .prepare(
            'SELECT * FROM product_asset_jobs WHERE company_id = ? ORDER BY priority ASC, created_at ASC'
          )
          .all(companyId) as Array<Record<string, unknown>>);
    return rows.map(mapJobRow);
  }

  countJobsByStatus(companyId?: string): Record<ProductAssetJobStatus, number> {
    const counts: Record<ProductAssetJobStatus, number> = {
      pending: 0,
      processing: 0,
      ready: 0,
      failed: 0,
      paused: 0,
      cancelled: 0,
    };
    const rows = companyId
      ? (this.db.rawDb
          .prepare('SELECT status, COUNT(*) as total FROM product_asset_jobs WHERE company_id = ? GROUP BY status')
          .all(companyId) as Array<{ status: string; total: number }>)
      : (this.db.rawDb
          .prepare('SELECT status, COUNT(*) as total FROM product_asset_jobs GROUP BY status')
          .all() as Array<{ status: string; total: number }>);
    for (const r of rows) {
      if (r.status in counts) {
        counts[r.status as ProductAssetJobStatus] = Number(r.total || 0);
      }
    }
    return counts;
  }

  getCompanyAssetProgress(companyId: string): CompanyAssetProgressSnapshot {
    const raw = this.db.rawDb;
    const activeProducts = this.db.countActiveProductsByCompany(companyId);
    const maxProducts = this.db.getCompanyMaxProducts(companyId);
    const remainingQuota = Math.max(0, maxProducts - activeProducts);

    // Count active products of this company not assigned to any slot in latest draft version (overflow)
    const latestDraft = raw
      .prepare(
        `SELECT id FROM exhibition_versions
         WHERE status = 'draft'
         ORDER BY created_at DESC, rowid DESC LIMIT 1`
      )
      .get() as { id?: string } | undefined;
    let unallocatedOverflowCount = 0;
    if (latestDraft?.id) {
      const overflowRow = raw
        .prepare(
          `SELECT COUNT(*) as cnt FROM products p
           WHERE p.company_id = ? AND p.status = 'active'
             AND p.id NOT IN (
               SELECT DISTINCT s.product_id FROM exhibition_version_booth_slots s
               WHERE s.version_id = ? AND s.product_id IS NOT NULL
             )`
        )
        .get(companyId, latestDraft.id) as { cnt: number } | undefined;
      unallocatedOverflowCount = Number(overflowRow?.cnt || 0);
    }

    const nowIso = new Date().toISOString();
    const overall = emptyBreakdown();
    const byAssetType: Record<ProductAssetType, AssetProgressStatusBreakdown> = {
      image: emptyBreakdown(),
      audio_north: emptyBreakdown(),
      audio_south: emptyBreakdown(),
    };

    const jobRows = raw
      .prepare(
        `SELECT j.*, p.name as product_name
         FROM product_asset_jobs j
         LEFT JOIN products p ON p.id = j.product_id
         WHERE j.company_id = ?
         ORDER BY j.updated_at DESC, j.id DESC`
      )
      .all(companyId) as Array<Record<string, unknown>>;

    const productJobStates = new Map<string, Set<string>>();
    const errors: CompanyAssetProgressSnapshot['errors'] = [];

    for (const r of jobRows) {
      const assetType = String(r.asset_type) as ProductAssetType;
      const status = String(r.status) as ProductAssetJobStatus;
      const nextRetryAt = r.next_retry_at ? String(r.next_retry_at) : null;
      const lastErrorCode = String(r.last_error_code || '');
      const bucket = byAssetType[assetType];
      if (!bucket) continue;

      let key: keyof AssetProgressStatusBreakdown;
      if (status === 'pending' && nextRetryAt && nextRetryAt > nowIso) {
        key = 'retryWait';
      } else if (status === 'cancelled' && lastErrorCode === 'STALE_CONTENT_HASH') {
        key = 'superseded';
      } else {
        key = status;
      }
      overall[key]++;
      bucket[key]++;

      const pid = String(r.product_id);
      if (!productJobStates.has(pid)) productJobStates.set(pid, new Set());
      if (status !== 'cancelled') {
        productJobStates.get(pid)!.add(status);
      }

      if ((status === 'failed' || status === 'paused') && errors.length < 25) {
        errors.push({
          jobId: String(r.id),
          productId: pid,
          productName: String(r.product_name || pid),
          assetType,
          status,
          errorCode: lastErrorCode || 'UNKNOWN',
          errorMessage: String(r.last_error_message || ''),
          attemptCount: Number(r.attempt_count ?? 0),
          maxAttempts: Number(r.max_attempts ?? 3),
          updatedAt: String(r.updated_at || ''),
        });
      }
    }

    let readyProducts = 0;
    let processingProducts = 0;
    let failedProducts = 0;
    const activeProdRows = raw
      .prepare("SELECT id FROM products WHERE company_id = ? AND status = 'active'")
      .all(companyId) as Array<{ id: string }>;
    for (const p of activeProdRows) {
      const states = productJobStates.get(p.id);
      if (!states || states.size === 0) continue;
      if (states.has('failed') || states.has('paused')) {
        failedProducts++;
      } else if (states.has('pending') || states.has('processing')) {
        processingProducts++;
      } else if (states.has('ready')) {
        readyProducts++;
      }
    }

    return {
      companyId,
      maxProducts,
      activeProducts,
      remainingQuota,
      unallocatedOverflowCount,
      overall,
      byAssetType,
      productCounts: {
        totalActive: activeProducts,
        ready: readyProducts,
        processing: processingProducts,
        failed: failedProducts,
      },
      errors,
    };
  }

  retryFailedCompanyAssets(
    companyId: string,
    opts?: { productIds?: string[]; assetTypes?: ProductAssetType[]; isKilled?: boolean }
  ): { retriedCount: number } {
    if (opts?.isKilled) {
      const err = new Error('Hệ thống xử lý tài nguyên đang tạm khóa (kill switch).') as Error & {
        statusCode?: number;
      };
      err.statusCode = 409;
      throw err;
    }
    const raw = this.db.rawDb;
    const clauses = ["company_id = ?", "status = 'failed'"];
    const params: string[] = [companyId];
    if (opts?.productIds && opts.productIds.length > 0) {
      clauses.push(`product_id IN (${opts.productIds.map(() => '?').join(',')})`);
      params.push(...opts.productIds);
    }
    if (opts?.assetTypes && opts.assetTypes.length > 0) {
      clauses.push(`asset_type IN (${opts.assetTypes.map(() => '?').join(',')})`);
      params.push(...opts.assetTypes);
    }
    const res = raw
      .prepare(
        `UPDATE product_asset_jobs
         SET status = 'pending',
             attempt_count = 0,
             next_retry_at = NULL,
             lease_owner = NULL,
             lease_expires_at = NULL,
             last_error_code = NULL,
             last_error_message = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE ${clauses.join(' AND ')}`
      )
      .run(...params);
    return { retriedCount: Number(res.changes || 0) };
  }
}

export class PostgresAssetJobOutboxAdapter {
  constructor(private readonly pg: PostgresQueryable) {}

  async ensureTable(): Promise<void> {
    await this.pg.query(`
      CREATE TABLE IF NOT EXISTS expo_v28_product_asset_jobs (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        asset_type TEXT NOT NULL,
        status TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        source_url TEXT NOT NULL DEFAULT '',
        target_key TEXT NOT NULL DEFAULT '',
        priority INTEGER NOT NULL DEFAULT 100,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        next_retry_at TEXT,
        lease_owner TEXT,
        lease_expires_at TEXT,
        last_error_code TEXT,
        last_error_message TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT
      );
    `);
  }

  async upsertJobs(jobs: ProductAssetJob[]): Promise<void> {
    for (const job of jobs) {
      await this.pg.query(
        `INSERT INTO expo_v28_product_asset_jobs (
          id, company_id, product_id, asset_type, status, content_hash,
          source_url, target_key, priority, attempt_count, max_attempts,
          next_retry_at, lease_owner, lease_expires_at, last_error_code,
          last_error_message, created_at, updated_at, completed_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          content_hash = EXCLUDED.content_hash,
          source_url = EXCLUDED.source_url,
          target_key = EXCLUDED.target_key,
          attempt_count = EXCLUDED.attempt_count,
          next_retry_at = EXCLUDED.next_retry_at,
          lease_owner = EXCLUDED.lease_owner,
          lease_expires_at = EXCLUDED.lease_expires_at,
          last_error_code = EXCLUDED.last_error_code,
          last_error_message = EXCLUDED.last_error_message,
          updated_at = EXCLUDED.updated_at,
          completed_at = EXCLUDED.completed_at`,
        [
          job.id,
          job.companyId,
          job.productId,
          job.assetType,
          job.status,
          job.contentHash,
          job.sourceUrl,
          job.targetKey,
          job.priority,
          job.attemptCount,
          job.maxAttempts,
          job.nextRetryAt,
          job.leaseOwner,
          job.leaseExpiresAt,
          job.lastErrorCode,
          job.lastErrorMessage,
          job.createdAt,
          job.updatedAt,
          job.completedAt,
        ]
      );
    }
  }

  async loadActiveJobs(companyId?: string): Promise<ProductAssetJob[]> {
    const res = companyId
      ? await this.pg.query(
          `SELECT * FROM expo_v28_product_asset_jobs WHERE company_id = $1 AND status IN ('pending','processing','paused') ORDER BY priority ASC, created_at ASC`,
          [companyId]
        )
      : await this.pg.query(
          `SELECT * FROM expo_v28_product_asset_jobs WHERE status IN ('pending','processing','paused') ORDER BY priority ASC, created_at ASC`
        );
    return res.rows.map(mapJobRow);
  }
}

export async function syncOutboxToPostgres(
  db: V28CatalogDatabase,
  adapter: PostgresAssetJobOutboxAdapter,
  companyId?: string
): Promise<number> {
  await adapter.ensureTable();
  const rows = companyId
    ? (db.rawDb
        .prepare('SELECT * FROM product_asset_jobs WHERE company_id = ?')
        .all(companyId) as Array<Record<string, unknown>>)
    : (db.rawDb.prepare('SELECT * FROM product_asset_jobs').all() as Array<Record<string, unknown>>);
  const jobs = rows.map(mapJobRow);
  await adapter.upsertJobs(jobs);
  return jobs.length;
}

export async function restoreOutboxFromPostgres(
  db: V28CatalogDatabase,
  adapter: PostgresAssetJobOutboxAdapter
): Promise<number> {
  const jobs = await adapter.loadActiveJobs();
  if (jobs.length === 0) return 0;
  db.runInTransaction(() => {
    const stmt = db.rawDb.prepare(
      `INSERT INTO product_asset_jobs (
        id, company_id, product_id, asset_type, status, content_hash,
        source_url, target_key, priority, attempt_count, max_attempts,
        next_retry_at, lease_owner, lease_expires_at, last_error_code,
        last_error_message, created_at, updated_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        target_key = excluded.target_key,
        attempt_count = excluded.attempt_count,
        next_retry_at = excluded.next_retry_at,
        lease_owner = excluded.lease_owner,
        lease_expires_at = excluded.lease_expires_at,
        last_error_code = excluded.last_error_code,
        last_error_message = excluded.last_error_message,
        updated_at = excluded.updated_at,
        completed_at = excluded.completed_at
      WHERE product_asset_jobs.status NOT IN ('ready', 'cancelled', 'failed')
        AND excluded.updated_at >= product_asset_jobs.updated_at`
    );
    for (const j of jobs) {
      stmt.run(
        j.id,
        j.companyId,
        j.productId,
        j.assetType,
        j.status,
        j.contentHash,
        j.sourceUrl,
        j.targetKey,
        j.priority,
        j.attemptCount,
        j.maxAttempts,
        j.nextRetryAt,
        j.leaseOwner,
        j.leaseExpiresAt,
        j.lastErrorCode,
        j.lastErrorMessage,
        j.createdAt,
        j.updatedAt,
        j.completedAt
      );
    }
  });
  return jobs.length;
}
