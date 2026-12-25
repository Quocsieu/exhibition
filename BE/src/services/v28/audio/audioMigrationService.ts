import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { V28CatalogDatabase } from '../../../database/v28Database.js';
import {
  computeAudioContentHash,
  type AudioStorageAdapter,
} from '../audioCacheService.js';

function isValidMp3Buffer(buf: Buffer | null | undefined): buf is Buffer {
  if (!buf || buf.length < 128) return false;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true; // ID3v2
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0; // MPEG frame sync
}
import {
  buildDualVoiceSignature,
  isRegionalVoiceId,
  resolveRegionalVoicePreset,
  type RegionalVoiceId,
} from '../tts/regionalVoicePresets.js';

export const AUDIO_MIGRATION_SCHEMA_VERSION = 'v28-audio-migration/v1';
export const AUDIO_MIGRATION_PIPELINE_VERSION = 'p2-mp3';

export type DryRunItemStatus =
  | 'IMPORTABLE'
  | 'ALREADY_EXISTS'
  | 'PRODUCT_NOT_FOUND'
  | 'OWNER_MISMATCH'
  | 'CONTENT_MISMATCH'
  | 'STYLE_MISMATCH'
  | 'CHECKSUM_FAILED'
  | 'IDENTITY_CONFLICT'
  | 'INVALID_AUDIO';

export interface AudioMigrationManifestItem {
  audioId: string;
  entityType: 'product' | 'company';
  entityId?: string;
  productId: string;
  companyId: string;
  boothId: string | null;
  sourceUrl: string;
  sku: string;
  slotKey: string;
  logicalVoiceId: RegionalVoiceId;
  provider: 'gemini';
  modelId: string;
  voiceId: string;
  voiceSignature: string;
  styleHash: string;
  contentHash: string;
  storageKey: string;
  relativePath: string;
  pipelineVersion: string;
  mimeType: 'audio/mpeg';
  codec: 'mp3';
  durationSec: number;
  fileSizeBytes: number;
  sha256: string;
  transcript: string;
  speed: number;
  style: string;
  configVersion: string;
  createdAt: string;
}

export interface AudioMigrationManifest {
  schemaVersion: typeof AUDIO_MIGRATION_SCHEMA_VERSION;
  exportedAt: string;
  sourceWorkspace: string;
  itemCount: number;
  items: AudioMigrationManifestItem[];
}

export interface ExportAudioPackageResult {
  packageDir: string;
  manifestPath: string;
  exportedCount: number;
  skippedCount: number;
  manifest: AudioMigrationManifest;
}

export interface DryRunAudioItemResult {
  sourceAudioId: string;
  entityType?: 'product' | 'company';
  sourceProductId: string;
  targetProductId: string | null;
  mappedBy: 'product_id' | 'source_url' | 'sku' | 'company_id' | 'none';
  logicalVoiceId: string;
  targetAudioId: string | null;
  targetStorageKey: string | null;
  status: DryRunItemStatus;
  reason: string;
}

export interface DryRunAudioPackageResult {
  packageDir: string;
  schemaValid: boolean;
  totalItems: number;
  counts: Record<DryRunItemStatus, number>;
  items: DryRunAudioItemResult[];
}

export interface ImportAudioPackageResult {
  dryRun: boolean;
  dryRunResult: DryRunAudioPackageResult;
  importedCount: number;
  skippedAlreadyExists: number;
  skippedConflictsOrErrors: number;
  failedDuringWrite: Array<{ sourceAudioId: string; reason: string; rolledBack: boolean }>;
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function normalizeSourceUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    u.hash = '';
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.origin.toLowerCase()}${pathname}${u.search}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, '');
  }
}

function isSafeRelativePackagePath(packageRoot: string, relPath: string): { ok: boolean; absPath: string; reason?: string } {
  if (!relPath || typeof relPath !== 'string') {
    return { ok: false, absPath: '', reason: 'Đường dẫn file trống.' };
  }
  if (path.isAbsolute(relPath) || relPath.includes('\0') || relPath.includes('\\')) {
    return { ok: false, absPath: '', reason: 'Đường dẫn không hợp lệ (absolute/backslash/null).' };
  }
  const normalized = path.posix.normalize(relPath);
  if (normalized.startsWith('..') || normalized === '.' || !normalized.startsWith('audio/')) {
    return { ok: false, absPath: '', reason: 'Phát hiện path traversal hoặc ngoài thư mục audio/.' };
  }
  const absRoot = path.resolve(packageRoot);
  const absPath = path.resolve(absRoot, normalized);
  if (!absPath.startsWith(absRoot + path.sep)) {
    return { ok: false, absPath: '', reason: 'Đường dẫn vượt ra ngoài package root.' };
  }
  try {
    if (fs.existsSync(absPath) && fs.lstatSync(absPath).isSymbolicLink()) {
      return { ok: false, absPath: '', reason: 'Không cho phép symlink trong audio package.' };
    }
    const audioDir = path.join(absRoot, 'audio');
    if (fs.existsSync(audioDir) && fs.lstatSync(audioDir).isSymbolicLink()) {
      return { ok: false, absPath: '', reason: 'Thư mục audio/ là symlink không hợp lệ.' };
    }
  } catch {
    return { ok: false, absPath: '', reason: 'Không thể kiểm tra trạng thái file.' };
  }
  return { ok: true, absPath };
}

