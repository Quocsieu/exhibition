import crypto from 'node:crypto';
import type { V28CatalogDatabase } from '../../../database/v28Database.js';
import type { V28AudioCacheService } from '../audioCacheService.js';
import type { V28VoiceApprovalService } from './voiceApprovalService.js';
import type { TtsProviderError, TtsProviderId, TtsQuotaMetadata } from './ttsTypes.js';
import { resolveRegionalVoicePreset, type RegionalVoiceId } from './regionalVoicePresets.js';

export interface BatchEstimateResult {
  totalTargets: number;
  skippedAlreadyReady: number;
  skippedManualUploaded: number;
  totalCharacters: number;
  estimatedDurationSec: number;
  estimatedCostNote: string;
  concurrency: number;
  voiceApproved: boolean;
  approvedConfigSignature: string | null;
  targets: Array<{
    entityType: 'product' | 'booth' | 'welcome';
    entityId: string;
    slotKey: string;
    label: string;
    chars: number;
    reason: 'missing' | 'needs_update' | 'failed';
    logicalVoiceId?: RegionalVoiceId;
  }>;
}

export interface BatchJobErrorItem {
  entityType: string;
  entityId: string;
  label: string;
  error: string;
}

export interface AudioBatchJobStatus {
  jobId: string;
  status: 'queued' | 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';
  totalItems: number;
  completedItems: number;
  succeededItems: number;
  failedItems: number;
  skippedItems: number;
  concurrency: number;
  providerOverride: string;
  voiceId: string;
  logicalVoiceId: string;
  modelId: string;
  speed: number;
  style: string;
  configSignature: string;
  entityType: string;
  companyId: string;
  approvalId: string;
  pauseReason: string;
  createdBy: string;
  errors: BatchJobErrorItem[];
  pendingItems: Array<{ entityType: string; entityId: string; slotKey: string; label: string }>;
  quotaMetadata: TtsQuotaMetadata | null;
  workerPid: number;
  requestPacingMs: number;
  hardLimit: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Bounded-concurrency background batch audio generator with:
 * - Backend-enforced Voice Approval gate (Phase 1.1.3)
 * - Trial sizes (1, 5, 10, selected entityIds, or all)
 * - Skips already-valid audio and NEVER overwrites RECORDED/uploaded recordings
 * - Strict NO-SILENT-FALLBACK: pauses batch immediately on quota/rate-limit or fatal provider error
 * - Persistent SQLite job recovery, dual-voice context persistence & cancellation
 */
export class V28AudioBatchManager {
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(
    private readonly v28Db: V28CatalogDatabase,
    private readonly audioCacheService: V28AudioCacheService,
    private readonly voiceApprovalService: V28VoiceApprovalService
  ) {
    this.recoverInterruptedJobs();
  }

  private get db() {
    return this.v28Db.getConnection();
  }

