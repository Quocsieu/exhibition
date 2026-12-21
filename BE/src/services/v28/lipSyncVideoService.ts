import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { V28CatalogDatabase } from '../../database/v28Database.js';
import type { V28AudioCacheService } from './audioCacheService.js';

export interface LipSyncManifestEntry {
  audioId: string;
  fileName: string;
  provider: 'fal.ai';
  model: string;
  sourceVideoHash: string;
  sizeBytes: number;
  createdAt: string;
}

export interface LipSyncBatchJobState {
  jobId: string;
  status: 'idle' | 'running' | 'completed' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  total: number;
  completed: number;
  skipped: number;
  failed: number;
  currentAudioId: string | null;
  lastError: string | null;
}

export interface LipSyncStatusSummary {
  configured: boolean;
  provider: 'fal.ai';
  model: string;
  storageDir: string;
  sourceVideoFound: boolean;
  cachedCount: number;
  totalReadyAudioCount: number;
  recentCached: Array<{ audioId: string; lipSyncVideoUrl: string; createdAt: string; sizeBytes: number }>;
  activeJob: LipSyncBatchJobState | null;
}

interface AudioAssetRow {
  audio_id: string;
  entity_type: string;
  entity_id: string;
  slot_key: string;
  model_id: string;
  status: string;
}

function sanitizeAudioId(audioId: string): string | null {
  const cleaned = String(audioId || '').trim();
  if (!cleaned || cleaned.length > 160) return null;
  if (!/^[a-zA-Z0-9._:-]+$/.test(cleaned)) return null;
  return cleaned;
}

function safeFileBaseName(audioId: string): string {
  return audioId.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveDefaultSourceVideoPath(): string | null {
  const envOverride = (process.env.V28_LIPSYNC_SOURCE_VIDEO || '').trim();
  const candidates = [
    envOverride,
    path.resolve(process.cwd(), 'FE/public/mc/mc-female-talking.mp4'),
    path.resolve(process.cwd(), '../FE/public/mc/mc-female-talking.mp4'),
    path.resolve(process.cwd(), 'public/mc/mc-female-talking.mp4'),
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      return p;
    }
  }
  return null;
}

export class V28LipSyncVideoService {
  private readonly storageDir: string;
  private readonly indexPath: string;
  private manifest = new Map<string, LipSyncManifestEntry>();
  private uploadedSourceCache = new Map<string, string>();
  private activeJob: LipSyncBatchJobState | null = null;
  private isJobRunning = false;

  constructor(
    private readonly v28Db: V28CatalogDatabase,
    private readonly audioCacheService: V28AudioCacheService,
    storageDirOverride?: string
  ) {
    this.storageDir =
      storageDirOverride ||
      (process.env.V28_LIPSYNC_DIR || '').trim() ||
      path.resolve(process.cwd(), 'data/v28_lipsync');
    this.indexPath = path.join(this.storageDir, 'index.json');
    fs.mkdirSync(this.storageDir, { recursive: true });
    this.loadManifest();
  }

  private getFalKey(): string {
    return (process.env.FAL_KEY || '').trim();
  }

  private getModelId(): string {
    return (process.env.FAL_LIPSYNC_MODEL || 'fal-ai/musetalk').trim();
  }

  public isConfigured(): boolean {
    return Boolean(this.getFalKey());
  }

