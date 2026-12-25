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
  getParam,
  getHttpStatus,
} from './context.js';

export function registerV28ExhibitorLiveRoutes(ctx: V28RouteContext): void {
  const {
    router,
    v28Db,
    productImageService,
    assetLifecycleService,
    assetCoordinator,
    aiLiveMcService,
    domainOnboardingService,
    liveVideoService,
    liveVideoUploadJsonParser,
    invalidatePublishedWorldCache,
  } = ctx;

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

  const liveCommentLimiter = createSlidingWindowRateLimiter({
    maxRequests: 12,
    windowMs: 60_000,
  });

  router.post(
    '/booths/:boothId/live-comments',
    liveCommentLimiter.middleware('Bạn bình luận quá nhanh. Vui lòng thử lại sau ít giây.'),
    (req: Request, res: Response) => {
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
  // Bounded LRU cache (max 4000) + per-IP rate limit + outbound concurrency cap (4)
  const UI_TRANSLATE_CACHE_MAX = 4000;
  const uiTranslateCache = new Map<string, string>();
  const setTranslateLru = (key: string, value: string) => {
    if (uiTranslateCache.has(key)) uiTranslateCache.delete(key);
    uiTranslateCache.set(key, value);
    if (uiTranslateCache.size > UI_TRANSLATE_CACHE_MAX) {
      const oldest = uiTranslateCache.keys().next().value;
      if (oldest !== undefined) uiTranslateCache.delete(oldest);
    }
  };
  const translateLimiter = createSlidingWindowRateLimiter({
    maxRequests: 30,
    windowMs: 60_000,
  });

  router.post(
    '/translate',
    translateLimiter.middleware('Vượt quá giới hạn dịch tự động. Vui lòng thử lại sau.'),
    async (req: Request, res: Response) => {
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
        const pending: string[] = [];
        for (const text of unique) {
          const cacheKey = `${tl}::${text}`;
          const hit = uiTranslateCache.get(cacheKey);
          if (hit) {
            // Refresh LRU recency
            uiTranslateCache.delete(cacheKey);
            uiTranslateCache.set(cacheKey, hit);
            translations[text] = hit;
          } else if (process.env.VITEST) {
            translations[text] = text;
          } else {
            pending.push(text);
          }
        }
        const CONCURRENCY = 4;
        let cursor = 0;
        const worker = async () => {
          while (cursor < pending.length) {
            const text = pending[cursor++];
            const cacheKey = `${tl}::${text}`;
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
              if (gRes.ok) {
                const json = (await gRes.json()) as unknown;
                if (Array.isArray(json) && Array.isArray(json[0])) {
                  const out = (json[0] as Array<unknown>)
                    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
                    .join('')
                    .trim();
                  if (out) {
                    if (out !== text) {
                      setTranslateLru(cacheKey, out);
                    }
                    translations[text] = out;
                    continue;
                  }
                }
              }
            } catch {
              // graceful fallback
            }
            translations[text] = text;
          }
        };
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, () => worker()));
        res.json({ target: rawTarget, translations });
      } catch (err) {
        res.status(500).json({ error: (err as Error).message });
      }
    }
  );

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
      if (booth.companyId && !assertExhibitorCompanyScope(res, booth.companyId)) return;
      const body = (req.body || {}) as {
        title?: string;
        base64?: string;
        aspectRatio?: '16:9' | '9:16';
      };
      try {
        const rawB64 = String(body.base64 || '').replace(/^data:video\/[a-z0-9.+-]+;base64,/i, '');
        const buffer = Buffer.from(rawB64, 'base64');
        const video = await liveVideoService.saveUploadedVideo({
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

  router.get('/booths/:boothId/live-videos/file/:filename', async (req: Request, res: Response) => {
    const boothId = getParam(req.params.boothId);
    const filename = getParam(req.params.filename);
    const filePath = liveVideoService.resolveVideoFilePath(boothId, filename);
    if (!filePath) {
      res.status(404).json({ error: 'Không tìm thấy file video.' });
      return;
    }
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      res.status(404).json({ error: 'Không tìm thấy file video.' });
      return;
    }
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
          const url = await liveVideoService.savePortraitImage(boothId, imgBuf);
          const updated = v28Db.upsertBoothLiveConfig(boothId, {
            mcAvatarConfig: { portraitUrl: url },
          });
          invalidatePublishedWorldCache();
          res.status(201).json({ url, mcAvatarConfig: updated.mcAvatarConfig });
          return;
        }
        const rawVid = String(body.base64 || '').replace(/^data:video\/[a-z0-9.+-]+;base64,/i, '');
        const vidBuf = Buffer.from(rawVid, 'base64');
        const saved = await liveVideoService.saveUploadedVideo({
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


}
