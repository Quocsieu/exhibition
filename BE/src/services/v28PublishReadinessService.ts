import type { V28CatalogDatabase } from '../database/v28Database.js';
import type { V28AudioCacheService } from './v28/audioCacheService.js';
import type { V28ExhibitionService } from './v28/exhibitionService.js';
import { computeProductAudioHash } from './v28ProductAssetLifecycleService.js';

export interface ReadinessIssue {
  code:
    | 'OWNER_MISMATCH'
    | 'MISSING_SHARED_COMPANY_AUDIO'
    | 'MISSING_PRODUCT_AUDIO_NORTH'
    | 'MISSING_PRODUCT_AUDIO_SOUTH'
    | 'AUDIO_BLOB_MISSING'
    | 'AUDIO_CONTENT_STALE'
    | 'REQUIRED_AUDIO_IN_PROGRESS'
    | 'PRODUCT_INACTIVE'
    | 'IMAGE_FAILED_PLACEHOLDER';
  entityType: 'version' | 'company' | 'booth' | 'product';
  entityId: string;
  message: string;
}

export interface DraftPublishReadinessReport {
  ready: boolean;
  exhibitionId: string;
  versionId: string;
  ownerCompanyId: string | null;
  totalBooths: number;
  occupiedBooths: number;
  totalAssignedProducts: number;
  blockers: ReadinessIssue[];
  warnings: ReadinessIssue[];
  checkedAt: string;
}

const REQUIRED_SHARED_SLOTS = ['welcome', 'company_intro', 'closing'] as const;
const REQUIRED_VOICES = ['vi-north', 'vi-south'] as const;

export class V28PublishReadinessService {
  constructor(
    private readonly db: V28CatalogDatabase,
    private readonly exhibitionService: V28ExhibitionService,
    private readonly audioCacheService: V28AudioCacheService
  ) {}