  private loadManifest(): void {
    this.manifest.clear();
    if (!fs.existsSync(this.indexPath)) return;
    try {
      const raw = fs.readFileSync(this.indexPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, LipSyncManifestEntry>;
      for (const [audioId, entry] of Object.entries(parsed)) {
        if (!entry?.fileName) continue;
        const fullPath = path.join(this.storageDir, entry.fileName);
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).size > 1024) {
          this.manifest.set(audioId, entry);
        }
      }
    } catch {
      // Ignore corrupt index; rebuild lazily
    }
  }

  private saveManifest(): void {
    const obj: Record<string, LipSyncManifestEntry> = {};
    for (const [k, v] of this.manifest.entries()) {
      obj[k] = v;
    }
    const tmp = `${this.indexPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
    fs.renameSync(tmp, this.indexPath);
  }

  public getLipSyncUrlForAudio(audioId: string): string | undefined {
    const safeId = sanitizeAudioId(audioId);
    if (!safeId) return undefined;
    const entry = this.manifest.get(safeId);
    if (!entry) return undefined;
    const fullPath = path.join(this.storageDir, entry.fileName);
    if (!fs.existsSync(fullPath)) {
      this.manifest.delete(safeId);
      return undefined;
    }
    return `/api/v28/lipsync/${encodeURIComponent(safeId)}/stream`;
  }

  public getLipSyncStreamFile(audioId: string): {
    filePath: string;
    size: number;
    contentHash: string;
    mimeType: string;
  } | null {
    const safeId = sanitizeAudioId(audioId);
    if (!safeId) return null;
    const entry = this.manifest.get(safeId);
    if (!entry) return null;
    const fullPath = path.join(this.storageDir, entry.fileName);
    if (!fs.existsSync(fullPath)) return null;
    const stat = fs.statSync(fullPath);
    if (!stat.isFile() || stat.size <= 0) return null;
    return {
      filePath: fullPath,
      size: stat.size,
      contentHash: `${entry.sourceVideoHash.slice(0, 12)}-${stat.size}`,
      mimeType: 'video/mp4',
    };
  }

  private listReadyRealAudioAssets(options?: { boothId?: string; audioId?: string }): AudioAssetRow[] {
    const db = this.v28Db.getConnection();
    if (options?.audioId) {
      const safeId = sanitizeAudioId(options.audioId);
      if (!safeId) return [];
      const row = db
        .prepare(
          `SELECT audio_id, entity_type, entity_id, slot_key, model_id, status
           FROM audio_assets
           WHERE audio_id = ? AND status = 'ready' AND LOWER(COALESCE(model_id, '')) NOT LIKE '%local-fallback%'`
        )
        .get(safeId) as unknown as AudioAssetRow | undefined;
      return row ? [row] : [];
    }

    if (options?.boothId) {
      return db
        .prepare(
          `SELECT audio_id, entity_type, entity_id, slot_key, model_id, status
           FROM audio_assets
           WHERE status = 'ready'
             AND LOWER(COALESCE(model_id, '')) NOT LIKE '%local-fallback%'
             AND (entity_id = ? OR audio_id LIKE ?)
           ORDER BY updated_at DESC`
        )
        .all(options.boothId, `%${options.boothId}%`) as unknown as AudioAssetRow[];
    }

    return db
      .prepare(
        `SELECT audio_id, entity_type, entity_id, slot_key, model_id, status
         FROM audio_assets
         WHERE status = 'ready'
           AND LOWER(COALESCE(model_id, '')) NOT LIKE '%local-fallback%'
         ORDER BY updated_at DESC`
      )
      .all() as unknown as AudioAssetRow[];
  }

  public getStatus(): LipSyncStatusSummary {
    const readyRows = this.listReadyRealAudioAssets();
    const readySet = new Set(readyRows.map((r) => r.audio_id));
    let cachedCount = 0;
    const recentCached: Array<{ audioId: string; lipSyncVideoUrl: string; createdAt: string; sizeBytes: number }> = [];
    for (const entry of this.manifest.values()) {
      if (readySet.has(entry.audioId)) cachedCount += 1;
      recentCached.push({
        audioId: entry.audioId,
        lipSyncVideoUrl: `/api/v28/lipsync/${encodeURIComponent(entry.audioId)}/stream`,
        createdAt: entry.createdAt,
        sizeBytes: entry.sizeBytes,
      });
    }
    recentCached.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return {
      configured: this.isConfigured(),
      provider: 'fal.ai',
      model: this.getModelId(),
      storageDir: this.storageDir,
      sourceVideoFound: Boolean(resolveDefaultSourceVideoPath()),
      cachedCount,
      totalReadyAudioCount: readyRows.length,
      recentCached: recentCached.slice(0, 5),
      activeJob: this.activeJob ? { ...this.activeJob } : null,
    };
  }

  private async uploadToFalStorage(
    buffer: Buffer,
    fileName: string,
    contentType: string,
    falKey: string
  ): Promise<string> {
    try {
      const initRes = await fetch(
        'https://rest.alpha.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3',
        {
          method: 'POST',
          headers: {
            Authorization: `Key ${falKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            file_name: fileName,
            content_type: contentType,
          }),
        }
      );
      if (initRes.ok) {
        const initJson = (await initRes.json()) as { upload_url?: string; file_url?: string };
        if (initJson.upload_url && initJson.file_url) {
          const putRes = await fetch(initJson.upload_url, {
            method: 'PUT',
            headers: {
              'Content-Type': contentType,
            },
            body: new Uint8Array(buffer),
          });
          if (putRes.ok) {
            return initJson.file_url;
          }
        }
      }
    } catch {
      // Fallback to data URI below
    }
    return `data:${contentType};base64,${buffer.toString('base64')}`;
  }

  private async resolveUploadedSourceVideo(falKey: string): Promise<{ url: string; hash: string }> {
    const srcPath = resolveDefaultSourceVideoPath();
    if (!srcPath) {
      throw new Error('Không tìm thấy file video MC mẫu (FE/public/mc/mc-female-talking.mp4).');
    }
    const buf = fs.readFileSync(srcPath);
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    const cachedUrl = this.uploadedSourceCache.get(hash);
    if (cachedUrl) {
      return { url: cachedUrl, hash };
    }
    const uploadedUrl = await this.uploadToFalStorage(buf, path.basename(srcPath), 'video/mp4', falKey);
    this.uploadedSourceCache.set(hash, uploadedUrl);
    return { url: uploadedUrl, hash };
  }

  public async generateForAudio(
    audioId: string,
    options?: { forceRegenerate?: boolean }
  ): Promise<{ audioId: string; lipSyncVideoUrl: string; cached: boolean }> {
    const safeId = sanitizeAudioId(audioId);
    if (!safeId) {
      throw new Error('Mã audioId không hợp lệ.');
    }

    if (!options?.forceRegenerate) {
      const existingUrl = this.getLipSyncUrlForAudio(safeId);
      if (existingUrl) {
        return { audioId: safeId, lipSyncVideoUrl: existingUrl, cached: true };
      }
    }

    const falKey = this.getFalKey();
    if (!falKey) {
      throw new Error(
        'Chưa cấu hình FAL_KEY trong BE/.env. Hãy đăng ký khóa tại https://fal.ai/dashboard/keys rồi thêm FAL_KEY=... vào BE/.env và khởi động lại BE.'
      );
    }

    const audioData = await this.audioCacheService.getAudioStreamBuffer(safeId);
    if (!audioData || audioData.buffer.length < 256) {
      throw new Error(`Không tìm thấy file audio hợp lệ cho clip ${safeId}.`);
    }

    const { url: sourceVideoUrl, hash: sourceVideoHash } = await this.resolveUploadedSourceVideo(falKey);
    const ext = audioData.mimeType.includes('mpeg') || audioData.mimeType.includes('mp3') ? 'mp3' : 'wav';
    const audioUrl = await this.uploadToFalStorage(
      audioData.buffer,
      `${safeFileBaseName(safeId)}.${ext}`,
      audioData.mimeType,
      falKey
    );

    const modelId = this.getModelId();
    const isLatentSync = modelId.toLowerCase().includes('latentsync');
    const payload = isLatentSync
      ? { video_url: sourceVideoUrl, audio_url: audioUrl }
      : { source_video_url: sourceVideoUrl, audio_url: audioUrl };

    const submitRes = await fetch(`https://queue.fal.run/${modelId}`, {
      method: 'POST',
      headers: {
        Authorization: `Key ${falKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!submitRes.ok) {
      const errText = await submitRes.text().catch(() => '');
      throw new Error(`fal.ai trả về lỗi (${submitRes.status}): ${errText.slice(0, 260)}`);
    }

    const queued = (await submitRes.json()) as {
      request_id?: string;
      status_url?: string;
      response_url?: string;
      video?: { url?: string };
    };

    let resultVideoUrl = queued.video?.url || '';
    if (!resultVideoUrl) {
      const statusUrl =
        queued.status_url ||
        (queued.request_id ? `https://queue.fal.run/${modelId}/requests/${queued.request_id}/status` : '');
      const responseUrl =
        queued.response_url ||
        (queued.request_id ? `https://queue.fal.run/${modelId}/requests/${queued.request_id}` : '');
      if (!statusUrl || !responseUrl) {
        throw new Error('fal.ai không trả về request_id/status_url hợp lệ.');
      }

      const deadline = Date.now() + 210_000; // 3.5 min max per clip
      while (Date.now() < deadline) {
        await sleep(2500);
        const stRes = await fetch(statusUrl, {
          headers: { Authorization: `Key ${falKey}` },
        });
        if (!stRes.ok) continue;
        const stJson = (await stRes.json()) as { status?: string; error?: string };
        if (stJson.status === 'COMPLETED') {
          break;
        }
        if (stJson.status === 'FAILED') {
          throw new Error(`fal.ai render thất bại: ${stJson.error || 'Unknown error'}`);
        }
      }

      const finalRes = await fetch(responseUrl, {
        headers: { Authorization: `Key ${falKey}` },
      });
      if (!finalRes.ok) {
        const errText = await finalRes.text().catch(() => '');
        throw new Error(`Không lấy được kết quả từ fal.ai (${finalRes.status}): ${errText.slice(0, 200)}`);
      }
      const finalJson = (await finalRes.json()) as { video?: { url?: string } };
      resultVideoUrl = finalJson.video?.url || '';
    }

    if (!resultVideoUrl) {
      throw new Error('fal.ai không trả về URL video đầu ra.');
    }

    const dlRes = await fetch(resultVideoUrl);
    if (!dlRes.ok) {
      throw new Error(`Tải video lip-sync từ fal.ai thất bại (${dlRes.status}).`);
    }
    const videoBuf = Buffer.from(await dlRes.arrayBuffer());
    if (videoBuf.length < 4096) {
      throw new Error('File video lip-sync tải về quá nhỏ hoặc bị lỗi.');
    }

    const fileName = `${safeFileBaseName(safeId)}.mp4`;
    const targetPath = path.join(this.storageDir, fileName);
    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, videoBuf);
    fs.renameSync(tmpPath, targetPath);

    this.manifest.set(safeId, {
      audioId: safeId,
      fileName,
      provider: 'fal.ai',
      model: modelId,
      sourceVideoHash,
      sizeBytes: videoBuf.length,
      createdAt: new Date().toISOString(),
    });
    this.saveManifest();

    return {
      audioId: safeId,
      lipSyncVideoUrl: `/api/v28/lipsync/${encodeURIComponent(safeId)}/stream`,
      cached: false,
    };
  }

  public startBatchJob(options?: {
    boothId?: string;
    audioId?: string;
    limit?: number;
    forceRegenerate?: boolean;
  }): LipSyncBatchJobState {
    if (!this.isConfigured()) {
      throw new Error(
        'Chưa cấu hình FAL_KEY trong BE/.env. Hãy thêm FAL_KEY=... vào BE/.env và khởi động lại BE.'
      );
    }
    if (this.isJobRunning && this.activeJob) {
      return { ...this.activeJob };
    }

    let targets = this.listReadyRealAudioAssets({
      boothId: options?.boothId,
      audioId: options?.audioId,
    });
    if (!options?.forceRegenerate) {
      targets = targets.filter((row) => !this.getLipSyncUrlForAudio(row.audio_id));
    }
    if (options?.limit && options.limit > 0) {
      targets = targets.slice(0, options.limit);
    }

    const job: LipSyncBatchJobState = {
      jobId: `lipsync-${Date.now()}`,
      status: targets.length === 0 ? 'completed' : 'running',
      startedAt: new Date().toISOString(),
      finishedAt: targets.length === 0 ? new Date().toISOString() : null,
      total: targets.length,
      completed: 0,
      skipped: 0,
      failed: 0,
      currentAudioId: null,
      lastError: null,
    };
    this.activeJob = job;

    if (targets.length === 0) {
      return { ...job };
    }

    this.isJobRunning = true;
    void (async () => {
      try {
        for (const row of targets) {
          job.currentAudioId = row.audio_id;
          try {
            const res = await this.generateForAudio(row.audio_id, {
              forceRegenerate: options?.forceRegenerate,
            });
            if (res.cached) job.skipped += 1;
            else job.completed += 1;
          } catch (err) {
            job.failed += 1;
            job.lastError = (err as Error).message || String(err);
          }
        }
        job.currentAudioId = null;
        job.status = job.failed > 0 && job.completed === 0 ? 'failed' : 'completed';
        job.finishedAt = new Date().toISOString();
      } finally {
        this.isJobRunning = false;
      }
    })();

    return { ...job };
  }
}
