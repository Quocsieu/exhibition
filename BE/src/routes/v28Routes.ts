import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import express, { Router, type Request, type Response } from 'express';
import {
  requireAdminAuth,
  requireAuthenticatedUser,
  assertExhibitorCompanyScope,
  isRequestAuthenticatedAdmin,
  getDemoAccountCredentials,
} from '../middleware/adminAuth.js';
import {
  MAX_PRODUCTS_PER_COMPANY,
  DEFAULT_EXHIBITOR_MAX_PRODUCTS,
  type V28CatalogDatabase,
} from '../database/v28Database.js';
import {
  V28ProductAssetLifecycleService,
  isAutoAssetWorkerEnabled,
} from '../services/v28ProductAssetLifecycleService.js';
import { V28ImageAssetWorker } from '../services/v28ImageAssetWorker.js';
import { V28DualVoiceAudioWorker } from '../services/v28DualVoiceAudioWorker.js';
import { V28AssetLifecycleCoordinator } from '../services/v28AssetLifecycleCoordinator.js';
import { V28PublishReadinessService } from '../services/v28PublishReadinessService.js';
import { V28ExcelImportService, MAX_EXCEL_FILE_BYTES } from '../services/v28ExcelImportService.js';
import { V28AiLiveMcService, AI_LIVE_LANGUAGES } from '../services/v28AiLiveMcService.js';
import { V28DomainOnboardingService } from '../services/v28DomainOnboardingService.js';
import {
  resolveTikTokLiveStream,
  isAllowedTikTokCdnUrl,
  rewriteHlsPlaylistUrls,
  fetchTikTokProxyResource,
} from '../services/v28/tiktokLiveStreamService.js';
import {
  isFacebookShortShareUrl,
  resolveFacebookVideoUrl,
  isAllowedFacebookCdnUrl,
  fetchFacebookLiveCoverUrl,
} from '../services/v28/facebookLiveService.js';
import {
  V28LiveVideoService,
  MAX_VIDEOS_PER_BOOTH,
  normalizeVideoUrl,
} from '../services/v28LiveVideoService.js';
import {
  CreateCompanyInputSchema,
  UpdateCompanyInputSchema,
  CreateV28ProductInputSchema,
  UpdateV28ProductInputSchema,
  ExcelDuplicateStrategySchema,
  V28UrlImportInputSchema,
  CreateExhibitionInputSchema,
  CreateDraftLayoutInputSchema,
  UpdateZoneInputSchema,
  UpdateDraftBoothPlacementInputSchema,
  RollbackVersionInputSchema,
} from '../schemas/v28Schemas.js';
import { V28ExhibitionService, type ExhibitionVersionDetail } from '../services/v28/exhibitionService.js';
import { V28CategoryService } from '../services/v28/categoryService.js';
import { V28OrderService } from '../services/v28/orderService.js';
import { registerV28OrderRoutes } from './v28OrderRoutes.js';
import { V28AudioCacheService, MAX_ADMIN_AUDIO_UPLOAD_BYTES, type AudioMode } from '../services/v28/audioCacheService.js';
import { V28LipSyncVideoService } from '../services/v28/lipSyncVideoService.js';
import { V28VoiceApprovalService } from '../services/v28/tts/voiceApprovalService.js';
import { V28AudioBatchManager } from '../services/v28/tts/audioBatchManager.js';
import {
  isNeutralVoiceProfileId,
  NEUTRAL_VOICE_PROFILES,
  VIETNAMESE_TTS_TEST_SENTENCES,
  type NeutralVoiceProfileId,
  type TtsProviderId,
} from '../services/v28/tts/ttsTypes.js';
import {
  DEFAULT_REGIONAL_VOICE_ID,
  parseRegionalVoiceId,
  REGIONAL_VOICE_LIST,
} from '../services/v28/tts/regionalVoicePresets.js';
import { V28SupertonicTtsService } from '../services/v28/supertonicTtsService.js';
import { V28AiConsultantService } from '../services/v28/aiConsultantService.js';
import { V28VisitorJourneyService } from '../services/v28/visitorJourneyService.js';
import { V28RewardRedemptionService } from '../services/v28/rewardRedemptionService.js';
import {
  fetchExternalProductHtml,
  extractProductFromHtml,
  ExternalFetchError,
  validateExternalUrlSafety,
} from '../integrations/productAdapter.js';
import {
  crawlWebsiteForProducts,
  MAX_TARGET_PRODUCTS,
  validateTargetCount,
} from '../services/v28WebsiteCrawlerService.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import {
  renderBackdropBuffer,
  renderAndPersistBoothBackdrop,
} from '../services/v28LiveBackdropService.js';
import { z } from 'zod';

export function sanitizePlainText(raw: string, maxLen = 2000): string {
  return String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/javascript:/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const URL_IMPORT_RATE_WINDOW_MS = 60_000;
const URL_IMPORT_MAX_PER_WINDOW = 15;
const urlImportHistory = new Map<string, number[]>();

function checkUrlImportRateLimit(actorKey: string): boolean {
  const now = Date.now();
  const recent = (urlImportHistory.get(actorKey) || []).filter((ts) => now - ts < URL_IMPORT_RATE_WINDOW_MS);
  if (recent.length >= URL_IMPORT_MAX_PER_WINDOW) {
    urlImportHistory.set(actorKey, recent);
    return false;
  }
  recent.push(now);
  urlImportHistory.set(actorKey, recent);
  return true;
}

function getParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] || '' : value || '';
}

const ExcelPreviewBodySchema = z.object({
  companyId: z.string().trim().min(1, 'Bắt buộc chọn doanh nghiệp'),
  filename: z.string().trim().min(1).max(200).default('import.xlsx'),
  fileBase64: z.string().min(1, 'Thiếu dữ liệu tệp Excel'),
});

const ExcelCommitBodySchema = z.object({
  previewToken: z.string().min(10, 'Thiếu previewToken'),
  duplicateStrategy: ExcelDuplicateStrategySchema.default('skip'),
});

const AssignBoothSlotBodySchema = z.object({
  productId: z.string().trim().min(1, 'Thiếu productId'),
});

function getHttpStatus(err: unknown, fallback = 400): number {
  const code = (err as { statusCode?: number } | null)?.statusCode;
  return typeof code === 'number' && code >= 400 && code < 600 ? code : fallback;
}

