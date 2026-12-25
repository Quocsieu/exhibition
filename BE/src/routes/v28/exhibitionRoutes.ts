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

export function registerV28ExhibitionRoutes(ctx: V28RouteContext): void {
  const {
    router,
    v28Db,
    exhibitionService,
    onLayoutPublished,
    audioCacheService,
    categoryService,
    publishReadinessService,
    invalidatePublishedWorldCache,
    getPublishedWorldCache,
    setPublishedWorldCache,
    mirrorMissingProductImagesInBackground,
  } = ctx;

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
        let cachedWorld = getPublishedWorldCache();
        if (!cachedWorld) {
          const world = exhibitionService.getActiveExhibitionWorld();
          const jsonBody = JSON.stringify({ world });
          if (world.status === 'published') {
            const etag = `"v28-${world.versionId}-${crypto.createHash('sha1').update(jsonBody).digest('hex').slice(0, 12)}"`;
            const gzipBody = zlib.gzipSync(Buffer.from(jsonBody, 'utf8'), { level: 6 });
            cachedWorld = { versionId: world.versionId, jsonBody, gzipBody, etag, builtAt: Date.now() };
            setPublishedWorldCache(cachedWorld);
          } else {
            // Never cache Draft/Archived responses in public cache
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.send(jsonBody);
            return;
          }
        }
        res.setHeader('ETag', cachedWorld.etag);
        res.setHeader('Cache-Control', 'public, max-age=5, stale-while-revalidate=30');
        res.setHeader('Vary', 'Accept-Encoding');
        if (req.headers['if-none-match'] === cachedWorld.etag) {
          res.status(304).end();
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (String(req.headers['accept-encoding'] || '').includes('gzip')) {
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Content-Length', String(cachedWorld.gzipBody.length));
          res.end(cachedWorld.gzipBody);
          return;
        }
        res.send(cachedWorld.jsonBody);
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


}
