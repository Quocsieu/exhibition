import type { V28CatalogDatabase } from '../database/v28Database.js';
import type { V28ImageAssetWorker } from './v28ImageAssetWorker.js';
import type { V28DualVoiceAudioWorker } from './v28DualVoiceAudioWorker.js';
import { isAutoAssetWorkerEnabled } from './v28ProductAssetLifecycleService.js';

export interface LeaseRecoverySummary {
  reclaimedToPending: number;
  markedFailedMaxAttempts: number;
}

export interface CompanyAiUsageSummary {
  totalCalls: number;
  totalEstimatedCostUsd: number;
  totalPromptTokens: number;
}

export class V28AssetLifecycleCoordinator {
  private killed = false;
  private shuttingDown = false;
  private inFlightTick: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private tickCount = 0;
  private onBoothPlacementsFlushed?: (placed: Array<{ id: string; boothId: string; companyId: string; addedCount: number }>) => void;

  constructor(
    private readonly db: V28CatalogDatabase,
    private readonly imageWorker: V28ImageAssetWorker,
    private readonly audioWorker: V28DualVoiceAudioWorker
  ) {}

  setOnBoothPlacementsFlushed(
    cb: (placed: Array<{ id: string; boothId: string; companyId: string; addedCount: number }>) => void
  ): void {
    this.onBoothPlacementsFlushed = cb;
  }

  isKilled(): boolean {
    return this.killed;
  }

  getTickCount(): number {
    return this.tickCount;
  }