  private isPidAlive(pid: number): boolean {
    if (!Number.isInteger(pid) || pid <= 0) return false;
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Startup & pre-flight recovery for batch jobs left in 'running'/'queued' after a crash or restart.
   * Never touches jobs owned by an active controller in this process or a live external worker PID.
   * Zero TTS calls are ever made during recovery.
   */
  public recoverInterruptedJobs(): { recoveredCount: number; recoveredJobIds: string[] } {
    const rows = this.db
      .prepare(`SELECT job_id, worker_pid FROM audio_batch_jobs WHERE status IN ('running', 'queued')`)
      .all() as Array<{ job_id: string; worker_pid?: number }>;

    const recoveredJobIds: string[] = [];
    const nowIso = new Date().toISOString();

    for (const row of rows) {
      const jobId = String(row.job_id);
      if (this.activeControllers.has(jobId)) continue;
      const workerPid = Number(row.worker_pid || 0);
      if (workerPid > 0 && workerPid !== process.pid && this.isPidAlive(workerPid)) {
        continue;
      }
      this.db
        .prepare(
          `UPDATE audio_batch_jobs
           SET status = 'paused',
               worker_pid = 0,
               pause_reason = CASE
                 WHEN pause_reason = '' THEN 'Tiến trình batch bị gián đoạn do Backend khởi động lại hoặc dừng đột ngột; sẵn sàng tiếp tục thủ công.'
                 ELSE pause_reason
               END,
               updated_at = ?
           WHERE job_id = ? AND status IN ('running', 'queued')`
        )
        .run(nowIso, jobId);
      recoveredJobIds.push(jobId);
    }

    return { recoveredCount: recoveredJobIds.length, recoveredJobIds };
  }

  private hasActiveBatchWorker(): boolean {
    if (this.activeControllers.size > 0) return true;
    this.recoverInterruptedJobs();
    const aliveRow = this.db
      .prepare(`SELECT job_id, worker_pid FROM audio_batch_jobs WHERE status = 'running' LIMIT 1`)
      .get() as { job_id: string; worker_pid?: number } | undefined;
    if (!aliveRow) return false;
    const pid = Number(aliveRow.worker_pid || 0);
    return pid > 0 && pid !== process.pid && this.isPidAlive(pid);
  }

  public estimateBatch(options?: {
    entityType?: 'product' | 'booth' | 'welcome' | 'all';
    companyId?: string;
    entityIds?: string[];
    occupiedBoothIds?: string[];
    includeNeedsUpdate?: boolean;
    onlyMissing?: boolean;
    limit?: number;
    providerOverride?: TtsProviderId;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
    logicalVoiceId?: RegionalVoiceId;
  }): BatchEstimateResult {
    const scope = options?.entityType || 'product';
    const includeNeedsUpdate = options?.includeNeedsUpdate !== false;
    const onlyMissing = Boolean(options?.onlyMissing);
    const maxItems =
      options?.limit !== undefined && Number.isFinite(options.limit)
        ? Math.max(1, Math.min(5000, Math.floor(options.limit)))
        : Number.POSITIVE_INFINITY;
    const selectedSet =
      Array.isArray(options?.entityIds) && options.entityIds.length > 0
        ? new Set(options.entityIds.map((id) => id.trim()).filter(Boolean))
        : null;
    const occupiedBoothSet =
      !selectedSet && Array.isArray(options?.occupiedBoothIds) && options.occupiedBoothIds.length > 0
        ? new Set(options.occupiedBoothIds.map((id) => id.trim()).filter(Boolean))
        : null;

    const items = this.audioCacheService.listAllAdminAudioItems({
      entityType: scope,
      companyId: options?.companyId,
      logicalVoiceId: options?.logicalVoiceId,
    });

    const targets: BatchEstimateResult['targets'] = [];
    let skippedAlreadyReady = 0;
    let skippedManualUploaded = 0;
    let totalCharacters = 0;

    for (const item of items) {
      if (selectedSet && !selectedSet.has(item.entityId)) continue;
      // Skip empty booth slots when occupiedBoothIds is provided (focus batch on active booths with products!)
      if (occupiedBoothSet && item.entityType === 'booth' && !occupiedBoothSet.has(item.entityId)) {
        continue;
      }
      // NEVER overwrite RECORDED mode or uploaded audio during batch!
      if (item.audioMode === 'RECORDED' || item.sourceType === 'uploaded') {
        skippedManualUploaded++;
        continue;
      }
      if (item.status === 'ready' && !item.needsUpdate) {
        skippedAlreadyReady++;
        continue;
      }
      if (onlyMissing && item.status !== 'missing') {
        skippedAlreadyReady++;
        continue;
      }
      if (!includeNeedsUpdate && item.status === 'needs_update') {
        skippedAlreadyReady++;
        continue;
      }
      const transcript = (item.transcript || item.defaultTranscript || '').trim();
      if (!transcript) continue;
      if (targets.length >= maxItems) break;

      const reason: 'missing' | 'needs_update' | 'failed' =
        item.status === 'needs_update'
          ? 'needs_update'
          : item.status === 'failed'
            ? 'failed'
            : 'missing';
      targets.push({
        entityType: item.entityType,
        entityId: item.entityId,
        slotKey: item.slotKey,
        label: item.entityName,
        chars: transcript.length,
        reason,
      });
      totalCharacters += transcript.length;
    }

    // Prioritize welcome & booth greetings before individual products so every booth has instant AI voice first
    const entityPriority: Record<'welcome' | 'booth' | 'product', number> = {
      welcome: 0,
      booth: 1,
      product: 2,
    };
    targets.sort((a, b) => entityPriority[a.entityType] - entityPriority[b.entityType]);

    const cfg = this.audioCacheService.ttsService.getConfigSnapshot();
    const approved = this.voiceApprovalService.getApprovedConfig({
      provider: options?.providerOverride,
      modelId: options?.modelId,
      voiceId: options?.voiceId,
      speed: options?.speed,
      style: options?.style,
    });
    // ~15 Vietnamese chars/sec speaking pace
    const estimatedDurationSec = Math.round((totalCharacters / 15) * 10) / 10;
    const estimatedCostNote =
      targets.length === 0
        ? 'Không có mục nào cần tạo mới.'
        : `Ước tính ${targets.length} sản phẩm (~${totalCharacters.toLocaleString('vi-VN')} ký tự, ~${estimatedDurationSec}s audio). Chi phí thực tế phụ thuộc bảng giá hiện hành của provider đã duyệt.`;

    return {
      totalTargets: targets.length,
      skippedAlreadyReady,
      skippedManualUploaded,
      totalCharacters,
      estimatedDurationSec,
      estimatedCostNote,
      concurrency: cfg.batchConcurrency,
      voiceApproved: Boolean(approved),
      approvedConfigSignature: approved?.configSignature ?? null,
      targets,
    };
  }

  private isQuotaOrRateLimitError(err: unknown): boolean {
    const msg = String((err as Error)?.message || '').toLowerCase();
    const kind = String((err as { kind?: string })?.kind || '').toLowerCase();
    const statusCode = Number((err as { statusCode?: number })?.statusCode || 0);
    return (
      kind === 'quota_exhausted' ||
      kind === 'rate_limit' ||
      statusCode === 429 ||
      msg.includes('http 429') ||
      msg.includes('quota_exhausted') ||
      msg.includes('rate_limit') ||
      msg.includes('quota exceeded')
    );
  }

  private isFatalProviderError(err: unknown): boolean {
    if (this.isQuotaOrRateLimitError(err)) return true;
    const msg = String((err as Error)?.message || '').toLowerCase();
    const kind = String((err as { kind?: string })?.kind || '').toLowerCase();
    return (
      kind === 'permission_denied' ||
      kind === 'config_missing' ||
      kind === 'disabled' ||
      kind === 'budget_exceeded' ||
      msg.includes('permission_denied') ||
      msg.includes('config_missing') ||
      msg.includes('budget_exceeded') ||
      msg.includes('http 401') ||
      msg.includes('http 403') ||
      msg.includes('unauthenticated')
    );
  }

  private async sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
    if (ms <= 0 || signal.aborted) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  public startBatch(params: {
    confirmed: boolean;
    entityType?: 'product' | 'booth' | 'welcome' | 'all';
    companyId?: string;
    entityIds?: string[];
    occupiedBoothIds?: string[];
    includeNeedsUpdate?: boolean;
    onlyMissing?: boolean;
    configSignature?: string;
    approvalId?: string;
    providerOverride?: TtsProviderId;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
    logicalVoiceId?: RegionalVoiceId;
    concurrency?: number;
    requestPacingMs?: number;
    createdBy?: string;
    limit?: number;
  }): AudioBatchJobStatus {
    if (!params.confirmed) {
      const err = new Error(
        'Vui lòng xác nhận chạy tạo audio hàng loạt trước khi bắt đầu (confirmed=true).'
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    // Prevent two conflicting batch jobs from running simultaneously
    if (this.hasActiveBatchWorker()) {
      const err = new Error(
        'Đang có một tiến trình tạo audio hàng loạt chạy nền. Vui lòng chờ hoàn tất hoặc hủy tiến trình hiện tại trước khi tạo mới.'
      ) as Error & { statusCode?: number };
      err.statusCode = 409;
      throw err;
    }

    // Phase 1.1.3 & 1.3.2: Backend-enforced Voice Approval gate!
    // Supports resolving directly by approved `configSignature` (so Admin UI never picks a provider),
    // while preserving backward compatibility with explicit provider/voiceId lookup.
    let approved = params.configSignature
      ? this.voiceApprovalService.getApprovalBySignature(params.configSignature)
      : null;
    if (approved && approved.status !== 'approved') {
      approved = null;
    }
    if (!approved && !params.configSignature) {
      approved = this.voiceApprovalService.getApprovedConfig({
        provider: params.providerOverride,
        modelId: params.modelId,
        voiceId: params.voiceId,
        speed: params.speed,
        style: params.style,
      });
    }
    if (!approved) {
      const err = new Error(
        'VOICE_APPROVAL_REQUIRED: Cấu hình giọng đọc này chưa được tạo mẫu và xác nhận duyệt. Vui lòng tạo mẫu, nghe thử và bấm "Xác nhận duyệt giọng mẫu này" trước khi tạo hàng loạt.'
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    const estimate = this.estimateBatch({
      entityType: params.entityType,
      companyId: params.companyId,
      entityIds: params.entityIds,
      occupiedBoothIds: params.occupiedBoothIds,
      includeNeedsUpdate: params.includeNeedsUpdate,
      onlyMissing: params.onlyMissing,
      limit: params.limit,
      providerOverride: approved.provider,
      modelId: approved.modelId,
      voiceId: approved.voiceId,
      speed: approved.speed,
      style: approved.style,
      logicalVoiceId: params.logicalVoiceId,
    });

    const cfg = this.audioCacheService.ttsService.getConfigSnapshot();
    const requestedConcurrency = Math.max(
      1,
      Math.min(5, Math.floor(params.concurrency ?? cfg.batchConcurrency))
    );
    // Unofficial Edge CLI consumer endpoint throttles/drops concurrent bursts -> cap to 1 safely
    const concurrency =
      approved.provider === 'edge' && !cfg.azureSpeechKey ? 1 : requestedConcurrency;
    const jobId = `batch-${crypto.randomBytes(6).toString('hex')}`;
    const nowIso = new Date().toISOString();

    const initialStatus: AudioBatchJobStatus['status'] =
      estimate.totalTargets === 0 ? 'completed' : 'running';
    const requestPacingMs = Math.max(
      0,
      Math.floor(params.requestPacingMs ?? Number(process.env.TTS_BATCH_PACING_MS || 0))
    );
    const hardLimit =
      typeof params.limit === 'number' && Number.isFinite(params.limit) && params.limit > 0
        ? Math.floor(params.limit)
        : 0;
    const pendingSnapshot = estimate.targets.map((t) => ({
      entityType: t.entityType,
      entityId: t.entityId,
      slotKey: t.slotKey,
      label: t.label,
    }));

    this.db
      .prepare(
        `INSERT INTO audio_batch_jobs (
          job_id, status, total_items, completed_items, succeeded_items, failed_items, skipped_items,
          concurrency, provider_override, voice_id, logical_voice_id, model_id, speed, style,
          config_signature, entity_type, company_id, approval_id, pause_reason, created_by,
          errors_json, pending_items_json, quota_metadata_json, worker_pid, request_pacing_ms, hard_limit,
          created_at, updated_at
        ) VALUES (?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, '[]', ?, '{}', ?, ?, ?, ?, ?)`
      )
      .run(
        jobId,
        initialStatus,
        estimate.totalTargets,
        estimate.skippedAlreadyReady + estimate.skippedManualUploaded,
        concurrency,
        approved.provider,
        approved.voiceId,
        params.logicalVoiceId || '',
        approved.modelId,
        approved.speed,
        approved.style,
        approved.configSignature,
        params.entityType || 'product',
        params.companyId || '',
        approved.approvalId,
        params.createdBy || 'admin',
        JSON.stringify(pendingSnapshot),
        estimate.totalTargets === 0 ? 0 : process.pid,
        requestPacingMs,
        hardLimit,
        nowIso,
        nowIso
      );

    if (estimate.totalTargets > 0) {
      const controller = new AbortController();
      this.activeControllers.set(jobId, controller);

      void this.executeJob({
        jobId,
        targets: estimate.targets,
        concurrency,
        requestPacingMs,
        approvedProvider: approved.provider,
        approvedModelId: approved.modelId,
        approvedVoiceId: approved.voiceId,
        approvedSpeed: approved.speed,
        approvedStyle: approved.style,
        logicalVoiceId: params.logicalVoiceId,
        signal: controller.signal,
      }).finally(() => {
        this.activeControllers.delete(jobId);
      });
    }

    return this.getJob(jobId)!;
  }

  private async executeJob(params: {
    jobId: string;
    targets: BatchEstimateResult['targets'];
    concurrency: number;
    requestPacingMs?: number;
    approvedProvider: TtsProviderId;
    approvedModelId: string;
    approvedVoiceId: string;
    approvedSpeed: number;
    approvedStyle: string;
    logicalVoiceId?: RegionalVoiceId;
    signal: AbortSignal;
    initialCompleted?: number;
    initialSucceeded?: number;
    isResume?: boolean;
  }): Promise<void> {
    let cursor = 0;
    let completed = params.initialCompleted ?? 0;
    let succeeded = params.initialSucceeded ?? 0;
    let failed = 0;
    let consecutiveTransientFailures = 0;
    let pausedByProviderError = false;
    let pauseReason = '';
    let quotaMetadata: TtsQuotaMetadata | null = null;
    const settledTargetIndices = new Set<number>();
    const errors: BatchJobErrorItem[] = [];
    const isTestEnv = Boolean(process.env.VITEST);
    const maxTransientRetries =
      process.env.TTS_BATCH_MAX_RETRIES !== undefined && Number.isFinite(Number(process.env.TTS_BATCH_MAX_RETRIES))
        ? Math.max(0, Math.floor(Number(process.env.TTS_BATCH_MAX_RETRIES)))
        : 2;
    const pacingMs =
      params.requestPacingMs && params.requestPacingMs > 0
        ? params.requestPacingMs
        : params.approvedProvider === 'edge' && !isTestEnv
          ? 250
          : 0;

    const buildPendingSnapshot = () =>
      params.targets
        .filter((_, i) => !settledTargetIndices.has(i))
        .map((t) => ({
          entityType: t.entityType,
          entityId: t.entityId,
          slotKey: t.slotKey,
          label: t.label,
          logicalVoiceId: t.logicalVoiceId,
        }));

    const persistProgress = (status?: AudioBatchJobStatus['status']) => {
      const clearWorkerPid =
        status === 'paused' || status === 'completed' || status === 'cancelled' || status === 'failed';
      this.db
        .prepare(
          `UPDATE audio_batch_jobs
           SET status = COALESCE(?, status),
               completed_items = ?,
               succeeded_items = ?,
               failed_items = ?,
               pause_reason = ?,
               errors_json = ?,
               pending_items_json = ?,
               quota_metadata_json = ?,
               worker_pid = CASE WHEN ? = 1 THEN 0 ELSE worker_pid END,
               updated_at = ?
           WHERE job_id = ?`
        )
        .run(
          status ?? null,
          completed,
          succeeded,
          failed,
          pauseReason,
          JSON.stringify(errors.slice(0, 100)),
          JSON.stringify(buildPendingSnapshot()),
          JSON.stringify(quotaMetadata || {}),
          clearWorkerPid ? 1 : 0,
          new Date().toISOString(),
          params.jobId
        );
    };

    const worker = async () => {
      while (!params.signal.aborted && !pausedByProviderError) {
        const idx = cursor++;
        if (idx >= params.targets.length) break;
        const target = params.targets[idx];

        let itemOk = false;
        let lastErr = '';
        let fatalErr = false;
        let quotaErr = false;
        let lastQuotaMeta: TtsQuotaMetadata | undefined;

        try {
          const adminItem = this.audioCacheService.getAdminAudioItem(
            target.entityType,
            target.entityId,
            target.slotKey
          );
          if (adminItem?.audioMode === 'RECORDED' || adminItem?.sourceType === 'uploaded') {
            continue;
          }
          const transcript = (adminItem?.transcript || adminItem?.defaultTranscript || '').trim();
          if (!transcript) {
            throw new Error('Nội dung giới thiệu trống.');
          }

          for (let attempt = 0; attempt <= maxTransientRetries; attempt++) {
            if (params.signal.aborted || pausedByProviderError) break;
            try {
              const targetLogicalVoice = target.logicalVoiceId ?? params.logicalVoiceId;
              const targetPreset = targetLogicalVoice ? resolveRegionalVoicePreset(targetLogicalVoice) : null;
              const effectiveModelId = targetPreset ? targetPreset.modelId : params.approvedModelId;
              const effectiveVoiceId = targetPreset ? targetPreset.providerVoiceId : params.approvedVoiceId;
              const effectiveStyle = targetPreset ? targetPreset.style : params.approvedStyle;
              // Strict NO-SILENT-FALLBACK: only use the exact approved provider/model/voice!
              await this.audioCacheService.generateAdminAudio({
                entityType: target.entityType,
                entityId: target.entityId,
                slotKey: target.slotKey,
                transcript,
                preferredProvider: params.approvedProvider,
                modelId: effectiveModelId,
                voiceId: effectiveVoiceId,
                speed: params.approvedSpeed,
                style: effectiveStyle,
                logicalVoiceId: targetLogicalVoice,
                allowFallback: false,
                bypassPermissionCooldown: Boolean(params.isResume && idx === 0 && attempt === 0),
                signal: params.signal,
              });

              // Ensure booth batch also prepares `company_intro` and `closing` slots with the EXACT same
              // approved voice so `voiceReadiness.ready === true` (ONE BOOTH - ONE VOICE, instant AUDIO_TTS!)
              if (target.entityType === 'booth' && target.slotKey === 'welcome' && !params.signal.aborted) {
                const boothRow = this.v28Db.getBoothById(target.entityId);
                if (boothRow) {
                  const extraBoothSlots: Array<{ slotKey: string; text: string }> = [
                    {
                      slotKey: 'company_intro',
                      text: `${boothRow.companyName || boothRow.name} mang đến giải pháp thuộc nhóm ${boothRow.category || 'triển lãm'}. ${boothRow.description || 'Quý khách có thể xem chi tiết các sản phẩm trưng bày tại gian hàng hoặc đặt câu hỏi trực tiếp cho tôi.'}`,
                    },
                    {
                      slotKey: 'closing',
                      text: `Cảm ơn quý khách đã tham quan gian hàng ${boothRow.name} của ${boothRow.companyName || boothRow.name}. Nếu quý khách cần tư vấn thêm về sản phẩm, vui lòng chuyển sang tab Chat để trò chuyện trực tiếp với tôi.`,
                    },
                  ];
                  for (const extra of extraBoothSlots) {
                    if (params.signal.aborted) break;
                    const existingExtra = await this.audioCacheService.resolveAudioFirst({
                      entityType: 'booth',
                      entityId: target.entityId,
                      slotKey: extra.slotKey,
                      logicalVoiceId: params.logicalVoiceId,
                    });
                    if (
                      existingExtra &&
                      existingExtra.asset.provider === params.approvedProvider &&
                      existingExtra.asset.voiceId === params.approvedVoiceId &&
                      !existingExtra.asset.needsUpdate
                    ) {
                      continue;
                    }
                    await this.audioCacheService.generateAdminAudio({
                      entityType: 'booth',
                      entityId: target.entityId,
                      slotKey: extra.slotKey,
                      transcript: extra.text,
                      preferredProvider: params.approvedProvider,
                      modelId: params.approvedModelId,
                      voiceId: params.approvedVoiceId,
                      speed: params.approvedSpeed,
                      style: params.approvedStyle,
                      logicalVoiceId: params.logicalVoiceId,
                      allowFallback: false,
                      preserveMode: true,
                      signal: params.signal,
                    });
                  }
                }
              }
              itemOk = true;
              consecutiveTransientFailures = 0;
              break;
            } catch (err) {
              lastErr = (err as Error)?.message || 'Lỗi tạo audio từ provider đã duyệt.';
              if (params.signal.aborted) break;
              if (this.isFatalProviderError(err)) {
                fatalErr = true;
                quotaErr = this.isQuotaOrRateLimitError(err);
                const maybeMeta = (err as TtsProviderError)?.quotaMetadata;
                if (maybeMeta) {
                  lastQuotaMeta = maybeMeta;
                } else if (quotaErr) {
                  lastQuotaMeta = { httpStatus: 429 };
                }
                break;
              }
              if (attempt < maxTransientRetries) {
                const backoffMs = isTestEnv ? 25 * (attempt + 1) : 1000 * (attempt + 1);
                await this.sleepAbortable(backoffMs, params.signal);
              }
            }
          }
        } catch (err) {
          lastErr = (err as Error)?.message || 'Lỗi tạo audio từ provider đã duyệt.';
          fatalErr = this.isFatalProviderError(err);
        }

        if (params.signal.aborted) break;
        completed++;
        if (itemOk) {
          succeeded++;
          settledTargetIndices.add(idx);
        } else {
          failed++;
          errors.push({
            entityType: target.entityType,
            entityId: target.entityId,
            label: target.label,
            error: lastErr,
          });
          if (fatalErr) {
            pausedByProviderError = true;
            if (quotaErr) {
              quotaMetadata = lastQuotaMeta || { httpStatus: 429 };
              const retryHintParts: string[] = [];
              if (quotaMetadata.quotaId) retryHintParts.push(`quotaId=${quotaMetadata.quotaId}`);
              if (quotaMetadata.retryDelay) retryHintParts.push(`retryDelay=${quotaMetadata.retryDelay}`);
              if (quotaMetadata.retryAfter) retryHintParts.push(`Retry-After=${quotaMetadata.retryAfter}`);
              const hint = retryHintParts.length > 0 ? ` [${retryHintParts.join(', ')}]` : '';
              pauseReason = `Tạm dừng do provider "${params.approvedProvider}" chạm giới hạn quota/rate-limit (HTTP 429${hint}). Đã dừng gửi request mới và lưu tiến độ an toàn — vui lòng kiểm tra quota trước khi bấm "Tiếp tục Batch".`;
            } else {
              pauseReason = `Tạm dừng do provider "${params.approvedProvider}" gặp lỗi quyền/cấu hình (${lastErr}). Hệ thống không tự chuyển sang giọng chưa được duyệt — vui lòng kiểm tra cấu hình hoặc duyệt mẫu mới.`;
            }
          } else {
            consecutiveTransientFailures++;
            if (consecutiveTransientFailures >= 2 || params.targets.length <= 2) {
              pausedByProviderError = true;
              pauseReason = `Tạm dừng do provider "${params.approvedProvider}" liên tục gặp lỗi tạm thời sau khi đã retry (${lastErr}). Hệ thống không tự chuyển sang giọng chưa được duyệt — bạn có thể bấm "Tiếp tục Batch" sau ít phút hoặc duyệt mẫu giọng mới.`;
            }
          }
        }
        persistProgress(pausedByProviderError ? 'paused' : undefined);
        if (pacingMs > 0 && !pausedByProviderError && !params.signal.aborted) {
          await this.sleepAbortable(pacingMs, params.signal);
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(params.concurrency, params.targets.length) },
      () => worker()
    );
    await Promise.all(workers);

    const finalStatus: AudioBatchJobStatus['status'] = params.signal.aborted
      ? 'cancelled'
      : pausedByProviderError
        ? 'paused'
        : 'completed';
    persistProgress(finalStatus);
  }

  /**
   * Safely resumes a paused/failed/interrupted batch job using the EXACT original approved voice configuration.
   * Reconciles against SQLite audio_assets so already-ready and RECORDED items are skipped without duplicates.
   */
  public resumeJob(
    jobId: string,
    options?: { companyId?: string; occupiedBoothIds?: string[]; limit?: number; requestPacingMs?: number }
  ): AudioBatchJobStatus {
    this.recoverInterruptedJobs();
    const existing = this.getJob(jobId);
    if (!existing) {
      const err = new Error('Không tìm thấy tiến trình batch.') as Error & { statusCode?: number };
      err.statusCode = 404;
      throw err;
    }
    if (existing.status !== 'paused' && existing.status !== 'failed') {
      const err = new Error(
        `Chỉ có thể tiếp tục tiến trình đang tạm dừng hoặc lỗi (trạng thái hiện tại: ${existing.status}).`
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }
    if (this.hasActiveBatchWorker()) {
      const err = new Error(
        'Đang có một tiến trình tạo audio hàng loạt khác chạy nền.'
      ) as Error & { statusCode?: number };
      err.statusCode = 409;
      throw err;
    }

    const approvedRow = existing.approvalId
      ? (this.db
        .prepare(`SELECT * FROM audio_voice_approvals WHERE approval_id = ? AND status = 'approved'`)
        .get(existing.approvalId) as Record<string, unknown> | undefined)
      : undefined;
    if (!approvedRow) {
      const err = new Error(
        'VOICE_APPROVAL_REQUIRED: Mẫu giọng của tiến trình này không còn ở trạng thái đã duyệt. Vui lòng tạo mẫu nghe thử mới và duyệt lại.'
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    const approvedProvider = String(approvedRow.provider) as TtsProviderId;
    const approvedModelId = String(approvedRow.model_id || '');
    const approvedVoiceId = String(approvedRow.voice_id || '');
    const approvedSpeed = Number(approvedRow.speed ?? 1.0);
    const approvedStyle = String(approvedRow.style || '');

    // Detect stale job if voice configuration on the approval or job no longer matches
    const staleMismatch =
      (existing.providerOverride && existing.providerOverride !== approvedProvider) ||
      (existing.voiceId && existing.voiceId !== approvedVoiceId) ||
      (existing.modelId && existing.modelId !== approvedModelId) ||
      (existing.style && existing.style !== approvedStyle) ||
      (Number.isFinite(existing.speed) && existing.speed > 0 && Math.abs(existing.speed - approvedSpeed) > 0.001);
    if (staleMismatch) {
      const err = new Error(
        'STALE_BATCH_JOB: Cấu hình giọng đọc của tiến trình này đã thay đổi so với lúc khởi tạo. Vui lòng tạo batch mới để tránh lệch giọng.'
      ) as Error & { statusCode?: number };
      err.statusCode = 409;
      throw err;
    }

    // Preserve exact logicalVoiceId ('vi-north' | 'vi-south') or undefined for legacy jobs (never guess 'vi-north')
    const persistedLogicalVoiceId: RegionalVoiceId | undefined =
      existing.logicalVoiceId === 'vi-north' || existing.logicalVoiceId === 'vi-south'
        ? existing.logicalVoiceId
        : undefined;
    const isDualVoiceJob = existing.logicalVoiceId === 'dual';

    const effectiveEntityType =
      existing.entityType === 'product' ||
        existing.entityType === 'booth' ||
        existing.entityType === 'welcome' ||
        existing.entityType === 'all'
        ? existing.entityType
        : 'all';

    const effectiveLimit =
      typeof options?.limit === 'number' && Number.isFinite(options.limit)
        ? options.limit
        : existing.hardLimit > 0
          ? existing.hardLimit
          : undefined;

    const estimate = isDualVoiceJob
      ? this.estimateDualVoiceProducts({
        companyId: options?.companyId || existing.companyId || undefined,
        limit: effectiveLimit,
        providerOverride: approvedProvider,
        modelId: approvedModelId,
        voiceId: approvedVoiceId,
        speed: approvedSpeed,
        style: approvedStyle,
      })
      : this.estimateBatch({
        entityType: effectiveEntityType,
        companyId: options?.companyId || existing.companyId || undefined,
        occupiedBoothIds: options?.occupiedBoothIds,
        includeNeedsUpdate: true,
        limit: effectiveLimit,
        providerOverride: approvedProvider,
        modelId: approvedModelId,
        voiceId: approvedVoiceId,
        speed: approvedSpeed,
        style: approvedStyle,
        logicalVoiceId: persistedLogicalVoiceId,
      });

    const cfg = this.audioCacheService.ttsService.getConfigSnapshot();
    const concurrency =
      approvedProvider === 'edge' && !cfg.azureSpeechKey ? 1 : existing.concurrency;
    const requestPacingMs =
      typeof options?.requestPacingMs === 'number' && Number.isFinite(options.requestPacingMs)
        ? Math.max(0, Math.floor(options.requestPacingMs))
        : existing.requestPacingMs;
    const nowIso = new Date().toISOString();

    if (estimate.totalTargets === 0) {
      this.db
        .prepare(
          `UPDATE audio_batch_jobs
           SET status = 'completed', pause_reason = '', pending_items_json = '[]', worker_pid = 0, updated_at = ?
           WHERE job_id = ?`
        )
        .run(nowIso, jobId);
      return this.getJob(jobId)!;
    }

    const pendingSnapshot = estimate.targets.map((t) => ({
      entityType: t.entityType,
      entityId: t.entityId,
      slotKey: t.slotKey,
      label: t.label,
    }));

    this.db
      .prepare(
        `UPDATE audio_batch_jobs
         SET status = 'running',
             total_items = ?,
             concurrency = ?,
             pause_reason = '',
             pending_items_json = ?,
             worker_pid = ?,
             updated_at = ?
         WHERE job_id = ?`
      )
      .run(
        existing.succeededItems + estimate.totalTargets,
        concurrency,
        JSON.stringify(pendingSnapshot),
        process.pid,
        nowIso,
        jobId
      );

    const controller = new AbortController();
    this.activeControllers.set(jobId, controller);

    void this.executeJob({
      jobId,
      targets: estimate.targets,
      concurrency,
      requestPacingMs,
      approvedProvider,
      approvedModelId,
      approvedVoiceId,
      approvedSpeed,
      approvedStyle,
      logicalVoiceId: persistedLogicalVoiceId,
      signal: controller.signal,
      initialCompleted: existing.succeededItems,
      initialSucceeded: existing.succeededItems,
      isResume: true,
    }).finally(() => {
      this.activeControllers.delete(jobId);
    });

    return this.getJob(jobId)!;
  }

  public pauseJob(jobId: string, reason = 'Admin đã tạm dừng tiến trình tạo audio.'): AudioBatchJobStatus | null {
    const existing = this.getJob(jobId);
    if (!existing) return null;
    const controller = this.activeControllers.get(jobId);
    if (controller) {
      controller.abort();
      this.activeControllers.delete(jobId);
    }
    if (existing.status === 'running' || existing.status === 'queued') {
      this.db
        .prepare(
          `UPDATE audio_batch_jobs
           SET status = 'paused', worker_pid = 0, pause_reason = ?, updated_at = ?
           WHERE job_id = ?`
        )
        .run(reason, new Date().toISOString(), jobId);
    }
    return this.getJob(jobId);
  }

  public estimateDualVoiceProducts(options?: {
    companyId?: string;
    entityIds?: string[];
    limit?: number;
    providerOverride?: TtsProviderId;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
  }) {
    const northEst = this.estimateBatch({
      entityType: 'product',
      companyId: options?.companyId,
      entityIds: options?.entityIds,
      includeNeedsUpdate: true,
      logicalVoiceId: 'vi-north',
      providerOverride: options?.providerOverride,
      modelId: options?.modelId,
      voiceId: options?.voiceId,
      speed: options?.speed,
      style: options?.style,
    });
    const southEst = this.estimateBatch({
      entityType: 'product',
      companyId: options?.companyId,
      entityIds: options?.entityIds,
      includeNeedsUpdate: true,
      logicalVoiceId: 'vi-south',
      providerOverride: options?.providerOverride,
      modelId: options?.modelId,
      voiceId: options?.voiceId,
      speed: options?.speed,
      style: options?.style,
    });

    const northMap = new Map(northEst.targets.map((t) => [t.entityId, { ...t, logicalVoiceId: 'vi-north' as const }]));
    const southMap = new Map(southEst.targets.map((t) => [t.entityId, { ...t, logicalVoiceId: 'vi-south' as const }]));
    const orderedIds = Array.from(new Set([...northMap.keys(), ...southMap.keys()]));

    const combinedTargets: BatchEstimateResult['targets'] = [];
    for (const id of orderedIds) {
      const n = northMap.get(id);
      if (n) combinedTargets.push(n);
      const s = southMap.get(id);
      if (s) combinedTargets.push(s);
    }

    const effectiveTargets =
      options?.limit !== undefined && Number.isFinite(options.limit) && options.limit > 0
        ? combinedTargets.slice(0, Math.floor(options.limit))
        : combinedTargets;

    const totalCharacters = effectiveTargets.reduce((sum, t) => sum + t.chars, 0);
    const estimatedDurationSec = Math.round((totalCharacters / 15) * 10) / 10;
    const estimatedTimeSec = Math.round(effectiveTargets.length * 20.7);
    const estimatedCostUsd = Math.round(effectiveTargets.length * 0.00308 * 10000) / 10000;

    return {
      totalProducts: Math.max(
        northEst.targets.length + northEst.skippedAlreadyReady + northEst.skippedManualUploaded,
        southEst.targets.length + southEst.skippedAlreadyReady + southEst.skippedManualUploaded
      ),
      northReady: northEst.skippedAlreadyReady,
      southReady: southEst.skippedAlreadyReady,
      northMissing: northEst.targets.length,
      southMissing: southEst.targets.length,
      totalTargets: effectiveTargets.length,
      skippedAlreadyReady: northEst.skippedAlreadyReady + southEst.skippedAlreadyReady,
      totalCharacters,
      estimatedDurationSec,
      estimatedTimeSec,
      estimatedCostUsd,
      targets: effectiveTargets,
    };
  }

  private ensureOfficialDualVoiceApproval(): {
    approvalId: string;
    configSignature: string;
    provider: TtsProviderId;
    modelId: string;
    voiceId: string;
    speed: number;
    style: string;
  } {
    const northPreset = resolveRegionalVoicePreset('vi-north');
    const sig = `dual|gemini|${northPreset.modelId}|${northPreset.providerVoiceId}|1.00|${northPreset.styleHash}`;
    const existing = this.db
      .prepare(`SELECT * FROM audio_voice_approvals WHERE config_signature = ? LIMIT 1`)
      .get(sig) as Record<string, unknown> | undefined;
    if (existing) {
      if (String(existing.status) !== 'approved') {
        this.db
          .prepare(`UPDATE audio_voice_approvals SET status = 'approved', approved_at = ? WHERE approval_id = ?`)
          .run(new Date().toISOString(), String(existing.approval_id));
      }
      return {
        approvalId: String(existing.approval_id),
        configSignature: sig,
        provider: 'gemini',
        modelId: northPreset.modelId,
        voiceId: northPreset.providerVoiceId,
        speed: 1.0,
        style: northPreset.style,
      };
    }

    const approvalId = `appr-dual-${crypto.randomBytes(4).toString('hex')}`;
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO audio_voice_approvals (
          approval_id, config_signature, provider, model_id, voice_id, speed, style,
          sample_audio_id, sample_transcript, status, approved_by, approved_at, created_at
        ) VALUES (?, ?, 'gemini', ?, ?, 1.0, ?, '', '', 'approved', 'system-import-pipeline', ?, ?)`
      )
      .run(approvalId, sig, northPreset.modelId, northPreset.providerVoiceId, northPreset.style, nowIso, nowIso);
    return {
      approvalId,
      configSignature: sig,
      provider: 'gemini',
      modelId: northPreset.modelId,
      voiceId: northPreset.providerVoiceId,
      speed: 1.0,
      style: northPreset.style,
    };
  }

  /**
   * Automatically enqueues a persistent Dual-Voice (vi-north V2 + vi-south V1) product audio job
   * right after Website Import commits products to SQLite.
   * - If `autoStart === false` (e.g. quota/budget unverified), saves job as 'paused' with 0 TTS calls.
   * - Idempotent: avoids duplicate jobs if an identical active/paused dual-voice job already exists.
   */
  public enqueueProductDualVoiceBatch(params: {
    companyId: string;
    entityIds?: string[];
    autoStart: boolean;
    createdBy?: string;
    requestPacingMs?: number;
    limit?: number;
  }): { job: AudioBatchJobStatus; estimate: ReturnType<V28AudioBatchManager['estimateDualVoiceProducts']> } {
    const approval = this.ensureOfficialDualVoiceApproval();
    const estimate = this.estimateDualVoiceProducts({
      companyId: params.companyId,
      entityIds: params.entityIds,
      limit: params.limit,
      providerOverride: approval.provider,
      modelId: approval.modelId,
      voiceId: approval.voiceId,
      speed: approval.speed,
      style: approval.style,
    });

    // Duplicate prevention: reuse active or identical paused dual-voice job for this company
    this.recoverInterruptedJobs();
    const existingActive = this.db
      .prepare(
        `SELECT * FROM audio_batch_jobs
         WHERE company_id = ? AND logical_voice_id = 'dual' AND status IN ('running', 'queued')
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(params.companyId) as Record<string, unknown> | undefined;
    if (existingActive) {
      return { job: this.mapJobRow(existingActive), estimate };
    }

    const pendingSnapshot = estimate.targets.map((t) => ({
      entityType: t.entityType,
      entityId: t.entityId,
      slotKey: t.slotKey,
      label: t.label,
      logicalVoiceId: t.logicalVoiceId,
    }));
    const pendingJson = JSON.stringify(pendingSnapshot);

    if (!params.autoStart) {
      const existingPaused = this.db
        .prepare(
          `SELECT * FROM audio_batch_jobs
           WHERE company_id = ? AND logical_voice_id = 'dual' AND status = 'paused' AND pending_items_json = ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(params.companyId, pendingJson) as Record<string, unknown> | undefined;
      if (existingPaused) {
        return { job: this.mapJobRow(existingPaused), estimate };
      }
    }

    if (params.autoStart && this.hasActiveBatchWorker()) {
      const activeJob = this.db
        .prepare(`SELECT * FROM audio_batch_jobs WHERE status IN ('running', 'queued') ORDER BY created_at DESC LIMIT 1`)
        .get() as Record<string, unknown> | undefined;
      if (activeJob) {
        return { job: this.mapJobRow(activeJob), estimate };
      }
    }

    const jobId = `batch-${crypto.randomBytes(6).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const isTestEnv = Boolean(process.env.VITEST);
    const defaultPacing = isTestEnv ? 0 : 15000;
    const requestPacingMs = Math.max(
      0,
      Math.floor(params.requestPacingMs ?? Number(process.env.TTS_BATCH_PACING_MS || defaultPacing))
    );
    const hardLimit =
      typeof params.limit === 'number' && Number.isFinite(params.limit) && params.limit > 0
        ? Math.floor(params.limit)
        : 0;

    const status: AudioBatchJobStatus['status'] =
      estimate.totalTargets === 0 ? 'completed' : params.autoStart ? 'running' : 'paused';
    const pauseReason =
      estimate.totalTargets === 0 || params.autoStart
        ? ''
        : 'Đã chuẩn bị lời giới thiệu và hàng đợi audio Bắc/Nam. Chờ xác nhận quota/ngân sách để bắt đầu tạo audio.';

    this.db
      .prepare(
        `INSERT INTO audio_batch_jobs (
          job_id, status, total_items, completed_items, succeeded_items, failed_items, skipped_items,
          concurrency, provider_override, voice_id, logical_voice_id, model_id, speed, style,
          config_signature, entity_type, company_id, approval_id, pause_reason, created_by,
          errors_json, pending_items_json, quota_metadata_json, worker_pid, request_pacing_ms, hard_limit,
          created_at, updated_at
        ) VALUES (?, ?, ?, 0, 0, 0, ?, 1, ?, ?, 'dual', ?, ?, ?, ?, 'product', ?, ?, ?, ?, '[]', ?, '{}', ?, ?, ?, ?, ?)`
      )
      .run(
        jobId,
        status,
        estimate.totalTargets,
        estimate.skippedAlreadyReady,
        approval.provider,
        approval.voiceId,
        approval.modelId,
        approval.speed,
        approval.style,
        approval.configSignature,
        params.companyId,
        approval.approvalId,
        pauseReason,
        params.createdBy || 'admin',
        pendingJson,
        status === 'running' ? process.pid : 0,
        requestPacingMs,
        hardLimit,
        nowIso,
        nowIso
      );

    if (status === 'running' && estimate.totalTargets > 0) {
      const controller = new AbortController();
      this.activeControllers.set(jobId, controller);

      void this.executeJob({
        jobId,
        targets: estimate.targets,
        concurrency: 1,
        requestPacingMs,
        approvedProvider: approval.provider,
        approvedModelId: approval.modelId,
        approvedVoiceId: approval.voiceId,
        approvedSpeed: approval.speed,
        approvedStyle: approval.style,
        signal: controller.signal,
      }).finally(() => {
        this.activeControllers.delete(jobId);
      });
    }

    return { job: this.getJob(jobId)!, estimate };
  }

  public cancelJob(jobId: string): AudioBatchJobStatus | null {
    const existing = this.getJob(jobId);
    if (!existing) return null;
    const controller = this.activeControllers.get(jobId);
    if (controller) {
      controller.abort();
      this.activeControllers.delete(jobId);
    }
    if (existing.status === 'running' || existing.status === 'queued' || existing.status === 'paused') {
      this.db
        .prepare(`UPDATE audio_batch_jobs SET status = 'cancelled', worker_pid = 0, updated_at = ? WHERE job_id = ?`)
        .run(new Date().toISOString(), jobId);
    }
    return this.getJob(jobId);
  }

  private mapJobRow(row: Record<string, unknown>): AudioBatchJobStatus {
    let errors: BatchJobErrorItem[] = [];
    try {
      const parsed = JSON.parse(String(row.errors_json || '[]'));
      if (Array.isArray(parsed)) errors = parsed as BatchJobErrorItem[];
    } catch {
      errors = [];
    }
    let pendingItems: AudioBatchJobStatus['pendingItems'] = [];
    try {
      const parsedPending = JSON.parse(String(row.pending_items_json || '[]'));
      if (Array.isArray(parsedPending)) pendingItems = parsedPending;
    } catch {
      pendingItems = [];
    }
    let quotaMetadata: TtsQuotaMetadata | null = null;
    try {
      const parsedQuota = JSON.parse(String(row.quota_metadata_json || '{}'));
      if (parsedQuota && typeof parsedQuota === 'object' && Object.keys(parsedQuota).length > 0) {
        quotaMetadata = parsedQuota as TtsQuotaMetadata;
      }
    } catch {
      quotaMetadata = null;
    }
    return {
      jobId: String(row.job_id),
      status: String(row.status) as AudioBatchJobStatus['status'],
      totalItems: Number(row.total_items || 0),
      completedItems: Number(row.completed_items || 0),
      succeededItems: Number(row.succeeded_items || 0),
      failedItems: Number(row.failed_items || 0),
      skippedItems: Number(row.skipped_items || 0),
      concurrency: Number(row.concurrency || 2),
      providerOverride: String(row.provider_override || ''),
      voiceId: String(row.voice_id || ''),
      logicalVoiceId: String(row.logical_voice_id || ''),
      modelId: String(row.model_id || ''),
      speed: Number(row.speed ?? 1.0),
      style: String(row.style || ''),
      configSignature: String(row.config_signature || ''),
      entityType: String(row.entity_type || 'all'),
      companyId: String(row.company_id || ''),
      approvalId: String(row.approval_id || ''),
      pauseReason: String(row.pause_reason || ''),
      createdBy: String(row.created_by || 'admin'),
      errors,
      pendingItems,
      quotaMetadata,
      workerPid: Number(row.worker_pid || 0),
      requestPacingMs: Number(row.request_pacing_ms || 0),
      hardLimit: Number(row.hard_limit || 0),
      createdAt: String(row.created_at || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  public getJob(jobId: string): AudioBatchJobStatus | null {
    const row = this.db
      .prepare('SELECT * FROM audio_batch_jobs WHERE job_id = ?')
      .get(jobId) as Record<string, unknown> | undefined;
    return row ? this.mapJobRow(row) : null;
  }

  public listJobs(limit = 20): AudioBatchJobStatus[] {
    const rows = this.db
      .prepare('SELECT * FROM audio_batch_jobs ORDER BY created_at DESC LIMIT ?')
      .all(Math.max(1, Math.min(50, limit))) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapJobRow(r));
  }
}