function buildProductIntroTranscript(product: {
  name: string;
  price?: number;
  currency?: string;
  description?: string;
}): string {
  const cleanName = String(product.name || '').trim();
  const priceNum = typeof product.price === 'number' && Number.isFinite(product.price) ? product.price : 0;
  const priceClause =
    priceNum > 0
      ? `Giá niêm yết ${priceNum.toLocaleString('vi-VN')} ${product.currency || 'VND'}.`
      : 'Liên hệ gian hàng để nhận báo giá.';
  const cleanDesc = String(product.description || '').trim();
  return `Sản phẩm ${cleanName}. ${priceClause}${cleanDesc ? ` ${cleanDesc}` : ''}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 480);
}

/**
 * Exports all valid Gemini Dual-Voice MP3 (vi-north / vi-south) product assets
 * from the source database & storage into a portable package (0 Gemini API calls).
 */
export async function exportGeminiDualVoicePackage(params: {
  db: V28CatalogDatabase;
  storage: AudioStorageAdapter;
  outputDir: string;
}): Promise<ExportAudioPackageResult> {
  const outDir = path.resolve(params.outputDir);
  const audioOutDir = path.join(outDir, 'audio');
  fs.mkdirSync(audioOutDir, { recursive: true });

  const conn = params.db.getConnection();
  const productRows = conn
    .prepare(
      `SELECT a.*, p.company_id AS prod_company_id, p.source_url AS prod_source_url, p.sku AS prod_sku,
              (SELECT bsa.booth_id FROM booth_slot_assignments bsa WHERE bsa.product_id = p.id LIMIT 1) AS assigned_booth_id
       FROM audio_assets a
       JOIN products p ON p.id = a.entity_id
       WHERE a.entity_type = 'product'
         AND a.status = 'ready'
         AND a.is_active = 1
         AND a.needs_update = 0
         AND a.provider = 'gemini'
         AND a.mime_type = 'audio/mpeg'
         AND a.logical_voice_id IN ('vi-north', 'vi-south')
       ORDER BY a.created_at ASC, a.audio_id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const companyRows = conn
    .prepare(
      `SELECT a.*, c.id AS comp_id
       FROM audio_assets a
       JOIN companies c ON c.id = a.entity_id
       WHERE a.entity_type = 'company'
         AND a.slot_key IN ('welcome', 'company_intro', 'closing')
         AND a.status = 'ready'
         AND a.is_active = 1
         AND a.needs_update = 0
         AND a.provider = 'gemini'
         AND a.mime_type = 'audio/mpeg'
         AND a.logical_voice_id IN ('vi-north', 'vi-south')
       ORDER BY a.created_at ASC, a.audio_id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const items: AudioMigrationManifestItem[] = [];
  let skippedCount = 0;

  const processRow = async (row: Record<string, unknown>, entityType: 'product' | 'company') => {
    const logicalVoiceRaw = String(row.logical_voice_id || '');
    if (!isRegionalVoiceId(logicalVoiceRaw)) {
      skippedCount++;
      return;
    }
    const storageKey = String(row.storage_key || '').trim();
    if (!storageKey || storageKey.includes('/') || storageKey.includes('\\') || storageKey.includes('..')) {
      skippedCount++;
      return;
    }
    const buf = await params.storage.get(storageKey);
    if (!isValidMp3Buffer(buf)) {
      skippedCount++;
      return;
    }
    const checksum = sha256Hex(buf);
    const relPath = `audio/${storageKey}`;
    fs.writeFileSync(path.join(audioOutDir, storageKey), buf);

    const speed = Number(row.speed ?? 1.0);
    const style = String(row.style || '');
    const configVersion = String(row.config_version || 'v1');
    const styleHash = String(row.style_hash || '');
    const modelId = String(row.model_id || 'gemini-3.8-flash-tts');
    const voiceId = String(row.voice_id || 'Aoede');
    const entityId = String(row.entity_id);

    items.push({
      audioId: String(row.audio_id),
      entityType,
      entityId,
      productId: entityType === 'product' ? entityId : '',
      companyId: entityType === 'company' ? entityId : String(row.prod_company_id || ''),
      boothId: entityType === 'product' && row.assigned_booth_id ? String(row.assigned_booth_id) : null,
      sourceUrl: entityType === 'product' ? String(row.prod_source_url || '') : '',
      sku: entityType === 'product' ? String(row.prod_sku || '') : '',
      slotKey: String(row.slot_key || 'intro'),
      logicalVoiceId: logicalVoiceRaw,
      provider: 'gemini',
      modelId,
      voiceId,
      voiceSignature: buildDualVoiceSignature({
        logicalVoiceId: logicalVoiceRaw,
        provider: 'gemini',
        modelId,
        voiceId,
        speed,
        style,
        styleHash,
        configVersion,
      }),
      styleHash,
      contentHash: String(row.content_hash || ''),
      storageKey,
      relativePath: relPath,
      pipelineVersion: AUDIO_MIGRATION_PIPELINE_VERSION,
      mimeType: 'audio/mpeg',
      codec: 'mp3',
      durationSec: Number(row.duration_sec || 0),
      fileSizeBytes: buf.length,
      sha256: checksum,
      transcript: String(row.transcript || ''),
      speed,
      style,
      configVersion,
      createdAt: String(row.created_at || new Date().toISOString()),
    });
  };

  for (const row of productRows) {
    await processRow(row, 'product');
  }
  for (const row of companyRows) {
    await processRow(row, 'company');
  }

  const manifest: AudioMigrationManifest = {
    schemaVersion: AUDIO_MIGRATION_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    sourceWorkspace: 'grand-expo-v28-local',
    itemCount: items.length,
    items,
  };
  const manifestPath = path.join(outDir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  return {
    packageDir: outDir,
    manifestPath,
    exportedCount: items.length,
    skippedCount,
    manifest,
  };
}

function emptyCounts(): Record<DryRunItemStatus, number> {
  return {
    IMPORTABLE: 0,
    ALREADY_EXISTS: 0,
    PRODUCT_NOT_FOUND: 0,
    OWNER_MISMATCH: 0,
    CONTENT_MISMATCH: 0,
    STYLE_MISMATCH: 0,
    CHECKSUM_FAILED: 0,
    IDENTITY_CONFLICT: 0,
    INVALID_AUDIO: 0,
  };
}

function parseAndValidateManifest(packageDir: string): {
  valid: boolean;
  manifest: AudioMigrationManifest | null;
  error?: string;
} {
  const absDir = path.resolve(packageDir);
  const manifestPath = path.join(absDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { valid: false, manifest: null, error: 'Không tìm thấy manifest.json.' };
  }
  if (fs.lstatSync(manifestPath).isSymbolicLink()) {
    return { valid: false, manifest: null, error: 'manifest.json không được phép là symlink.' };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Partial<AudioMigrationManifest>;
    if (
      !parsed ||
      parsed.schemaVersion !== AUDIO_MIGRATION_SCHEMA_VERSION ||
      !Array.isArray(parsed.items)
    ) {
      return { valid: false, manifest: null, error: 'Manifest schemaVersion không hợp lệ hoặc thiếu items.' };
    }
    return { valid: true, manifest: parsed as AudioMigrationManifest };
  } catch (err) {
    return { valid: false, manifest: null, error: `Lỗi đọc manifest.json: ${(err as Error).message}` };
  }
}

interface TargetProductRow {
  id: string;
  company_id: string;
  name: string;
  price: number;
  currency: string;
  description: string;
  source_url: string;
  sku: string;
  status: string;
}

function resolveTargetProduct(
  db: V28CatalogDatabase,
  item: AudioMigrationManifestItem,
  targetCompanyIdOverride?: string
): {
  status: 'matched' | 'not_found' | 'owner_mismatch' | 'conflict';
  product?: TargetProductRow;
  mappedBy: 'product_id' | 'source_url' | 'sku' | 'none';
  reason?: string;
} {
  const conn = db.getConnection();
  const expectedCompanyId = targetCompanyIdOverride || item.companyId;

  // 1. Exact productId match + owner check
  const byId = conn
    .prepare('SELECT id, company_id, name, price, currency, description, source_url, sku, status FROM products WHERE id = ?')
    .get(item.productId) as TargetProductRow | undefined;
  if (byId) {
    if (expectedCompanyId && byId.company_id !== expectedCompanyId) {
      return {
        status: 'owner_mismatch',
        mappedBy: 'product_id',
        reason: `Product ${byId.id} thuộc company ${byId.company_id}, không khớp ${expectedCompanyId}.`,
      };
    }
    return { status: 'matched', product: byId, mappedBy: 'product_id' };
  }

  // 2. Canonical sourceUrl within expected company
  const normSource = normalizeSourceUrl(item.sourceUrl);
  if (normSource) {
    const companyProducts = (
      expectedCompanyId
        ? conn
            .prepare('SELECT id, company_id, name, price, currency, description, source_url, sku, status FROM products WHERE company_id = ?')
            .all(expectedCompanyId)
        : conn
            .prepare('SELECT id, company_id, name, price, currency, description, source_url, sku, status FROM products')
            .all()
    ) as unknown as TargetProductRow[];

    const urlMatches = companyProducts.filter((p) => normalizeSourceUrl(p.source_url) === normSource);
    if (urlMatches.length === 1) {
      return { status: 'matched', product: urlMatches[0], mappedBy: 'source_url' };
    }
    if (urlMatches.length > 1) {
      return {
        status: 'conflict',
        mappedBy: 'none',
        reason: `Tìm thấy ${urlMatches.length} sản phẩm trùng canonical sourceUrl.`,
      };
    }

    // Check if URL exists under a different company -> OWNER_MISMATCH
    if (expectedCompanyId) {
      const anyCompanyMatches = (
        conn
          .prepare('SELECT id, company_id, name, price, currency, description, source_url, sku, status FROM products')
          .all() as unknown as TargetProductRow[]
      ).filter((p) => normalizeSourceUrl(p.source_url) === normSource);
      if (anyCompanyMatches.length > 0) {
        return {
          status: 'owner_mismatch',
          mappedBy: 'none',
          reason: `Canonical sourceUrl thuộc doanh nghiệp khác (${anyCompanyMatches[0].company_id}).`,
        };
      }
    }
  }

  // 3. Unique SKU within expected company
  const cleanSku = String(item.sku || '').trim();
  if (cleanSku) {
    const skuMatches = (
      expectedCompanyId
        ? conn
            .prepare('SELECT id, company_id, name, price, currency, description, source_url, sku, status FROM products WHERE company_id = ? AND sku = ?')
            .all(expectedCompanyId, cleanSku)
        : conn
            .prepare('SELECT id, company_id, name, price, currency, description, source_url, sku, status FROM products WHERE sku = ?')
            .all(cleanSku)
    ) as unknown as TargetProductRow[];
    if (skuMatches.length === 1) {
      return { status: 'matched', product: skuMatches[0], mappedBy: 'sku' };
    }
    if (skuMatches.length > 1) {
      return {
        status: 'conflict',
        mappedBy: 'none',
        reason: `SKU "${cleanSku}" bị trùng (${skuMatches.length} sản phẩm).`,
      };
    }
  }

  return { status: 'not_found', mappedBy: 'none', reason: 'Không tìm thấy sản phẩm đích theo ID, sourceUrl hoặc SKU.' };
}

/**
 * Performs a strictly read-only dry-run validation of an exported audio package
 * against the target DB & storage (0 DB writes, 0 storage writes, 0 TTS calls).
 */
export async function dryRunImportAudioPackage(params: {
  db: V28CatalogDatabase;
  storage: AudioStorageAdapter;
  packageDir: string;
  targetCompanyId?: string;
}): Promise<DryRunAudioPackageResult> {
  const counts = emptyCounts();
  const parsed = parseAndValidateManifest(params.packageDir);
  if (!parsed.valid || !parsed.manifest) {
    return {
      packageDir: path.resolve(params.packageDir),
      schemaValid: false,
      totalItems: 0,
      counts,
      items: [],
    };
  }

  const conn = params.db.getConnection();
  const results: DryRunAudioItemResult[] = [];

  for (const item of parsed.manifest.items) {
    const pushResult = (r: DryRunAudioItemResult) => {
      counts[r.status]++;
      results.push(r);
    };

    // Validate logical voice & preset compatibility
    if (!isRegionalVoiceId(item.logicalVoiceId)) {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: null,
        mappedBy: 'none',
        logicalVoiceId: String(item.logicalVoiceId),
        targetAudioId: null,
        targetStorageKey: null,
        status: 'INVALID_AUDIO',
        reason: `Logical voice ID không hợp lệ: ${item.logicalVoiceId}`,
      });
      continue;
    }

    const preset = resolveRegionalVoicePreset(item.logicalVoiceId);
    if (
      item.provider !== 'gemini' ||
      item.modelId !== preset.modelId ||
      item.voiceId !== preset.providerVoiceId ||
      item.styleHash !== preset.styleHash ||
      item.pipelineVersion !== AUDIO_MIGRATION_PIPELINE_VERSION
    ) {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: null,
        mappedBy: 'none',
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: null,
        targetStorageKey: null,
        status: 'STYLE_MISMATCH',
        reason: 'Style hash, model, voice hoặc pipelineVersion không khớp cấu hình V1/V2 chuẩn.',
      });
      continue;
    }

    // Validate path safety, existence, checksum & MP3 codec header
    const pathCheck = isSafeRelativePackagePath(params.packageDir, item.relativePath);
    if (!pathCheck.ok || !fs.existsSync(pathCheck.absPath)) {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: null,
        mappedBy: 'none',
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: null,
        targetStorageKey: null,
        status: 'INVALID_AUDIO',
        reason: pathCheck.reason || `Thiếu file MP3: ${item.relativePath}`,
      });
      continue;
    }

    const buf = fs.readFileSync(pathCheck.absPath);
    if (buf.length !== item.fileSizeBytes || sha256Hex(buf) !== item.sha256) {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: null,
        mappedBy: 'none',
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: null,
        targetStorageKey: null,
        status: 'CHECKSUM_FAILED',
        reason: 'SHA-256 checksum hoặc file size không khớp manifest.',
      });
      continue;
    }

    if (item.mimeType !== 'audio/mpeg' || item.codec !== 'mp3' || !isValidMp3Buffer(buf)) {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: null,
        mappedBy: 'none',
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: null,
        targetStorageKey: null,
        status: 'INVALID_AUDIO',
        reason: 'File không phải MP3 hợp lệ.',
      });
      continue;
    }

    const itemEntityType: 'product' | 'company' = item.entityType === 'company' ? 'company' : 'product';

    if (itemEntityType === 'company') {
      const validSlots = new Set(['welcome', 'company_intro', 'closing']);
      if (!validSlots.has(item.slotKey)) {
        pushResult({
          sourceAudioId: item.audioId,
          entityType: 'company',
          sourceProductId: item.entityId || item.companyId,
          targetProductId: null,
          mappedBy: 'none',
          logicalVoiceId: item.logicalVoiceId,
          targetAudioId: null,
          targetStorageKey: null,
          status: 'INVALID_AUDIO',
          reason: `Slot key không hợp lệ cho shared company audio: ${item.slotKey}`,
        });
        continue;
      }

      const sourceCompanyId = item.companyId || item.entityId || '';
      const expectedCompanyId = params.targetCompanyId || sourceCompanyId;
      if (params.targetCompanyId && sourceCompanyId && params.targetCompanyId !== sourceCompanyId) {
        pushResult({
          sourceAudioId: item.audioId,
          entityType: 'company',
          sourceProductId: sourceCompanyId,
          targetProductId: null,
          mappedBy: 'company_id',
          logicalVoiceId: item.logicalVoiceId,
          targetAudioId: null,
          targetStorageKey: null,
          status: 'OWNER_MISMATCH',
          reason: `Shared company audio thuộc ${sourceCompanyId}, không khớp ${params.targetCompanyId}.`,
        });
        continue;
      }

      const targetCompany = conn
        .prepare('SELECT id FROM companies WHERE id = ? LIMIT 1')
        .get(expectedCompanyId) as { id: string } | undefined;
      if (!targetCompany) {
        pushResult({
          sourceAudioId: item.audioId,
          entityType: 'company',
          sourceProductId: sourceCompanyId,
          targetProductId: null,
          mappedBy: 'none',
          logicalVoiceId: item.logicalVoiceId,
          targetAudioId: null,
          targetStorageKey: null,
          status: 'PRODUCT_NOT_FOUND',
          reason: `Không tìm thấy company đích: ${expectedCompanyId}`,
        });
        continue;
      }

      const expectedContentHash = computeAudioContentHash({
        text: item.transcript,
        language: preset.language,
        voiceId: preset.providerVoiceId,
        modelId: preset.modelId,
        mimeType: 'auto',
        provider: 'gemini',
        speed: item.speed || 1.0,
        style: preset.style,
        configVersion: item.configVersion || 'v1',
        logicalVoiceId: preset.logicalVoiceId,
        styleHash: preset.styleHash,
        outputConfiguration: preset.outputConfiguration,
        pipelineVersion: AUDIO_MIGRATION_PIPELINE_VERSION,
      });
      if (expectedContentHash !== item.contentHash) {
        pushResult({
          sourceAudioId: item.audioId,
          entityType: 'company',
          sourceProductId: sourceCompanyId,
          targetProductId: targetCompany.id,
          mappedBy: 'company_id',
          logicalVoiceId: item.logicalVoiceId,
          targetAudioId: null,
          targetStorageKey: null,
          status: 'CONTENT_MISMATCH',
          reason: 'Content hash của shared company audio không khớp transcript/preset.',
        });
        continue;
      }

      const existingReady = conn
        .prepare(
          `SELECT audio_id, storage_key FROM audio_assets
           WHERE entity_type = 'company' AND entity_id = ? AND slot_key = ? AND logical_voice_id = ?
             AND status = 'ready' AND is_active = 1 AND needs_update = 0
             AND provider = 'gemini' AND mime_type = 'audio/mpeg'
           LIMIT 1`
        )
        .get(targetCompany.id, item.slotKey, item.logicalVoiceId) as
        | { audio_id: string; storage_key: string }
        | undefined;

      if (existingReady && (await params.storage.exists(existingReady.storage_key))) {
        pushResult({
          sourceAudioId: item.audioId,
          entityType: 'company',
          sourceProductId: sourceCompanyId,
          targetProductId: targetCompany.id,
          mappedBy: 'company_id',
          logicalVoiceId: item.logicalVoiceId,
          targetAudioId: existingReady.audio_id,
          targetStorageKey: existingReady.storage_key,
          status: 'ALREADY_EXISTS',
          reason: 'Company đích đã có shared Gemini MP3 READY hợp lệ.',
        });
        continue;
      }

      const targetStorageKey = `company_${targetCompany.id}_${item.slotKey}_${item.logicalVoiceId}_${item.contentHash}.mp3`;
      const storageKeyCollision = conn
        .prepare('SELECT audio_id, entity_type, entity_id FROM audio_assets WHERE storage_key = ? LIMIT 1')
        .get(targetStorageKey) as { audio_id: string; entity_type: string; entity_id: string } | undefined;
      if (
        storageKeyCollision &&
        (storageKeyCollision.entity_type !== 'company' || storageKeyCollision.entity_id !== targetCompany.id)
      ) {
        pushResult({
          sourceAudioId: item.audioId,
          entityType: 'company',
          sourceProductId: sourceCompanyId,
          targetProductId: targetCompany.id,
          mappedBy: 'company_id',
          logicalVoiceId: item.logicalVoiceId,
          targetAudioId: null,
          targetStorageKey,
          status: 'IDENTITY_CONFLICT',
          reason: `Storage key collision với audio ${storageKeyCollision.audio_id}.`,
        });
        continue;
      }

      let targetAudioId = item.audioId;
      const audioIdCollision = conn
        .prepare('SELECT entity_type, entity_id, slot_key, logical_voice_id FROM audio_assets WHERE audio_id = ? LIMIT 1')
        .get(item.audioId) as
        | { entity_type: string; entity_id: string; slot_key: string; logical_voice_id: string }
        | undefined;
      if (
        audioIdCollision &&
        (audioIdCollision.entity_type !== 'company' ||
          audioIdCollision.entity_id !== targetCompany.id ||
          audioIdCollision.slot_key !== item.slotKey ||
          audioIdCollision.logical_voice_id !== item.logicalVoiceId)
      ) {
        targetAudioId = `aud-${crypto.randomBytes(6).toString('hex')}`;
      }

      pushResult({
        sourceAudioId: item.audioId,
        entityType: 'company',
        sourceProductId: sourceCompanyId,
        targetProductId: targetCompany.id,
        mappedBy: 'company_id',
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId,
        targetStorageKey,
        status: 'IMPORTABLE',
        reason: `Sẵn sàng import shared company audio (${item.slotKey}).`,
      });
      continue;
    }

    // Resolve target product
    const resolved = resolveTargetProduct(params.db, item, params.targetCompanyId);
    if (resolved.status === 'not_found') {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: null,
        mappedBy: 'none',
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: null,
        targetStorageKey: null,
        status: 'PRODUCT_NOT_FOUND',
        reason: resolved.reason || 'Không tìm thấy sản phẩm đích.',
      });
      continue;
    }
    if (resolved.status === 'owner_mismatch') {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: null,
        mappedBy: resolved.mappedBy,
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: null,
        targetStorageKey: null,
        status: 'OWNER_MISMATCH',
        reason: resolved.reason || 'Sai doanh nghiệp sở hữu.',
      });
      continue;
    }
    if (resolved.status === 'conflict' || !resolved.product) {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: null,
        mappedBy: 'none',
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: null,
        targetStorageKey: null,
        status: 'IDENTITY_CONFLICT',
        reason: resolved.reason || 'Xung đột định danh sản phẩm.',
      });
      continue;
    }

    const targetProduct = resolved.product;
    // Verify contentHash compatibility against target product's real narration
    const expectedTranscript = buildProductIntroTranscript({
      name: targetProduct.name,
      price: targetProduct.price,
      currency: targetProduct.currency,
      description: targetProduct.description,
    });
    const expectedContentHash = computeAudioContentHash({
      text: expectedTranscript,
      language: preset.language,
      voiceId: preset.providerVoiceId,
      modelId: preset.modelId,
      mimeType: 'auto',
      provider: 'gemini',
      speed: 1.0,
      style: preset.style,
      configVersion: 'v1',
      logicalVoiceId: preset.logicalVoiceId,
      styleHash: preset.styleHash,
      outputConfiguration: preset.outputConfiguration,
      pipelineVersion: AUDIO_MIGRATION_PIPELINE_VERSION,
    });
    if (expectedContentHash !== item.contentHash) {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: targetProduct.id,
        mappedBy: resolved.mappedBy,
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: null,
        targetStorageKey: null,
        status: 'CONTENT_MISMATCH',
        reason: 'Nội dung narration/content_hash của sản phẩm đích khác với audio trong package.',
      });
      continue;
    }

    // Check if target already has READY audio for (product, logical_voice_id)
    const existingReady = conn
      .prepare(
        `SELECT audio_id, storage_key, content_hash, style_hash FROM audio_assets
         WHERE entity_type = 'product' AND entity_id = ? AND logical_voice_id = ?
           AND status = 'ready' AND is_active = 1 AND needs_update = 0
           AND provider = 'gemini' AND mime_type = 'audio/mpeg'
         LIMIT 1`
      )
      .get(targetProduct.id, item.logicalVoiceId) as
      | { audio_id: string; storage_key: string; content_hash: string; style_hash: string }
      | undefined;

    if (existingReady && (await params.storage.exists(existingReady.storage_key))) {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: targetProduct.id,
        mappedBy: resolved.mappedBy,
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: existingReady.audio_id,
        targetStorageKey: existingReady.storage_key,
        status: 'ALREADY_EXISTS',
        reason: 'Sản phẩm đích đã có audio Gemini READY hợp lệ.',
      });
      continue;
    }

    const targetStorageKey = `product_${targetProduct.id}_${item.slotKey}_${item.logicalVoiceId}_${item.contentHash}.mp3`;
    const storageKeyCollision = conn
      .prepare('SELECT audio_id, entity_id FROM audio_assets WHERE storage_key = ? LIMIT 1')
      .get(targetStorageKey) as { audio_id: string; entity_id: string } | undefined;
    if (storageKeyCollision && storageKeyCollision.entity_id !== targetProduct.id) {
      pushResult({
        sourceAudioId: item.audioId,
        sourceProductId: item.productId,
        targetProductId: targetProduct.id,
        mappedBy: resolved.mappedBy,
        logicalVoiceId: item.logicalVoiceId,
        targetAudioId: null,
        targetStorageKey,
        status: 'IDENTITY_CONFLICT',
        reason: `Storage key collision với audio ${storageKeyCollision.audio_id}.`,
      });
      continue;
    }

    // Determine target audioId: reuse source audioId unless taken by a different entity/voice
    let targetAudioId = item.audioId;
    const audioIdCollision = conn
      .prepare('SELECT entity_id, logical_voice_id FROM audio_assets WHERE audio_id = ? LIMIT 1')
      .get(item.audioId) as { entity_id: string; logical_voice_id: string } | undefined;
    if (
      audioIdCollision &&
      (audioIdCollision.entity_id !== targetProduct.id || audioIdCollision.logical_voice_id !== item.logicalVoiceId)
    ) {
      targetAudioId = `aud-${crypto.randomBytes(6).toString('hex')}`;
    }

    pushResult({
      sourceAudioId: item.audioId,
      sourceProductId: item.productId,
      targetProductId: targetProduct.id,
      mappedBy: resolved.mappedBy,
      logicalVoiceId: item.logicalVoiceId,
      targetAudioId,
      targetStorageKey,
      status: 'IMPORTABLE',
      reason: `Sẵn sàng import (${resolved.mappedBy}).`,
    });
  }

  return {
    packageDir: path.resolve(params.packageDir),
    schemaValid: true,
    totalItems: parsed.manifest.items.length,
    counts,
    items: results,
  };
}

/**
 * Idempotently imports validated MP3s & metadata into target DB & AudioStorageAdapter.
 * Defaults to dry-run unless `confirmImport === true`. Never calls any TTS provider.
 */
export async function importAudioPackage(params: {
  db: V28CatalogDatabase;
  storage: AudioStorageAdapter;
  packageDir: string;
  targetCompanyId?: string;
  confirmImport?: boolean;
}): Promise<ImportAudioPackageResult> {
  const dryRunResult = await dryRunImportAudioPackage({
    db: params.db,
    storage: params.storage,
    packageDir: params.packageDir,
    targetCompanyId: params.targetCompanyId,
  });

  if (params.confirmImport !== true || !dryRunResult.schemaValid) {
    return {
      dryRun: true,
      dryRunResult,
      importedCount: 0,
      skippedAlreadyExists: dryRunResult.counts.ALREADY_EXISTS,
      skippedConflictsOrErrors:
        dryRunResult.totalItems - dryRunResult.counts.IMPORTABLE - dryRunResult.counts.ALREADY_EXISTS,
      failedDuringWrite: [],
    };
  }

  const parsed = parseAndValidateManifest(params.packageDir);
  const manifestMap = new Map((parsed.manifest?.items || []).map((i) => [i.audioId, i]));
  const conn = params.db.getConnection();

  let importedCount = 0;
  const failedDuringWrite: Array<{ sourceAudioId: string; reason: string; rolledBack: boolean }> = [];

  for (const plan of dryRunResult.items) {
    if (plan.status !== 'IMPORTABLE' || !plan.targetProductId || !plan.targetAudioId || !plan.targetStorageKey) {
      continue;
    }
    const manifestItem = manifestMap.get(plan.sourceAudioId);
    if (!manifestItem) continue;

    const absPath = path.resolve(params.packageDir, manifestItem.relativePath);
    const buf = fs.readFileSync(absPath);
    let wroteBinary = false;
    const existedBefore = await params.storage.exists(plan.targetStorageKey).catch(() => false);

    try {
      // 1. Write binary to storage adapter
      await params.storage.put(plan.targetStorageKey, buf);
      wroteBinary = true;

      // 2. Read back & verify checksum before touching DB
      const readBack = await params.storage.get(plan.targetStorageKey);
      if (!readBack || sha256Hex(readBack) !== manifestItem.sha256) {
        throw new Error('Xác minh đọc lại binary từ storage thất bại.');
      }

      // 3. Persist READY metadata atomically
      const nowIso = new Date().toISOString();
      params.db.runInTransaction(() => {
        conn
          .prepare(
            `INSERT INTO audio_assets (
              audio_id, entity_type, entity_id, slot_key, content_hash,
              language, voice_id, model_id, provider, source_type, speed, style, config_version,
              needs_update, is_active, original_filename, error_message,
              storage_key, mime_type, duration_sec, transcript, status, created_at, updated_at,
              logical_voice_id, style_hash
            ) VALUES (?, ?, ?, ?, ?, 'vi-VN', ?, ?, 'gemini', 'pre_generated', ?, ?, ?, 0, 1, '', '', ?, 'audio/mpeg', ?, ?, 'ready', ?, ?, ?, ?)
            ON CONFLICT(audio_id) DO UPDATE SET
              storage_key = excluded.storage_key,
              status = 'ready',
              is_active = 1,
              needs_update = 0,
              updated_at = excluded.updated_at`
          )
          .run(
            plan.targetAudioId,
            plan.entityType || 'product',
            plan.targetProductId,
            manifestItem.slotKey,
            manifestItem.contentHash,
            manifestItem.voiceId,
            manifestItem.modelId,
            manifestItem.speed,
            manifestItem.style,
            manifestItem.configVersion,
            plan.targetStorageKey,
            manifestItem.durationSec,
            manifestItem.transcript,
            manifestItem.createdAt,
            nowIso,
            manifestItem.logicalVoiceId,
            manifestItem.styleHash
          );
      });
      importedCount++;
    } catch (err) {
      let rolledBack = false;
      if (wroteBinary && !existedBefore && params.storage.delete) {
        try {
          await params.storage.delete(plan.targetStorageKey);
          rolledBack = true;
        } catch {
          rolledBack = false;
        }
      }
      failedDuringWrite.push({
        sourceAudioId: plan.sourceAudioId,
        reason: (err as Error).message,
        rolledBack,
      });
    }
  }

  return {
    dryRun: false,
    dryRunResult,
    importedCount,
    skippedAlreadyExists: dryRunResult.counts.ALREADY_EXISTS,
    skippedConflictsOrErrors:
      dryRunResult.totalItems - dryRunResult.counts.IMPORTABLE - dryRunResult.counts.ALREADY_EXISTS,
    failedDuringWrite,
  };
}
