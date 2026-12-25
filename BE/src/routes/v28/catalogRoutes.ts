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
} from '../../middleware/adminAuth.js';
import {
  MAX_PRODUCTS_PER_COMPANY,
  DEFAULT_EXHIBITOR_MAX_PRODUCTS,
  type V28CatalogDatabase,
} from '../../database/v28Database.js';
import {
  V28ProductAssetLifecycleService,
  isAutoAssetWorkerEnabled,
} from '../../services/v28ProductAssetLifecycleService.js';
import { V28ImageAssetWorker } from '../../services/v28ImageAssetWorker.js';
import { V28DualVoiceAudioWorker } from '../../services/v28DualVoiceAudioWorker.js';
import { V28AssetLifecycleCoordinator } from '../../services/v28AssetLifecycleCoordinator.js';
import { V28PublishReadinessService } from '../../services/v28PublishReadinessService.js';
import { V28ExcelImportService, MAX_EXCEL_FILE_BYTES } from '../../services/v28ExcelImportService.js';
import { V28AiLiveMcService, AI_LIVE_LANGUAGES } from '../../services/v28AiLiveMcService.js';
import { V28DomainOnboardingService } from '../../services/v28DomainOnboardingService.js';
import {
  resolveTikTokLiveStream,
  isAllowedTikTokCdnUrl,
  rewriteHlsPlaylistUrls,
  fetchTikTokProxyResource,
} from '../../services/v28/tiktokLiveStreamService.js';
import {
  isFacebookShortShareUrl,
  resolveFacebookVideoUrl,
  isAllowedFacebookCdnUrl,
  fetchFacebookLiveCoverUrl,
} from '../../services/v28/facebookLiveService.js';
import { createSlidingWindowRateLimiter } from '../../middleware/rateLimit.js';
import {
  V28LiveVideoService,
  MAX_VIDEOS_PER_BOOTH,
  normalizeVideoUrl,
} from '../../services/v28LiveVideoService.js';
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
} from '../../schemas/v28Schemas.js';
import { V28ExhibitionService, type ExhibitionVersionDetail } from '../../services/v28/exhibitionService.js';
import { V28CategoryService } from '../../services/v28/categoryService.js';
import { V28OrderService } from '../../services/v28/orderService.js';
import { registerV28OrderRoutes } from '../v28OrderRoutes.js';
import { V28AudioCacheService, MAX_ADMIN_AUDIO_UPLOAD_BYTES, type AudioMode } from '../../services/v28/audioCacheService.js';
import { V28LipSyncVideoService } from '../../services/v28/lipSyncVideoService.js';
import { V28VoiceApprovalService } from '../../services/v28/audio/voiceApprovalService.js';
import { V28AudioBatchManager } from '../../services/v28/audio/audioBatchManager.js';
import {
  isNeutralVoiceProfileId,
  NEUTRAL_VOICE_PROFILES,
  VIETNAMESE_TTS_TEST_SENTENCES,
  type NeutralVoiceProfileId,
  type TtsProviderId,
} from '../../services/v28/tts/ttsTypes.js';
import {
  DEFAULT_REGIONAL_VOICE_ID,
  parseRegionalVoiceId,
  REGIONAL_VOICE_LIST,
} from '../../services/v28/tts/regionalVoicePresets.js';
import { V28SupertonicTtsService } from '../../services/v28/supertonicTtsService.js';
import { V28AiConsultantService } from '../../services/v28/aiConsultantService.js';
import { V28VisitorJourneyService } from '../../services/v28/visitorJourneyService.js';
import { V28RewardRedemptionService } from '../../services/v28/rewardRedemptionService.js';
import {
  fetchExternalProductHtml,
  extractProductFromHtml,
  ExternalFetchError,
  validateExternalUrlSafety,
} from '../../integrations/productAdapter.js';
import {
  crawlWebsiteForProducts,
  MAX_TARGET_PRODUCTS,
  validateTargetCount,
} from '../../services/v28WebsiteCrawlerService.js';
import { V28ProductImageService } from '../../services/v28ProductImageService.js';
import {
  renderBackdropBuffer,
  renderAndPersistBoothBackdrop,
} from '../../services/v28LiveBackdropService.js';
import { z } from 'zod';
import {
  type V28RouteContext,
  sanitizePlainText,
  checkUrlImportRateLimit,
  URL_IMPORT_MAX_PER_WINDOW,
  getParam,
  getHttpStatus,
  ExcelPreviewBodySchema,
  ExcelCommitBodySchema,
  AssignBoothSlotBodySchema,
} from './context.js';

export function registerV28CatalogRoutes(ctx: V28RouteContext): void {
  const {
    router,
    v28Db,
    excelService,
    exhibitionService,
    onLayoutPublished,
    audioCacheService,
    productImageService,
    categoryService,
    audioBatchManager,
    assetLifecycleService,
    assetCoordinator,
    excelUploadJsonParser,
    invalidatePublishedWorldCache,
    mirrorMissingProductImagesInBackground,
    resolveActiveOwnerCompany,
  } = ctx;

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


}