export function createV28ApiRoutes(
  v28Db: V28CatalogDatabase,
  excelService = new V28ExcelImportService(v28Db),
  exhibitionService = new V28ExhibitionService(v28Db),
  onLayoutPublished?: (version: ExhibitionVersionDetail) => void,
  audioCacheService = new V28AudioCacheService(v28Db),
  aiConsultantService = new V28AiConsultantService(v28Db, exhibitionService),
  visitorJourneyService = new V28VisitorJourneyService(v28Db, exhibitionService),
  productImageService = V28ProductImageService.fromEnv(),
  supertonicTtsService = new V28SupertonicTtsService()
): Router {
  const categoryService = new V28CategoryService(v28Db);
  const rewardRedemptionService = new V28RewardRedemptionService(
    v28Db,
    exhibitionService,
    visitorJourneyService
  );
  const voiceApprovalService = new V28VoiceApprovalService(v28Db, audioCacheService);
  const audioBatchManager = new V28AudioBatchManager(v28Db, audioCacheService, voiceApprovalService);
  const assetLifecycleService = new V28ProductAssetLifecycleService(v28Db);
  const assetCoordinator = new V28AssetLifecycleCoordinator(
    v28Db,
    new V28ImageAssetWorker(v28Db, productImageService),
    new V28DualVoiceAudioWorker(v28Db, audioCacheService)
  );
  assetCoordinator.setOnBoothPlacementsFlushed(() => {
    invalidatePublishedWorldCache();
  });
  if (isAutoAssetWorkerEnabled() && !process.env.VITEST) {
    assetCoordinator.recoverInterruptedJobsOnStartup();
    assetCoordinator.notifyNewWork();
  }
  const publishReadinessService = new V28PublishReadinessService(
    v28Db,
    exhibitionService,
    audioCacheService
  );
  const aiLiveMcService = new V28AiLiveMcService(v28Db, audioCacheService);
  const domainOnboardingService = new V28DomainOnboardingService(v28Db, assetLifecycleService, assetCoordinator);
  const liveVideoService = new V28LiveVideoService();
  const lipSyncVideoService = new V28LipSyncVideoService(v28Db, audioCacheService);
  const router = Router();
  // Phase 5 Hardening: Strict 512kb default for V28 routes; 8mb on /imports/excel/preview, 15mb on /admin/audio/upload, 70mb on /live-videos/upload
  const excelUploadJsonParser = express.json({ limit: '8mb' });
  const adminAudioUploadJsonParser = express.json({ limit: '15mb' });
  const liveVideoUploadJsonParser = express.json({ limit: '70mb' });
  const defaultV28JsonParser = express.json({ limit: '512kb' });
  router.use((req, res, next) => {
    if (
      req.path === '/imports/excel/preview' ||
      req.path === '/admin/audio/upload' ||
      req.path.endsWith('/live-videos/upload') ||
      req.path.endsWith('/mc-avatar/upload')
    ) {
      next();
      return;
    }
    defaultV28JsonParser(req, res, next);
  });

  // Phase 2 Hardening: Single-entry in-memory cache + ETag for public Published Active World ONLY
  // Note: Single-instance in-memory cache; multi-instance deployments require shared Redis/pub-sub invalidation.
  let publishedWorldCache: {
    versionId: string;
    jsonBody: string;
    gzipBody: Buffer;
    etag: string;
    builtAt: number;
  } | null = null;
  const invalidatePublishedWorldCache = () => {
    publishedWorldCache = null;
  };

  // Health & Isolation Status
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      version: 'v28-phase1',
      migration: v28Db.lastMigrationReport,
    });
  });

  // ============================================================================
  // A. COMPANY MANAGEMENT
  // ============================================================================
  router.get('/company', (req: Request, res: Response) => {
    const requestedExhId = typeof req.query.exhibitionId === 'string' ? req.query.exhibitionId.trim() : '';
    const activeCompanies = v28Db.listCompanies({ status: 'active' });
    let activeWorld: ReturnType<typeof exhibitionService.getActiveExhibitionWorld> | null = null;
    try {
      activeWorld = exhibitionService.getActiveExhibitionWorld();
    } catch {
      activeWorld = null;
    }
    const ownerId =
      activeWorld?.ownerCompanyId ||
      activeWorld?.booths.find((b) => b.companyId)?.companyId ||
      activeCompanies[0]?.id ||
      null;
    const ownerCompany = activeCompanies.find((c) => c.id === ownerId) || activeCompanies[0] || null;
    let latestDraftVersionId: string | null = null;
    let latestDraftVersionNumber: number | null = null;
    let latestDraftOwnerCompanyId: string | null = null;
    if (activeWorld?.exhibitionId) {
      try {
        const draftRow = v28Db
          .getConnection()
          .prepare(
            `SELECT id, version_number, layout_config_json FROM exhibition_versions WHERE exhibition_id = ? AND status = 'draft' ORDER BY version_number DESC LIMIT 1`
          )
          .get(activeWorld.exhibitionId) as { id: string; version_number: number; layout_config_json: string } | undefined;
        if (draftRow) {
          latestDraftVersionId = draftRow.id;
          latestDraftVersionNumber = draftRow.version_number;
          try {
            const parsed = JSON.parse(draftRow.layout_config_json || '{}') as { ownerCompanyId?: string };
            if (typeof parsed.ownerCompanyId === 'string' && parsed.ownerCompanyId.trim()) {
              latestDraftOwnerCompanyId = parsed.ownerCompanyId.trim();
            }
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }
    }
    const latestDraftCompany = latestDraftOwnerCompanyId
      ? activeCompanies.find((c) => c.id === latestDraftOwnerCompanyId) || null
      : null;
    res.json({
      state: ownerCompany ? 'bound' : 'empty',
      exhibitionId: activeWorld?.exhibitionId || requestedExhId || null,
      exhibitionName: activeWorld?.exhibitionName || null,
      company: ownerCompany ? { ...ownerCompany, boothCount: ownerCompany.boothCount ?? 0, productCount: ownerCompany.productCount ?? 0 } : null,
      currentPublishedOwnerId: ownerCompany?.id || null,
      latestDraftVersionId,
      latestDraftVersionNumber,
      latestDraftOwnerCompanyId,
      latestDraftCompany: latestDraftCompany
        ? { ...latestDraftCompany, boothCount: latestDraftCompany.boothCount ?? 0, productCount: latestDraftCompany.productCount ?? 0 }
        : null,
      candidateCompanies: activeCompanies.map((c) => ({
        ...c,
        boothCount: c.boothCount ?? 0,
        productCount: c.productCount ?? 0,
      })),
    });
  });

  router.patch('/company', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = UpdateCompanyInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ.' });
      return;
    }
    try {
      const activeCompanies = v28Db.listCompanies({ status: 'active' });
      let activeWorld: ReturnType<typeof exhibitionService.getActiveExhibitionWorld> | null = null;
      try {
        activeWorld = exhibitionService.getActiveExhibitionWorld();
      } catch {
        activeWorld = null;
      }
      const ownerId =
        activeWorld?.ownerCompanyId ||
        activeWorld?.booths.find((b) => b.companyId)?.companyId ||
        activeCompanies[0]?.id ||
        null;
      const ownerCompany = activeCompanies.find((c) => c.id === ownerId) || activeCompanies[0] || null;
      if (!ownerCompany) {
        res.status(409).json({
          error: 'Chưa có doanh nghiệp chủ sở hữu để chỉnh sửa.',
          errorCode: 'OWNER_COMPANY_REQUIRED',
        });
        return;
      }
      const company = v28Db.updateCompany(ownerCompany.id, parsed.data);
      invalidatePublishedWorldCache();
      res.json({ company });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/company/select-owner', requireAdminAuth, (req: Request, res: Response) => {
    const body = (req.body || {}) as { companyId?: string; exhibitionId?: string };
    const companyId = typeof body.companyId === 'string' ? body.companyId.trim() : '';
    if (!companyId) {
      res.status(400).json({ error: 'Thiếu companyId để chọn doanh nghiệp chủ sở hữu.' });
      return;
    }
    const chosen = v28Db.getCompanyById(companyId);
    if (!chosen || chosen.status !== 'active') {
      res.status(404).json({ error: 'Doanh nghiệp không tồn tại hoặc đang bị vô hiệu hóa.' });
      return;
    }
    const activeCompanies = v28Db.listCompanies({ status: 'active' });
    let activeWorld: ReturnType<typeof exhibitionService.getActiveExhibitionWorld> | null = null;
    try {
      activeWorld = exhibitionService.getActiveExhibitionWorld();
    } catch {
      activeWorld = null;
    }
    const chosenWithCounts = activeCompanies.find((c) => c.id === chosen.id);
    res.json({
      state: 'bound',
      exhibitionId: activeWorld?.exhibitionId || body.exhibitionId || null,
      exhibitionName: activeWorld?.exhibitionName || null,
      company: {
        ...chosen,
        boothCount: chosenWithCounts?.boothCount ?? 0,
        productCount: chosenWithCounts?.productCount ?? 0,
      },
      currentPublishedOwnerId: chosen.id,
      candidateCompanies: activeCompanies.map((c) => ({
        ...c,
        boothCount: c.boothCount ?? 0,
        productCount: c.productCount ?? 0,
      })),
    });
  });

  router.post('/company/replace', requireAdminAuth, (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const parsed = CreateCompanyInputSchema.safeParse({
      name: body.name,
      slug: body.slug,
      category: body.category || 'General',
      description: body.description || '',
      contactEmail: body.contactEmail || '',
      contactPhone: body.contactPhone || '',
      contactUrl: body.contactUrl || '',
      logoUrl: body.logoUrl || '',
    });
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thông tin doanh nghiệp không hợp lệ.' });
      return;
    }
    try {
      const created = v28Db.createCompany(parsed.data);
      const activeCompanies = v28Db.listCompanies({ status: 'active' });
      let activeWorld: ReturnType<typeof exhibitionService.getActiveExhibitionWorld> | null = null;
      try {
        activeWorld = exhibitionService.getActiveExhibitionWorld();
      } catch {
        activeWorld = null;
      }
      const createdWithCounts = activeCompanies.find((c) => c.id === created.id);
      res.status(201).json({
        state: 'bound',
        exhibitionId:
          activeWorld?.exhibitionId ||
          (typeof body.exhibitionId === 'string' ? body.exhibitionId : null),
        exhibitionName: activeWorld?.exhibitionName || null,
        company: {
          ...created,
          boothCount: createdWithCounts?.boothCount ?? 0,
          productCount: createdWithCounts?.productCount ?? 0,
        },
        currentPublishedOwnerId: created.id,
        candidateCompanies: activeCompanies.map((c) => ({
          ...c,
          boothCount: c.boothCount ?? 0,
          productCount: c.productCount ?? 0,
        })),
      });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/companies', (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
    const status = rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all';
    const companies = v28Db.listCompanies({ q, status });
    res.json({ companies });
  });

  router.get('/companies/:id', (req: Request, res: Response) => {
    const company = v28Db.getCompanyById(getParam(req.params.id));
    if (!company) {
      res.status(404).json({ error: 'Không tìm thấy doanh nghiệp.' });
      return;
    }
    res.json({ company });
  });

  // Phase 6: Authenticated, owner-isolated Asset Lifecycle Progress & Retry API
  router.get('/companies/:companyId/asset-progress', requireAuthenticatedUser, (req: Request, res: Response) => {
    const companyId = getParam(req.params.companyId);
    if (!assertExhibitorCompanyScope(res, companyId)) return;
    const company = v28Db.getCompanyById(companyId);
    if (!company) {
      res.status(404).json({ error: 'Không tìm thấy doanh nghiệp.' });
      return;
    }
    const progress = assetLifecycleService.getCompanyAssetProgress(companyId);
    res.json({ progress });
  });

  router.post('/companies/:companyId/asset-progress/retry', requireAuthenticatedUser, (req: Request, res: Response) => {
    const companyId = getParam(req.params.companyId);
    if (!assertExhibitorCompanyScope(res, companyId)) return;
    const company = v28Db.getCompanyById(companyId);
    if (!company) {
      res.status(404).json({ error: 'Không tìm thấy doanh nghiệp.' });
      return;
    }
    const body = (req.body || {}) as {
      productIds?: unknown;
      assetTypes?: unknown;
    };
    const productIds = Array.isArray(body.productIds)
      ? body.productIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : undefined;
    const validTypes = new Set(['image', 'audio_north', 'audio_south']);
    const assetTypes = Array.isArray(body.assetTypes)
      ? body.assetTypes.filter((x): x is 'image' | 'audio_north' | 'audio_south' =>
        typeof x === 'string' && validTypes.has(x)
      )
      : undefined;
    try {
      const isKilled = process.env.AUTO_ASSET_KILL_SWITCH === 'true';
      const result = assetLifecycleService.retryFailedCompanyAssets(companyId, {
        productIds,
        assetTypes,
        isKilled,
      });
      if (result.retriedCount > 0) assetCoordinator.notifyNewWork();
      res.json({ ...result, progress: assetLifecycleService.getCompanyAssetProgress(companyId) });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/companies', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = CreateCompanyInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu doanh nghiệp không hợp lệ.' });
      return;
    }
    try {
      const company = v28Db.createCompany(parsed.data);
      res.status(201).json({ company });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.patch('/companies/:id', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = UpdateCompanyInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ.' });
      return;
    }
    try {
      const company = v28Db.updateCompany(getParam(req.params.id), parsed.data);
      if (!company) {
        res.status(404).json({ error: 'Không tìm thấy doanh nghiệp.' });
        return;
      }
      invalidatePublishedWorldCache();
      res.json({ company });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // B. INDEPENDENT PRODUCT CATALOG
  // ============================================================================
  router.get('/products', (req: Request, res: Response) => {
    const companyId = typeof req.query.companyId === 'string' && req.query.companyId ? req.query.companyId : undefined;
    const boothId = typeof req.query.boothId === 'string' && req.query.boothId ? req.query.boothId : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
    const status = rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all';
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);

    const result = v28Db.listProducts({ companyId, boothId, q, status, page, limit });
    res.json(result);
  });

  router.get('/products/:id', (req: Request, res: Response) => {
    const product = v28Db.getProductById(getParam(req.params.id));
    if (!product) {
      res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
      return;
    }
    res.json({ product });
  });

  router.post('/products', requireAuthenticatedUser, (req: Request, res: Response) => {
    const parsed = CreateV28ProductInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu sản phẩm không hợp lệ.' });
      return;
    }
    if (!assertExhibitorCompanyScope(res, parsed.data.companyId)) return;
    try {
      const result = v28Db.runInTransaction(() => {
        const product = v28Db.createProduct(parsed.data);
        const jobs = assetLifecycleService.enqueueIntentsForProductChange({
          product,
          prevProduct: null,
        });
        return { product, assetJobsQueued: jobs.length };
      });
      if (result.assetJobsQueued > 0) assetCoordinator.notifyNewWork();
      res.status(201).json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.patch('/products/:id', requireAuthenticatedUser, (req: Request, res: Response) => {
    const parsed = UpdateV28ProductInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật sản phẩm không hợp lệ.' });
      return;
    }
    const existingTarget = v28Db.getProductById(getParam(req.params.id));
    if (existingTarget && !assertExhibitorCompanyScope(res, existingTarget.companyId)) return;
    try {
      const txResult = v28Db.runInTransaction(() => {
        const prevProduct = v28Db.getProductById(getParam(req.params.id));
        const product = v28Db.updateProduct(getParam(req.params.id), parsed.data);
        if (!product) return null;
        const jobs = assetLifecycleService.enqueueIntentsForProductChange({
          product,
          prevProduct,
        });
        return { prevProduct, product, assetJobsQueued: jobs.length };
      });
      if (!txResult) {
        res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
        return;
      }
      const { prevProduct, product, assetJobsQueued } = txResult;
      invalidatePublishedWorldCache();
      // Mark linked product audio as needs_update when speech-relevant fields change (NEVER auto-delete manual recordings)
      const speechChanged =
        !prevProduct ||
        prevProduct.name !== product.name ||
        prevProduct.price !== product.price ||
        prevProduct.currency !== product.currency ||
        prevProduct.description !== product.description;
      if (speechChanged) {
        audioCacheService.markEntityAudioNeedsUpdate('product', product.id);
      }
      if (assetJobsQueued > 0) assetCoordinator.notifyNewWork();
      res.json({ product, assetJobsQueued });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // B2. V28 BOOTHS & OWNERSHIP-GUARDED DISPLAY SLOTS
  // ============================================================================
  router.get('/booths', (req: Request, res: Response) => {
    const companyId = typeof req.query.companyId === 'string' && req.query.companyId ? req.query.companyId : undefined;
    const includeArchived = req.query.includeArchived === 'true';
    res.json({
      booths: v28Db.listBooths({ companyId, includeArchived }),
      slots: v28Db.listBoothSlotAssignments(),
    });
  });

  // CORS-safe Booth Logo proxy for 3D WebGL CanvasTexture signage across all booths
  const boothLogoProxyCache = new Map<string, { data: Buffer; contentType: string; cachedAt: number }>();
  const boothLogoNegativeCache = new Map<string, number>();
  const BOOTH_LOGO_CACHE_TTL_MS = 60 * 60 * 1000;
  const BOOTH_LOGO_NEGATIVE_TTL_MS = 15 * 60 * 1000;
  const NEUTRAL_LOGO_FALLBACK_SVG = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" role="img" aria-label="Booth Emblem"><rect width="128" height="128" rx="24" fill="#f1f5f9"/><rect x="12" y="12" width="104" height="104" rx="18" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/><path d="M36 52l28-18 28 18v40H36V52z" fill="#e2e8f0" stroke="#475569" stroke-width="3" stroke-linejoin="round"/><rect x="54" y="66" width="20" height="26" rx="2" fill="#94a3b8"/></svg>`,
    'utf8'
  );
  const sendNeutralLogoSvgFallback = (res: Response) => {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Content-Length', String(NEUTRAL_LOGO_FALLBACK_SVG.length));
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Logo-Fallback', 'neutral-svg');
    res.send(NEUTRAL_LOGO_FALLBACK_SVG);
  };
  const recordLogoNegativeCache = (url: string, now: number) => {
    if (boothLogoNegativeCache.size >= 64) {
      const oldestKey = boothLogoNegativeCache.keys().next().value;
      if (oldestKey) boothLogoNegativeCache.delete(oldestKey);
    }
    boothLogoNegativeCache.set(url, now);
  };
  router.get('/booths/:id/logo', async (req: Request, res: Response) => {
    const boothId = getParam(req.params.id);
    try {
      const activeWorld = exhibitionService.getActiveExhibitionWorld();
      const matchedBooth = activeWorld?.booths?.find((b) => b.boothId === boothId);
      const fallbackOwnerId = activeWorld?.ownerCompanyId || resolveActiveOwnerCompany().companyId;
      const fallbackOwnerLogoUrl = fallbackOwnerId
        ? (v28Db.getCompanyById(fallbackOwnerId)?.logoUrl || '').trim()
        : '';
      const rawLogoUrl =
        (matchedBooth?.logoUrl || '').trim() ||
        (activeWorld?.ownerCompany?.logoUrl || '').trim() ||
        fallbackOwnerLogoUrl;

      if (!rawLogoUrl) {
        res.status(404).json({ error: 'Gian hàng chưa có logo.' });
        return;
      }

      if (rawLogoUrl.startsWith('/api/v28/product-images/')) {
        const filename = rawLogoUrl.slice('/api/v28/product-images/'.length);
        const record = await productImageService.getStoredImage(filename);
        if (!record) {
          sendNeutralLogoSvgFallback(res);
          return;
        }
        res.setHeader('Content-Type', record.mimeType);
        res.setHeader('Content-Length', String(record.bytes));
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(record.data);
        return;
      }

      if (!/^https?:\/\//i.test(rawLogoUrl)) {
        res.status(404).json({ error: 'URL logo không hợp lệ.' });
        return;
      }

      const now = Date.now();
      const cached = boothLogoProxyCache.get(rawLogoUrl);
      if (cached && now - cached.cachedAt < BOOTH_LOGO_CACHE_TTL_MS) {
        res.setHeader('Content-Type', cached.contentType);
        res.setHeader('Content-Length', String(cached.data.length));
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(cached.data);
        return;
      }

      const negAt = boothLogoNegativeCache.get(rawLogoUrl);
      if (negAt !== undefined && now - negAt < BOOTH_LOGO_NEGATIVE_TTL_MS) {
        sendNeutralLogoSvgFallback(res);
        return;
      }

      try {
        await validateExternalUrlSafety(rawLogoUrl);
      } catch (ssrfErr) {
        res.status(403).json({ error: (ssrfErr as Error).message || 'URL logo bị chặn bởi chính sách bảo mật.' });
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        const upstream = await fetch(rawLogoUrl, {
          signal: controller.signal,
          headers: { 'User-Agent': 'GrandExpoV28-LogoProxy/1.0', Accept: 'image/*,*/*;q=0.8' },
        });
        if (!upstream.ok) {
          recordLogoNegativeCache(rawLogoUrl, now);
          sendNeutralLogoSvgFallback(res);
          return;
        }
        const arrayBuf = await upstream.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
          recordLogoNegativeCache(rawLogoUrl, now);
          sendNeutralLogoSvgFallback(res);
          return;
        }
        const headerCt = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const inferredCt = rawLogoUrl.toLowerCase().endsWith('.webp')
          ? 'image/webp'
          : rawLogoUrl.toLowerCase().endsWith('.png')
            ? 'image/png'
            : rawLogoUrl.toLowerCase().endsWith('.svg')
              ? 'image/svg+xml'
              : 'image/jpeg';
        if (headerCt && !headerCt.startsWith('image/')) {
          recordLogoNegativeCache(rawLogoUrl, now);
          sendNeutralLogoSvgFallback(res);
          return;
        }
        const contentType = headerCt.startsWith('image/') ? headerCt : inferredCt;

        if (boothLogoProxyCache.size >= 64) {
          const oldestKey = boothLogoProxyCache.keys().next().value;
          if (oldestKey) boothLogoProxyCache.delete(oldestKey);
        }
        boothLogoProxyCache.set(rawLogoUrl, { data: buf, contentType, cachedAt: now });
        boothLogoNegativeCache.delete(rawLogoUrl);

        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(buf);
      } catch {
        recordLogoNegativeCache(rawLogoUrl, now);
        sendNeutralLogoSvgFallback(res);
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      sendNeutralLogoSvgFallback(res);
    }
  });

  router.patch('/booths/:id/archive', requireAdminAuth, (req: Request, res: Response) => {
    const booth = v28Db.archiveBooth(getParam(req.params.id));
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    res.json({ booth });
  });

  router.put('/booths/:id/slots/:slotId', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = AssignBoothSlotBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thiếu productId.' });
      return;
    }
    try {
      const assignment = v28Db.assignBoothSlot(
        getParam(req.params.id),
        getParam(req.params.slotId),
        parsed.data.productId
      );
      invalidatePublishedWorldCache();
      try {
        const activeWorld = exhibitionService.getActiveExhibitionWorld();
        onLayoutPublished?.(activeWorld);
        const booth = activeWorld.booths.find((b) => b.boothId === getParam(req.params.id));
        if (booth) {
          void audioCacheService.getOrPrepareBoothAudioPack(booth, { allowLiveSynthesis: false, skipFallbackSynthesis: true }).catch(() => { });
        }
      } catch {
        // ignore if no active exhibition yet
      }
      res.json({ assignment });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.delete('/booths/:id/slots/:slotId', requireAdminAuth, (req: Request, res: Response) => {
    v28Db.clearBoothSlot(getParam(req.params.id), getParam(req.params.slotId));
    invalidatePublishedWorldCache();
    try {
      onLayoutPublished?.(exhibitionService.getActiveExhibitionWorld());
    } catch {
      // ignore if no active exhibition yet
    }
    res.json({ cleared: true });
  });

  /**
   * One-click Admin sync: fill all missing booth slots (slot_01..slot_0N) by reusing existing
   * active products and their already-cached audio assets (strictly ZERO new TTS generation).
   */
  router.post('/booths/fill-missing-slots', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        targetSlotsPerBooth?: number;
        versionId?: string;
        dryRun?: boolean;
      };
      const result = v28Db.fillMissingBoothSlotsFromCachedProducts({
        targetSlotsPerBooth: Number(body.targetSlotsPerBooth) || 6,
        versionId: typeof body.versionId === 'string' ? body.versionId : undefined,
        dryRun: Boolean(body.dryRun),
      });
      if (!result.dryRun && (result.versionSlotsAdded > 0 || result.legacySlotsAdded > 0)) {
        invalidatePublishedWorldCache();
        try {
          onLayoutPublished?.(exhibitionService.getActiveExhibitionWorld());
        } catch {
          // ignore if no active exhibition yet
        }
      }
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // C. EXCEL IMPORT PIPELINE (PREVIEW -> COMMIT -> REPORT / CSV)
  // ============================================================================
  router.post(
    '/imports/excel/preview',
    requireAdminAuth,
    excelUploadJsonParser,
    async (req: Request, res: Response) => {
      const parsed = ExcelPreviewBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thiếu dữ liệu upload Excel.' });
        return;
      }

      const base64Clean = parsed.data.fileBase64.replace(/^data:[^;]+;base64,/, '');
      const fileBuffer = Buffer.from(base64Clean, 'base64');
      if (fileBuffer.length > MAX_EXCEL_FILE_BYTES) {
        res.status(413).json({ error: 'Dung lượng tệp vượt quá giới hạn tối đa 5 MB.' });
        return;
      }

      const adminUsername = (res.locals.adminUsername as string | undefined) || 'admin';
      try {
        const preview = await excelService.createPreview({
          companyId: parsed.data.companyId,
          adminUsername,
          filename: parsed.data.filename,
          fileBuffer,
        });
        res.json(preview);
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    });

  router.post('/imports/excel/commit', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = ExcelCommitBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thiếu previewToken hoặc chiến lược trùng.' });
      return;
    }
    const adminUsername = (res.locals.adminUsername as string | undefined) || 'admin';
    try {
      const report = excelService.commitPreview({
        previewToken: parsed.data.previewToken,
        adminUsername,
        duplicateStrategy: parsed.data.duplicateStrategy,
      });
      res.json({ report });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/imports/:jobId/report', requireAdminAuth, (req: Request, res: Response) => {
    const report = v28Db.getImportJobReport(getParam(req.params.jobId));
    if (!report) {
      res.status(404).json({ error: 'Không tìm thấy báo cáo import.' });
      return;
    }
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="import-errors-${report.jobId}.csv"`);
      res.send(excelService.formatErrorsCsv(report));
      return;
    }
    res.json({ report });
  });

  // ============================================================================
  // D. URL PRODUCT IMPORT COMPATIBILITY (REUSES SSRF-SAFE productAdapter.ts + RATE LIMIT + XSS GUARD)
  // ============================================================================
  router.post('/imports/url', requireAdminAuth, async (req: Request, res: Response) => {
    const actorKey = `${(res.locals.adminUsername as string | undefined) || 'admin'}:${req.ip || 'local'}`;
    if (!checkUrlImportRateLimit(actorKey)) {
      res.status(429).json({
        error: `Vượt quá giới hạn trích xuất URL (${URL_IMPORT_MAX_PER_WINDOW} lượt/phút). Vui lòng thử lại sau.`,
      });
      return;
    }

    const parsed = V28UrlImportInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu import URL không hợp lệ.' });
      return;
    }

    const company = v28Db.getCompanyById(parsed.data.companyId);
    if (!company || company.status !== 'active') {
      res.status(404).json({ error: 'Doanh nghiệp không tồn tại hoặc đang bị vô hiệu hóa.' });
      return;
    }

    // Booth ownership verification when boothId is provided
    if (parsed.data.boothId) {
      const targetBooth = v28Db.listBooths({ includeArchived: true }).find((b) => b.id === parsed.data.boothId);
      if (!targetBooth) {
        res.status(404).json({ error: 'Gian hàng đích không tồn tại.' });
        return;
      }
      if (targetBooth.companyId && targetBooth.companyId !== company.id) {
        res.status(403).json({
          error: `Gian hàng "${targetBooth.name}" không thuộc quyền quản lý của doanh nghiệp "${company.name}".`,
        });
        return;
      }
    }

    try {
      // Duplicate URL import protection per company
      const dup = categoryService.findDuplicateProductBySourceUrl(parsed.data.companyId, parsed.data.url);
      if (dup && parsed.data.saveToCatalog) {
        res.status(409).json({
          error: `URL này đã được nhập trước đó cho doanh nghiệp (sản phẩm "${dup.name}").`,
          existingProductId: dup.id,
        });
        return;
      }
      const { html, finalUrl } = await fetchExternalProductHtml(parsed.data.url);
      const rawDraft = extractProductFromHtml(html, finalUrl);
      const draftImages = Array.isArray(rawDraft.images) ? [...rawDraft.images] : [];
      if (draftImages[0] && /^https?:\/\//i.test(draftImages[0])) {
        try {
          const ingested = await productImageService.ingestImageUrl(draftImages[0]);
          if (ingested.ok && ingested.storedUrl) {
            draftImages[0] = ingested.storedUrl;
          }
        } catch {
          // Keep original URL as fallback
        }
      }
      const draft = {
        ...rawDraft,
        name: sanitizePlainText(rawDraft.name, 180),
        description: sanitizePlainText(rawDraft.description || '', 2000),
        sku: sanitizePlainText(rawDraft.sku || '', 80),
        images: draftImages,
      };

      if (!parsed.data.saveToCatalog) {
        res.json({
          draft,
          saved: false,
          duplicateWarning: dup
            ? { existingProductId: dup.id, existingProductName: dup.name }
            : null,
        });
        return;
      }

      const txResult = v28Db.runInTransaction(() => {
        const product = v28Db.createProduct({
          companyId: parsed.data.companyId,
          boothId: parsed.data.boothId || null,
          name: draft.name,
          sku: draft.sku || '',
          price: draft.price || 0,
          currency: draft.currency || 'VND',
          description: draft.description || '',
          images: draft.images || [],
          videoUrl: draft.videoUrl || '',
          modelUrl: '',
          sourceUrl: draft.sourceUrl || parsed.data.url,
          contactUrl: '',
          inStock: draft.inStock ?? true,
          status: 'active',
        });
        const jobs = assetLifecycleService.enqueueIntentsForProductChange({
          product,
          prevProduct: null,
        });
        return { product, assetJobsQueued: jobs.length };
      });
      res.status(201).json({ draft, product: txResult.product, assetJobsQueued: txResult.assetJobsQueued, saved: true });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // Business Website Product Discovery (bounded pages & byte budget, SSRF/PrivateIP/Redirect/XSS/RateLimit guarded)
  router.post('/imports/website', requireAuthenticatedUser, async (req: Request, res: Response) => {
    const actorKey = `${(res.locals.adminUsername as string | undefined) || 'admin'}:${req.ip || 'local'}`;
    if (!checkUrlImportRateLimit(actorKey)) {
      res.status(429).json({
        error: `Vượt quá giới hạn trích xuất URL (${URL_IMPORT_MAX_PER_WINDOW} lượt/phút). Vui lòng thử lại sau.`,
        errorCode: 'HTTP_429',
      });
      return;
    }

    const body = (req.body || {}) as {
      companyId?: string;
      exhibitionId?: string;
      url?: string;
      discoveryMode?: string;
      targetCount?: number;
      maxPages?: number;
      checkpointToken?: string;
      autoDetectCompany?: boolean;
    };
    if (!body.url && !body.checkpointToken) {
      res.status(400).json({ error: 'Vui lòng nhập URL website.' });
      return;
    }

    const discoveryMode: 'full' | 'target' =
      String(body.discoveryMode || '').toLowerCase() === 'full' ? 'full' : 'target';
    let targetCount: number;
    try {
      const hasExplicitTarget =
        body.targetCount !== undefined &&
        body.targetCount !== null &&
        (body.targetCount as unknown) !== '';
      const effectiveTarget =
        !hasExplicitTarget && discoveryMode === 'full'
          ? MAX_TARGET_PRODUCTS
          : body.targetCount;
      targetCount = validateTargetCount(effectiveTarget);
    } catch (valErr) {
      res.status(400).json({ error: (valErr as Error).message, errorCode: 'INVALID_TARGET_COUNT' });
      return;
    }

    let company: { id: string; name: string; status: string } | null = body.companyId
      ? v28Db.getCompanyById(body.companyId)
      : null;
    if (body.companyId && (!company || company.status !== 'active')) {
      res.status(404).json({ error: 'Doanh nghiệp không tồn tại hoặc đang bị vô hiệu hóa.' });
      return;
    }
    if (!company && !body.autoDetectCompany) {
      res.status(400).json({ error: 'Vui lòng chọn doanh nghiệp hoặc bật chế độ tự động nhận diện doanh nghiệp.' });
      return;
    }

    const remainingQuota = company
      ? v28Db.getRemainingProductQuota(company.id)
      : MAX_PRODUCTS_PER_COMPANY;
    const effectiveCrawlTarget = remainingQuota > 0 ? Math.min(targetCount, remainingQuota) : targetCount;

    try {
      const crawlRes = await crawlWebsiteForProducts(
        {
          url: body.url || '',
          discoveryMode,
          targetCount: effectiveCrawlTarget,
          maxPages: body.maxPages,
          checkpointToken: body.checkpointToken,
        },
        {
          findDuplicateByUrl: (u) => Boolean(company && categoryService.findDuplicateProductBySourceUrl(company.id, u)),
          sanitizePlainText,
        }
      );

      // Item 8 — Preview & Discovery MUST NEVER persist business records (zero DB writes).
      // Only perform read-only matching (allowCreate: false) and return candidate metadata.
      let sellerResolution: {
        companyId: string | null;
        companyName: string;
        canonicalDomain: string;
        websiteUrl: string;
        logoUrl: string;
        contactEmail: string;
        description: string;
        confidence: 'verified' | 'needs_confirmation';
        evidence: string;
        created: boolean;
        pendingCreation: boolean;
        matchedBy: string;
      } = {
        companyId: company?.id ?? null,
        companyName: crawlRes.detectedSeller.name || company?.name || '',
        canonicalDomain: crawlRes.detectedSeller.canonicalDomain,
        websiteUrl: crawlRes.detectedSeller.websiteUrl || '',
        logoUrl: crawlRes.detectedSeller.logoUrl || '',
        contactEmail: crawlRes.detectedSeller.contactEmail || '',
        description: crawlRes.detectedSeller.description || '',
        confidence: crawlRes.detectedSeller.confidence,
        evidence: crawlRes.detectedSeller.evidence,
        created: false,
        pendingCreation: false,
        matchedBy: company ? 'provided' : 'none',
      };

      if (body.autoDetectCompany || !company) {
        const resComp = v28Db.findOrCreateCompanyByWebsite({
          name: crawlRes.detectedSeller.name,
          canonicalDomain: crawlRes.detectedSeller.canonicalDomain,
          websiteUrl: crawlRes.detectedSeller.websiteUrl,
          logoUrl: crawlRes.detectedSeller.logoUrl,
          contactEmail: crawlRes.detectedSeller.contactEmail,
          description: crawlRes.detectedSeller.description,
          allowCreate: false,
        });
        if (resComp.company) {
          company = resComp.company;
          sellerResolution = {
            companyId: resComp.company.id,
            companyName: resComp.company.name,
            canonicalDomain: crawlRes.detectedSeller.canonicalDomain,
            websiteUrl: crawlRes.detectedSeller.websiteUrl || '',
            logoUrl: crawlRes.detectedSeller.logoUrl || '',
            contactEmail: crawlRes.detectedSeller.contactEmail || '',
            description: crawlRes.detectedSeller.description || '',
            confidence: crawlRes.detectedSeller.confidence,
            evidence: crawlRes.detectedSeller.evidence,
            created: false,
            pendingCreation: false,
            matchedBy: resComp.matchedBy,
          };
        } else {
          sellerResolution = {
            companyId: company?.id ?? null,
            companyName: crawlRes.detectedSeller.name || company?.name || '',
            canonicalDomain: crawlRes.detectedSeller.canonicalDomain,
            websiteUrl: crawlRes.detectedSeller.websiteUrl || '',
            logoUrl: crawlRes.detectedSeller.logoUrl || '',
            contactEmail: crawlRes.detectedSeller.contactEmail || '',
            description: crawlRes.detectedSeller.description || '',
            confidence: crawlRes.detectedSeller.confidence,
            evidence: crawlRes.detectedSeller.evidence,
            created: false,
            pendingCreation: Boolean(crawlRes.detectedSeller.name && crawlRes.detectedSeller.confidence === 'verified'),
            matchedBy: company ? 'fallback_selected' : 'candidate_only',
          };
        }
      }

      // Re-check DB duplicates if company was matched read-only after crawl.
      // When called from the Create Exhibition wizard (exhibitionId provided), mark alreadyInCatalog=false
      // so the FE always forwards the crawled batch to /products/batch, allowing the backend to cleanly
      // overwrite old products from previous websites instead of skipping the batch.
      const isExhibitionReplaceFlow = Boolean(body.exhibitionId && String(body.exhibitionId).trim());
      const discovered = crawlRes.discoveredProducts.map((item) => ({
        ...item,
        alreadyInCatalog: isExhibitionReplaceFlow
          ? false
          : company
            ? Boolean(categoryService.findDuplicateProductBySourceUrl(company.id, item.sourceUrl))
            : item.alreadyInCatalog,
      }));
      const duplicateCount = discovered.filter((d) => d.alreadyInCatalog).length;
      const newCount = discovered.length - duplicateCount;
      const missingImageCount = discovered.filter((d) => !Array.isArray(d.images) || d.images.length === 0).length;
      const listedPriceCount = discovered.filter((d) => typeof d.price === 'number' && d.price > 0).length;
      const contactPriceCount = discovered.length - listedPriceCount;

      const hasPending = crawlRes.checkpoint.hasMore || crawlRes.coverageReport.pendingPagesCount > 0;
      const isRateOrWafBlocked =
        crawlRes.coverageReport.stopReason === 'RATE_LIMITED' ||
        crawlRes.coverageReport.stopReason === 'ACCESS_BLOCKED';
      const discoveryStatus =
        isRateOrWafBlocked && discovered.length === 0 && crawlRes.urlAccounting.validUniqueProducts === 0
          ? 'blocked'
          : discovered.length === 0 && crawlRes.urlAccounting.validUniqueProducts === 0
            ? 'empty'
            : hasPending || crawlRes.coverageReport.stopReason === 'RESOURCE_LIMIT' || isRateOrWafBlocked
              ? 'partial'
              : 'complete';

      res.json({
        siteUrl: crawlRes.siteUrl,
        entryPageType: discovered.length === 1 && crawlRes.pagesScanned === 1 ? 'product' : 'catalog',
        discoveryMode,
        discoveryStatus,
        discoveryStats: {
          pagesScanned: crawlRes.pagesScanned,
          pagesAttempted: crawlRes.coverageReport.pagesAttempted,
          pagesSucceeded: crawlRes.coverageReport.pagesSucceeded,
          pagesFailed: crawlRes.coverageReport.pagesFailed,
          outboundRequests: crawlRes.coverageReport.outboundRequests,
          retryAfterSec: crawlRes.coverageReport.retryAfterSec,
          productUrlsDiscovered: crawlRes.coverageReport.productUrlsDiscovered,
          extractedValidCount: discovered.length,
          failedExtractionCount: crawlRes.coverageReport.failedExtractionCount,
          uniqueProductCount: crawlRes.coverageReport.uniqueProductCount,
          duplicatesSkipped: crawlRes.coverageReport.inCrawlDuplicatesSkipped,
          missingImageCount,
          contactPriceCount,
          listedPriceCount,
          pendingPagesCount: crawlRes.coverageReport.pendingPagesCount,
          newCount,
          duplicateCount,
          errorCount: crawlRes.coverageReport.errorCount,
          totalBytesRead: crawlRes.totalBytesRead,
          limitOrErrorReason:
            discovered.length === 0 && crawlRes.urlAccounting.validUniqueProducts === 0
              ? crawlRes.note
              : hasPending || crawlRes.coverageReport.stopReason === 'RESOURCE_LIMIT' || isRateOrWafBlocked
                ? crawlRes.note
                : null,
        },
        checkpoint: crawlRes.checkpoint,
        urlAccounting: crawlRes.urlAccounting,
        pagesScanned: crawlRes.pagesScanned,
        totalBytesRead: crawlRes.totalBytesRead,
        detectedCompany: sellerResolution,
        coverageReport: {
          ...crawlRes.coverageReport,
          newCount,
          duplicateCount,
        },
        discoveredProducts: discovered,
        note: crawlRes.note,
      });
    } catch (err) {
      const errorCode = err instanceof ExternalFetchError ? err.code : 'HTTP_ERROR';
      const status =
        err instanceof ExternalFetchError && err.code === 'SIZE_LIMIT'
          ? 413
          : err instanceof ExternalFetchError && err.code === 'TIMEOUT'
            ? 504
            : err instanceof ExternalFetchError && (err.code === 'HTTP_403' || err.code === 'CAPTCHA_BLOCKED')
              ? 403
              : err instanceof ExternalFetchError && err.code === 'HTTP_429'
                ? 429
                : getHttpStatus(err, 400);
      res.status(status).json({ error: (err as Error).message, errorCode });
    }
  });

  // Phase 2 — Safe Content-Addressed Product Image Serving (CORS-enabled for WebGL, strict regex, NO open proxy)
  let backgroundImageMirrorRunning = false;
  const mirrorMissingProductImagesInBackground = async (): Promise<{
    scanned: number;
    mirrored: number;
    failed: number;
  }> => {
    if (backgroundImageMirrorRunning) {
      return { scanned: 0, mirrored: 0, failed: 0 };
    }
    backgroundImageMirrorRunning = true;
    let scanned = 0;
    let mirrored = 0;
    let failed = 0;
    try {
      const allActive: ReturnType<typeof v28Db.listProducts>['items'] = [];
      let mirrorPage = 1;
      let mirrorTotalPages = 1;
      do {
        const productsRes = v28Db.listProducts({ status: 'active', page: mirrorPage, limit: 250 });
        mirrorTotalPages = productsRes.totalPages;
        allActive.push(...productsRes.items);
        mirrorPage++;
      } while (mirrorPage <= mirrorTotalPages);
      const candidates = allActive.filter(
        (p) => Array.isArray(p.images) && p.images[0] && /^https?:\/\//i.test(p.images[0].trim())
      );
      scanned = candidates.length;
      const CONCURRENCY = 12;
      for (let i = 0; i < candidates.length; i += CONCURRENCY) {
        const wave = candidates.slice(i, i + CONCURRENCY);
        await Promise.allSettled(
          wave.map(async (prod) => {
            const rawUrl = prod.images[0].trim();
            try {
              const ingested = await productImageService.ingestImageUrl(rawUrl);
              if (ingested.ok && ingested.storedUrl) {
                const nextImages = [ingested.storedUrl, ...prod.images.slice(1)];
                v28Db.updateProduct(prod.id, { images: nextImages });
                mirrored++;
              } else {
                failed++;
              }
            } catch {
              failed++;
            }
          })
        );
      }
      if (mirrored > 0) {
        invalidatePublishedWorldCache();
      }
    } finally {
      backgroundImageMirrorRunning = false;
    }
    return { scanned, mirrored, failed };
  };

  if (!process.env.VITEST) {
    setTimeout(() => {
      void mirrorMissingProductImagesInBackground().catch(() => { });
    }, 3_000).unref();
  }

  // Phase 3 — Atomic Batch Product Create/Upsert in a single SQLite transaction (replaces non-atomic FE POST loops)
  router.post('/products/batch', requireAuthenticatedUser, async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      companyId?: string;
      confirmCreateCompany?: boolean;
      detectedCompany?: {
        companyName?: string;
        canonicalDomain?: string;
        websiteUrl?: string;
        logoUrl?: string;
        contactEmail?: string;
        description?: string;
      };
      exhibitionId?: string;
      replaceCompanyCatalog?: boolean;
      duplicateStrategy?: 'skip' | 'update';
      autoPrepareAudio?: boolean;
      audioBudgetConfirmed?: boolean;
      audioRequestPacingMs?: number;
      products?: Array<{
        name?: string;
        sku?: string;
        price?: number;
        currency?: string;
        description?: string;
        category?: string;
        images?: string[];
        sourceUrl?: string;
        contactUrl?: string;
        inStock?: boolean;
      }>;
    };
    let companyId = typeof body.companyId === 'string' ? body.companyId.trim() : '';
    if (res.locals.userRole === 'exhibitor') {
      if (companyId && !assertExhibitorCompanyScope(res, companyId)) return;
      companyId = String(res.locals.companyId || '');
    }
    const replaceCompanyCatalog =
      body.replaceCompanyCatalog === true ||
      Boolean(typeof body.exhibitionId === 'string' && body.exhibitionId.trim());
    const strategy = body.duplicateStrategy === 'update' || replaceCompanyCatalog ? 'update' : 'skip';
    const items = Array.isArray(body.products) ? body.products : [];

    let company = companyId ? v28Db.getCompanyById(companyId) : null;
    if (!company && !companyId && body.confirmCreateCompany === true && body.detectedCompany?.companyName) {
      const createdOrMatched = v28Db.findOrCreateCompanyByWebsite({
        name: body.detectedCompany.companyName,
        canonicalDomain: body.detectedCompany.canonicalDomain || '',
        websiteUrl: body.detectedCompany.websiteUrl || '',
        logoUrl: body.detectedCompany.logoUrl || '',
        contactEmail: body.detectedCompany.contactEmail || '',
        description: body.detectedCompany.description || '',
        allowCreate: true,
      });
      if (createdOrMatched.company) {
        companyId = createdOrMatched.company.id;
        company = v28Db.getCompanyById(companyId);
      }
    }

    if (!companyId) {
      res.status(400).json({ error: 'Thiếu companyId.' });
      return;
    }
    if (!company || company.status !== 'active') {
      res.status(404).json({ error: 'Doanh nghiệp không tồn tại hoặc đang bị vô hiệu hóa.' });
      return;
    }
    if (items.length === 0 || items.length > 1800) {
      res.status(400).json({ error: 'Số lượng sản phẩm mỗi batch phải từ 1 đến 1800.' });
      return;
    }

    // Mirror external primary images into CORS-safe persistent product-images storage (bounded concurrency & time budget)
    const mirroredPrimaryUrl = new Map<string, string>();
    const uniqueExternalPrimaryUrls = Array.from(
      new Set(
        items
          .map((raw) => (Array.isArray(raw?.images) ? String(raw.images[0] || '').trim() : ''))
          .filter((u) => /^https?:\/\//i.test(u))
      )
    );
    const mirrorDeadline = Date.now() + 35_000;
    const MIRROR_CONCURRENCY = 16;
    for (let i = 0; i < uniqueExternalPrimaryUrls.length; i += MIRROR_CONCURRENCY) {
      if (Date.now() >= mirrorDeadline) break;
      const wave = uniqueExternalPrimaryUrls.slice(i, i + MIRROR_CONCURRENCY);
      await Promise.allSettled(
        wave.map(async (url) => {
          try {
            const ingested = await productImageService.ingestImageUrl(url, undefined, {
              optimizeToWebp: true,
            });
            if (ingested.ok && ingested.storedUrl) {
              mirroredPrimaryUrl.set(url, ingested.storedUrl);
            }
          } catch {
            // Keep original URL as fallback
          }
        })
      );
    }

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let skippedCapacityCount = 0;
    let failedCount = 0;
    let assetJobsQueued = 0;
    const createdProductIds: string[] = [];
    const productIds: string[] = [];
    const errors: Array<{ index: number; name?: string; reason: string }> = [];

    try {
      v28Db.runInTransaction(() => {
        const prepared = items.map((raw, i) => {
          const cleanName = sanitizePlainText(raw?.name || '', 180);
          const cleanSku = sanitizePlainText(raw?.sku || '', 80);
          const cleanSourceUrl = typeof raw?.sourceUrl === 'string' ? raw.sourceUrl.trim() : '';
          const cleanPrice =
            typeof raw?.price === 'number' && Number.isFinite(raw.price) && raw.price >= 0 ? raw.price : 0;
          const cleanCurrency = (raw?.currency || 'VND').trim().toUpperCase().slice(0, 10) || 'VND';
          const cleanDesc = sanitizePlainText(raw?.description || '', 2000);
          const rawImages = Array.isArray(raw?.images)
            ? raw.images.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, 6)
            : [];
          const cleanImages = rawImages.map((u, idx) =>
            idx === 0 ? mirroredPrimaryUrl.get(u.trim()) || u.trim() : u.trim()
          );
          const existingBySku = cleanSku ? v28Db.findProductByCompanyAndSku(companyId, cleanSku) : null;
          const existingByUrl =
            !existingBySku && cleanSourceUrl
              ? categoryService.findDuplicateProductBySourceUrl(companyId, cleanSourceUrl)
              : null;
          return {
            i,
            raw,
            cleanName,
            cleanSku,
            cleanSourceUrl,
            cleanPrice,
            cleanCurrency,
            cleanDesc,
            cleanImages,
            existing: existingBySku || existingByUrl,
          };
        });

        // If replacing catalog, deactivate old products NOT in the incoming valid batch first so replacement up to 300 succeeds cleanly
        if (replaceCompanyCatalog && prepared.some((p) => p.cleanName.length >= 2)) {
          const retainedIds = new Set(prepared.filter((p) => p.existing).map((p) => p.existing!.id));
          let activePage = 1;
          let activeTotalPages = 1;
          const toDeactivate: string[] = [];
          do {
            const pageRes = v28Db.listProducts({
              companyId,
              status: 'active',
              page: activePage,
              limit: 250,
            });
            activeTotalPages = pageRes.totalPages;
            for (const oldProd of pageRes.items) {
              if (!retainedIds.has(oldProd.id)) {
                toDeactivate.push(oldProd.id);
              }
            }
            activePage++;
          } while (activePage <= activeTotalPages);
          for (const oldId of toDeactivate) {
            const prevOld = v28Db.getProductById(oldId);
            const deactivated = v28Db.updateProduct(oldId, { status: 'inactive' });
            if (deactivated) {
              assetLifecycleService.enqueueIntentsForProductChange({
                product: deactivated,
                prevProduct: prevOld,
              });
            }
          }
        }

        let remainingQuota = v28Db.getRemainingProductQuota(companyId);

        for (const item of prepared) {
          const { i, raw, cleanName, cleanSku, cleanSourceUrl, cleanPrice, cleanCurrency, cleanDesc, cleanImages, existing } =
            item;
          if (cleanName.length < 2) {
            failedCount++;
            errors.push({ index: i, name: raw?.name, reason: 'Tên sản phẩm quá ngắn (<2 ký tự).' });
            continue;
          }

          if (existing) {
            const existingFull = v28Db.getProductById(existing.id);
            if (strategy === 'update') {
              const needsQuotaForReactivation = existingFull ? existingFull.status !== 'active' : false;
              if (needsQuotaForReactivation && remainingQuota <= 0) {
                skippedCapacityCount++;
                skippedCount++;
                errors.push({
                  index: i,
                  name: cleanName,
                  reason: `skippedCapacity: Đã đạt giới hạn tối đa ${v28Db.getCompanyMaxProducts(companyId)} sản phẩm đang hoạt động.`,
                });
                continue;
              }
              const patch: Record<string, unknown> = {
                name: cleanName,
                price: cleanPrice,
                currency: cleanCurrency,
                status: 'active',
              };
              if (cleanDesc) patch.description = cleanDesc;
              if (cleanImages.length > 0) patch.images = cleanImages;
              if (cleanSourceUrl) patch.sourceUrl = cleanSourceUrl;
              if (typeof raw?.inStock === 'boolean') patch.inStock = raw.inStock;
              const updated = v28Db.updateProduct(existing.id, patch);
              if (updated) {
                if (needsQuotaForReactivation) remainingQuota = Math.max(0, remainingQuota - 1);
                const jobs = assetLifecycleService.enqueueIntentsForProductChange({
                  product: updated,
                  prevProduct: existingFull,
                });
                assetJobsQueued += jobs.length;
              }
              updatedCount++;
              productIds.push(existing.id);
            } else {
              // Even when skipping duplicates, upgrade legacy raw external image URL to mirrored CORS-safe URL if available
              if (cleanImages.length > 0 && cleanImages[0].startsWith('/api/v28/product-images/')) {
                const fullExisting = v28Db.getProductById(existing.id);
                if (!fullExisting?.images?.[0] || !fullExisting.images[0].startsWith('/api/v28/product-images/')) {
                  v28Db.updateProduct(existing.id, { images: cleanImages });
                }
              }
              skippedCount++;
              productIds.push(existing.id);
            }
            continue;
          }

          if (remainingQuota <= 0) {
            skippedCapacityCount++;
            skippedCount++;
            errors.push({
              index: i,
              name: cleanName,
              reason: `skippedCapacity: Đã đạt giới hạn tối đa ${v28Db.getCompanyMaxProducts(companyId)} sản phẩm đang hoạt động.`,
            });
            continue;
          }

          const created = v28Db.createProduct({
            companyId,
            boothId: null,
            name: cleanName,
            sku: cleanSku,
            price: cleanPrice,
            currency: cleanCurrency,
            description: cleanDesc,
            images: cleanImages,
            videoUrl: '',
            modelUrl: '',
            sourceUrl: cleanSourceUrl,
            contactUrl: typeof raw?.contactUrl === 'string' ? raw.contactUrl.trim() : '',
            inStock: raw?.inStock ?? true,
            status: 'active',
          });
          remainingQuota = Math.max(0, remainingQuota - 1);
          const jobs = assetLifecycleService.enqueueIntentsForProductChange({
            product: created,
            prevProduct: null,
          });
          assetJobsQueued += jobs.length;
          createdCount++;
          createdProductIds.push(created.id);
          productIds.push(created.id);
        }
      });

      let audioPipeline: {
        narrationPrepared: number;
        job: ReturnType<typeof audioBatchManager.getJob>;
        estimate: ReturnType<typeof audioBatchManager.estimateDualVoiceProducts>;
      } | null = null;
      if (body.autoPrepareAudio === true && productIds.length > 0) {
        const queued = audioBatchManager.enqueueProductDualVoiceBatch({
          companyId,
          entityIds: productIds,
          autoStart: Boolean(body.audioBudgetConfirmed),
          requestPacingMs:
            typeof body.audioRequestPacingMs === 'number' && Number.isFinite(body.audioRequestPacingMs)
              ? body.audioRequestPacingMs
              : undefined,
          createdBy: String(res.locals.adminUsername || 'admin'),
        });
        audioPipeline = {
          narrationPrepared: productIds.length,
          job: queued.job,
          estimate: queued.estimate,
        };
      }

      const activeCount = v28Db.countActiveProductsByCompany(companyId);
      const companyMax = v28Db.getCompanyMaxProducts(companyId);
      if (assetJobsQueued > 0) assetCoordinator.notifyNewWork();
      res.status(201).json({
        createdCount,
        updatedCount,
        skippedCount,
        skippedCapacityCount,
        failedCount,
        createdProductIds,
        productIds,
        errors,
        assetJobsQueued,
        quota: {
          max: companyMax,
          activeCount,
          remaining: Math.max(0, companyMax - activeCount),
        },
        audioPipeline,
      });
      if (!process.env.VITEST && uniqueExternalPrimaryUrls.length > mirroredPrimaryUrl.size) {
        void mirrorMissingProductImagesInBackground().catch(() => { });
      }
    } catch (err) {
      res.status(getHttpStatus(err, 500)).json({
        error: `Lỗi transaction khi lưu batch sản phẩm (đã rollback toàn bộ): ${(err as Error).message}`,
      });
    }
  });

  router.get('/product-images/:filename', async (req: Request, res: Response) => {
    const filename = getParam(req.params.filename);
    try {
      const record = await productImageService.getStoredImage(filename);
      if (!record) {
        res.status(404).json({ error: 'Không tìm thấy ảnh sản phẩm.' });
        return;
      }
      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('Content-Length', String(record.bytes));
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(record.data);
    } catch {
      res.status(500).json({ error: 'Lỗi khi đọc ảnh sản phẩm từ kho lưu trữ.' });
    }
  });

  router.post('/images/ingest', requireAdminAuth, async (req: Request, res: Response) => {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!url) {
      res.status(400).json({ error: 'Thiếu URL hình ảnh cần tải về.' });
      return;
    }
    const result = await productImageService.ingestImageUrl(url);
    if (!result.ok) {
      const status =
        result.errorCode === 'SIZE_LIMIT'
          ? 413
          : result.errorCode === 'TIMEOUT'
            ? 504
            : result.errorCode === 'HTTP_403' || result.errorCode === 'SSRF_BLOCKED'
              ? 403
              : 400;
      res.status(status).json(result);
      return;
    }
    res.status(201).json(result);
  });

  // ============================================================================
  // E. PHASE 2 — DYNAMIC EXHIBITIONS, VERSIONS, ZONES, PLACEMENTS & PUBLISH
  // ============================================================================
  // Phase 7 — Safe Local-Only Demo Login Config (NEVER returns credentials in production)
  router.get('/auth/demo-config', (_req: Request, res: Response) => {
    const demo = getDemoAccountCredentials();
    if (!demo) {
      res.json({ demoEnabled: false });
      return;
    }
    res.json({
      demoEnabled: true,
      label: 'Tài khoản dùng thử',
      username: demo.username,
      password: demo.password,
    });
  });

  router.get('/archetypes', (_req: Request, res: Response) => {
    res.json({ archetypes: exhibitionService.listArchetypes() });
  });

  router.get('/exhibitions/active', (req: Request, res: Response) => {
    try {
      const previewVersionId =
        typeof req.query.previewVersionId === 'string' && req.query.previewVersionId
          ? req.query.previewVersionId
          : undefined;
      // V28-AUDIT-012: Unpublished Draft/Archived preview requires valid Admin authentication!
      if (previewVersionId && !isRequestAuthenticatedAdmin(req)) {
        res.status(401).json({ error: 'Yêu cầu xác thực quản trị viên để xem trước phiên bản chưa xuất bản.' });
        return;
      }

      // Phase 2 Hardening: Serve public Published Active World from bounded in-memory JSON + ETag cache
      if (!previewVersionId) {
        if (!publishedWorldCache) {
          const world = exhibitionService.getActiveExhibitionWorld();
          const jsonBody = JSON.stringify({ world });
          if (world.status === 'published') {
            const etag = `"v28-${world.versionId}-${crypto.createHash('sha1').update(jsonBody).digest('hex').slice(0, 12)}"`;
            const gzipBody = zlib.gzipSync(Buffer.from(jsonBody, 'utf8'), { level: 6 });
            publishedWorldCache = { versionId: world.versionId, jsonBody, gzipBody, etag, builtAt: Date.now() };
          } else {
            // Never cache Draft/Archived responses in public cache
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.send(jsonBody);
            return;
          }
        }
        res.setHeader('ETag', publishedWorldCache.etag);
        res.setHeader('Cache-Control', 'public, max-age=5, stale-while-revalidate=30');
        res.setHeader('Vary', 'Accept-Encoding');
        if (req.headers['if-none-match'] === publishedWorldCache.etag) {
          res.status(304).end();
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (String(req.headers['accept-encoding'] || '').includes('gzip')) {
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Content-Length', String(publishedWorldCache.gzipBody.length));
          res.end(publishedWorldCache.gzipBody);
          return;
        }
        res.send(publishedWorldCache.jsonBody);
        return;
      }

      const world = exhibitionService.getActiveExhibitionWorld(previewVersionId);
      res.json({ world });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/exhibitions', (req: Request, res: Response) => {
    exhibitionService.ensureDefaultExhibition(20);
    const all = exhibitionService.listExhibitions();
    // V28-AUDIT-012: Hide Draft/Archived version metadata from unauthenticated guests
    if (!isRequestAuthenticatedAdmin(req)) {
      const sanitized = all.map((e) => ({
        ...e,
        latestDraftVersionId: null,
        versions: e.versions.filter((v) => v.status === 'published'),
      }));
      res.json({ exhibitions: sanitized });
      return;
    }
    res.json({ exhibitions: all });
  });

  router.post('/exhibitions', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = CreateExhibitionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu triển lãm không hợp lệ.' });
      return;
    }
    try {
      const exhibition = exhibitionService.createExhibition(parsed.data);
      res.status(201).json({ exhibition });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.put('/exhibitions/:id/environment-theme', requireAuthenticatedUser, (req: Request, res: Response) => {
    const exhibitionId = getParam(req.params.id);
    const rawTheme = (req.body as { environmentTheme?: string } | undefined)?.environmentTheme;
    if (
      rawTheme !== 'indoor_hall' &&
      rawTheme !== 'nguyen_hue_street' &&
      rawTheme !== 'nha_trang_beach' &&
      rawTheme !== 'countryside_village' &&
      rawTheme !== 'hoi_an_old_town' &&
      rawTheme !== 'da_lat_highland' &&
      rawTheme !== 'mekong_floating_market'
    ) {
      res.status(400).json({ error: 'Không gian triển lãm không hợp lệ.' });
      return;
    }
    try {
      const updated = exhibitionService.updateExhibitionEnvironmentTheme(exhibitionId, rawTheme);
      invalidatePublishedWorldCache();
      res.json(updated);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/exhibitions/:id/drafts', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = CreateDraftLayoutInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Cấu hình layout không hợp lệ.' });
      return;
    }
    const { zoneCount, boothsPerZone, requireProductSource, productSource, sourceUrl, sourceFilename } = parsed.data;
    if (requireProductSource) {
      if (!productSource || (productSource !== 'url' && productSource !== 'excel')) {
        res.status(400).json({ error: 'Bắt buộc chọn nguồn sản phẩm (URL website hoặc tệp Excel) khi tạo triển lãm mới.' });
        return;
      }
      if (productSource === 'url') {
        const rawUrl = (sourceUrl || '').trim();
        let validUrl = false;
        try {
          const u = new URL(rawUrl);
          validUrl = u.protocol === 'http:' || u.protocol === 'https:';
        } catch {
          validUrl = false;
        }
        if (!validUrl) {
          res.status(400).json({ error: 'Vui lòng nhập URL website hợp lệ (http:// hoặc https://).' });
          return;
        }
      }
      if (productSource === 'excel') {
        const fn = (sourceFilename || '').trim().toLowerCase();
        if (!fn || (!fn.endsWith('.xlsx') && !fn.endsWith('.xls') && !fn.endsWith('.csv'))) {
          res.status(400).json({ error: 'Vui lòng chọn tệp Excel hợp lệ (.xlsx, .xls hoặc .csv).' });
          return;
        }
      }
    }
    const computedTotal =
      zoneCount && boothsPerZone
        ? zoneCount * boothsPerZone
        : parsed.data.targetBoothCount ?? 100;
    if (computedTotal < 1 || computedTotal > 300) {
      res.status(400).json({ error: 'Tổng số gian hàng phải nằm trong khoảng 1 đến 300 gian.' });
      return;
    }
    try {
      const version = exhibitionService.createDraftVersion(getParam(req.params.id), {
        ...parsed.data,
        targetBoothCount: computedTotal,
      });
      res.status(201).json({ version });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post(
    '/exhibitions/:id/versions/:versionId/auto-allocate',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const body = (req.body || {}) as {
          companyId?: string;
          productIds?: string[];
          categoryHints?: Record<string, string>;
          organizeZonesByCategory?: boolean;
          replaceExisting?: boolean;
        };
        const result = exhibitionService.autoAllocateDraftProducts(getParam(req.params.versionId), {
          companyId: typeof body.companyId === 'string' ? body.companyId : undefined,
          productIds: Array.isArray(body.productIds)
            ? body.productIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            : undefined,
          categoryHints:
            body.categoryHints && typeof body.categoryHints === 'object' ? body.categoryHints : undefined,
          organizeZonesByCategory: body.organizeZonesByCategory !== false,
          expectedExhibitionId: getParam(req.params.id),
        });
        res.json(result);
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.get('/exhibitions/:id/versions/:versionId', (req: Request, res: Response) => {
    const version = exhibitionService.getVersionDetail(getParam(req.params.versionId));
    if (!version || version.exhibitionId !== getParam(req.params.id)) {
      res.status(404).json({ error: 'Không tìm thấy phiên bản triển lãm.' });
      return;
    }
    // V28-AUDIT-012: Draft/Archived versions require Admin authentication
    if (version.status !== 'published' && !isRequestAuthenticatedAdmin(req)) {
      res.status(401).json({ error: 'Yêu cầu xác thực quản trị viên để xem phiên bản Draft/Archived.' });
      return;
    }
    res.json({ version });
  });

  router.patch('/exhibitions/:id/versions/:versionId/zones/:zoneId', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = UpdateZoneInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật khu không hợp lệ.' });
      return;
    }
    try {
      const version = exhibitionService.updateDraftZone(
        getParam(req.params.versionId),
        getParam(req.params.zoneId),
        parsed.data,
        getParam(req.params.id)
      );
      if (version.status === 'published') {
        invalidatePublishedWorldCache();
        onLayoutPublished?.(version);
      }
      res.json({ version });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.patch(
    '/exhibitions/:id/versions/:versionId/booths/:boothId',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const parsed = UpdateDraftBoothPlacementInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật gian hàng không hợp lệ.' });
        return;
      }
      try {
        const version = exhibitionService.updateDraftBoothPlacement(
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          parsed.data,
          getParam(req.params.id)
        );
        res.json({ version });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.delete(
    '/exhibitions/:id/versions/:versionId/booths/:boothId',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const forceUnassign = req.query.forceUnassign === 'true';
        const version = exhibitionService.deleteDraftBoothPlacement(
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          { forceUnassign, expectedExhibitionId: getParam(req.params.id) }
        );
        res.json({ version });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  // V28-AUDIT-001: Isolated Draft slot assignment endpoints (never touch Published live slots!)
  router.put(
    '/exhibitions/:id/versions/:versionId/booths/:boothId/slots/:slotId',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const productId = typeof (req.body as { productId?: unknown })?.productId === 'string'
          ? (req.body as { productId: string }).productId
          : null;
        if (!productId) {
          res.status(400).json({ error: 'Thiếu productId để gán vào slot.' });
          return;
        }
        const version = exhibitionService.assignDraftBoothSlot(
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          getParam(req.params.slotId),
          productId,
          getParam(req.params.id)
        );
        if (version.status === 'published') {
          invalidatePublishedWorldCache();
          try {
            const activeWorld = exhibitionService.getActiveExhibitionWorld();
            onLayoutPublished?.(activeWorld);
            const booth = activeWorld.booths.find((b) => b.boothId === getParam(req.params.boothId));
            if (booth) {
              void audioCacheService.getOrPrepareBoothAudioPack(booth, { allowLiveSynthesis: false, skipFallbackSynthesis: true }).catch(() => { });
            }
          } catch {
            // ignore if no active exhibition yet
          }
        }
        res.json({ version });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.delete(
    '/exhibitions/:id/versions/:versionId/booths/:boothId/slots/:slotId',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const version = exhibitionService.assignDraftBoothSlot(
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          getParam(req.params.slotId),
          null,
          getParam(req.params.id)
        );
        if (version.status === 'published') {
          invalidatePublishedWorldCache();
          try {
            onLayoutPublished?.(exhibitionService.getActiveExhibitionWorld());
          } catch {
            // ignore if no active exhibition yet
          }
        }
        res.json({ version });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  // Phase 2 Booth Pagination: Draft multi-page booth product management endpoints
  router.get(
    '/exhibitions/:id/versions/:versionId/booths/:boothId/products',
    (req: Request, res: Response) => {
      try {
        const page = req.query.page ? Number(req.query.page) : undefined;
        const limit = req.query.limit ? Number(req.query.limit) : undefined;
        const result = exhibitionService.getVersionBoothProducts(
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          {
            expectedExhibitionId: getParam(req.params.id),
            page: page && Number.isFinite(page) ? page : undefined,
            limit: limit && Number.isFinite(limit) ? limit : undefined,
          }
        );
        res.json(result);
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post(
    '/exhibitions/:id/versions/:versionId/booths/:boothId/products',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const body = req.body as { productIds?: unknown; productId?: unknown };
        const rawIds = Array.isArray(body?.productIds)
          ? body.productIds
          : typeof body?.productId === 'string'
            ? [body.productId]
            : [];
        const productIds = rawIds.map((id) => String(id || '').trim()).filter(Boolean);
        const result = exhibitionService.addProductsToDraftBooth(
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          productIds,
          getParam(req.params.id)
        );
        res.json(result);
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.put(
    '/exhibitions/:id/versions/:versionId/booths/:boothId/products/reorder',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const body = req.body as { productIds?: unknown };
        const productIds = Array.isArray(body?.productIds)
          ? body.productIds.map((id) => String(id || '').trim()).filter(Boolean)
          : [];
        const version = exhibitionService.reorderDraftBoothProducts(
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          productIds,
          getParam(req.params.id)
        );
        res.json({ version });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post(
    '/exhibitions/:id/versions/:versionId/booths/:boothId/products/move',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const body = req.body as { productId?: unknown; targetBoothId?: unknown };
        const productId = typeof body?.productId === 'string' ? body.productId.trim() : '';
        const targetBoothId = typeof body?.targetBoothId === 'string' ? body.targetBoothId.trim() : '';
        if (!productId || !targetBoothId) {
          res.status(400).json({ error: 'Thiếu productId hoặc targetBoothId.' });
          return;
        }
        const version = exhibitionService.moveProductBetweenDraftBooths(
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          targetBoothId,
          productId,
          getParam(req.params.id)
        );
        res.json({ version });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.delete(
    '/exhibitions/:id/versions/:versionId/booths/:boothId/products/:productId',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const version = exhibitionService.removeProductFromDraftBooth(
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          getParam(req.params.productId),
          getParam(req.params.id)
        );
        res.json({ version });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  const BoothVisibilityBodySchema = z.object({
    hidden: z.boolean(),
  });

  router.patch(
    '/exhibitions/:id/versions/:versionId/booths/:boothId/visibility',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const parsed = BoothVisibilityBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Thiếu trạng thái hidden (true/false) hợp lệ.' });
        return;
      }
      try {
        const result = exhibitionService.setVersionBoothVisibility(
          getParam(req.params.id),
          getParam(req.params.versionId),
          getParam(req.params.boothId),
          parsed.data.hidden
        );
        if (result.isPublishedVersion && result.publicActiveWorld) {
          invalidatePublishedWorldCache();
          onLayoutPublished?.(result.publicActiveWorld);
        }
        res.json({
          version: result.adminVersion,
          activeBoothCount: result.publicActiveWorld
            ? result.publicActiveWorld.booths.length
            : result.adminVersion.booths.filter((b) => b.placementStatus !== 'hidden').length,
        });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  const RemoveEmptyBoothsBodySchema = z.object({
    mode: z.enum(['single', 'zone', 'all']),
    boothId: z.string().trim().min(1).optional(),
    zoneId: z.string().trim().min(1).optional(),
  });

  router.post(
    '/exhibitions/:id/versions/:versionId/empty-booths/remove',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const parsed = RemoveEmptyBoothsBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Yêu cầu xóa gian trống không hợp lệ.' });
        return;
      }
      try {
        const exhibitionId = getParam(req.params.id);
        const versionId = getParam(req.params.versionId);
        const result = exhibitionService.removeEmptyBooths(
          exhibitionId,
          versionId,
          parsed.data
        );
        // Automatically consolidate sparse zones (<= 3 booths per zone) so Admin never ends up with 7 single-booth zones
        const consolidated = exhibitionService.consolidateSparseZones(exhibitionId, versionId, {
          sparseThreshold: 3,
          maxBoothsPerZone: 10,
        });
        const finalVersion = consolidated.consolidated ? consolidated.version : result.version;
        const finalPublicWorld = consolidated.consolidated
          ? consolidated.publicActiveWorld
          : result.publicActiveWorld;
        if (result.isPublishedVersion && finalPublicWorld && (result.removedCount > 0 || consolidated.consolidated)) {
          invalidatePublishedWorldCache();
          onLayoutPublished?.(finalPublicWorld);
        }
        res.json({
          version: finalVersion,
          removedBoothIds: result.removedBoothIds,
          removedCount: result.removedCount,
          removedZoneCodes: Array.from(new Set([...result.removedZoneCodes, ...consolidated.mergedZoneCodes])),
          compacted: result.compacted || consolidated.consolidated,
          consolidated: consolidated.consolidated,
          mergedZoneCodes: consolidated.mergedZoneCodes,
          remainingBoothCount: finalVersion.booths.length,
          remainingZoneCount: finalVersion.zones.length,
        });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post(
    '/exhibitions/:id/versions/:versionId/consolidate-sparse-zones',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const body = (req.body || {}) as { sparseThreshold?: number; maxBoothsPerZone?: number };
        const result = exhibitionService.consolidateSparseZones(
          getParam(req.params.id),
          getParam(req.params.versionId),
          {
            sparseThreshold:
              typeof body.sparseThreshold === 'number' && Number.isFinite(body.sparseThreshold)
                ? body.sparseThreshold
                : 3,
            maxBoothsPerZone:
              typeof body.maxBoothsPerZone === 'number' && Number.isFinite(body.maxBoothsPerZone)
                ? body.maxBoothsPerZone
                : 10,
          }
        );
        if (result.isPublishedVersion && result.publicActiveWorld && result.consolidated) {
          invalidatePublishedWorldCache();
          onLayoutPublished?.(result.publicActiveWorld);
        }
        res.json(result);
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post('/products/mirror-missing-images', requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const report = await mirrorMissingProductImagesInBackground();
      res.json({ status: 'ok', ...report });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get(
    '/exhibitions/:id/versions/:versionId/readiness',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const readiness = await publishReadinessService.evaluateDraftReadiness(
          getParam(req.params.id),
          getParam(req.params.versionId)
        );
        res.json({ readiness });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post(
    '/exhibitions/:id/versions/:versionId/publish',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const exhibitionId = getParam(req.params.id);
        const versionId = getParam(req.params.versionId);
        const enforceReadiness =
          req.query.enforceReadiness === 'true' ||
          (req.body as { enforceReadiness?: boolean } | undefined)?.enforceReadiness === true;

        const detail = exhibitionService.getVersionDetail(versionId, { includeHidden: true });
        const hasLifecycleJobs =
          detail?.ownerCompanyId &&
          Number(
            (
              v28Db.rawDb
                .prepare('SELECT COUNT(*) as c FROM product_asset_jobs WHERE company_id = ?')
                .get(detail.ownerCompanyId) as { c: number } | undefined
            )?.c || 0
          ) > 0;

        let readinessReport: Awaited<ReturnType<typeof publishReadinessService.evaluateDraftReadiness>> | null =
          null;
        if (enforceReadiness || hasLifecycleJobs) {
          readinessReport = await publishReadinessService.evaluateDraftReadiness(exhibitionId, versionId);
          if (!readinessReport.ready) {
            res.status(409).json({
              error: readinessReport.blockers[0]?.message || 'Bản nháp chưa đủ điều kiện Publish.',
              code: 'PUBLISH_NOT_READY',
              readiness: readinessReport,
            });
            return;
          }
        }

        const version = exhibitionService.publishVersion(exhibitionId, versionId);
        invalidatePublishedWorldCache();
        onLayoutPublished?.(version);
        // Incremental non-blocking audio cache check/warm on publish (reuses unchanged content hashes, no hardcoded 20 limit)
        void audioCacheService.syncVersionAudioIncremental(version).catch(() => { });
        res.json({ version, readiness: readinessReport });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post(
    '/exhibitions/:id/working-draft',
    requireAdminAuth,
    (req: Request, res: Response) => {
      try {
        const exhibitionId = getParam(req.params.id);
        const summary = exhibitionService.getExhibitionSummary(exhibitionId);
        if (!summary) {
          res.status(404).json({ error: 'Không tìm thấy triển lãm.' });
          return;
        }
        if (summary.latestDraftVersionId) {
          const existingDraft = exhibitionService.getVersionDetail(
            summary.latestDraftVersionId,
            { includeHidden: true }
          );
          if (existingDraft && existingDraft.exhibitionId === exhibitionId) {
            res.json({ version: existingDraft, created: false });
            return;
          }
        }
        const baseVersionId = summary.activeVersionId || summary.versions[0]?.id;
        const baseDetail = baseVersionId
          ? exhibitionService.getVersionDetail(baseVersionId, { includeHidden: true })
          : null;
        const targetBoothCount = Math.max(
          1,
          baseDetail?.booths.length || summary.activeBoothCount || 12
        );
        const zoneCount = Math.max(1, baseDetail?.zones.length || summary.activeZoneCount || 1);
        const boothsPerZone = Math.max(1, Math.ceil(targetBoothCount / zoneCount));
        const version = exhibitionService.createDraftVersion(exhibitionId, {
          targetBoothCount,
          zoneCount,
          boothsPerZone,
          preferredZoneCapacity: boothsPerZone,
          baseVersionId: baseVersionId || undefined,
          ownerCompanyId: baseDetail?.ownerCompanyId || undefined,
          environmentTheme: baseDetail?.environmentTheme,
        });
        res.json({ version, created: true });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post(
    '/exhibitions/:id/save-and-publish',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const exhibitionId = getParam(req.params.id);
        const body = (req.body || {}) as { versionId?: string };
        const summary = exhibitionService.getExhibitionSummary(exhibitionId);
        if (!summary) {
          res.status(404).json({ error: 'Không tìm thấy triển lãm.' });
          return;
        }
        const targetVersionId =
          (typeof body.versionId === 'string' && body.versionId.trim()) ||
          summary.latestDraftVersionId ||
          summary.activeVersionId;
        if (!targetVersionId) {
          res.status(404).json({ error: 'Không tìm thấy phiên bản triển lãm để xuất bản.' });
          return;
        }
        const currentDetail = exhibitionService.getVersionDetail(targetVersionId, {
          includeHidden: true,
        });
        if (!currentDetail || currentDetail.exhibitionId !== exhibitionId) {
          res.status(404).json({ error: 'Không tìm thấy phiên bản triển lãm.' });
          return;
        }
        // Automatically consolidate sparse zones (<= 3 booths/zone) before publishing
        try {
          exhibitionService.consolidateSparseZones(exhibitionId, targetVersionId, {
            sparseThreshold: 3,
            maxBoothsPerZone: 10,
          });
        } catch {
          // ignore if consolidation not applicable
        }
        const refreshedBeforePublish =
          exhibitionService.getVersionDetail(targetVersionId, { includeHidden: true }) || currentDetail;
        const enforceReadiness =
          req.query.enforceReadiness === 'true' ||
          (req.body as { enforceReadiness?: boolean } | undefined)?.enforceReadiness === true;
        const hasLifecycleJobs =
          refreshedBeforePublish.ownerCompanyId &&
          Number(
            (
              v28Db.rawDb
                .prepare('SELECT COUNT(*) as c FROM product_asset_jobs WHERE company_id = ?')
                .get(refreshedBeforePublish.ownerCompanyId) as { c: number } | undefined
            )?.c || 0
          ) > 0;
        if (refreshedBeforePublish.status !== 'published' && (enforceReadiness || hasLifecycleJobs)) {
          const readinessReport = await publishReadinessService.evaluateDraftReadiness(
            exhibitionId,
            targetVersionId
          );
          if (!readinessReport.ready) {
            res.status(409).json({
              error: readinessReport.blockers[0]?.message || 'Bản nháp chưa đủ điều kiện Publish.',
              code: 'PUBLISH_NOT_READY',
              readiness: readinessReport,
            });
            return;
          }
        }
        const version =
          refreshedBeforePublish.status === 'published'
            ? refreshedBeforePublish
            : exhibitionService.publishVersion(exhibitionId, targetVersionId);
        invalidatePublishedWorldCache();
        onLayoutPublished?.(version);
        void audioCacheService.syncVersionAudioIncremental(version).catch(() => { });
        if (!process.env.VITEST) {
          void mirrorMissingProductImagesInBackground().catch(() => { });
        }
        res.json({ version });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post('/exhibitions/:id/rollback', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = RollbackVersionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thiếu targetVersionId.' });
      return;
    }
    try {
      const version = exhibitionService.rollbackVersion(
        getParam(req.params.id),
        parsed.data.targetVersionId
      );
      invalidatePublishedWorldCache();
      onLayoutPublished?.(version);
      res.json({ version });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // F. PHASE 4.2 — CATEGORIES & CATEGORY-BASED ZONE ALLOCATION PLANNER
  // ============================================================================
  router.get('/categories', (_req: Request, res: Response) => {
    res.json({ categories: categoryService.listCategories() });
  });

  router.post('/categories', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const { name, description, color } = (req.body || {}) as Record<string, string>;
      // V28-AUDIT-035C: Strict hex color validation
      const safeColor = color && /^#[0-9a-fA-F]{6}$/.test(color.trim()) ? color.trim() : undefined;
      if (color && !safeColor) {
        res.status(400).json({ error: 'Mã màu danh mục không hợp lệ (chỉ chấp nhận định dạng #RRGGBB).' });
        return;
      }
      const category = categoryService.createCategory({ name: name || '', description, color: safeColor });
      res.status(201).json({ category });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/categories/plan', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        targetBoothCount?: number;
        allocations?: Array<{ categoryId: string; boothCount: number }>;
      };
      const plan = categoryService.planCategoryZones(
        Number(body.targetBoothCount || 20),
        body.allocations
      );
      res.json({ plan });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // G. PHASE 5 — PRE-GENERATED CACHED AUDIO PIPELINE & STREAMING
  // ============================================================================
  router.get('/audio/overview', requireAdminAuth, (req: Request, res: Response) => {
    const limit = Number(req.query.limit || 50);
    const activeOwner = resolveActiveOwnerCompany();
    let occupiedBoothCount = 0;
    let totalBoothSlots = 0;
    let activeProductCount = 0;
    try {
      const world = exhibitionService.getActiveExhibitionWorld();
      totalBoothSlots = world.booths.length;
      const productIds = new Set<string>();
      for (const b of world.booths) {
        const hasProduct = b.slots.some((s) => Boolean(s.product));
        if (hasProduct) occupiedBoothCount++;
        for (const s of b.slots) {
          if (s.product?.id) productIds.add(s.product.id);
        }
      }
      activeProductCount = productIds.size;
    } catch {
      // Fallback if no published world yet
    }
    res.json({
      overview: audioCacheService.getAdminAudioOverview(limit, {
        companyId: activeOwner.companyId,
        exhibitionTitle: activeOwner.companyName,
        occupiedBoothCount,
        totalBoothSlots,
        activeProductCount,
      }),
    });
  });

  const resolveExhibitionWorldForAudioRequest = (req: Request, res: Response) => {
    const previewVersionId =
      typeof req.query.previewVersionId === 'string' && req.query.previewVersionId.trim()
        ? req.query.previewVersionId.trim()
        : undefined;
    if (previewVersionId && !isRequestAuthenticatedAdmin(req)) {
      res.status(401).json({ error: 'Yêu cầu quyền quản trị để xem trước bản nháp.' });
      return null;
    }
    return exhibitionService.getActiveExhibitionWorld(previewVersionId);
  };

  router.post('/booths/:id/audio/retry', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const boothId = getParam(req.params.id);
      const activeWorld = resolveExhibitionWorldForAudioRequest(req, res);
      if (!activeWorld) return;
      const booth = activeWorld.booths.find((b) => b.boothId === boothId);
      if (!booth) {
        res.status(404).json({ error: 'Gian hàng không thuộc phiên bản đang công bố.' });
        return;
      }
      const pack = await audioCacheService.retryBoothAudio(booth);
      res.json(pack);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // Per-IP rate limiter for public audio endpoint (V28-AUDIT-013)
  const audioGetHistory = new Map<string, number[]>();
  const checkAudioGetRateLimit = (ip: string): boolean => {
    const now = Date.now();
    const recent = (audioGetHistory.get(ip) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 40) return false;
    recent.push(now);
    audioGetHistory.set(ip, recent);
    if (audioGetHistory.size > 500) {
      for (const [k, arr] of audioGetHistory.entries()) {
        if (arr.every((ts) => now - ts >= 60_000)) audioGetHistory.delete(k);
      }
    }
    return true;
  };

  // Phase 1 Dual Voice: Read-only regional voice presets (vi-north default, vi-south alternative)
  router.get('/tts/voices', (_req: Request, res: Response) => {
    res.json({
      defaultVoiceId: DEFAULT_REGIONAL_VOICE_ID,
      voices: REGIONAL_VOICE_LIST.map((v) => ({
        logicalVoiceId: v.logicalVoiceId,
        label: v.label,
        region: v.region,
        regionLabel: v.regionLabel,
        gender: v.gender,
        provider: v.provider,
        modelId: v.modelId,
        providerVoiceId: v.providerVoiceId,
        apiMode: v.apiMode,
        language: v.language,
        isDefault: v.isDefault,
        referenceVersion: v.referenceVersion,
        styleHash: v.styleHash,
      })),
    });
  });

  router.get('/booths/:id/audio', async (req: Request, res: Response) => {
    try {
      const isAdmin = isRequestAuthenticatedAdmin(req);
      if (!isAdmin && !checkAudioGetRateLimit(req.ip || 'anon')) {
        res.status(429).json({ error: 'Quá nhiều yêu cầu tải âm thanh. Vui lòng thử lại sau ít phút.' });
        return;
      }
      const rawVoice = req.query.voice;
      const parsedVoice = parseRegionalVoiceId(rawVoice);
      if (rawVoice !== undefined && !parsedVoice.valid) {
        res.status(400).json({ error: 'Giọng vùng miền không hợp lệ. Chỉ hỗ trợ vi-north hoặc vi-south.' });
        return;
      }
      const boothId = getParam(req.params.id);
      const activeWorld = resolveExhibitionWorldForAudioRequest(req, res);
      if (!activeWorld) return;
      const booth = activeWorld.booths.find((b) => b.boothId === boothId);
      if (!booth) {
        res.status(404).json({ error: 'Gian hàng không thuộc phiên bản đang công bố.' });
        return;
      }
      // V28-AUDIT-013: Unauthenticated GET serves ready cache / local fallback without triggering paid live TTS
      const pack = await audioCacheService.getOrPrepareBoothAudioPack(booth, {
        allowLiveSynthesis: isAdmin,
        logicalVoiceId: parsedVoice.provided ? parsedVoice.logicalVoiceId : undefined,
      });
      const enrichedClips = Array.isArray(pack.clips)
        ? pack.clips.map((clip) => {
            const lipSyncVideoUrl = lipSyncVideoService.getLipSyncUrlForAudio(clip.audioId);
            return lipSyncVideoUrl ? { ...clip, lipSyncVideoUrl } : clip;
          })
        : pack.clips;
      res.json({ ...pack, clips: enrichedClips });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/lipsync/:audioId/stream', (req: Request, res: Response) => {
    try {
      const audioId = getParam(req.params.audioId);
      const source = lipSyncVideoService.getLipSyncStreamFile(audioId);
      if (!source) {
        res.status(404).json({ error: 'Chưa có video lip-sync cho clip âm thanh này.' });
        return;
      }
      const total = source.size;
      const etag = `"lipsync-${source.contentHash}"`;
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }
      res.setHeader('Content-Type', source.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

      const sendRange = (start: number, end: number, isPartial: boolean) => {
        const len = end - start + 1;
        if (isPartial) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        }
        res.setHeader('Content-Length', String(len));
        const stream = fs.createReadStream(source.filePath, { start, end });
        res.on('close', () => {
          if (!stream.destroyed) stream.destroy();
        });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.end();
        });
        stream.pipe(res);
      };

      const rangeHeader = req.headers.range;
      if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
        const [rawStart, rawEnd] = rangeHeader.replace(/bytes=/i, '').split('-');
        let start = rawStart ? Number(rawStart) : 0;
        let end = rawEnd ? Math.min(total - 1, Number(rawEnd)) : total - 1;
        if (!rawStart && rawEnd) {
          const suffixLen = Number(rawEnd);
          start = Math.max(0, total - suffixLen);
          end = total - 1;
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        sendRange(start, end, true);
        return;
      }
      sendRange(0, total - 1, false);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/lipsync/status', requireAuthenticatedUser, (_req: Request, res: Response) => {
    try {
      res.json(lipSyncVideoService.getStatus());
    } catch (err) {
      res.status(getHttpStatus(err, 500)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/lipsync/generate', requireAuthenticatedUser, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        boothId?: string;
        audioId?: string;
        limit?: number;
        forceRegenerate?: boolean;
      };
      const job = lipSyncVideoService.startBatchJob({
        boothId: typeof body.boothId === 'string' && body.boothId.trim() ? body.boothId.trim() : undefined,
        audioId: typeof body.audioId === 'string' && body.audioId.trim() ? body.audioId.trim() : undefined,
        limit: typeof body.limit === 'number' && Number.isFinite(body.limit) ? Math.floor(body.limit) : undefined,
        forceRegenerate: Boolean(body.forceRegenerate),
      });
      res.status(202).json({ job, status: lipSyncVideoService.getStatus() });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/audio/:audioId/stream', async (req: Request, res: Response) => {
    try {
      const audioId = getParam(req.params.audioId);
      const source = await audioCacheService.getAudioStreamSource(audioId);
      if (!source) {
        res.status(404).json({ error: 'Không tìm thấy tệp âm thanh hợp lệ.' });
        return;
      }
      const total = source.kind === 'file' ? source.size : source.buffer.length;
      const etag = `"${source.contentHash}-${total}-${source.mimeType}"`;
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }
      res.setHeader('Content-Type', source.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

      const sendRange = (start: number, end: number, isPartial: boolean) => {
        const len = end - start + 1;
        if (isPartial) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        }
        res.setHeader('Content-Length', String(len));
        if (source.kind === 'file') {
          // Phase 6.1 Hardening: True file streaming with backpressure & clean FD release on client disconnect
          const stream = fs.createReadStream(source.filePath, { start, end });
          res.on('close', () => {
            if (!stream.destroyed) stream.destroy();
          });
          stream.on('error', () => {
            if (!res.headersSent) res.status(500).end();
            else res.end();
          });
          stream.pipe(res);
        } else {
          res.send(isPartial ? source.buffer.subarray(start, end + 1) : source.buffer);
        }
      };

      const rangeHeader = req.headers.range;
      if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
        const [rawStart, rawEnd] = rangeHeader.replace(/bytes=/i, '').split('-');
        let start: number;
        let end: number;
        if (!rawStart && rawEnd) {
          // V28-AUDIT-045: RFC 9110 suffix-byte-range-spec (e.g., bytes=-500)
          const suffixLen = Number(rawEnd);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
            return;
          }
          start = Math.max(0, total - suffixLen);
          end = total - 1;
        } else {
          start = rawStart ? Number(rawStart) : 0;
          end = rawEnd ? Math.min(total - 1, Number(rawEnd)) : total - 1;
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        sendRange(start, end, true);
        return;
      }

      sendRange(0, total - 1, false);
    } catch (err) {
      res.status(getHttpStatus(err, 500)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // H. PHASE 6 — GEMINI AI CHAT & LIVE VOICE (GROUNDED + QUOTA CONTROLLED)
  // ============================================================================
  router.get('/ai/status', (req: Request, res: Response) => {
    const base = aiConsultantService.getProviderStatus();
    // V28-AUDIT-046: Only expose internal usage & cost telemetry to authenticated admins
    if (!isRequestAuthenticatedAdmin(req)) {
      res.json(base);
      return;
    }
    res.json({
      ...base,
      usage: aiConsultantService.getUsageSummary(),
      audioCacheMetrics: audioCacheService.metrics,
    });
  });

  router.post('/ai/chat', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        boothId?: string;
        productId?: string;
        userId?: string;
        message?: string;
      };
      if (!body.boothId || !body.message) {
        res.status(400).json({ error: 'Thiếu boothId hoặc nội dung câu hỏi.' });
        return;
      }
      // V28-AUDIT-014: Always key rate-limiting by server-derived IP (never trust client body.userId)
      const serverIdentity = req.ip || req.socket.remoteAddress || 'anon';
      const response = await aiConsultantService.chatWithBoothNpc({
        boothId: body.boothId,
        userId: serverIdentity,
        message: body.message,
        productId: typeof body.productId === 'string' && body.productId.trim() ? body.productId.trim() : undefined,
      });
      res.json(response);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // Phase A: Product-Specific NPC Consultation (Audio-First + Gemini -> Vbee -> Edge Neural TTS)
  router.get('/booths/:id/products/:productId/consultation', async (req: Request, res: Response) => {
    try {
      const boothId = getParam(req.params.id);
      const productId = getParam(req.params.productId);
      if (!boothId || !productId) {
        res.status(400).json({ error: 'Thiếu boothId hoặc productId.' });
        return;
      }

      const activeWorld = resolveExhibitionWorldForAudioRequest(req, res);
      if (!activeWorld) return;
      const booth = activeWorld.booths.find((b) => b.boothId === boothId);
      if (!booth) {
        res.status(404).json({ error: 'Gian hàng không thuộc phiên bản đang công bố.' });
        return;
      }

      // Strictly resolve by exact productId (never by product name!)
      const matchedSlot = booth.slots.find((s) => s.product && s.product.id === productId);
      if (!matchedSlot || !matchedSlot.product) {
        res.status(404).json({ error: 'Sản phẩm không được trưng bày tại gian hàng này.' });
        return;
      }

      const product = matchedSlot.product;
      const cleanName = String(product.name || '')
        .split(/\s*\|\s*/)[0]
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || product.name;
      const priceClause =
        product.price > 0
          ? `có giá niêm yết ${product.price.toLocaleString('vi-VN')} ${product.currency || 'VND'}`
          : 'có giá liên hệ trực tiếp tại gian hàng';
      const stockClause = product.inStock
        ? 'Hiện đang còn hàng.'
        : 'Hiện tạm hết hàng, quý khách có thể liên hệ đặt trước.';
      const rawDesc = String(product.description || '')
        .split(/\s*\|\s*/)[0]
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const shortDesc =
        rawDesc && rawDesc.toLowerCase() !== cleanName.toLowerCase()
          ? rawDesc.length > 180
            ? `${rawDesc.slice(0, 177).replace(/[,;:\s]+$/, '')}...`
            : rawDesc
          : '';
      const descClause = shortDesc ? ` ${shortDesc.endsWith('.') ? shortDesc : `${shortDesc}.`}` : '';
      const hostName = (booth.companyName || booth.boothName || '').trim();
      const script = `Sản phẩm ${cleanName}${hostName ? ` tại gian hàng ${hostName}` : ''} ${priceClause}. ${stockClause}${descClause}`
        .replace(/\s+/g, ' ')
        .trim();

      const rawVoice = typeof req.query.voice === 'string' ? req.query.voice.trim() : '';
      let requestedVoiceId: ReturnType<typeof parseRegionalVoiceId>['logicalVoiceId'] | undefined;
      if (rawVoice) {
        const parsedVoice = parseRegionalVoiceId(rawVoice);
        if (!parsedVoice.valid) {
          res.status(400).json({ error: `Giọng đọc không hợp lệ: "${rawVoice}". Chỉ hỗ trợ vi-north hoặc vi-south.` });
          return;
        }
        requestedVoiceId = parsedVoice.logicalVoiceId;
      }

      // Priority 1: Uploaded / pre-generated / cached valid audio by exact productId (ZERO TTS/AI calls!)
      let resolved = await audioCacheService.resolveAudioFirst({
        entityType: 'product',
        entityId: product.id,
        slotKey: matchedSlot.slotId,
        logicalVoiceId: requestedVoiceId,
      });
      if (!resolved) {
        resolved = await audioCacheService.resolveAudioFirst({
          entityType: 'product',
          entityId: product.id,
          logicalVoiceId: requestedVoiceId,
        });
      }

      if (resolved) {
        const effectiveScript =
          resolved.asset.transcript && resolved.asset.transcript.trim().length > 0
            ? resolved.asset.transcript.trim()
            : script;
        res.json({
          boothId: booth.boothId,
          productId: product.id,
          slotId: matchedSlot.slotId,
          product: {
            id: product.id,
            name: product.name,
            sku: product.sku,
            price: product.price,
            currency: product.currency,
            inStock: product.inStock,
            description: product.description,
            images: product.images,
            sourceUrl: product.sourceUrl,
          },
          script: effectiveScript,
          audio: resolved.asset,
          source: resolved.source,
          cacheHit: true,
          fallbackUsed: false,
        });
        return;
      }

      // Dual Voice strict isolation: when ?voice= is explicitly requested and missing, never fall back to Priority 2 runtime synth
      if (requestedVoiceId) {
        res.json({
          boothId: booth.boothId,
          productId: product.id,
          slotId: matchedSlot.slotId,
          product: {
            id: product.id,
            name: product.name,
            sku: product.sku,
            price: product.price,
            currency: product.currency,
            inStock: product.inStock,
            description: product.description,
            images: product.images,
            sourceUrl: product.sourceUrl,
          },
          script,
          audio: null,
          source: null,
          cacheHit: false,
          fallbackUsed: false,
          legacyFallbackEnabled: false,
        });
        return;
      }

      // Priority 2: Lazy Generation for AUTO / AI_GENERATED (NEVER calls TTS when mode is RECORDED!)
      const entityAudioCfg = audioCacheService.getEntityAudioConfig('product', product.id);
      const effectiveScript =
        entityAudioCfg.customTranscript && entityAudioCfg.customTranscript.trim().length > 0
          ? entityAudioCfg.customTranscript.trim()
          : script;
      const cfg = audioCacheService.ttsService.getConfigSnapshot();
      const isAdmin = isRequestAuthenticatedAdmin(req);
      const actorKey = `${isAdmin ? 'admin' : 'pub'}:${req.ip || req.socket.remoteAddress || 'anon'}`;
      const limitPerMin = isAdmin ? Math.max(cfg.rateLimitPerMin, 60) : Math.min(cfg.rateLimitPerMin, 20);
      const canSynthesize =
        entityAudioCfg.audioMode !== 'RECORDED' &&
        audioCacheService.ttsService.hasAnyAvailableProvider() &&
        checkTtsSynthRateLimit(actorKey, limitPerMin);

      if (canSynthesize) {
        try {
          const synthRes = await audioCacheService.synthesizeRealtimeCached({
            text: effectiveScript,
            entityType: 'product',
            entityId: product.id,
            slotKey: matchedSlot.slotId,
            preferredProvider:
              entityAudioCfg.preferredProvider &&
                ['gemini', 'vbee', 'edge', 'fpt'].includes(entityAudioCfg.preferredProvider)
                ? (entityAudioCfg.preferredProvider as TtsProviderId)
                : undefined,
            modelId: entityAudioCfg.modelId || undefined,
            voiceId: entityAudioCfg.voiceId || undefined,
            speed: entityAudioCfg.speed || undefined,
            style: entityAudioCfg.style || undefined,
          });
          res.json({
            boothId: booth.boothId,
            productId: product.id,
            slotId: matchedSlot.slotId,
            product: {
              id: product.id,
              name: product.name,
              sku: product.sku,
              price: product.price,
              currency: product.currency,
              inStock: product.inStock,
              description: product.description,
              images: product.images,
              sourceUrl: product.sourceUrl,
            },
            script: effectiveScript,
            audio: synthRes.asset,
            source: synthRes.cacheHit ? 'cached' : 'synthesized',
            cacheHit: synthRes.cacheHit,
            fallbackUsed: synthRes.fallbackUsed,
          });
          return;
        } catch {
          // Graceful fallback to client TTS if all server providers are unavailable
        }
      }

      res.json({
        boothId: booth.boothId,
        productId: product.id,
        slotId: matchedSlot.slotId,
        product: {
          id: product.id,
          name: product.name,
          sku: product.sku,
          price: product.price,
          currency: product.currency,
          inStock: product.inStock,
          description: product.description,
          images: product.images,
          sourceUrl: product.sourceUrl,
        },
        script,
        audio: null,
        source: 'client_fallback',
        cacheHit: false,
        fallbackUsed: true,
        legacyFallbackEnabled: cfg.legacyFallbackEnabled,
      });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/ai/voice/start', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { boothId?: string; userId?: string };
      if (!body.boothId) {
        res.status(400).json({ error: 'Thiếu boothId.' });
        return;
      }
      // V28-AUDIT-014: Always key voice quota by server-derived IP (never trust client body.userId)
      const serverIdentity = req.ip || req.socket.remoteAddress || 'anon';
      const session = aiConsultantService.startVoiceSession({
        boothId: body.boothId,
        userId: serverIdentity,
      });
      res.status(201).json({ session });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/ai/voice/:sessionId/turn', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { transcript?: string };
      if (!body.transcript) {
        res.status(400).json({ error: 'Thiếu transcript giọng nói.' });
        return;
      }
      const result = await aiConsultantService.processVoiceTurn({
        sessionId: getParam(req.params.sessionId),
        transcript: body.transcript,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/ai/voice/:sessionId/end', (req: Request, res: Response) => {
    const result = aiConsultantService.endVoiceSession(getParam(req.params.sessionId));
    res.json(result);
  });

  // ============================================================================
  // PHASE 4 — SERVER-VERIFIED VISITOR JOURNEY TRACKING (HARDENED)
  // ============================================================================
  const StartBoothEngagementBodySchema = z.object({
    versionId: z.string().trim().min(1).max(120).optional(),
    boothId: z.string().trim().min(1, 'Thiếu mã gian hàng').max(120),
  });

  const RecordBoothVisitBodySchema = z.object({
    versionId: z.string().trim().min(1).max(120).optional(),
    boothId: z.string().trim().min(1, 'Thiếu mã gian hàng').max(120),
    interactionType: z.enum(['booth_focus', 'product_inspect', 'npc_consult']),
    engagementToken: z.string().trim().min(10, 'Thiếu mã phiên tương tác gian hàng').max(120).optional(),
    avatarX: z.number().finite().optional(),
    avatarZ: z.number().finite().optional(),
  });

  router.post('/visitor/session', (req: Request, res: Response) => {
    try {
      const existingToken =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : undefined;
      const session = visitorJourneyService.ensureSession(existingToken);
      res.status(session.resumed ? 200 : 201).json(session);
    } catch (err) {
      res.status(getHttpStatus(err, 500)).json({ error: (err as Error).message });
    }
  });

  router.get('/visitor/journey', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const versionId =
        typeof req.query.versionId === 'string' && req.query.versionId.trim()
          ? req.query.versionId.trim()
          : undefined;
      const journey = visitorJourneyService.getJourney(token, versionId);
      res.json(journey);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/visitor/visits/engage', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const parsed = StartBoothEngagementBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Dữ liệu bắt đầu tương tác gian hàng không hợp lệ.',
        });
        return;
      }
      const result = visitorJourneyService.startEngagement({
        visitorToken: token,
        versionId: parsed.data.versionId,
        boothId: parsed.data.boothId,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/visitor/visits', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const parsed = RecordBoothVisitBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Dữ liệu ghi nhận tham quan không hợp lệ.',
        });
        return;
      }
      const result = visitorJourneyService.recordVisit({
        visitorToken: token,
        versionId: parsed.data.versionId,
        boothId: parsed.data.boothId,
        interactionType: parsed.data.interactionType,
        engagementToken: parsed.data.engagementToken,
      });
      res.status(result.recorded ? 201 : 200).json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // PHASE 5 — VISITOR REWARDS REDEMPTION & ADMIN VERIFICATION
  // ============================================================================
  const SubmitRedemptionBodySchema = z.object({
    versionId: z.string().trim().min(1).max(120).optional(),
    recipientName: z.string().trim().min(2, 'Vui lòng nhập tên người nhận').max(120),
    contactPhone: z.string().trim().max(30).optional(),
    contactEmail: z.string().trim().max(150).optional(),
    consentAccepted: z.boolean(),
  });

  const ReviewRedemptionBodySchema = z.object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    rejectionReason: z.string().trim().max(350).optional(),
  });

  const FulfillRedemptionBodySchema = z.object({
    note: z.string().trim().max(350).optional(),
  });

  router.get('/visitor/reward-status', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const versionId =
        typeof req.query.versionId === 'string' && req.query.versionId.trim()
          ? req.query.versionId.trim()
          : undefined;
      const status = rewardRedemptionService.getVisitorRewardStatus(token, versionId);
      res.json(status);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/visitor/redemptions', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const parsed = SubmitRedemptionBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Dữ liệu đăng ký nhận quà không hợp lệ.',
        });
        return;
      }
      const result = rewardRedemptionService.submitRedemption({
        visitorToken: token,
        versionId: parsed.data.versionId,
        recipientName: parsed.data.recipientName,
        contactPhone: parsed.data.contactPhone,
        contactEmail: parsed.data.contactEmail,
        consentAccepted: parsed.data.consentAccepted,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/reward-policy', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const versionId =
        typeof req.query.versionId === 'string' && req.query.versionId.trim()
          ? req.query.versionId.trim()
          : undefined;
      const result = rewardRedemptionService.getAdminPolicy(versionId);
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.put('/admin/reward-policy', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        versionId?: unknown;
        requiredUniqueBooths?: unknown;
        enabled?: unknown;
      };
      const versionId =
        typeof body.versionId === 'string' && body.versionId.trim()
          ? body.versionId.trim()
          : undefined;
      const enabled = typeof body.enabled === 'boolean' ? body.enabled : undefined;
      const result = rewardRedemptionService.updatePolicy({
        versionId,
        requiredUniqueBooths: body.requiredUniqueBooths,
        enabled,
      });
      // Reuse existing Socket.IO layout_changed channel so live Visitors refresh reward policy without polling
      try {
        const activeWorld = exhibitionService.getActiveExhibitionWorld();
        if (activeWorld && activeWorld.versionId === result.versionId) {
          onLayoutPublished?.(activeWorld);
        }
      } catch {
        // ignore non-blocking broadcast error
      }
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/redemptions', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const versionId = typeof req.query.versionId === 'string' ? req.query.versionId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const redemptions = rewardRedemptionService.listRedemptionsForAdmin({ versionId, status });
      res.json({ redemptions });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/redemptions/:id', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const detail = rewardRedemptionService.getRedemptionDetailForAdmin(getParam(req.params.id));
      res.json({ redemption: detail });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/redemptions/:id/review', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const parsed = ReviewRedemptionBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Dữ liệu duyệt yêu cầu không hợp lệ.',
        });
        return;
      }
      const adminUsername = String(res.locals.adminUsername || 'admin');
      const updated = rewardRedemptionService.reviewRedemption(getParam(req.params.id), {
        decision: parsed.data.decision,
        rejectionReason: parsed.data.rejectionReason,
        adminUsername,
      });
      res.json({ redemption: updated });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/redemptions/:id/fulfill', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const parsed = FulfillRedemptionBodySchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Ghi chú trao quà không hợp lệ.' });
        return;
      }
      const adminUsername = String(res.locals.adminUsername || 'admin');
      const updated = rewardRedemptionService.fulfillRedemption(getParam(req.params.id), {
        note: parsed.data.note,
        adminUsername,
      });
      res.json({ redemption: updated });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // G2. PHASE 1 — HYBRID MULTI-PROVIDER TTS & ADMIN AUDIO MANAGEMENT
  // ============================================================================
  const ttsSynthHistory = new Map<string, number[]>();
  const checkTtsSynthRateLimit = (actorKey: string, maxPerMin: number): boolean => {
    const now = Date.now();
    const recent = (ttsSynthHistory.get(actorKey) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= maxPerMin) {
      ttsSynthHistory.set(actorKey, recent);
      return false;
    }
    recent.push(now);
    ttsSynthHistory.set(actorKey, recent);
    if (ttsSynthHistory.size > 500) {
      for (const [k, arr] of ttsSynthHistory.entries()) {
        if (arr.every((ts) => now - ts >= 60_000)) ttsSynthHistory.delete(k);
      }
    }
    return true;
  };

  router.get('/tts/providers', (_req: Request, res: Response) => {
    const cfg = audioCacheService.ttsService.getConfigSnapshot();
    res.json({
      priority: audioCacheService.ttsService.getProviderOrder(),
      providers: audioCacheService.ttsService.listProviderStatuses(),
      voices: audioCacheService.ttsService.listAllVoices(),
      voiceProfiles: NEUTRAL_VOICE_PROFILES,
      legacyFallbackEnabled: cfg.legacyFallbackEnabled,
      storageDriver: audioCacheService.storage.driverName,
    });
  });

  router.get('/tts/test-sentences', (_req: Request, res: Response) => {
    res.json({ sentences: VIETNAMESE_TTS_TEST_SENTENCES });
  });

  router.get('/audio/resolve', async (req: Request, res: Response) => {
    try {
      const entityTypeRaw = String(req.query.entityType || '').trim();
      const entityId = String(req.query.entityId || '').trim();
      const slotKey = typeof req.query.slotKey === 'string' && req.query.slotKey.trim()
        ? req.query.slotKey.trim()
        : undefined;
      if (!['product', 'booth', 'welcome', 'faq'].includes(entityTypeRaw) || !entityId) {
        res.status(400).json({ error: 'Thiếu entityType hoặc entityId hợp lệ.' });
        return;
      }
      const rawVoice = typeof req.query.voice === 'string' ? req.query.voice.trim() : '';
      let requestedVoiceId: ReturnType<typeof parseRegionalVoiceId>['logicalVoiceId'] | undefined;
      if (rawVoice) {
        const parsedVoice = parseRegionalVoiceId(rawVoice);
        if (!parsedVoice.valid) {
          res.status(400).json({ error: `Giọng đọc không hợp lệ: "${rawVoice}". Chỉ hỗ trợ vi-north hoặc vi-south.` });
          return;
        }
        requestedVoiceId = parsedVoice.logicalVoiceId;
      }
      const found = await audioCacheService.resolveAudioFirst({
        entityType: entityTypeRaw as 'product' | 'booth' | 'welcome' | 'faq',
        entityId,
        slotKey,
        logicalVoiceId: requestedVoiceId,
      });
      if (!found) {
        res.json({ found: false, asset: null, source: null });
        return;
      }
      res.json({ found: true, asset: found.asset, source: found.source });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/tts/synthesize', async (req: Request, res: Response) => {
    try {
      const isAdmin = isRequestAuthenticatedAdmin(req);
      const cfg = audioCacheService.ttsService.getConfigSnapshot();
      const actorKey = `${isAdmin ? 'admin' : 'pub'}:${req.ip || req.socket.remoteAddress || 'anon'}`;
      const limitPerMin = isAdmin ? Math.max(cfg.rateLimitPerMin, 60) : Math.min(cfg.rateLimitPerMin, 15);
      if (!checkTtsSynthRateLimit(actorKey, limitPerMin)) {
        res.status(429).json({
          error: 'Vượt quá giới hạn tần suất tạo giọng đọc. Vui lòng thử lại sau ít phút.',
          legacyFallbackEnabled: cfg.legacyFallbackEnabled,
        });
        return;
      }

      const body = (req.body || {}) as {
        text?: unknown;
        entityType?: unknown;
        entityId?: unknown;
        slotKey?: unknown;
        voiceId?: unknown;
        speed?: unknown;
        style?: unknown;
        preferredProvider?: unknown;
      };
      const text = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
      const maxLen = isAdmin ? cfg.maxTextLength : cfg.publicMaxTextLength;
      if (!text) {
        res.status(400).json({ error: 'Nội dung văn bản không được để trống.' });
        return;
      }
      if (text.length > maxLen) {
        res.status(400).json({
          error: `Nội dung vượt quá giới hạn tối đa ${maxLen} ký tự.`,
        });
        return;
      }

      const entityType =
        typeof body.entityType === 'string' && ['product', 'booth', 'welcome', 'faq'].includes(body.entityType)
          ? (body.entityType as 'product' | 'booth' | 'welcome' | 'faq')
          : 'faq';
      const entityId =
        typeof body.entityId === 'string' && body.entityId.trim() ? body.entityId.trim().slice(0, 120) : 'realtime';
      const slotKey =
        typeof body.slotKey === 'string' && body.slotKey.trim() ? body.slotKey.trim().slice(0, 60) : 'realtime';

      // Audio-first check if entityId is specific (never calls TTS when uploaded/pre-generated audio exists!)
      if (entityId !== 'realtime') {
        const preExisting = await audioCacheService.resolveAudioFirst({
          entityType,
          entityId,
          slotKey,
        });
        if (preExisting) {
          res.json({
            asset: preExisting.asset,
            source: preExisting.source,
            cacheHit: true,
            fallbackUsed: false,
          });
          return;
        }
      }

      const preferredProvider =
        isAdmin &&
          typeof body.preferredProvider === 'string' &&
          ['gemini', 'vbee', 'edge', 'fpt'].includes(body.preferredProvider)
          ? (body.preferredProvider as TtsProviderId)
          : undefined;

      const result = await audioCacheService.synthesizeRealtimeCached({
        text,
        entityType,
        entityId,
        slotKey,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId.trim() : undefined,
        speed: typeof body.speed === 'number' && Number.isFinite(body.speed) ? body.speed : undefined,
        style: typeof body.style === 'string' ? body.style.trim() : undefined,
        preferredProvider,
      });

      res.json({
        asset: result.asset,
        source: result.cacheHit ? 'cached' : 'synthesized',
        cacheHit: result.cacheHit,
        fallbackUsed: result.fallbackUsed,
      });
    } catch (err) {
      const cfg = audioCacheService.ttsService.getConfigSnapshot();
      res.status(getHttpStatus(err, 503)).json({
        error: (err as Error).message || 'Không thể tạo giọng đọc tiếng Việt lúc này.',
        legacyFallbackEnabled: cfg.legacyFallbackEnabled,
      });
    }
  });

  // Helper: resolve active business owner (prefers latest Draft owner if present, else active Published owner)
  const resolveActiveOwnerCompany = (): { companyId?: string; companyName?: string } => {
    try {
      const activeWorld = exhibitionService.getActiveExhibitionWorld();
      let draftOwnerId: string | undefined;
      try {
        const draftRow = v28Db
          .getConnection()
          .prepare(
            `SELECT layout_config_json FROM exhibition_versions WHERE exhibition_id = ? AND status = 'draft' ORDER BY version_number DESC LIMIT 1`
          )
          .get(activeWorld.exhibitionId) as { layout_config_json: string } | undefined;
        if (draftRow?.layout_config_json) {
          const parsed = JSON.parse(draftRow.layout_config_json) as { ownerCompanyId?: string };
          if (typeof parsed.ownerCompanyId === 'string' && parsed.ownerCompanyId.trim()) {
            draftOwnerId = parsed.ownerCompanyId.trim();
          }
        }
      } catch {
        // ignore
      }
      const ownerId =
        draftOwnerId ||
        activeWorld.ownerCompanyId ||
        activeWorld.booths.find((b) => b.companyId)?.companyId ||
        undefined;
      if (!ownerId) return {};
      const comp = v28Db.getCompanyById(ownerId);
      return { companyId: ownerId, companyName: comp?.name || '' };
    } catch {
      return {};
    }
  };

  router.post('/admin/audio/providers/check', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { provider?: unknown; runLiveSynthesis?: unknown };
      const provider =
        typeof body.provider === 'string' && ['gemini', 'vbee', 'edge', 'fpt'].includes(body.provider)
          ? (body.provider as TtsProviderId)
          : null;
      if (!provider) {
        res.status(400).json({ error: 'Thiếu provider hợp lệ (gemini, vbee, edge, fpt).' });
        return;
      }
      const result = await audioCacheService.ttsService.checkProviderConnection({
        provider,
        runLiveSynthesis: body.runLiveSynthesis === true,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // Admin Audio Management Endpoints
  router.get('/admin/audio/items', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const rawType = String(req.query.entityType || 'product').trim();
      const entityType =
        rawType === 'product' || rawType === 'booth' || rawType === 'welcome' || rawType === 'all'
          ? rawType
          : 'product';
      const rawStatus = String(req.query.status || 'all').trim();
      const status =
        rawStatus === 'missing' ||
          rawStatus === 'generating' ||
          rawStatus === 'ready' ||
          rawStatus === 'needs_update' ||
          rawStatus === 'failed'
          ? rawStatus
          : 'all';
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 25);
      const rawCompanyId = typeof req.query.companyId === 'string' ? req.query.companyId.trim() : '';
      const activeOwner = resolveActiveOwnerCompany();
      const effectiveCompanyId =
        rawCompanyId === 'all' ? undefined : rawCompanyId || activeOwner.companyId;
      const listRes = audioCacheService.listAdminAudioItems({
        entityType,
        companyId: effectiveCompanyId,
        status,
        q,
        page,
        limit,
      });
      res.json({
        ...listRes,
        scopedCompanyId: effectiveCompanyId || null,
        scopedCompanyName: activeOwner.companyName || null,
      });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/generate', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        entityType?: unknown;
        entityId?: unknown;
        slotKey?: unknown;
        transcript?: unknown;
        voiceId?: unknown;
        preferredProvider?: unknown;
        speed?: unknown;
      };
      const entityType =
        body.entityType === 'product' || body.entityType === 'booth' || body.entityType === 'welcome'
          ? body.entityType
          : null;
      const entityId = typeof body.entityId === 'string' ? body.entityId.trim() : '';
      const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
      if (!entityType || !entityId || !transcript) {
        res.status(400).json({ error: 'Thiếu entityType, entityId hoặc nội dung giới thiệu (transcript).' });
        return;
      }
      const preferredProvider =
        typeof body.preferredProvider === 'string' &&
          ['gemini', 'vbee', 'edge', 'fpt'].includes(body.preferredProvider)
          ? (body.preferredProvider as TtsProviderId)
          : undefined;
      const result = await audioCacheService.generateAdminAudio({
        entityType,
        entityId,
        slotKey: typeof body.slotKey === 'string' ? body.slotKey.trim() : undefined,
        transcript,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId.trim() : undefined,
        preferredProvider,
        speed: typeof body.speed === 'number' && Number.isFinite(body.speed) ? body.speed : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 503)).json({ error: (err as Error).message });
    }
  });

  router.post(
    '/admin/audio/upload',
    requireAdminAuth,
    adminAudioUploadJsonParser,
    async (req: Request, res: Response) => {
      try {
        const body = (req.body || {}) as {
          entityType?: unknown;
          entityId?: unknown;
          slotKey?: unknown;
          transcript?: unknown;
          filename?: unknown;
          mimeType?: unknown;
          fileBase64?: unknown;
        };
        const entityType =
          body.entityType === 'product' || body.entityType === 'booth' || body.entityType === 'welcome'
            ? body.entityType
            : null;
        const entityId = typeof body.entityId === 'string' ? body.entityId.trim() : '';
        const rawBase64 = typeof body.fileBase64 === 'string' ? body.fileBase64 : '';
        if (!entityType || !entityId || !rawBase64) {
          res.status(400).json({ error: 'Thiếu thông tin đối tượng hoặc dữ liệu tệp âm thanh.' });
          return;
        }
        const cleaned = rawBase64.replace(/^data:[^;]+;base64,/, '');
        const fileBuffer = Buffer.from(cleaned, 'base64');
        if (fileBuffer.length > MAX_ADMIN_AUDIO_UPLOAD_BYTES) {
          res.status(413).json({ error: 'Dung lượng tệp vượt quá giới hạn tối đa 10 MB.' });
          return;
        }
        const asset = await audioCacheService.uploadAdminAudio({
          entityType,
          entityId,
          slotKey: typeof body.slotKey === 'string' ? body.slotKey.trim() : undefined,
          transcript: typeof body.transcript === 'string' ? body.transcript : '',
          filename: typeof body.filename === 'string' ? body.filename : 'recorded.mp3',
          mimeType: typeof body.mimeType === 'string' ? body.mimeType : '',
          fileBuffer,
        });
        res.status(201).json({ asset });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post('/admin/audio/:audioId/confirm', requireAdminAuth, (req: Request, res: Response) => {
    const updated = audioCacheService.confirmUploadedAudio(getParam(req.params.audioId));
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy bản ghi âm thanh.' });
      return;
    }
    res.json({ asset: updated });
  });

  router.delete('/admin/audio/:audioId', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const result = await audioCacheService.deleteAdminAudio(getParam(req.params.audioId));
      if (!result.deleted) {
        res.status(404).json({ error: 'Không tìm thấy bản ghi âm thanh.' });
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // Phase 1.1: Per-entity Audio Mode (AUTO | AI_GENERATED | RECORDED) & Voice Approval endpoints
  router.put('/admin/audio/mode', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        entityType?: unknown;
        entityId?: unknown;
        audioMode?: unknown;
        preferredProvider?: unknown;
        modelId?: unknown;
        voiceId?: unknown;
        speed?: unknown;
        style?: unknown;
        customTranscript?: unknown;
      };
      const entityType =
        body.entityType === 'product' || body.entityType === 'booth' || body.entityType === 'welcome'
          ? body.entityType
          : null;
      const entityId = typeof body.entityId === 'string' ? body.entityId.trim() : '';
      const rawMode = typeof body.audioMode === 'string' ? body.audioMode.trim().toUpperCase() : '';
      if (!entityType || !entityId || !['AUTO', 'AI_GENERATED', 'RECORDED'].includes(rawMode)) {
        res.status(400).json({ error: 'Thiếu entityType, entityId hoặc audioMode hợp lệ (AUTO, AI_GENERATED, RECORDED).' });
        return;
      }
      const config = audioCacheService.setEntityAudioMode({
        entityType,
        entityId,
        audioMode: rawMode as AudioMode,
        preferredProvider: typeof body.preferredProvider === 'string' ? body.preferredProvider : undefined,
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId : undefined,
        speed: typeof body.speed === 'number' ? body.speed : undefined,
        style: typeof body.style === 'string' ? body.style : undefined,
        customTranscript: typeof body.customTranscript === 'string' ? body.customTranscript : undefined,
      });
      res.json({ config });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/mode/bulk', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        entityType?: unknown;
        entityIds?: unknown;
        audioMode?: unknown;
        preferredProvider?: unknown;
        modelId?: unknown;
        voiceId?: unknown;
        speed?: unknown;
        style?: unknown;
      };
      const entityType =
        body.entityType === 'product' || body.entityType === 'booth' || body.entityType === 'welcome'
          ? body.entityType
          : 'product';
      const entityIds = Array.isArray(body.entityIds)
        ? body.entityIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];
      const rawMode = typeof body.audioMode === 'string' ? body.audioMode.trim().toUpperCase() : '';
      if (entityIds.length === 0 || !['AUTO', 'AI_GENERATED', 'RECORDED'].includes(rawMode)) {
        res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 mục và chế độ âm thanh hợp lệ.' });
        return;
      }
      const result = audioCacheService.bulkSetEntityAudioMode({
        entityType,
        entityIds,
        audioMode: rawMode as AudioMode,
        preferredProvider: typeof body.preferredProvider === 'string' ? body.preferredProvider : undefined,
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId : undefined,
        speed: typeof body.speed === 'number' ? body.speed : undefined,
        style: typeof body.style === 'string' ? body.style : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/audio/voice/approvals', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({ approvals: voiceApprovalService.listApprovals(30) });
  });

  router.post('/admin/audio/voice/preview', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        provider?: unknown;
        modelId?: unknown;
        voiceId?: unknown;
        voiceProfile?: unknown;
        speed?: unknown;
        style?: unknown;
        productId?: unknown;
        transcript?: unknown;
      };
      const provider =
        typeof body.provider === 'string' && ['gemini', 'vbee', 'edge', 'fpt'].includes(body.provider)
          ? (body.provider as TtsProviderId)
          : undefined;
      const voiceProfile = isNeutralVoiceProfileId(body.voiceProfile)
        ? (body.voiceProfile as NeutralVoiceProfileId)
        : undefined;
      const result = await voiceApprovalService.createVoicePreview({
        provider,
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId : undefined,
        voiceProfile,
        speed: typeof body.speed === 'number' && Number.isFinite(body.speed) ? body.speed : undefined,
        style: typeof body.style === 'string' ? body.style : undefined,
        productId: typeof body.productId === 'string' ? body.productId : undefined,
        transcript: typeof body.transcript === 'string' ? body.transcript : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 503)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/voice/approve', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { configSignature?: unknown };
      const configSignature = typeof body.configSignature === 'string' ? body.configSignature.trim() : '';
      const approval = voiceApprovalService.approveVoiceConfig({
        configSignature,
        adminUsername: String(res.locals.adminUsername || 'admin'),
      });
      res.json({ approval });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/batch/estimate', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        entityType?: 'product' | 'booth' | 'welcome' | 'all';
        companyId?: string;
        entityIds?: string[];
        includeNeedsUpdate?: boolean;
        onlyMissing?: boolean;
        limit?: number;
        providerOverride?: TtsProviderId;
        modelId?: string;
        voiceId?: string;
        speed?: number;
        style?: string;
        logicalVoiceId?: 'vi-north' | 'vi-south';
      };
      const activeOwner = resolveActiveOwnerCompany();
      let occupiedBoothIds: string[] | undefined;
      try {
        const world = exhibitionService.getActiveExhibitionWorld();
        occupiedBoothIds = world.booths
          .filter((b) => b.slots.some((s) => Boolean(s.product)))
          .map((b) => b.boothId);
      } catch {
        // ignore if no published world yet
      }
      const estimate = audioBatchManager.estimateBatch({
        ...body,
        companyId: body.companyId || activeOwner.companyId,
        occupiedBoothIds,
      });
      res.json({ estimate });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/batch/start', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        confirmed?: boolean;
        entityType?: 'product' | 'booth' | 'welcome' | 'all';
        companyId?: string;
        entityIds?: string[];
        includeNeedsUpdate?: boolean;
        onlyMissing?: boolean;
        configSignature?: string;
        approvalId?: string;
        providerOverride?: TtsProviderId;
        modelId?: string;
        voiceId?: string;
        speed?: number;
        style?: string;
        logicalVoiceId?: 'vi-north' | 'vi-south' | 'dual';
        concurrency?: number;
        requestPacingMs?: number;
        limit?: number;
      };
      const activeOwner = resolveActiveOwnerCompany();
      if (body.logicalVoiceId === 'dual') {
        if (!body.confirmed) {
          res.status(400).json({ error: 'Vui lòng xác nhận chạy tạo audio hàng loạt trước khi bắt đầu (confirmed=true).' });
          return;
        }
        const queued = audioBatchManager.enqueueProductDualVoiceBatch({
          companyId: body.companyId || activeOwner.companyId || '',
          entityIds: body.entityIds,
          autoStart: true,
          requestPacingMs: body.requestPacingMs,
          limit: body.limit,
          createdBy: String(res.locals.adminUsername || 'admin'),
        });
        res.status(202).json({ job: queued.job, estimate: queued.estimate });
        return;
      }
      let occupiedBoothIds: string[] | undefined;
      try {
        const world = exhibitionService.getActiveExhibitionWorld();
        occupiedBoothIds = world.booths
          .filter((b) => b.slots.some((s) => Boolean(s.product)))
          .map((b) => b.boothId);
      } catch {
        // ignore if no published world yet
      }
      const job = audioBatchManager.startBatch({
        confirmed: Boolean(body.confirmed),
        entityType: body.entityType,
        companyId: body.companyId || activeOwner.companyId,
        entityIds: body.entityIds,
        occupiedBoothIds,
        includeNeedsUpdate: body.includeNeedsUpdate,
        onlyMissing: body.onlyMissing,
        configSignature: typeof body.configSignature === 'string' ? body.configSignature : undefined,
        approvalId: typeof body.approvalId === 'string' ? body.approvalId : undefined,
        providerOverride: body.providerOverride,
        modelId: body.modelId,
        voiceId: body.voiceId,
        speed: body.speed,
        style: body.style,
        logicalVoiceId: body.logicalVoiceId,
        concurrency: body.concurrency,
        requestPacingMs: body.requestPacingMs,
        limit: body.limit,
        createdBy: String(res.locals.adminUsername || 'admin'),
      });
      res.status(202).json({ job });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/audio/batch', requireAdminAuth, (req: Request, res: Response) => {
    const limit = Number(req.query.limit || 20);
    res.json({ jobs: audioBatchManager.listJobs(limit) });
  });

  router.get('/admin/audio/batch/:jobId', requireAdminAuth, (req: Request, res: Response) => {
    const job = audioBatchManager.getJob(getParam(req.params.jobId));
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy tác vụ tạo audio hàng loạt.' });
      return;
    }
    res.json({ job });
  });

  router.post('/admin/audio/batch/:jobId/resume', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const jobId = getParam(req.params.jobId);
      const activeOwner = resolveActiveOwnerCompany();
      let occupiedBoothIds: string[] | undefined;
      try {
        const world = exhibitionService.getActiveExhibitionWorld();
        occupiedBoothIds = world.booths
          .filter((b) => b.slots.some((s) => Boolean(s.product)))
          .map((b) => b.boothId);
      } catch {
        // ignore
      }
      const body = (req.body || {}) as { limit?: number };
      const job = audioBatchManager.resumeJob(jobId, {
        companyId: activeOwner.companyId,
        occupiedBoothIds,
        limit: typeof body.limit === 'number' && Number.isFinite(body.limit) ? body.limit : undefined,
      });
      res.status(202).json({ job });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/imports/website/audio-estimate', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        companyId?: string;
        products?: Array<{
          name?: string;
          sku?: string;
          sourceUrl?: string;
          price?: number | null;
          priceStatus?: string;
          description?: string;
        }>;
      };
      const companyId: string =
        (typeof body.companyId === 'string' && body.companyId.trim()) ||
        resolveActiveOwnerCompany()?.companyId ||
        '';
      const items = Array.isArray(body.products) ? body.products : [];

      let newProducts = 0;
      let existingProducts = 0;
      const existingIds: string[] = [];
      let newChars = 0;
      for (const raw of items) {
        const cleanSku = sanitizePlainText(raw?.sku || '', 80);
        const cleanUrl = typeof raw?.sourceUrl === 'string' ? raw.sourceUrl.trim() : '';
        const bySku = cleanSku ? v28Db.findProductByCompanyAndSku(companyId, cleanSku) : null;
        const byUrl =
          !bySku && cleanUrl ? categoryService.findDuplicateProductBySourceUrl(companyId, cleanUrl) : null;
        const existing = bySku || byUrl;
        if (existing) {
          existingProducts++;
          existingIds.push(existing.id);
        } else {
          newProducts++;
          const desc = String(raw?.description || '').trim();
          const name = String(raw?.name || '').trim();
          newChars += name.length + desc.slice(0, 320).length + 45;
        }
      }

      const existingEst =
        existingIds.length > 0
          ? audioBatchManager.estimateDualVoiceProducts({ companyId, entityIds: existingIds })
          : {
            northReady: 0,
            southReady: 0,
            northMissing: 0,
            southMissing: 0,
            totalTargets: 0,
            totalCharacters: 0,
          };

      const totalAudioIdentities = items.length * 2;
      const newAudioNeeded = newProducts * 2;
      const totalAudioNeeded = newAudioNeeded + existingEst.totalTargets;
      const totalCharacters = newChars * 2 + existingEst.totalCharacters;
      const estimatedDurationSec = Math.round((totalCharacters / 15) * 10) / 10;
      const estimatedTimeSec = Math.round(totalAudioNeeded * 20.7);
      const estimatedCostUsd = Math.round(totalAudioNeeded * 0.00308 * 10000) / 10000;
      const ttsSnap = audioCacheService.ttsService.getConfigSnapshot();
      const geminiConfigured = Boolean(ttsSnap.geminiApiKey && ttsSnap.geminiEnabled);

      res.json({
        totalProducts: items.length,
        newProducts,
        existingProducts,
        narrationPrepared: items.length,
        totalAudioIdentities,
        northReady: existingEst.northReady,
        southReady: existingEst.southReady,
        totalAudioNeeded,
        estimatedRequests: totalAudioNeeded,
        estimatedDurationSec,
        estimatedTimeSec,
        estimatedCostUsd,
        quotaStatus: {
          geminiConfigured,
          tierVerified: false,
          note: geminiConfigured
            ? 'API key đã cấu hình; quota/ngân sách thực tế cần Admin xác nhận trước khi chạy tạo audio.'
            : 'Chưa cấu hình GEMINI_API_KEY; sản phẩm vẫn được lưu và hàng đợi audio sẽ tạm dừng chờ cấu hình.',
        },
      });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/batch/:jobId/pause', requireAdminAuth, (req: Request, res: Response) => {
    const job = audioBatchManager.pauseJob(getParam(req.params.jobId));
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy tác vụ tạo audio hàng loạt.' });
      return;
    }
    res.json({ job });
  });

  router.post('/admin/audio/batch/:jobId/cancel', requireAdminAuth, (req: Request, res: Response) => {
    const job = audioBatchManager.cancelJob(getParam(req.params.jobId));
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy tác vụ tạo audio hàng loạt.' });
      return;
    }
    res.json({ job });
  });

  // Supertonic 3 Vietnamese Female NPC Voice Adapter (automatic fallback to Hybrid Piper when unavailable)
  router.get('/tts/supertonic/status', (_req: Request, res: Response) => {
    res.json(supertonicTtsService.getStatus());
  });

  router.post('/tts/supertonic', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      text?: unknown;
      voicePreset?: unknown;
      speed?: unknown;
      totalStep?: unknown;
    };
    if (typeof body.text !== 'string' || !body.text.trim()) {
      res.status(400).json({ error: 'Thiếu nội dung câu thoại (text).', fallback: 'hybrid-piper' });
      return;
    }
    try {
      const result = await supertonicTtsService.synthesizeVietnameseChunk({
        text: body.text,
        voicePreset: typeof body.voicePreset === 'string' ? body.voicePreset : undefined,
        speed: typeof body.speed === 'number' ? body.speed : undefined,
        totalStep: typeof body.totalStep === 'number' ? body.totalStep : undefined,
      });
      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-TTS-Provider', result.provider);
      res.setHeader('X-TTS-Voice', result.voicePreset);
      res.setHeader('X-TTS-Speed', result.speed.toFixed(2));
      res.setHeader('X-TTS-Lang', result.lang);
      res.setHeader('X-TTS-Cache', result.cacheStatus);
      res.setHeader('X-TTS-Synth-Ms', String(result.synthMs));
      res.send(result.audioBuffer);
    } catch (err) {
      const status = getHttpStatus(err, 503);
      res.status(status).json({
        error: (err as Error).message || 'Supertonic 3 tạm thời không khả dụng.',
        fallback: 'hybrid-piper',
      });
    }
  });

  // ============================================================================
  // MULTI-SHOP PHASE 1: ADMIN EXHIBITOR ACCOUNTS & EXHIBITOR PORTAL
  // ============================================================================
  router.get('/admin/exhibitors', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({
      accounts: v28Db.listCompanyAccounts(),
      booths: v28Db.listBooths(),
    });
  });

  router.post('/admin/exhibitors', requireAdminAuth, (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      companyId?: string;
      companyName?: string;
      category?: string;
      boothId?: string | null;
      username?: string;
      password?: string;
      maxProducts?: number;
    };
    const maxProducts =
      typeof body.maxProducts === 'number' && Number.isFinite(body.maxProducts) && body.maxProducts > 0
        ? Math.floor(body.maxProducts)
        : DEFAULT_EXHIBITOR_MAX_PRODUCTS;

    try {
      let companyId = typeof body.companyId === 'string' && body.companyId.trim() ? body.companyId.trim() : '';
      if (!companyId) {
        const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
        if (!companyName) {
          res.status(400).json({ error: 'Vui lòng nhập tên doanh nghiệp hoặc chọn companyId.' });
          return;
        }
        const createdCompany = v28Db.createCompany({
          name: companyName,
          category: typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'General',
        });
        companyId = createdCompany.id;
      }
      v28Db.setCompanyMaxProducts(companyId, maxProducts);

      const account = v28Db.createCompanyAccount({
        username: String(body.username || ''),
        password: String(body.password || ''),
        companyId,
        boothId: typeof body.boothId === 'string' && body.boothId.trim() ? body.boothId.trim() : null,
      });
      res.status(201).json({ account });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.patch('/admin/exhibitors/:id', requireAdminAuth, (req: Request, res: Response) => {
    const id = getParam(req.params.id);
    const body = (req.body || {}) as {
      status?: 'active' | 'disabled';
      password?: string;
      boothId?: string | null;
      maxProducts?: number;
    };
    try {
      const existing = v28Db.listCompanyAccounts().find((a) => a.id === id);
      if (!existing) {
        res.status(404).json({ error: 'Không tìm thấy tài khoản doanh nghiệp.' });
        return;
      }
      if (typeof body.maxProducts === 'number' && Number.isFinite(body.maxProducts) && body.maxProducts > 0) {
        v28Db.setCompanyMaxProducts(existing.companyId, Math.floor(body.maxProducts));
      }
      const updated = v28Db.updateCompanyAccount(id, {
        status: body.status === 'disabled' ? 'disabled' : body.status === 'active' ? 'active' : undefined,
        password: typeof body.password === 'string' ? body.password : undefined,
        boothId: body.boothId !== undefined ? body.boothId : undefined,
      });
      res.json({ account: updated });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/submissions', requireAdminAuth, (req: Request, res: Response) => {
    const status =
      req.query.status === 'pending' || req.query.status === 'approved' || req.query.status === 'rejected'
        ? req.query.status
        : undefined;
    res.json({ submissions: v28Db.listBoothSubmissions({ status }) });
  });

  router.post('/admin/submissions/:id/review', requireAdminAuth, (req: Request, res: Response) => {
    const id = getParam(req.params.id);
    const body = (req.body || {}) as { decision?: string; reviewerNote?: string };
    if (body.decision !== 'approved' && body.decision !== 'rejected') {
      res.status(400).json({ error: 'decision phải là approved hoặc rejected.' });
      return;
    }
    try {
      const deferOnApprove = body.decision === 'approved' && isAutoAssetWorkerEnabled();
      const submission = v28Db.reviewBoothSubmission(id, body.decision, String(body.reviewerNote || ''), {
        deferSlotPlacement: deferOnApprove,
      });
      let placementStatus: 'placed' | 'waiting_assets' | 'none' = 'none';
      if (body.decision === 'approved') {
        const slotProductIds = Array.isArray(submission.payload?.slotProductIds)
          ? submission.payload.slotProductIds.filter((pid): pid is string => typeof pid === 'string' && pid.trim().length > 0)
          : [];
        let queuedAny = false;
        for (const pid of slotProductIds) {
          const prod = v28Db.getProductById(pid);
          if (prod) {
            assetLifecycleService.enqueueIntentsForProductChange({ product: prod });
            queuedAny = true;
          }
        }
        if (deferOnApprove && slotProductIds.length > 0 && v28Db.hasPendingAssetJobsForProducts(slotProductIds)) {
          v28Db.enqueuePendingBoothPlacement({
            boothId: submission.boothId,
            companyId: submission.companyId,
            productIds: slotProductIds,
            replaceExisting: true,
          });
          placementStatus = 'waiting_assets';
        } else {
          if (deferOnApprove && Array.isArray(submission.payload?.slotProductIds)) {
            v28Db.appendProductsToBooth(submission.boothId, slotProductIds, { replaceExisting: true });
          }
          placementStatus = 'placed';
        }
        if (queuedAny) {
          assetCoordinator.notifyNewWork();
        }
      }
      invalidatePublishedWorldCache();
      res.json({ submission, placementStatus });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/exhibitor/booth', requireAuthenticatedUser, (req: Request, res: Response) => {
    const requestedCompanyId =
      typeof req.query.companyId === 'string' && req.query.companyId.trim()
        ? req.query.companyId.trim()
        : (res.locals.companyId as string | null);
    if (!requestedCompanyId) {
      res.status(400).json({ error: 'Thiếu companyId cho phiên làm việc.' });
      return;
    }
    if (!assertExhibitorCompanyScope(res, requestedCompanyId)) return;

    const company = v28Db.getCompanyById(requestedCompanyId);
    if (!company) {
      res.status(404).json({ error: 'Không tìm thấy doanh nghiệp.' });
      return;
    }
    const accountRow = v28Db.rawDb
      .prepare('SELECT booth_id FROM company_accounts WHERE company_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(requestedCompanyId) as { booth_id: string | null } | undefined;
    const assignedBoothId = accountRow?.booth_id || (res.locals.boothId as string | null) || null;
    const booths = v28Db.listBooths({ companyId: requestedCompanyId });
    const booth = (assignedBoothId ? booths.find((b) => b.id === assignedBoothId) : booths[0]) || booths[0] || null;
    const slots = booth
      ? v28Db.rawDb
        .prepare('SELECT slot_id AS slotId, product_id AS productId FROM booth_slot_assignments WHERE booth_id = ? ORDER BY slot_id')
        .all(booth.id)
      : [];
    const maxProducts = v28Db.getCompanyMaxProducts(requestedCompanyId);
    const activeCount = v28Db.countActiveProductsByCompany(requestedCompanyId);
    const submissions = v28Db.listBoothSubmissions({ companyId: requestedCompanyId });

    res.json({
      company,
      booth,
      slots,
      quota: {
        max: maxProducts,
        activeCount,
        remaining: Math.max(0, maxProducts - activeCount),
      },
      submissions,
    });
  });

  router.post('/exhibitor/booth/submit', requireAuthenticatedUser, (req: Request, res: Response) => {
    const companyId = (res.locals.companyId as string | null) || String((req.body as { companyId?: string })?.companyId || '');
    const boothId = (res.locals.boothId as string | null) || String((req.body as { boothId?: string })?.boothId || '');
    if (!companyId || !boothId) {
      res.status(400).json({ error: 'Tài khoản chưa được gắn doanh nghiệp và gian hàng.' });
      return;
    }
    if (!assertExhibitorCompanyScope(res, companyId)) return;

    const body = (req.body || {}) as {
      boothName?: string;
      tagline?: string;
      description?: string;
      color?: string;
      logoUrl?: string;
      contactEmail?: string;
      contactUrl?: string;
      slotProductIds?: Array<string | null>;
    };
    try {
      const submission = v28Db.createBoothSubmission({
        companyId,
        boothId,
        submittedBy: String(res.locals.adminUsername || 'exhibitor'),
        payload: {
          boothName: typeof body.boothName === 'string' ? body.boothName : undefined,
          tagline: typeof body.tagline === 'string' ? body.tagline : undefined,
          description: typeof body.description === 'string' ? body.description : undefined,
          color: typeof body.color === 'string' ? body.color : undefined,
          logoUrl: typeof body.logoUrl === 'string' ? body.logoUrl : undefined,
          contactEmail: typeof body.contactEmail === 'string' ? body.contactEmail : undefined,
          contactUrl: typeof body.contactUrl === 'string' ? body.contactUrl : undefined,
          slotProductIds: Array.isArray(body.slotProductIds) ? body.slotProductIds : undefined,
        },
      });
      res.status(201).json({ submission });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // PHASE 2: LIVE BACKDROP STUDIO & PER-BOOTH LIVE CONFIG
  // ============================================================================
  router.get('/booths/:boothId/live-config', (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const liveConfig = v28Db.getBoothLiveConfig(boothId);
    if (!liveConfig) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    res.json({ liveConfig });
  });

  // Upload background-removed / custom product image (PNG/WebP/JPEG) into persistent product-images store
  router.post(
    '/product-images/upload',
    express.json({ limit: '6mb' }),
    requireAuthenticatedUser,
    async (req: Request, res: Response) => {
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      const sourceLabel = typeof req.body?.sourceLabel === 'string' ? req.body.sourceLabel.slice(0, 120) : 'cutout-upload';
      if (!dataUrl) {
        res.status(400).json({ error: 'Thiếu dữ liệu ảnh (dataUrl).' });
        return;
      }
      const saved = await productImageService.saveDataUrlImage(dataUrl, sourceLabel);
      if (!saved.ok || !saved.storedUrl) {
        res.status(400).json({ error: saved.errorMessage || 'Không thể lưu ảnh sản phẩm.' });
        return;
      }
      res.json({
        imageUrl: saved.storedUrl,
        filename: saved.filename,
        bytes: saved.bytes,
        deduplicated: saved.deduplicated,
      });
    }
  );

  // Upload custom background image directly from Exhibitor/Admin
  router.post(
    '/booths/:boothId/backdrop/upload',
    express.json({ limit: '10mb' }),
    requireAuthenticatedUser,
    async (req: Request, res: Response) => {
      const boothId = getParam(req.params.boothId);
      const booth = v28Db.getBoothById(boothId);
      if (!booth) {
        res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
        return;
      }
      if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
        res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
        return;
      }
      if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
        res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
        return;
      }
      if (booth.companyId && !assertExhibitorCompanyScope(res, booth.companyId)) return;
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
      const m = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
      if (!m) {
        res.status(400).json({ error: 'Ảnh không hợp lệ (hỗ trợ PNG/JPG/WebP base64).' });
        return;
      }
      const buf = Buffer.from(m[2], 'base64');
      if (buf.byteLength === 0 || buf.byteLength > 6 * 1024 * 1024) {
        res.status(400).json({ error: 'Dung lượng ảnh phải nhỏ hơn 6MB.' });
        return;
      }
      const mime = m[1].toLowerCase();
      const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
      const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
      const key = `backdrop_upload_${boothId.replace(/[^a-zA-Z0-9_-]/g, '')}_${hash}.${ext}`;
      await productImageService.getStore().put({
        filename: key,
        mimeType: mime,
        bytes: buf.byteLength,
        data: buf,
        sha256: hash,
        sourceUrl: `backdrop-upload://${boothId}`,
      });
      const imageUrl = `/api/v28/product-images/${key}`;
      const liveConfig = v28Db.upsertBoothLiveConfig(boothId, { backdropImageUrl: imageUrl });
      invalidatePublishedWorldCache();
      res.json({ imageUrl, liveConfig });
    }
  );

  router.put('/booths/:boothId/live-config', requireAuthenticatedUser, async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const booth = v28Db.getBoothById(boothId);
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
      res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
      return;
    }
    if (booth.companyId && !assertExhibitorCompanyScope(res, booth.companyId)) return;

    const body = (req.body || {}) as {
      livePlatform?: 'off' | 'facebook' | 'tiktok' | 'hls' | 'ai_247';
      liveUrl?: string;
      liveStatus?: 'off' | 'scheduled' | 'live';
      liveTitle?: string;
      backdropConfig?: Record<string, unknown>;
    };
    try {
      const nextBackdropCfg = body.backdropConfig ? { ...body.backdropConfig } : undefined;
      if (nextBackdropCfg && typeof nextBackdropCfg.facebookUrl === 'string' && isFacebookShortShareUrl(nextBackdropCfg.facebookUrl)) {
        nextBackdropCfg.facebookUrl = await resolveFacebookVideoUrl(nextBackdropCfg.facebookUrl);
      }
      const liveConfig = v28Db.upsertBoothLiveConfig(boothId, {
        livePlatform: body.livePlatform,
        liveUrl: body.liveUrl,
        liveStatus: body.liveStatus,
        liveTitle: body.liveTitle,
        backdropConfig: nextBackdropCfg as never,
      });
      invalidatePublishedWorldCache();
      res.json({ liveConfig });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/booths/:boothId/backdrop/render', requireAuthenticatedUser, async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const booth = v28Db.getBoothById(boothId);
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
      res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
      return;
    }
    if (booth.companyId && !assertExhibitorCompanyScope(res, booth.companyId)) return;
    try {
      const body = (req.body || {}) as { backdropConfig?: Record<string, unknown> };
      const updatedCfg = body.backdropConfig
        ? v28Db.upsertBoothLiveConfig(boothId, { backdropConfig: body.backdropConfig as never })
        : v28Db.getBoothLiveConfig(boothId)!;
      const rendered = await renderAndPersistBoothBackdrop(
        boothId,
        updatedCfg.backdropConfig,
        productImageService.getStore()
      );
      const liveConfig = v28Db.upsertBoothLiveConfig(boothId, { backdropImageUrl: rendered.imageUrl });
      invalidatePublishedWorldCache();
      res.json({ liveConfig, rendered });
    } catch (err) {
      res.status(getHttpStatus(err, 500)).json({ error: (err as Error).message });
    }
  });

  router.get('/booths/:boothId/backdrop/download', async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const cfg = v28Db.getBoothLiveConfig(boothId);
    if (!cfg) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    const ratio = req.query.ratio === '9:16' ? '9:16' : '16:9';
    const format = req.query.format === 'png' ? 'png' : 'webp';
    try {
      const out = await renderBackdropBuffer(cfg.backdropConfig, { ratio, format });
      res.setHeader('Content-Type', out.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="backdrop_${boothId}_${ratio.replace(':', 'x')}.${out.ext}"`);
      res.send(out.buffer);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // PHASE 3: BOOTH LIVESTREAM ROOM & LIVE COMMENTS
  // ============================================================================
  router.get('/booths/:boothId/live-room', (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const booth = v28Db.getBoothById(boothId);
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    const company = booth.companyId ? v28Db.getCompanyById(booth.companyId) : null;
    const liveConfig = v28Db.getBoothLiveConfig(boothId);
    const products = booth.companyId
      ? v28Db.listProducts({ companyId: booth.companyId, status: 'active', limit: 50 }).items
      : [];
    const comments = v28Db.listBoothLiveComments(boothId, 50);
    res.json({
      booth,
      company: company
        ? {
          id: company.id,
          name: company.name,
          logoUrl: company.logoUrl,
          contactUrl: company.contactUrl,
          contactEmail: company.contactEmail,
          contactPhone: company.contactPhone,
        }
        : null,
      liveConfig,
      products,
      comments,
    });
  });

  // Live Room multi-viewer heartbeat & real-time comment sync (in-memory 20s TTL per viewerId)
  const liveRoomViewers = new Map<string, Map<string, number>>();
  router.get('/booths/:boothId/live-room/pulse', (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const booth = v28Db.getBoothById(boothId);
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    const viewerId =
      (typeof req.query.viewerId === 'string' && req.query.viewerId.trim().slice(0, 64)) ||
      req.ip ||
      'anon';
    const now = Date.now();
    let roomMap = liveRoomViewers.get(boothId);
    if (!roomMap) {
      roomMap = new Map<string, number>();
      liveRoomViewers.set(boothId, roomMap);
    }
    roomMap.set(viewerId, now);
    for (const [vid, ts] of roomMap.entries()) {
      if (now - ts > 20_000) roomMap.delete(vid);
    }
    const comments = v28Db.listBoothLiveComments(boothId, 50);
    res.json({
      boothId,
      viewerCount: Math.max(1, roomMap.size),
      comments,
    });
  });

  // Resolve Facebook Live preview cover image & proxy it CORS-safely for 3D Standee TextureLoader
  router.get('/booths/:boothId/facebook-live/preview', async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const booth = v28Db.getBoothById(boothId);
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    const liveConfig = v28Db.getBoothLiveConfig(boothId);
    const cfgObj = (liveConfig?.backdropConfig || {}) as Record<string, unknown>;
    const rawFbUrl =
      (typeof req.query.url === 'string' && req.query.url.trim()) ||
      (typeof cfgObj.facebookUrl === 'string' && cfgObj.facebookUrl.trim()) ||
      (liveConfig?.livePlatform === 'facebook' ? liveConfig.liveUrl : '') ||
      '';
    if (!rawFbUrl) {
      res.json({ hasUrl: false, liveUrl: '', coverUrl: null, proxyCoverUrl: null });
      return;
    }
    const canonical = await resolveFacebookVideoUrl(rawFbUrl);
    const coverUrl = await fetchFacebookLiveCoverUrl(canonical);
    const proxyCoverUrl = coverUrl
      ? `/api/v28/booths/${encodeURIComponent(boothId)}/facebook-live/cover?url=${encodeURIComponent(coverUrl)}`
      : null;
    res.json({
      hasUrl: true,
      liveUrl: canonical,
      coverUrl,
      proxyCoverUrl,
    });
  });

  router.get('/booths/:boothId/facebook-live/cover', async (req: Request, res: Response) => {
    const targetUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!targetUrl || !isAllowedFacebookCdnUrl(targetUrl)) {
      res.status(400).json({ error: 'URL ảnh Facebook không hợp lệ.' });
      return;
    }
    try {
      const upstream = await fetch(targetUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=120');
      const ab = await upstream.arrayBuffer();
      res.send(Buffer.from(ab));
    } catch {
      res.status(502).end();
    }
  });

  // Resolve public TikTok Live HLS stream from booth's @username/live URL
  router.get('/booths/:boothId/tiktok-live/resolve', async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const booth = v28Db.getBoothById(boothId);
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    const liveConfig = v28Db.getBoothLiveConfig(boothId);
    const cfgObj = (liveConfig?.backdropConfig || {}) as Record<string, unknown>;
    const targetUrl =
      (typeof req.query.url === 'string' && req.query.url.trim()) ||
      (typeof cfgObj.tiktokUrl === 'string' && cfgObj.tiktokUrl.trim()) ||
      (liveConfig?.livePlatform === 'tiktok' ? liveConfig.liveUrl : '') ||
      '';
    if (!targetUrl) {
      res.json({
        isLive: false,
        status: 0,
        uniqueId: null,
        roomId: null,
        title: '',
        coverUrl: null,
        viewerCount: 0,
        hlsUrl: null,
        proxyHlsUrl: null,
        reason: 'Chưa cấu hình Link Live TikTok.',
      });
      return;
    }

    const resolved = await resolveTikTokLiveStream(targetUrl);
    const proxyHlsUrl =
      resolved.isLive && resolved.hlsUrl
        ? `/api/v28/booths/${encodeURIComponent(boothId)}/tiktok-live/proxy?url=${encodeURIComponent(resolved.hlsUrl)}`
        : null;

    res.json({
      ...resolved,
      proxyHlsUrl,
    });
  });

  // Proxy TikTok HLS playlist (.m3u8) & media segments (.ts/.m4s) with CORS & TikTok Referer
  router.get('/booths/:boothId/tiktok-live/proxy', async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const targetUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!targetUrl || !isAllowedTikTokCdnUrl(targetUrl)) {
      res.status(400).json({ error: 'URL stream TikTok không hợp lệ hoặc không được phép.' });
      return;
    }

    try {
      const resource = await fetchTikTokProxyResource(targetUrl);
      if (resource.status < 200 || resource.status >= 300) {
        res.status(resource.status || 502).json({ error: `TikTok CDN HTTP ${resource.status}` });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      if (resource.isPlaylist) {
        const text = resource.body.toString('utf8');
        const prefix = `/api/v28/booths/${encodeURIComponent(boothId)}/tiktok-live/proxy`;
        const rewritten = rewriteHlsPlaylistUrls(text, targetUrl, prefix);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.send(rewritten);
        return;
      }

      if (resource.contentType) {
        res.setHeader('Content-Type', resource.contentType);
      } else {
        res.setHeader('Content-Type', 'video/mp2t');
      }
      res.send(resource.body);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Lỗi proxy TikTok stream.',
      });
    }
  });

  router.get('/booths/:boothId/live-comments', (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const booth = v28Db.getBoothById(boothId);
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    const comments = v28Db.listBoothLiveComments(boothId, 50);
    res.json({ comments });
  });

  router.post('/booths/:boothId/live-comments', (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const body = (req.body || {}) as { authorName?: string; message?: string; language?: string };
    const cleanText = (s: string) => s.replace(/<[^>]*>/g, '').trim();
    const authorName = cleanText(String(body.authorName || ''));
    const message = cleanText(String(body.message || ''));
    if (!authorName || !message) {
      res.status(400).json({ error: 'Vui lòng nhập tên và nội dung bình luận.' });
      return;
    }
    try {
      const comment = v28Db.addBoothLiveComment(boothId, {
        authorName,
        message,
        language: body.language ? cleanText(String(body.language)) : 'vi-south',
      });
      res.status(201).json({ comment });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // PHASE 4: AI LIVE 24/24 MULTILINGUAL MC
  // ============================================================================
  // Free cached batch translator (VI -> EN / ZH) for dynamic product/booth/zone text (Nhóm B)
  const uiTranslateCache = new Map<string, string>();
  router.post('/translate', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { target?: string; texts?: unknown };
      const rawTarget = String(body.target || '').trim().toLowerCase();
      const tl = rawTarget === 'zh' ? 'zh-CN' : rawTarget === 'en' ? 'en' : '';
      if (!tl || !Array.isArray(body.texts)) {
        res.status(400).json({ error: 'Invalid target or texts payload.' });
        return;
      }
      const unique = Array.from(
        new Set(
          body.texts
            .slice(0, 40)
            .map((t) => String(t ?? '').trim())
            .filter((t) => t.length > 0 && t.length <= 800)
        )
      );
      const translations: Record<string, string> = {};
      await Promise.all(
        unique.map(async (text) => {
          const cacheKey = `${tl}::${text}`;
          const hit = uiTranslateCache.get(cacheKey);
          if (hit) {
            translations[text] = hit;
            return;
          }
          if (process.env.VITEST) {
            translations[text] = text;
            return;
          }
          try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 7000);
            const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=vi&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
            const gRes = await fetch(url, {
              signal: controller.signal,
              headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; GrandExpo/1.0)',
                Accept: 'application/json',
              },
            });
            clearTimeout(timer);
            if (!gRes.ok) {
              translations[text] = text;
              return;
            }
            const json = (await gRes.json()) as unknown;
            if (Array.isArray(json) && Array.isArray(json[0])) {
              const out = (json[0] as Array<unknown>)
                .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
                .join('')
                .trim();
              if (out) {
                if (out !== text) {
                  if (uiTranslateCache.size > 4000) uiTranslateCache.clear();
                  uiTranslateCache.set(cacheKey, out);
                }
                translations[text] = out;
                return;
              }
            }
          } catch {
            // graceful fallback
          }
          translations[text] = text;
        })
      );
      res.json({ target: rawTarget, translations });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/booths/:boothId/ai-live/loop', async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'vi-south';
    try {
      const result = await aiLiveMcService.getBoothLoop(boothId, lang);
      res.json({ ...result, supportedLanguages: AI_LIVE_LANGUAGES });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/booths/:boothId/ai-live/item', async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const productId = typeof req.query.productId === 'string' ? req.query.productId.trim() : '';
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'vi-south';
    if (!productId) {
      res.status(400).json({ error: 'Thiếu productId.' });
      return;
    }
    try {
      const result = await aiLiveMcService.synthesizeLoopItemAudio(boothId, productId, lang);
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/booths/:boothId/ai-live/ask', async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const body = (req.body || {}) as { visitorName?: string; question?: string; language?: string };
    try {
      const result = await aiLiveMcService.askQuestion(boothId, {
        visitorName: String(body.visitorName || 'Khách'),
        question: String(body.question || ''),
        language: body.language,
        clientIp: req.ip || req.socket.remoteAddress || 'anon',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // PHASE 5: DOMAIN ONBOARDING & PENDING APPROVAL QUEUE
  // ============================================================================
  router.post('/onboarding/scan', requireAuthenticatedUser, async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      domainUrl?: string;
      companyName?: string;
      targetCount?: number;
      companyId?: string;
      boothId?: string;
    };
    const isExhibitor = res.locals.userRole === 'exhibitor';
    const companyId = isExhibitor ? (res.locals.exhibitorCompanyId as string) : body.companyId || null;
    const boothId = isExhibitor ? (res.locals.exhibitorBoothId as string) : body.boothId || null;
    try {
      const requestRecord = await domainOnboardingService.scanDomain({
        domainUrl: String(body.domainUrl || ''),
        companyName: body.companyName,
        targetCount: body.targetCount,
        companyId,
        boothId,
        submittedBy: String(res.locals.adminUser || 'user'),
      });
      res.status(201).json({ request: requestRecord });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/onboarding', requireAdminAuth, (req: Request, res: Response) => {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
    const status =
      rawStatus === 'pending_approval' || rawStatus === 'approved' || rawStatus === 'rejected'
        ? rawStatus
        : undefined;
    res.json({ requests: v28Db.listDomainOnboardingRequests(status) });
  });

  router.post('/admin/onboarding/:id/approve', requireAdminAuth, (req: Request, res: Response) => {
    const id = getParam(req.params.id);
    const body = (req.body || {}) as { assignBoothId?: string; reviewNote?: string };
    try {
      const result = domainOnboardingService.approveRequest(
        id,
        String(res.locals.adminUser || 'admin'),
        {
          assignBoothId: body.assignBoothId,
          reviewNote: body.reviewNote,
        }
      );
      invalidatePublishedWorldCache();
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/onboarding/:id/reject', requireAdminAuth, (req: Request, res: Response) => {
    const id = getParam(req.params.id);
    const body = (req.body || {}) as { reviewNote?: string };
    try {
      const requestRecord = domainOnboardingService.rejectRequest(
        id,
        String(res.locals.adminUser || 'admin'),
        String(body.reviewNote || 'Không đạt yêu cầu kiểm duyệt.')
      );
      res.json({ request: requestRecord });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // PHASE A1: BOOTH VIDEO LOOP MANAGER & AI VIDEO GENERATOR (VEO / GEMINI OMNI)
  // ============================================================================
  router.get('/booths/:boothId/live-videos', (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const cfg = v28Db.getBoothLiveConfig(boothId);
    if (!cfg) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    res.json({ videos: cfg.liveVideos || [] });
  });

  router.put('/booths/:boothId/live-videos', requireAuthenticatedUser, (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const booth = v28Db.getBoothById(boothId);
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
      res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
      return;
    }
    if (booth.companyId && !assertExhibitorCompanyScope(res, booth.companyId)) return;
    const body = (req.body || {}) as {
      videos?: Array<{
        id?: string;
        title?: string;
        url?: string;
        sourceType?: 'url' | 'upload' | 'ai_generated';
        aspectRatio?: '16:9' | '9:16';
        productId?: string | null;
        createdAt?: string;
      }>;
    };
    try {
      const sanitized = (Array.isArray(body.videos) ? body.videos : [])
        .slice(0, MAX_VIDEOS_PER_BOOTH)
        .map((v, idx) => ({
          id: String(v.id || `vid-${Date.now()}-${idx}`),
          title: String(v.title || `Video #${idx + 1}`).trim().slice(0, 120),
          url: normalizeVideoUrl(String(v.url || '')),
          sourceType:
            v.sourceType === 'upload' || v.sourceType === 'ai_generated' ? v.sourceType : ('url' as const),
          aspectRatio: (v.aspectRatio === '9:16' ? '9:16' : '16:9') as '16:9' | '9:16',
          productId: v.productId || null,
          createdAt: v.createdAt || new Date().toISOString(),
        }));
      const updated = v28Db.upsertBoothLiveConfig(boothId, { liveVideos: sanitized });
      invalidatePublishedWorldCache();
      res.json({ videos: updated.liveVideos });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post(
    '/booths/:boothId/live-videos/upload',
    liveVideoUploadJsonParser,
    requireAuthenticatedUser,
    (req: Request, res: Response) => {
      const boothId = getParam(req.params.boothId);
      const booth = v28Db.getBoothById(boothId);
      if (!booth) {
        res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
        return;
      }
      if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
        res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
        return;
      }
      if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
        res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
        return;
      }
      if (booth.companyId && !assertExhibitorCompanyScope(res, booth.companyId)) return;
      const body = (req.body || {}) as {
        title?: string;
        base64?: string;
        aspectRatio?: '16:9' | '9:16';
      };
      try {
        const rawB64 = String(body.base64 || '').replace(/^data:video\/[a-z0-9.+-]+;base64,/i, '');
        const buffer = Buffer.from(rawB64, 'base64');
        const video = liveVideoService.saveUploadedVideo({
          boothId,
          title: String(body.title || 'Video quay sẵn'),
          buffer,
          aspectRatio: body.aspectRatio,
          sourceType: 'upload',
        });
        const current = v28Db.getBoothLiveConfig(boothId)!;
        const nextVideos = [...(current.liveVideos || []), video].slice(0, MAX_VIDEOS_PER_BOOTH);
        const updated = v28Db.upsertBoothLiveConfig(boothId, { liveVideos: nextVideos });
        invalidatePublishedWorldCache();
        res.status(201).json({ video, videos: updated.liveVideos });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post(
    '/booths/:boothId/live-videos/generate',
    requireAuthenticatedUser,
    async (req: Request, res: Response) => {
      const boothId = getParam(req.params.boothId);
      const booth = v28Db.getBoothById(boothId);
      if (!booth) {
        res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
        return;
      }
      if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
        res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
        return;
      }
      if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
        res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
        return;
      }
      if (booth.companyId && !assertExhibitorCompanyScope(res, booth.companyId)) return;
      const body = (req.body || {}) as {
        productId?: string;
        productName?: string;
        priceText?: string;
        description?: string;
        aspectRatio?: '16:9' | '9:16';
        customPrompt?: string;
      };
      try {
        const company = booth.companyId ? v28Db.getCompanyById(booth.companyId) : null;
        const product = body.productId ? v28Db.getProductById(body.productId) : null;
        const video = await liveVideoService.generateProductIntroVideo({
          boothId,
          shopName: company?.name || booth.name,
          productName: body.productName || product?.name || booth.name,
          priceText:
            body.priceText ||
            (product?.price ? `${product.price.toLocaleString('vi-VN')} ${product.currency || 'VND'}` : ''),
          description: body.description || product?.description || booth.description,
          aspectRatio: body.aspectRatio,
          customPrompt: body.customPrompt,
          productId: product?.id || body.productId || null,
        });
        const current = v28Db.getBoothLiveConfig(boothId)!;
        const nextVideos = [...(current.liveVideos || []), video].slice(0, MAX_VIDEOS_PER_BOOTH);
        const updated = v28Db.upsertBoothLiveConfig(boothId, { liveVideos: nextVideos });
        invalidatePublishedWorldCache();
        res.status(201).json({ video, videos: updated.liveVideos });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.get('/booths/:boothId/live-videos/file/:filename', (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const filename = getParam(req.params.filename);
    const filePath = liveVideoService.resolveVideoFilePath(boothId, filename);
    if (!filePath) {
      res.status(404).json({ error: 'Không tìm thấy file video.' });
      return;
    }
    const stat = fs.statSync(filePath);
    const mimeType = filename.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4';
    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (Number.isNaN(start) || start >= stat.size || end >= stat.size) {
        res.status(416).end();
        return;
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': mimeType,
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': mimeType,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  // Phase 1 (Human AI Avatar MC): GET/PUT config + upload portrait/IDLE/TALKING clips
  router.get('/booths/:boothId/mc-avatar', (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const cfg = v28Db.getBoothLiveConfig(boothId);
    if (!cfg) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    res.json({ mcAvatarConfig: cfg.mcAvatarConfig });
  });

  router.put('/booths/:boothId/mc-avatar', requireAuthenticatedUser, (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const booth = v28Db.getBoothById(boothId);
    if (!booth) {
      res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
      return;
    }
    if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
      res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
      return;
    }
    if (booth.companyId && !assertExhibitorCompanyScope(res, booth.companyId)) return;
    const body = (req.body || {}) as {
      mode?: '3d_npc' | 'human_avatar';
      presetGender?: 'female' | 'male' | 'custom';
      portraitUrl?: string;
      idleVideoUrl?: string;
      talkingVideoUrl?: string;
    };
    try {
      const nextPatch: {
        mode?: '3d_npc' | 'human_avatar';
        presetGender?: 'female' | 'male' | 'custom';
        portraitUrl?: string;
        idleVideoUrl?: string;
        talkingVideoUrl?: string;
      } = {};
      if (body.mode !== undefined) {
        if (body.mode !== '3d_npc' && body.mode !== 'human_avatar') {
          res.status(400).json({ error: 'Chế độ MC không hợp lệ (chỉ hỗ trợ 3d_npc hoặc human_avatar).' });
          return;
        }
        nextPatch.mode = body.mode;
      }
      if (body.presetGender !== undefined) {
        if (body.presetGender !== 'female' && body.presetGender !== 'male' && body.presetGender !== 'custom') {
          res.status(400).json({ error: 'Giới tính MC không hợp lệ (chỉ hỗ trợ female, male hoặc custom).' });
          return;
        }
        nextPatch.presetGender = body.presetGender;
      }
      if (body.portraitUrl !== undefined) {
        const trimmed = String(body.portraitUrl).trim();
        nextPatch.portraitUrl = trimmed ? normalizeVideoUrl(trimmed) : '';
      }
      if (body.idleVideoUrl !== undefined) {
        const trimmed = String(body.idleVideoUrl).trim();
        nextPatch.idleVideoUrl = trimmed ? normalizeVideoUrl(trimmed) : '';
      }
      if (body.talkingVideoUrl !== undefined) {
        const trimmed = String(body.talkingVideoUrl).trim();
        nextPatch.talkingVideoUrl = trimmed ? normalizeVideoUrl(trimmed) : '';
      }
      const updated = v28Db.upsertBoothLiveConfig(boothId, { mcAvatarConfig: nextPatch });
      invalidatePublishedWorldCache();
      res.json({ mcAvatarConfig: updated.mcAvatarConfig });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post(
    '/booths/:boothId/mc-avatar/upload',
    liveVideoUploadJsonParser,
    requireAuthenticatedUser,
    (req: Request, res: Response) => {
      const boothId = getParam(req.params.boothId);
      const booth = v28Db.getBoothById(boothId);
      if (!booth) {
        res.status(404).json({ error: 'Không tìm thấy gian hàng.' });
        return;
      }
      if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
        res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
        return;
      }
      if (res.locals.userRole === 'exhibitor' && !booth.companyId) {
        res.status(403).json({ error: 'Gian hàng chưa được gán cho doanh nghiệp.' });
        return;
      }
      if (booth.companyId && !assertExhibitorCompanyScope(res, booth.companyId)) return;
      const body = (req.body || {}) as {
        slot?: 'portrait' | 'idle' | 'talking';
        base64?: string;
        title?: string;
      };
      if (body.slot !== 'portrait' && body.slot !== 'idle' && body.slot !== 'talking') {
        res.status(400).json({ error: 'Slot upload phải là portrait, idle hoặc talking.' });
        return;
      }
      try {
        if (body.slot === 'portrait') {
          const rawImg = String(body.base64 || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
          const imgBuf = Buffer.from(rawImg, 'base64');
          const url = liveVideoService.savePortraitImage(boothId, imgBuf);
          const updated = v28Db.upsertBoothLiveConfig(boothId, {
            mcAvatarConfig: { portraitUrl: url },
          });
          invalidatePublishedWorldCache();
          res.status(201).json({ url, mcAvatarConfig: updated.mcAvatarConfig });
          return;
        }
        const rawVid = String(body.base64 || '').replace(/^data:video\/[a-z0-9.+-]+;base64,/i, '');
        const vidBuf = Buffer.from(rawVid, 'base64');
        const saved = liveVideoService.saveUploadedVideo({
          boothId,
          title: body.title || `MC ${body.slot.toUpperCase()}`,
          buffer: vidBuf,
          aspectRatio: '9:16',
          sourceType: 'upload',
        });
        const updated = v28Db.upsertBoothLiveConfig(boothId, {
          mcAvatarConfig:
            body.slot === 'idle'
              ? { idleVideoUrl: saved.url }
              : { talkingVideoUrl: saved.url },
        });
        invalidatePublishedWorldCache();
        res.status(201).json({ url: saved.url, mcAvatarConfig: updated.mcAvatarConfig });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.get('/booths/:boothId/mc-avatar/portrait/:filename', (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const filename = getParam(req.params.filename);
    const filePath = liveVideoService.resolvePortraitFilePath(boothId, filename);
    if (!filePath) {
      res.status(404).json({ error: 'Không tìm thấy ảnh chân dung.' });
      return;
    }
    const lower = filename.toLowerCase();
    const mimeType = lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    fs.createReadStream(filePath).pipe(res);
  });

  const orderService = new V28OrderService();
  registerV28OrderRoutes(router, orderService, v28Db);

  return router;
}
