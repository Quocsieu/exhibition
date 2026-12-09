import crypto from 'node:crypto';
import {
  DEFAULT_EXHIBITOR_MAX_PRODUCTS,
  type V28CatalogDatabase,
  type V28DomainOnboardingProduct,
  type V28DomainOnboardingRequest,
} from '../database/v28Database.js';
import { crawlWebsiteForProducts, type WebsiteCrawlDeps } from './v28WebsiteCrawlerService.js';
import type { V28AssetLifecycleCoordinator } from './v28AssetLifecycleCoordinator.js';
import {
  isAutoAssetWorkerEnabled,
  type V28ProductAssetLifecycleService,
} from './v28ProductAssetLifecycleService.js';

export function normalizeDomainUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw Object.assign(new Error('Vui lòng nhập tên miền website.'), { statusCode: 400 });
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProto);
  } catch {
    throw Object.assign(new Error('Tên miền hoặc URL website không hợp lệ.'), { statusCode: 400 });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw Object.assign(new Error('Chỉ hỗ trợ giao thức HTTP hoặc HTTPS.'), { statusCode: 400 });
  }
  return parsed.toString();
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function extractFallbackFromHtml(domainUrl: string, html: string): {
  companyName: string;
  companyIntro: string;
  products: V28DomainOnboardingProduct[];
} {
  const host = new URL(domainUrl).hostname.replace(/^www\./, '');
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const metaDescMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i);
  const companyName = titleMatch ? stripTags(titleMatch[1]).slice(0, 80) : host;
  const companyIntro = metaDescMatch
    ? stripTags(metaDescMatch[1]).slice(0, 280)
    : `Gian hàng chính thức từ website ${host} tại Triển lãm 3D.`;

  // Heuristic fallback for simple landing pages without structured schema
  const products: V28DomainOnboardingProduct[] = [];
  const itemRegex = /<(?:h2|h3|div|li)[^>]*>([\s\S]{3,160}?)(\d{2,3}(?:[.,]\d{3})+|\d+\s*k)\s*(?:đ|vnd|₫)?([\s\S]{0,80}?)<\/(?:h2|h3|div|li)>/gi;
  let match: RegExpExecArray | null;
  let idx = 1;
  while ((match = itemRegex.exec(html)) !== null && products.length < DEFAULT_EXHIBITOR_MAX_PRODUCTS) {
    const rawName = stripTags(match[1]).slice(0, 90);
    const rawPrice = match[2].toLowerCase();
    const numericPrice = rawPrice.endsWith('k')
      ? Number(rawPrice.replace(/[^\d]/g, '')) * 1000
      : Number(rawPrice.replace(/[^\d]/g, ''));
    if (rawName.length >= 3 && Number.isFinite(numericPrice) && numericPrice > 0) {
      products.push({
        name: rawName,
        sku: `WEB-${idx++}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        price: numericPrice,
        currency: 'VND',
        description: stripTags(match[3] || '').slice(0, 200) || companyIntro,
        images: [],
        sourceUrl: domainUrl,
      });
    }
  }

  return { companyName: companyName || host, companyIntro, products };
}

export class V28DomainOnboardingService {
  constructor(
    private readonly db: V28CatalogDatabase,
    private readonly assetLifecycle?: V28ProductAssetLifecycleService,
    private readonly assetCoordinator?: V28AssetLifecycleCoordinator
  ) {}

  async scanDomain(
    input: {
      domainUrl: string;
      companyName?: string;
      targetCount?: number;
      companyId?: string | null;
      boothId?: string | null;
      submittedBy: string;
    },
    deps?: {
      crawlerDeps?: WebsiteCrawlDeps;
      fetchFallbackHtml?: (url: string) => Promise<string>;
    }
  ): Promise<V28DomainOnboardingRequest> {
    const normalizedUrl = normalizeDomainUrl(input.domainUrl);
    const requestedCount = Math.max(
      1,
      Math.min(DEFAULT_EXHIBITOR_MAX_PRODUCTS, Number(input.targetCount || DEFAULT_EXHIBITOR_MAX_PRODUCTS))
    );

    let extractedProducts: V28DomainOnboardingProduct[] = [];
    let detectedName = input.companyName?.trim() || '';
    let companyIntro = '';

    try {
      const crawl = await crawlWebsiteForProducts(
        {
          url: normalizedUrl,
          targetCount: requestedCount,
          maxPages: Math.min(20, requestedCount + 4),
          discoveryMode: 'target',
        },
        deps?.crawlerDeps
      );
      if (crawl.detectedSeller?.name && !detectedName) {
        detectedName = crawl.detectedSeller.name;
      }
      extractedProducts = crawl.discoveredProducts.slice(0, requestedCount).map((p, idx) => ({
        name: p.name,
        sku: p.sku || `WEB-${idx + 1}`,
        price: Number.isFinite(p.price) ? p.price : 0,
        currency: p.currency || 'VND',
        description: p.description || '',
        images: Array.isArray(p.images) ? p.images.slice(0, 3) : [],
        sourceUrl: p.sourceUrl || normalizedUrl,
      }));
    } catch {
      extractedProducts = [];
    }

    // AI / Heuristic HTML Extractor fallback if structured crawl found 0 products
    if (extractedProducts.length === 0) {
      let html = '';
      try {
        if (deps?.fetchFallbackHtml) {
          html = await deps.fetchFallbackHtml(normalizedUrl);
        } else {
          const resp = await fetch(normalizedUrl, {
            headers: { 'User-Agent': 'GrandExpoOnboardingBot/1.0' },
          });
          if (resp.ok) html = await resp.text();
        }
      } catch {
        html = '';
      }
      if (html) {
        const fb = extractFallbackFromHtml(normalizedUrl, html);
        if (!detectedName) detectedName = fb.companyName;
        companyIntro = fb.companyIntro;
        extractedProducts = fb.products.slice(0, requestedCount);
      }
    }

    const host = new URL(normalizedUrl).hostname.replace(/^www\./, '');
    const finalCompanyName = detectedName || host;
    const finalIntro =
      companyIntro || `Giới thiệu doanh nghiệp ${finalCompanyName} (${host}) — gian hàng triển lãm trực tuyến.`;

    return this.db.createDomainOnboardingRequest({
      domainUrl: normalizedUrl,
      companyName: finalCompanyName,
      companyIntro: finalIntro,
      companyId: input.companyId || null,
      boothId: input.boothId || null,
      submittedBy: input.submittedBy,
      requestedProductsCount: requestedCount,
      extractedProducts,
    });
  }

  approveRequest(
    requestId: string,
    adminUser: string,
    options?: { assignBoothId?: string; reviewNote?: string }
  ): {
    request: V28DomainOnboardingRequest;
    companyId: string;
    boothId: string | null;
    createdCount: number;
    skippedCount: number;
    placementStatus: 'placed' | 'waiting_assets' | 'catalog_only';
  } {
    const reqRecord = this.db.getDomainOnboardingRequestById(requestId);
    if (!reqRecord) {
      throw Object.assign(new Error(`Yêu cầu onboarding '${requestId}' không tồn tại.`), { statusCode: 404 });
    }
    if (reqRecord.status !== 'pending_approval') {
      throw Object.assign(new Error(`Yêu cầu đã được xử lý (${reqRecord.status}).`), { statusCode: 409 });
    }

    const targetBoothId = options?.assignBoothId || reqRecord.boothId || null;
    let companyId = reqRecord.companyId;
    if (targetBoothId) {
      const existingBooth = this.db.getBoothById(targetBoothId);
      if (!existingBooth) {
        throw Object.assign(new Error(`Gian hàng '${targetBoothId}' không tồn tại.`), { statusCode: 404 });
      }
    }

    if (!companyId) {
      const created = this.db.createCompany({
        name: reqRecord.companyName,
        contactUrl: reqRecord.domainUrl,
      });
      this.db.setCompanyMaxProducts(created.id, DEFAULT_EXHIBITOR_MAX_PRODUCTS);
      companyId = created.id;
    }

    if (targetBoothId) {
      const prevBooth = this.db.getBoothById(targetBoothId);
      this.db.assignBoothToCompany(targetBoothId, companyId);
      // Enforce single-company-per-booth invariant: if booth switched owner company, clear old company's slot assignments
      if (prevBooth?.companyId && prevBooth.companyId !== companyId) {
        this.db.rawDb.prepare('DELETE FROM booth_slot_assignments WHERE booth_id = ?').run(targetBoothId);
        this.db.rawDb
          .prepare(
            `DELETE FROM exhibition_version_booth_slots
             WHERE booth_id = ?
               AND version_id IN (SELECT id FROM exhibition_versions WHERE status IN ('published', 'draft'))`
          )
          .run(targetBoothId);
      }
    }

    const maxAllowed = this.db.getCompanyMaxProducts(companyId);
    const currentActive = this.db.listProducts({ companyId, status: 'active', limit: 1 }).total;
    let remaining = Math.max(0, maxAllowed - currentActive);

    let createdCount = 0;
    let skippedCount = 0;
    const createdProductIds: string[] = [];

    for (const item of reqRecord.extractedProducts) {
      if (remaining <= 0) {
        skippedCount++;
        continue;
      }
      const existing = item.sku ? this.db.findProductByCompanyAndSku(companyId, item.sku) : null;
      if (existing) {
        skippedCount++;
        continue;
      }
      const product = this.db.createProduct({
        companyId,
        boothId: targetBoothId,
        name: item.name,
        sku: item.sku,
        price: item.price,
        currency: item.currency || 'VND',
        description: item.description,
        images: item.images,
        modelUrl: '',
        videoUrl: '',
        sourceUrl: item.sourceUrl || reqRecord.domainUrl,
        contactUrl: reqRecord.domainUrl,
        inStock: true,
        status: 'active',
      });
      createdCount++;
      remaining--;
      createdProductIds.push(product.id);

      if (this.assetLifecycle) {
        this.assetLifecycle.enqueueIntentsForProductChange({ product });
      }
    }

    let placementStatus: 'placed' | 'waiting_assets' | 'catalog_only' = 'catalog_only';
    if (targetBoothId && createdProductIds.length > 0) {
      if (isAutoAssetWorkerEnabled() && this.db.hasPendingAssetJobsForProducts(createdProductIds)) {
        this.db.enqueuePendingBoothPlacement({
          boothId: targetBoothId,
          companyId,
          productIds: createdProductIds,
          replaceExisting: false,
        });
        placementStatus = 'waiting_assets';
      } else {
        this.db.appendProductsToBooth(targetBoothId, createdProductIds);
        placementStatus = 'placed';
      }
    }

    if (createdCount > 0 && this.assetCoordinator) {
      this.assetCoordinator.notifyNewWork();
    }

    const updated = this.db.updateDomainOnboardingDecision(requestId, {
      status: 'approved',
      reviewedBy: adminUser,
      reviewNote: options?.reviewNote || 'Đã duyệt và đồng bộ sản phẩm lên gian hàng.',
      companyId,
      boothId: targetBoothId,
    });

    return {
      request: updated,
      companyId,
      boothId: targetBoothId,
      createdCount,
      skippedCount,
      placementStatus,
    };
  }

  rejectRequest(requestId: string, adminUser: string, reviewNote: string): V28DomainOnboardingRequest {
    const reqRecord = this.db.getDomainOnboardingRequestById(requestId);
    if (!reqRecord) {
      throw Object.assign(new Error(`Yêu cầu onboarding '${requestId}' không tồn tại.`), { statusCode: 404 });
    }
    if (reqRecord.status !== 'pending_approval') {
      throw Object.assign(new Error(`Yêu cầu đã được xử lý (${reqRecord.status}).`), { statusCode: 409 });
    }
    return this.db.updateDomainOnboardingDecision(requestId, {
      status: 'rejected',
      reviewedBy: adminUser,
      reviewNote: reviewNote || 'Không đạt yêu cầu kiểm duyệt.',
    });
  }
}