  async evaluateDraftReadiness(
    exhibitionId: string,
    versionId: string
  ): Promise<DraftPublishReadinessReport> {
    const version = this.exhibitionService.getVersionDetail(versionId, { includeHidden: true });
    if (!version || version.exhibitionId !== exhibitionId) {
      const err = new Error('Không tìm thấy phiên bản triển lãm.') as Error & { statusCode?: number };
      err.statusCode = 404;
      throw err;
    }

    const blockers: ReadinessIssue[] = [];
    const warnings: ReadinessIssue[] = [];
    const ownerCompanyId = version.ownerCompanyId || null;

    if (ownerCompanyId) {
      const owner = this.db.getCompanyById(ownerCompanyId);
      if (!owner || owner.status !== 'active') {
        blockers.push({
          code: 'OWNER_MISMATCH',
          entityType: 'company',
          entityId: ownerCompanyId,
          message: 'Doanh nghiệp sở hữu bản nháp không tồn tại hoặc đã bị vô hiệu hóa.',
        });
      }
    }

    let occupiedBooths = 0;
    const assignedProductIds = new Set<string>();

    // Chunked iteration over ALL booths (no hardcoded 20-booth limit!)
    for (const booth of version.booths) {
      if (ownerCompanyId && booth.companyId && booth.companyId !== ownerCompanyId) {
        blockers.push({
          code: 'OWNER_MISMATCH',
          entityType: 'booth',
          entityId: booth.boothId,
          message: `Gian hàng ${booth.boothName} thuộc doanh nghiệp khác (${booth.companyId} != ${ownerCompanyId}).`,
        });
      }

      const filledSlots = booth.slots.filter((s) => Boolean(s.product?.id));
      if (filledSlots.length === 0) {
        // Empty booth / empty slots require 0 audio
        continue;
      }

      occupiedBooths++;
      for (const slot of filledSlots) {
        if (slot.product?.id) assignedProductIds.add(slot.product.id);
      }
    }

    // Check shared company audio (welcome, company_intro, closing x vi-north/vi-south) when booths are occupied
    if (occupiedBooths > 0 && ownerCompanyId) {
      for (const slotKey of REQUIRED_SHARED_SLOTS) {
        for (const voice of REQUIRED_VOICES) {
          const row = this.db.rawDb
            .prepare(
              `SELECT storage_key, status, needs_update, provider, model_id
               FROM audio_assets
               WHERE entity_type = 'company' AND entity_id = ? AND slot_key = ?
                 AND logical_voice_id = ? AND is_active = 1
               ORDER BY updated_at DESC LIMIT 1`
            )
            .get(ownerCompanyId, slotKey, voice) as
            | {
                storage_key?: string;
                status?: string;
                needs_update?: number;
                provider?: string;
                model_id?: string;
              }
            | undefined;

          const isFallback =
            row?.provider === 'local-fallback' || String(row?.model_id || '').includes('local-fallback');
          if (!row || row.status !== 'ready' || row.needs_update || isFallback) {
            blockers.push({
              code: 'MISSING_SHARED_COMPANY_AUDIO',
              entityType: 'company',
              entityId: ownerCompanyId,
              message: `Thiếu audio doanh nghiệp (${slotKey}, ${voice}).`,
            });
            continue;
          }
          const exists = await this.audioCacheService.verifyAssetBlobExists(row.storage_key || '');
          if (!exists) {
            blockers.push({
              code: 'AUDIO_BLOB_MISSING',
              entityType: 'company',
              entityId: ownerCompanyId,
              message: `Metadata audio doanh nghiệp READY nhưng thiếu tệp blob (${slotKey}, ${voice}).`,
            });
          }
        }
      }
    }

    // Check ONLY assigned products in this Draft (overflow products in catalog NEVER block Publish)
    for (const productId of assignedProductIds) {
      const product = this.db.getProductById(productId);
      if (!product || product.status !== 'active') {
        blockers.push({
          code: 'PRODUCT_INACTIVE',
          entityType: 'product',
          entityId: productId,
          message: `Sản phẩm ${productId} không tồn tại hoặc không còn active.`,
        });
        continue;
      }

      if (ownerCompanyId && product.companyId !== ownerCompanyId) {
        blockers.push({
          code: 'OWNER_MISMATCH',
          entityType: 'product',
          entityId: productId,
          message: `Sản phẩm "${product.name}" thuộc doanh nghiệp khác.`,
        });
      }

      // Check active pending/processing audio jobs for this product
      const inProgressJob = this.db.rawDb
        .prepare(
          `SELECT asset_type, content_hash FROM product_asset_jobs
           WHERE product_id = ? AND asset_type IN ('audio_north', 'audio_south')
             AND status IN ('pending', 'processing')
           LIMIT 1`
        )
        .get(productId) as { asset_type?: string; content_hash?: string } | undefined;

      if (inProgressJob) {
        blockers.push({
          code: 'REQUIRED_AUDIO_IN_PROGRESS',
          entityType: 'product',
          entityId: productId,
          message: `Audio cho "${product.name}" (${inProgressJob.asset_type}) đang được xử lý.`,
        });
      }

      const expectedAudioHash = computeProductAudioHash(product);
      // Verify both vi-north & vi-south audio + blob existence + content identity
      for (const voice of REQUIRED_VOICES) {
        const assetRow = this.db.rawDb
          .prepare(
            `SELECT storage_key, status, needs_update, provider, model_id
             FROM audio_assets
             WHERE entity_type = 'product' AND entity_id = ? AND slot_key = 'intro'
               AND logical_voice_id = ? AND is_active = 1
             ORDER BY updated_at DESC LIMIT 1`
          )
          .get(productId, voice) as
          | {
              storage_key?: string;
              status?: string;
              needs_update?: number;
              provider?: string;
              model_id?: string;
            }
          | undefined;

        const isFallback =
          assetRow?.provider === 'local-fallback' ||
          String(assetRow?.model_id || '').includes('local-fallback');
        if (!assetRow || assetRow.status !== 'ready' || isFallback) {
          blockers.push({
            code: voice === 'vi-north' ? 'MISSING_PRODUCT_AUDIO_NORTH' : 'MISSING_PRODUCT_AUDIO_SOUTH',
            entityType: 'product',
            entityId: productId,
            message: `Sản phẩm "${product.name}" thiếu audio ${voice}.`,
          });
          continue;
        }
        if (assetRow.needs_update) {
          blockers.push({
            code: 'AUDIO_CONTENT_STALE',
            entityType: 'product',
            entityId: productId,
            message: `Audio ${voice} của "${product.name}" đã cũ so với nội dung hiện tại.`,
          });
          continue;
        }
        // Check if there is a ready job with mismatched content_hash (stale audio)
        const readyJob = this.db.rawDb
          .prepare(
            `SELECT content_hash FROM product_asset_jobs
             WHERE product_id = ? AND asset_type = ? AND status = 'ready'
             ORDER BY completed_at DESC LIMIT 1`
          )
          .get(productId, voice === 'vi-north' ? 'audio_north' : 'audio_south') as
          | { content_hash?: string }
          | undefined;
        if (readyJob?.content_hash && readyJob.content_hash !== expectedAudioHash) {
          blockers.push({
            code: 'AUDIO_CONTENT_STALE',
            entityType: 'product',
            entityId: productId,
            message: `Audio ${voice} của "${product.name}" không khớp content hash hiện tại.`,
          });
          continue;
        }

        const blobOk = await this.audioCacheService.verifyAssetBlobExists(assetRow.storage_key || '');
        if (!blobOk) {
          blockers.push({
            code: 'AUDIO_BLOB_MISSING',
            entityType: 'product',
            entityId: productId,
            message: `Metadata audio ${voice} của "${product.name}" READY nhưng thiếu tệp blob.`,
          });
        }
      }

      // Image FAILED -> non-blocking warning (uses placeholder/fallback, never blocks Publish)
      const failedImg = this.db.rawDb
        .prepare(
          `SELECT last_error_code FROM product_asset_jobs
           WHERE product_id = ? AND asset_type = 'image' AND status = 'failed'
           ORDER BY updated_at DESC LIMIT 1`
        )
        .get(productId) as { last_error_code?: string } | undefined;
      if (failedImg) {
        warnings.push({
          code: 'IMAGE_FAILED_PLACEHOLDER',
          entityType: 'product',
          entityId: productId,
          message: `Ảnh của "${product.name}" lỗi (${failedImg.last_error_code || 'IMAGE_FAILED'}), sẽ dùng placeholder.`,
        });
      }
    }

    return {
      ready: blockers.length === 0,
      exhibitionId,
      versionId,
      ownerCompanyId,
      totalBooths: version.booths.length,
      occupiedBooths,
      totalAssignedProducts: assignedProductIds.size,
      blockers,
      warnings,
      checkedAt: new Date().toISOString(),
    };
  }
}