  pauseAll(): void {
    this.killed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  resume(): void {
    this.killed = false;
  }

  /**
   * Reclaims processing jobs whose lease has expired (crash or hung worker).
   */
  reclaimExpiredLeases(nowIso = new Date().toISOString()): LeaseRecoverySummary {
    return this.db.runInTransaction(() => {
      const expired = this.db.rawDb
        .prepare(
          `SELECT id, attempt_count, max_attempts FROM product_asset_jobs
           WHERE status = 'processing' AND lease_expires_at IS NOT NULL AND lease_expires_at <= ?`
        )
        .all(nowIso) as Array<{ id: string; attempt_count: number; max_attempts: number }>;

      let reclaimedToPending = 0;
      let markedFailedMaxAttempts = 0;
      for (const row of expired) {
        if (row.attempt_count >= row.max_attempts) {
          this.db.rawDb
            .prepare(
              `UPDATE product_asset_jobs
               SET status = 'failed',
                   lease_owner = NULL,
                   lease_expires_at = NULL,
                   last_error_code = 'LEASE_EXPIRED_MAX_ATTEMPTS',
                   last_error_message = 'Hết thời gian xử lý và đã vượt số lần thử tối đa.',
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`
            )
            .run(row.id);
          markedFailedMaxAttempts++;
        } else {
          this.db.rawDb
            .prepare(
              `UPDATE product_asset_jobs
               SET status = 'pending',
                   lease_owner = NULL,
                   lease_expires_at = NULL,
                   last_error_code = 'LEASE_EXPIRED_RECLAIMED',
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`
            )
            .run(row.id);
          reclaimedToPending++;
        }
      }
      return { reclaimedToPending, markedFailedMaxAttempts };
    });
  }

  /**
   * Called on server startup: reclaims ALL interrupted 'processing' jobs left behind by an unexpected crash.
   */
  recoverInterruptedJobsOnStartup(): LeaseRecoverySummary {
    return this.db.runInTransaction(() => {
      const interrupted = this.db.rawDb
        .prepare(
          `SELECT id, attempt_count, max_attempts FROM product_asset_jobs
           WHERE status = 'processing'`
        )
        .all() as Array<{ id: string; attempt_count: number; max_attempts: number }>;

      let reclaimedToPending = 0;
      let markedFailedMaxAttempts = 0;
      for (const row of interrupted) {
        if (row.attempt_count >= row.max_attempts) {
          this.db.rawDb
            .prepare(
              `UPDATE product_asset_jobs
               SET status = 'failed',
                   lease_owner = NULL,
                   lease_expires_at = NULL,
                   last_error_code = 'CRASH_MAX_ATTEMPTS',
                   last_error_message = 'Tiến trình dừng đột ngột và đã hết số lần thử lại.',
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`
            )
            .run(row.id);
          markedFailedMaxAttempts++;
        } else {
          this.db.rawDb
            .prepare(
              `UPDATE product_asset_jobs
               SET status = 'pending',
                   lease_owner = NULL,
                   lease_expires_at = NULL,
                   last_error_code = 'CRASH_RECOVERED',
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`
            )
            .run(row.id);
          reclaimedToPending++;
        }
      }
      return { reclaimedToPending, markedFailedMaxAttempts };
    });
  }

  resumePausedJobs(companyId?: string): number {
    const res = companyId
      ? this.db.rawDb
          .prepare(
            `UPDATE product_asset_jobs
             SET status = 'pending', next_retry_at = NULL, updated_at = CURRENT_TIMESTAMP
             WHERE company_id = ? AND status = 'paused'`
          )
          .run(companyId)
      : this.db.rawDb
          .prepare(
            `UPDATE product_asset_jobs
             SET status = 'pending', next_retry_at = NULL, updated_at = CURRENT_TIMESTAMP
             WHERE status = 'paused'`
          )
          .run();
    return Number(res.changes || 0);
  }

  getCompanyAiUsageSummary(companyId: string): CompanyAiUsageSummary {
    const row = this.db.rawDb
      .prepare(
        `SELECT COUNT(*) as totalCalls,
                COALESCE(SUM(estimated_cost_usd), 0) as totalCost,
                COALESCE(SUM(prompt_tokens), 0) as totalTokens
         FROM ai_usage_logs
         WHERE company_id = ? AND mode = 'tts_auto_lifecycle'`
      )
      .get(companyId) as { totalCalls: number; totalCost: number; totalTokens: number } | undefined;
    return {
      totalCalls: Number(row?.totalCalls || 0),
      totalEstimatedCostUsd: Number(row?.totalCost || 0),
      totalPromptTokens: Number(row?.totalTokens || 0),
    };
  }

  /**
   * Executes one bounded coordinator pass (no busy-loop). Respects kill switch & shutdown.
   */
  async runTick(opts?: { companyId?: string; audioRequestPacingMs?: number }): Promise<{
    skippedDueToKillOrShutdown: boolean;
    reclaimed: LeaseRecoverySummary;
  }> {
    if (this.killed || this.shuttingDown) {
      return {
        skippedDueToKillOrShutdown: true,
        reclaimed: { reclaimedToPending: 0, markedFailedMaxAttempts: 0 },
      };
    }
    this.tickCount++;
    const reclaimed = this.reclaimExpiredLeases();
    await this.imageWorker.processPendingBatch({ companyId: opts?.companyId, limit: 10 });
    if (!this.killed && !this.shuttingDown) {
      await this.audioWorker.processPendingBatch({
        companyId: opts?.companyId,
        limit: 5,
        requestPacingMs: opts?.audioRequestPacingMs,
      });
    }
    const flushed = this.db.flushReadyBoothPlacements();
    if (flushed.length > 0) {
      this.onBoothPlacementsFlushed?.(flushed);
    }
    return { skippedDueToKillOrShutdown: false, reclaimed };
  }

  /**
   * Event-driven scheduler: only schedules a timer if AUTO_ASSET_WORKER_ENABLED=true and pending jobs exist.
   * Never busy-loops when queue is empty.
   */
  notifyNewWork(): boolean {
    if (!isAutoAssetWorkerEnabled() || this.killed || this.shuttingDown || this.timer) {
      return false;
    }
    const pendingRow = this.db.rawDb
      .prepare(`SELECT COUNT(*) as cnt FROM product_asset_jobs WHERE status = 'pending'`)
      .get() as { cnt: number } | undefined;
    if (!pendingRow || Number(pendingRow.cnt) === 0) {
      return false;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.inFlightTick = this.runTick()
        .then(() => undefined)
        .finally(() => {
          this.inFlightTick = null;
          this.notifyNewWork();
        });
    }, 50);
    this.timer.unref?.();
    return true;
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlightTick) {
      await this.inFlightTick;
    }
  }
}
