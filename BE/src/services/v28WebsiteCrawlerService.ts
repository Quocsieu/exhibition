import { randomBytes } from 'node:crypto';
import {
  globalOriginRateLimiter,
  OriginRateLimitError,
  type OriginRateLimiter,
} from '../integrations/originRateLimiter.js';
import {
  createCrawlBudget,
  ExternalFetchError,
  extractBreadcrumbCategoryFromHtml,
  extractProductBrandFromHtml,
  extractProductFromHtml,
  extractSellerOrganizationFromHtml,
  fetchExternalProductHtml,
  fetchExternalText,
  MAX_SITEMAP_BYTES,
  type CrawlBudget,
  type DetectedSellerOrganization,
} from '../integrations/productAdapter.js';

export const MIN_TARGET_PRODUCTS = 1;
export const MAX_TARGET_PRODUCTS = 1800;
export const DEFAULT_TARGET_PRODUCTS = 15;
export const MAX_CRAWL_PAGES_CAP = 300;
export const MAX_TARGET_CRAWL_BYTES = 36_000_000; // 36 MB safe decompressed total budget
export const MAX_CRAWL_DURATION_MS = 50_000; // 50s safe wall-clock budget (leaves 10s margin inside Render 60s HTTP timeout)
const DETAIL_FETCH_CONCURRENCY = 2;
const MAX_ACTIVE_CHECKPOINTS = 50;
const CHECKPOINT_TTL_MS = 15 * 60 * 1000; // 15 minutes

export type CrawlStopReason =
  | 'TARGET_REACHED'
  | 'DISCOVERY_COMPLETE'
  | 'SOURCE_EXHAUSTED'
  | 'RESOURCE_LIMIT'
  | 'RATE_LIMITED'
  | 'ACCESS_BLOCKED'
  | 'NETWORK_ERROR';

export interface WebsiteCrawlCheckpointInfo {
  hasMore: boolean;
  checkpointToken: string | null;
  batchIndex: number;
  pendingPagesCount: number;
  expiresAt: string | null;
}

export interface WebsiteCrawlUrlAccounting {
  totalDiscoveredUrls: number;
  processedUrls: number;
  pendingUrls: number;
  validUniqueProducts: number;
  duplicateUrls: number;
  duplicateProducts: number;
  nonProductPages: number;
  httpFailures: number;
  extractionFailures: number;
  blockedBySecurity: number;
  failedUrls: Array<{ url: string; reason: string; code: string }>;
}

interface StoredCrawlCheckpoint {
  token: string;
  siteUrl: string;
  rootOrigin: string;
  batchIndex: number;
  discoveryMode: 'full' | 'target';
  pendingProductUrls: string[];
  seenUrls: string[];
  seenNames: string[];
  seenSkus: string[];
  detectedSeller: DetectedSellerOrganization;
  totalDiscoveredUrls: number;
  cumulativeProcessedUrls: number;
  cumulativeValidUnique: number;
  cumulativeDuplicateUrls: number;
  cumulativeDuplicateProducts: number;
  cumulativeNonProductPages: number;
  cumulativeHttpFailures: number;
  cumulativeExtractionFailures: number;
  cumulativeBlockedBySecurity: number;
  failedUrls: Array<{ url: string; reason: string; code: string }>;
  expiresAt: number;
}

const crawlCheckpointStore = new Map<string, StoredCrawlCheckpoint>();

function pruneExpiredCheckpoints(now = Date.now()): void {
  for (const [token, entry] of crawlCheckpointStore.entries()) {
    if (entry.expiresAt <= now) {
      crawlCheckpointStore.delete(token);
    }
  }
  while (crawlCheckpointStore.size > MAX_ACTIVE_CHECKPOINTS) {
    const oldestKey = crawlCheckpointStore.keys().next().value;
    if (!oldestKey) break;
    crawlCheckpointStore.delete(oldestKey);
  }
}

export function clearCrawlCheckpointsForTests(): void {
  crawlCheckpointStore.clear();
  globalOriginRateLimiter.resetForTests();
}

export interface DiscoveredWebsiteProduct {
  name: string;
  brand: string;
  sku: string;
  price: number;
  currency: string;
  description: string;
  images: string[];
  category: string;
  sourceUrl: string;
  inStock: boolean;
  alreadyInCatalog: boolean;
}

export interface WebsiteCrawlCoverageReport {
  targetCount: number;
  shortfall: number;
  stopReason: CrawlStopReason;
  pagesScanned: number;
  pagesAttempted: number;
  pagesSucceeded: number;
  pagesFailed: number;
  outboundRequests: number;
  retryAfterSec: number | null;
  maxPagesBudget: number;
  productUrlsDiscovered: number;
  extractedValidCount: number;
  failedExtractionCount: number;
  uniqueProductCount: number;
  pendingPagesCount: number;
  newCount: number;
  duplicateCount: number;
  inCrawlDuplicatesSkipped: number;
  errorCount: number;
  totalBytesRead: number;
  stopReasons: string[];
  coverageStatus: 'DISCOVERY_COMPLETE' | 'TARGET_REACHED' | 'PARTIAL' | 'BLOCKED' | 'EMPTY';
  fullCatalogVerified: boolean;
}

export interface WebsiteCrawlDeps {
  fetchHtml?: (
    url: string,
    opts?: { budget?: CrawlBudget; rateLimiter?: OriginRateLimiter; signal?: AbortSignal }
  ) => Promise<{ html: string; finalUrl: string; bytesRead?: number }>;
  fetchText?: (
    url: string,
    opts?: Parameters<typeof fetchExternalText>[1]
  ) => Promise<{ text: string; finalUrl: string; bytesRead: number; contentType: string }>;
  findDuplicateByUrl?: (url: string) => boolean;
  sanitizePlainText?: (raw: string, maxLen: number) => string;
  maxDurationMs?: number;
  rateLimiter?: OriginRateLimiter;
  signal?: AbortSignal;
}

export interface WebsiteCrawlOptions {
  url: string;
  discoveryMode?: 'full' | 'target';
  targetCount?: number;
  maxPages?: number;
  maxTotalBytes?: number;
  maxOutboundRequests?: number;
  checkpointToken?: string;
}

export interface WebsiteCrawlResult {
  siteUrl: string;
  pagesScanned: number;
  totalBytesRead: number;
  detectedSeller: DetectedSellerOrganization;
  discoveredProducts: DiscoveredWebsiteProduct[];
  coverageReport: WebsiteCrawlCoverageReport;
  checkpoint: WebsiteCrawlCheckpointInfo;
  urlAccounting: WebsiteCrawlUrlAccounting;
  note: string;
}

const NON_PRODUCT_PATH_RE =
  /\/(login|signin|signup|register|cart|checkout|account|user|search|contact|lien-he|tin-tuc|news|blog|chinh-sach|policy|tuyen-dung|career|huong-dan|guide|faq|about|gioi-thieu|he-thong-cua-hang|tra-cuu|bao-hanh|sitemap)/i;

const TRACKING_QUERY_KEYS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
]);

export function normalizeDiscoveryUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.hash = '';
    for (const key of Array.from(u.searchParams.keys())) {
      if (TRACKING_QUERY_KEYS.has(key.toLowerCase())) {
        u.searchParams.delete(key);
      }
    }
    const qs = u.searchParams.toString();
    const pathClean = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.origin}${pathClean}${qs ? `?${qs}` : ''}`;
  } catch {
    return rawUrl.replace(/#.*$/, '').replace(/\/+$/, '');
  }
}

export function isLikelyProductPath(pathname: string): boolean {
  const p = pathname.toLowerCase();
  if (NON_PRODUCT_PATH_RE.test(p)) return false;
  if (/\/page\/\d+\/?$/i.test(p)) return false;
  if (
    p.includes('/product') ||
    p.includes('/san-pham/') ||
    p.includes('/item/') ||
    p.includes('/shop/') ||
    p.includes('/p/') ||
    p.includes('/sp/')
  ) {
    // Reject bare category roots like `/san-pham/` or `/products/`
    const trimmed = p.replace(/\/+$/, '');
    if (trimmed === '/product' || trimmed === '/products' || trimmed === '/san-pham' || trimmed === '/shop') {
      return false;
    }
    return true;
  }
  if (/^\/[a-z0-9]+-[a-z0-9-]+\.html$/i.test(p)) {
    const slug = p.slice(1, -5);
    if (/\d/.test(slug)) return true;
  }
  return false;
}

export function isLikelyCategoryPath(pathname: string): boolean {
  const p = pathname.toLowerCase();
  if (NON_PRODUCT_PATH_RE.test(p)) return false;
  const trimmed = p.replace(/\/+$/, '');
  return (
    trimmed === '/san-pham' ||
    trimmed === '/products' ||
    trimmed === '/shop' ||
    /^\/[a-z0-9-]+\.html$/i.test(p) ||
    p.includes('/category') ||
    p.includes('/danh-muc') ||
    p.includes('/collections/')
  );
}

export function isLikelyPaginationUrl(urlObj: URL, relAttr = ''): boolean {
  if (/\bnext\b/i.test(relAttr)) return true;
  const p = urlObj.pathname.toLowerCase();
  if (/\/page\/\d+\/?$/i.test(p)) return true;
  const pageParam = urlObj.searchParams.get('page') || urlObj.searchParams.get('p') || urlObj.searchParams.get('paged');
  if (pageParam && /^\d+$/.test(pageParam) && Number(pageParam) >= 2) return true;
  return false;
}

function defaultSanitizePlainText(raw: string, maxLen: number): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function validateTargetCount(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_TARGET_PRODUCTS;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < MIN_TARGET_PRODUCTS || num > MAX_TARGET_PRODUCTS) {
    const err = new Error(
      `Số lượng sản phẩm cần lấy (targetCount) phải là số nguyên từ ${MIN_TARGET_PRODUCTS} đến ${MAX_TARGET_PRODUCTS}.`
    ) as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }
  return num;
}

/**
 * Target-based, bounded, SSRF-safe website product crawler (Phase 1).
 * - Stops immediately upon reaching `targetCount` valid unique products (`TARGET_REACHED`).
 * - Supports Homepage, Category (+ HTML pagination `?page=N`, `/page/N`, `rel="next"`), Sitemap, and Product Detail.
 * - Strictly distinguishes `TARGET_REACHED`, `SOURCE_EXHAUSTED`, `RESOURCE_LIMIT`, `ACCESS_BLOCKED`, and `NETWORK_ERROR`.
 */
export async function crawlWebsiteForProducts(
  options: WebsiteCrawlOptions,
  deps?: WebsiteCrawlDeps
): Promise<WebsiteCrawlResult> {
  pruneExpiredCheckpoints();
  const discoveryMode: 'full' | 'target' =
    options.discoveryMode === 'full' ? 'full' : 'target';
  const targetCount = validateTargetCount(options.targetCount);
  const requestedMaxPages =
    options.maxPages !== undefined ? Math.max(1, Math.min(MAX_CRAWL_PAGES_CAP, Number(options.maxPages))) : undefined;
  const maxPages = requestedMaxPages ?? Math.min(MAX_CRAWL_PAGES_CAP, Math.max(15, targetCount + 12));
  const maxTotalBytes = options.maxTotalBytes ?? MAX_TARGET_CRAWL_BYTES;
  const maxDurationMs = deps?.maxDurationMs ?? MAX_CRAWL_DURATION_MS;
  const startedAt = Date.now();

  const rateLimiter = deps?.rateLimiter ?? globalOriginRateLimiter;
  const signal = deps?.signal;
  const budget = createCrawlBudget(maxTotalBytes, options.maxOutboundRequests);

  const fetchHtml: typeof fetchExternalProductHtml = async (targetUrl, opts) => {
    if (!deps?.fetchHtml) {
      return fetchExternalProductHtml(targetUrl, { ...opts, rateLimiter, signal });
    }
    const targetOrigin = new URL(targetUrl).origin;
    let releasePermit: (() => void) | null = null;
    if (
      typeof budget.maxOutboundRequests === 'number' &&
      budget.maxOutboundRequests > 0 &&
      (budget.outboundRequests ?? 0) >= budget.maxOutboundRequests
    ) {
      throw new ExternalFetchError(
        `Đã chạm giới hạn số lượt gửi request (${budget.maxOutboundRequests}).`,
        'TOTAL_BUDGET_LIMIT'
      );
    }
    try {
      releasePermit = await rateLimiter.acquire(targetOrigin, signal);
    } catch (rlErr) {
      if (rlErr instanceof OriginRateLimitError) {
        throw new ExternalFetchError(rlErr.message, rlErr.code, {
          statusCode: rlErr.statusCode,
          retryAfterSec: rlErr.retryAfterSec,
        });
      }
      throw rlErr;
    }
    budget.outboundRequests = (budget.outboundRequests ?? 0) + 1;
    try {
      const r = await deps.fetchHtml(targetUrl, { ...opts, rateLimiter, signal });
      return { html: r.html, finalUrl: r.finalUrl, bytesRead: r.bytesRead ?? 0 };
    } catch (err) {
      if (err instanceof ExternalFetchError && (err.code === 'HTTP_429' || err.code === 'CAPTCHA_BLOCKED')) {
        rateLimiter.markBlocked(targetOrigin, err.code, err.message, err.retryAfterSec ?? null);
      }
      throw err;
    } finally {
      releasePermit();
    }
  };

  const fetchText: typeof fetchExternalText = async (targetUrl, opts) => {
    if (!deps?.fetchText) {
      return fetchExternalText(targetUrl, { ...opts, rateLimiter, signal });
    }
    const targetOrigin = new URL(targetUrl).origin;
    let releasePermit: (() => void) | null = null;
    if (
      typeof budget.maxOutboundRequests === 'number' &&
      budget.maxOutboundRequests > 0 &&
      (budget.outboundRequests ?? 0) >= budget.maxOutboundRequests
    ) {
      throw new ExternalFetchError(
        `Đã chạm giới hạn số lượt gửi request (${budget.maxOutboundRequests}).`,
        'TOTAL_BUDGET_LIMIT'
      );
    }
    try {
      releasePermit = await rateLimiter.acquire(targetOrigin, signal);
    } catch (rlErr) {
      if (rlErr instanceof OriginRateLimitError) {
        throw new ExternalFetchError(rlErr.message, rlErr.code, {
          statusCode: rlErr.statusCode,
          retryAfterSec: rlErr.retryAfterSec,
        });
      }
      throw rlErr;
    }
    budget.outboundRequests = (budget.outboundRequests ?? 0) + 1;
    try {
      return await deps.fetchText(targetUrl, { ...opts, rateLimiter, signal });
    } catch (err) {
      if (err instanceof ExternalFetchError && (err.code === 'HTTP_429' || err.code === 'CAPTCHA_BLOCKED')) {
        rateLimiter.markBlocked(targetOrigin, err.code, err.message, err.retryAfterSec ?? null);
      }
      throw err;
    } finally {
      releasePermit();
    }
  };

  const findDup = deps?.findDuplicateByUrl ?? (() => false);
  const sanitize = deps?.sanitizePlainText ?? defaultSanitizePlainText;

  const stopReasons: string[] = [];
  let pagesAttempted = 0;
  let pagesSucceeded = 0;
  let pagesFailed = 0;
  let pageErrors = 0;
  let blockedErrors = 0;
  let networkErrors = 0;
  let nonProductPages = 0;
  let extractionFailures = 0;
  let duplicateUrlCount = 0;
  let duplicateProductCount = 0;
  let inCrawlDuplicatesSkipped = 0;
  let hitResourceLimit = false;
  let circuitBreakerCode: 'HTTP_429' | 'CAPTCHA_BLOCKED' | null = null;
  let circuitBreakerRetryAfterSec: number | null = null;
  const blockedOrDeferredUrls: string[] = [];
  const failedUrls: Array<{ url: string; reason: string; code: string }> = [];

  const isOverDeadline = () => Date.now() - startedAt >= maxDurationMs;

  const discovered: DiscoveredWebsiteProduct[] = [];
  const seenUrls = new Set<string>();
  const seenNames = new Set<string>();
  const seenSkus = new Set<string>();

  const pushCandidate = (
    draft: ReturnType<typeof extractProductFromHtml>,
    urlKey: string,
    categoryHint = '',
    brandHint = ''
  ): 'added' | 'duplicate_url' | 'duplicate_product' | 'invalid' => {
    if (discovered.length >= targetCount) return 'invalid';
    const cleanName = sanitize(draft.name || '', 180);
    if (!cleanName || cleanName.length < 2) return 'invalid';
    const normUrl = normalizeDiscoveryUrl(urlKey);
    const normName = cleanName.toLowerCase();
    const cleanSku = sanitize(draft.sku || '', 80);
    const normSku = cleanSku.toLowerCase();

    if (seenUrls.has(normUrl)) {
      duplicateUrlCount++;
      inCrawlDuplicatesSkipped++;
      return 'duplicate_url';
    }
    if (seenNames.has(normName) || (normSku && seenSkus.has(normSku))) {
      duplicateProductCount++;
      inCrawlDuplicatesSkipped++;
      return 'duplicate_product';
    }

    seenUrls.add(normUrl);
    seenNames.add(normName);
    if (normSku) seenSkus.add(normSku);

    discovered.push({
      name: cleanName,
      brand: sanitize(brandHint, 80),
      sku: cleanSku,
      price: typeof draft.price === 'number' && Number.isFinite(draft.price) && draft.price > 0 ? draft.price : 0,
      currency: draft.currency || 'VND',
      description: sanitize(draft.description || '', 1200),
      images: Array.isArray(draft.images) ? draft.images.slice(0, 4) : [],
      category: sanitize(categoryHint, 80),
      sourceUrl: normUrl,
      inStock: draft.inStock ?? true,
      alreadyInCatalog: Boolean(findDup(normUrl)),
    });
    return 'added';
  };

  const candidateLinks: string[] = [];
  const categoryLinks: string[] = [];
  const paginationLinks: string[] = [];
  const seenLinks = new Set<string>();

  const maxPaginationLinks = Math.min(50, Math.max(15, Math.ceil(targetCount / 8)));
  const maxCategoryLinks = 15;

  const collectLinksFromHtml = (html: string, baseUrl: string, origin: string, maxCollect: number) => {
    // Check <link rel="next" href="..."> first
    const linkNextMatches = html.matchAll(/<link[^>]+rel=["'][^"']*next[^"']*["'][^>]+href=["']([^"']+)["']/gi);
    for (const m of linkNextMatches) {
      try {
        const absUrl = new URL(m[1].trim(), baseUrl);
        if (absUrl.origin !== origin) continue;
        const cleaned = normalizeDiscoveryUrl(absUrl.toString());
        if (!seenLinks.has(cleaned) && paginationLinks.length < maxPaginationLinks) {
          seenLinks.add(cleaned);
          paginationLinks.push(cleaned);
        }
      } catch {}
    }

    const aTagMatches = html.matchAll(/<a\s+([^>]+)>/gi);
    for (const m of aTagMatches) {
      if (candidateLinks.length >= maxCollect && categoryLinks.length >= maxCategoryLinks && paginationLinks.length >= maxPaginationLinks) break;
      const attrs = m[1];
      const hrefMatch = /href=["']([^"']+)["']/i.exec(attrs);
      if (!hrefMatch) continue;
      const relMatch = /rel=["']([^"']+)["']/i.exec(attrs);
      const href = hrefMatch[1].trim();
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
        continue;
      }
      try {
        const absUrl = new URL(href, baseUrl);
        if (absUrl.origin !== origin) continue;
        const cleaned = normalizeDiscoveryUrl(absUrl.toString());
        if (seenLinks.has(cleaned)) continue;

        if (isLikelyPaginationUrl(absUrl, relMatch?.[1] || '')) {
          if (paginationLinks.length < maxPaginationLinks) {
            seenLinks.add(cleaned);
            paginationLinks.push(cleaned);
          }
        } else if (isLikelyProductPath(absUrl.pathname)) {
          if (candidateLinks.length < maxCollect) {
            seenLinks.add(cleaned);
            candidateLinks.push(cleaned);
          }
        } else if (isLikelyCategoryPath(absUrl.pathname)) {
          if (categoryLinks.length < maxCategoryLinks) {
            seenLinks.add(cleaned);
            categoryLinks.push(cleaned);
          }
        }
      } catch {}
    }
  };

  const extractInlineJsonLdProducts = (html: string, pageUrl: string, origin: string) => {
    const pageCat = extractBreadcrumbCategoryFromHtml(html);
    const ldMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    for (const m of ldMatches) {
      if (discovered.length >= targetCount) break;
      try {
        const parsedLd = JSON.parse(m[1].trim());
        const nodes: Array<Record<string, unknown>> = Array.isArray(parsedLd)
          ? parsedLd
          : Array.isArray(parsedLd?.['@graph'])
            ? parsedLd['@graph']
            : [parsedLd];
        for (const node of nodes) {
          if (discovered.length >= targetCount) break;
          if (!node || typeof node !== 'object') continue;
          if (node['@type'] === 'Product' && typeof node.name === 'string') {
            const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
            const rawPrice = Number((offers as Record<string, unknown> | undefined)?.price ?? (offers as Record<string, unknown> | undefined)?.lowPrice ?? 0);
            const rawImg = Array.isArray(node.image) ? node.image[0] : node.image;
            const rawImgStr = typeof rawImg === 'string' ? rawImg : (rawImg as { url?: string } | undefined)?.url || '';
            let resolvedImg = '';
            if (rawImgStr) {
              try {
                const uImg = new URL(rawImgStr, pageUrl);
                if (uImg.protocol === 'http:' || uImg.protocol === 'https:') resolvedImg = uImg.toString();
              } catch {}
            }
            let itemUrl = pageUrl;
            if (typeof node.url === 'string') {
              try {
                const parsedItem = new URL(node.url, pageUrl);
                if (parsedItem.protocol === 'http:' || parsedItem.protocol === 'https:') itemUrl = parsedItem.toString();
              } catch {}
            }
            const nodeCat = typeof node.category === 'string' ? node.category : pageCat;
            pushCandidate(
              {
                name: node.name,
                sku: typeof node.sku === 'string' ? node.sku : '',
                price: Number.isFinite(rawPrice) ? rawPrice : 0,
                currency:
                  typeof (offers as Record<string, unknown> | undefined)?.priceCurrency === 'string'
                    ? String((offers as Record<string, unknown>).priceCurrency)
                    : 'VND',
                description: typeof node.description === 'string' ? node.description : '',
                images: resolvedImg ? [resolvedImg] : [],
                videoUrl: '',
                sourceUrl: itemUrl,
                inStock: true,
                extractionMethod: 'json-ld',
                warnings: [],
              },
              itemUrl,
              nodeCat
            );
          } else if (node['@type'] === 'ItemList' && Array.isArray(node.itemListElement)) {
            for (const el of node.itemListElement) {
              const u = typeof el?.url === 'string' ? el.url : typeof el?.item?.url === 'string' ? el.item.url : '';
              if (u) {
                try {
                  const abs = normalizeDiscoveryUrl(new URL(u, pageUrl).toString());
                  if (new URL(abs).origin === origin && !seenLinks.has(abs)) {
                    seenLinks.add(abs);
                    candidateLinks.push(abs);
                  }
                } catch {}
              }
            }
          }
        }
      } catch {}
    }
  };

  const discoverProductLinksFromSitemap = async (origin: string, limit: number): Promise<string[]> => {
    const found: string[] = [];
    const sitemapUrls: string[] = [];
    const cachedRobots = rateLimiter.getCachedRobots(origin);
    if (cachedRobots) {
      if (cachedRobots.disallowAll) {
        throw new ExternalFetchError(
          'Website nguồn không cho phép thu thập tự động theo robots.txt (Disallow: /).',
          'HTTP_403',
          { statusCode: 403 }
        );
      }
      for (const line of cachedRobots.text.split(/\r?\n/)) {
        const sm = /^sitemap:\s*(https?:\/\/\S+)/i.exec(line.trim());
        if (sm && sm[1]) {
          try {
            const smUrl = new URL(sm[1]);
            if (smUrl.origin === origin) sitemapUrls.push(smUrl.toString());
          } catch {}
        }
      }
    } else {
      try {
        const robots = await fetchText(`${origin}/robots.txt`, {
          maxBytes: 200_000,
          budget,
          accept: 'text/plain,*/*;q=0.5',
          allowedContentTypes: ['text/plain', 'text/html'],
          checkCaptcha: false,
          resourceLabel: 'robots.txt',
        });
        const parsedRobots = rateLimiter.setCachedRobots(origin, robots.text);
        if (parsedRobots.disallowAll) {
          throw new ExternalFetchError(
            'Website nguồn không cho phép thu thập tự động theo robots.txt (Disallow: /).',
            'HTTP_403',
            { statusCode: 403 }
          );
        }
        for (const line of robots.text.split(/\r?\n/)) {
          const sm = /^sitemap:\s*(https?:\/\/\S+)/i.exec(line.trim());
          if (sm && sm[1]) {
            try {
              const smUrl = new URL(sm[1]);
              if (smUrl.origin === origin) sitemapUrls.push(smUrl.toString());
            } catch {}
          }
        }
      } catch (err) {
        if (err instanceof ExternalFetchError && (err.code === 'HTTP_429' || err.code === 'CAPTCHA_BLOCKED' || err.code === 'HTTP_403')) {
          throw err;
        }
      }
    }
    if (sitemapUrls.length === 0) {
      sitemapUrls.push(`${origin}/sitemap.xml`);
    }

    const inspectXml = async (xmlUrl: string, depth: number) => {
      if (found.length >= limit || depth > 2 || isOverDeadline()) return;
      try {
        let xmlText = rateLimiter.getCachedSitemap(xmlUrl);
        if (xmlText === null) {
          const xmlRes = await fetchText(xmlUrl, {
            maxBytes: MAX_SITEMAP_BYTES,
            budget,
            accept: 'application/xml,text/xml,*/*;q=0.5',
            allowedContentTypes: ['xml', 'text/plain'],
            checkCaptcha: false,
            resourceLabel: 'sitemap XML',
          });
          xmlText = xmlRes.text;
          rateLimiter.setCachedSitemap(xmlUrl, xmlText);
        }
        const locs = [...xmlText.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
        const childSitemaps = locs.filter((u) => /\.xml(\?|$)/i.test(u));
        if (childSitemaps.length > 0) {
          const preferred = childSitemaps.filter((u) => /product|san-pham/i.test(u));
          const toVisit = (preferred.length > 0 ? preferred : childSitemaps).slice(0, 5);
          for (const child of toVisit) {
            if (found.length >= limit) break;
            try {
              if (new URL(child).origin === origin) await inspectXml(child, depth + 1);
            } catch {}
          }
          return;
        }
        for (const loc of locs) {
          if (found.length >= limit) break;
          try {
            const u = new URL(loc);
            if (u.origin !== origin) continue;
            const cleaned = normalizeDiscoveryUrl(u.toString());
            if (seenLinks.has(cleaned)) continue;
            if (isLikelyProductPath(u.pathname)) {
              seenLinks.add(cleaned);
              found.push(cleaned);
            }
          } catch {}
        }
      } catch {}
    };

    await inspectXml(sitemapUrls[0], 0);
    return found;
  };

  // 0. Check if resuming from a safe continuation checkpoint
  let rootHtml = '';
  let finalUrl = options.url.trim();
  let rootOversizedFallback = false;
  let rootOrigin = '';
  let detectedSeller: DetectedSellerOrganization;
  let batchIndex = 1;
  let activeCheckpoint: StoredCrawlCheckpoint | null = null;

  if (options.checkpointToken && options.checkpointToken.trim()) {
    const token = options.checkpointToken.trim();
    const stored = crawlCheckpointStore.get(token);
    if (!stored || stored.expiresAt <= Date.now()) {
      crawlCheckpointStore.delete(token);
      throw new ExternalFetchError(
        'Phiên tiếp tục quét (checkpoint) đã hết hạn hoặc không hợp lệ. Vui lòng quét lại từ đầu.',
        'HTTP_ERROR',
        { statusCode: 410 }
      );
    }
    activeCheckpoint = stored;
    crawlCheckpointStore.delete(token); // consume old token; re-issue if still pending
    finalUrl = stored.siteUrl;
    rootOrigin = stored.rootOrigin;
    detectedSeller = stored.detectedSeller;
    batchIndex = stored.batchIndex + 1;
    for (const u of stored.seenUrls) seenUrls.add(u);
    for (const n of stored.seenNames) seenNames.add(n);
    for (const s of stored.seenSkus) seenSkus.add(s);
    for (const u of stored.pendingProductUrls) {
      if (!seenUrls.has(normalizeDiscoveryUrl(u))) {
        candidateLinks.push(u);
      }
    }
  } else {
    // 1. Fetch landing URL
    try {
      const rootRes = await fetchHtml(finalUrl, { budget });
      rootHtml = rootRes.html;
      finalUrl = rootRes.finalUrl;
      pagesAttempted = 1;
      pagesSucceeded = 1;
    } catch (rootErr) {
      if (rootErr instanceof ExternalFetchError && rootErr.code === 'SIZE_LIMIT') {
        rootOversizedFallback = true;
        finalUrl = new URL(finalUrl).toString();
        stopReasons.push('homepage_oversized_sitemap_fallback');
      } else {
        throw rootErr;
      }
    }

    seenLinks.add(normalizeDiscoveryUrl(finalUrl));
    rootOrigin = new URL(finalUrl).origin;
    detectedSeller = rootHtml
      ? extractSellerOrganizationFromHtml(rootHtml, finalUrl)
      : extractSellerOrganizationFromHtml('', finalUrl);
  }

  const applySellerDetection = (htmlSample: string, sampleUrl: string) => {
    if (detectedSeller.confidence === 'verified' && detectedSeller.name) return;
    const next = extractSellerOrganizationFromHtml(htmlSample, sampleUrl);
    if (next.name && (next.confidence === 'verified' || !detectedSeller.name)) {
      detectedSeller = next;
    }
  };

  const maxCollectLinks = Math.max(targetCount * 2, 40);

  if (!activeCheckpoint) {
    if (rootHtml) {
      extractInlineJsonLdProducts(rootHtml, finalUrl, rootOrigin);
      if (discovered.length < targetCount) {
        collectLinksFromHtml(rootHtml, finalUrl, rootOrigin, maxCollectLinks);
      }
    }

    // 2. Follow HTML pagination pages (?page=2, /page/2, rel="next") if target not reached yet
    let paginationIdx = 0;
    while (
      discovered.length < targetCount &&
      candidateLinks.length + discovered.length < targetCount + 10 &&
      paginationIdx < paginationLinks.length
    ) {
      if (pagesAttempted >= maxPages) {
        hitResourceLimit = true;
        stopReasons.push(`max_pages_limit:${maxPages}`);
        break;
      }
      if (budget.totalBytesRead >= budget.maxTotalBytes) {
        hitResourceLimit = true;
        stopReasons.push(`byte_budget_limit:${budget.maxTotalBytes}`);
        break;
      }
      if (isOverDeadline()) {
        hitResourceLimit = true;
        stopReasons.push(`duration_limit:${maxDurationMs}`);
        break;
      }
      const nextPageUrl = paginationLinks[paginationIdx++];
      pagesAttempted++;
      try {
        const pageRes = await fetchHtml(nextPageUrl, { budget });
        pagesSucceeded++;
        extractInlineJsonLdProducts(pageRes.html, pageRes.finalUrl, rootOrigin);
        if (discovered.length < targetCount) {
          collectLinksFromHtml(pageRes.html, pageRes.finalUrl, rootOrigin, maxCollectLinks);
        }
      } catch (err) {
        pagesFailed++;
        pageErrors++;
        if (err instanceof ExternalFetchError && (err.code === 'HTTP_403' || err.code === 'HTTP_429' || err.code === 'CAPTCHA_BLOCKED')) {
          blockedErrors++;
          if (err.code === 'HTTP_429' || err.code === 'CAPTCHA_BLOCKED') {
            circuitBreakerCode = err.code;
            circuitBreakerRetryAfterSec = err.retryAfterSec ?? null;
            break;
          }
        } else {
          networkErrors++;
        }
      }
    }

    // 3. Expand category pages if we still don't have enough candidate URLs to reach targetCount
    if (!circuitBreakerCode && discovered.length < targetCount && candidateLinks.length + discovered.length < targetCount && categoryLinks.length > 0) {
      for (const catUrl of categoryLinks.slice(0, maxCategoryLinks)) {
        if (discovered.length >= targetCount || candidateLinks.length + discovered.length >= targetCount + 10) break;
        if (pagesAttempted >= maxPages - 1) {
          hitResourceLimit = true;
          stopReasons.push(`max_pages_limit:${maxPages}`);
          break;
        }
        if (budget.totalBytesRead >= budget.maxTotalBytes || isOverDeadline()) {
          hitResourceLimit = true;
          break;
        }
        pagesAttempted++;
        try {
          const catRes = await fetchHtml(catUrl, { budget });
          pagesSucceeded++;
          extractInlineJsonLdProducts(catRes.html, catRes.finalUrl, rootOrigin);
          if (discovered.length < targetCount) {
            collectLinksFromHtml(catRes.html, catRes.finalUrl, rootOrigin, maxCollectLinks);
          }
        } catch (err) {
          pagesFailed++;
          pageErrors++;
          if (err instanceof ExternalFetchError && (err.code === 'HTTP_429' || err.code === 'CAPTCHA_BLOCKED')) {
            blockedErrors++;
            circuitBreakerCode = err.code;
            circuitBreakerRetryAfterSec = err.retryAfterSec ?? null;
            break;
          }
        }
      }
    }

    // 4. Sitemap fallback if still short of targetCount
    if (!circuitBreakerCode && discovered.length < targetCount && candidateLinks.length + discovered.length < targetCount && !hitResourceLimit) {
      const needed = Math.max(targetCount * 2 - candidateLinks.length, targetCount);
      try {
        const sitemapProducts = await discoverProductLinksFromSitemap(rootOrigin, needed);
        for (const smLink of sitemapProducts) {
          if (candidateLinks.length >= maxCollectLinks) break;
          candidateLinks.push(smLink);
        }
      } catch (err) {
        if (err instanceof ExternalFetchError && (err.code === 'HTTP_429' || err.code === 'CAPTCHA_BLOCKED')) {
          blockedErrors++;
          circuitBreakerCode = err.code;
          circuitBreakerRetryAfterSec = err.retryAfterSec ?? null;
        } else if (err instanceof ExternalFetchError && err.code === 'HTTP_403') {
          throw err;
        }
      }
    }
  }

  // 5. Fetch candidate product detail pages with bounded concurrency (<= 2 per origin + shared rate limiter)
  let processedCandidates = 0;
  let nextIdx = 0;
  for (let idx = 0; idx < candidateLinks.length; ) {
    if (circuitBreakerCode || discovered.length >= targetCount) break;
    if (pagesAttempted >= maxPages) {
      hitResourceLimit = true;
      stopReasons.push(`max_pages_limit:${maxPages}`);
      break;
    }
    if (
      typeof budget.maxOutboundRequests === 'number' &&
      budget.maxOutboundRequests > 0 &&
      (budget.outboundRequests ?? 0) >= budget.maxOutboundRequests
    ) {
      hitResourceLimit = true;
      stopReasons.push(`outbound_request_limit:${budget.maxOutboundRequests}`);
      break;
    }
    if (budget.totalBytesRead >= budget.maxTotalBytes) {
      hitResourceLimit = true;
      stopReasons.push(`byte_budget_limit:${budget.maxTotalBytes}`);
      break;
    }
    if (isOverDeadline()) {
      hitResourceLimit = true;
      stopReasons.push(`duration_limit:${maxDurationMs}`);
      break;
    }

    const remainingTarget = targetCount - discovered.length;
    const remainingPages = maxPages - pagesAttempted;
    const waveSize = Math.max(1, Math.min(DETAIL_FETCH_CONCURRENCY, remainingTarget, remainingPages));
    const wave = candidateLinks.slice(idx, idx + waveSize);
    idx += wave.length;
    nextIdx = idx;

    const results = await Promise.allSettled(
      wave.map((link) => fetchHtml(link, { budget }))
    );

    for (let wi = 0; wi < results.length; wi++) {
      const r = results[wi];
      const requestedLink = wave[wi];
      if (r.status === 'fulfilled') {
        processedCandidates++;
        pagesAttempted++;
        pagesSucceeded++;
        const sub = r.value;
        applySellerDetection(sub.html, sub.finalUrl);
        const subDraft = extractProductFromHtml(sub.html, sub.finalUrl);
        const subCat = extractBreadcrumbCategoryFromHtml(sub.html, subDraft.name);
        const subBrand = extractProductBrandFromHtml(sub.html);
        const subPath = new URL(sub.finalUrl).pathname.replace(/\/+$/, '');
        const isRootLanding = !subPath || subPath === '/';
        if (
          subDraft.extractionMethod === 'json-ld' ||
          subDraft.price > 0 ||
          (!isRootLanding && subDraft.extractionMethod === 'opengraph' && subDraft.images.length > 0)
        ) {
          const outcome = pushCandidate(subDraft, sub.finalUrl, subCat, subBrand);
          if (outcome === 'invalid') {
            extractionFailures++;
            if (failedUrls.length < 50) {
              failedUrls.push({ url: requestedLink, reason: 'INVALID_PRODUCT_DATA', code: 'EXTRACTION_FAILED' });
            }
          }
        } else {
          nonProductPages++;
        }
        if (discovered.length >= targetCount) {
          for (let rem = wi + 1; rem < wave.length; rem++) {
            blockedOrDeferredUrls.push(wave[rem]);
          }
          break;
        }
      } else {
        pagesAttempted++;
        pagesFailed++;
        pageErrors++;
        const err = r.reason;
        const code = err instanceof ExternalFetchError ? err.code : 'NETWORK_ERROR';
        const reason = err instanceof Error ? err.message : String(err);
        if (err instanceof ExternalFetchError && (err.code === 'HTTP_403' || err.code === 'HTTP_429' || err.code === 'CAPTCHA_BLOCKED' || err.code === 'SSRF_BLOCKED')) {
          blockedErrors++;
        } else {
          networkErrors++;
        }
        if (failedUrls.length < 50) {
          failedUrls.push({ url: requestedLink, reason: reason.slice(0, 160), code });
        }
        if (err instanceof ExternalFetchError && (err.code === 'HTTP_429' || err.code === 'CAPTCHA_BLOCKED')) {
          circuitBreakerCode = err.code;
          circuitBreakerRetryAfterSec = err.retryAfterSec ?? null;
          stopReasons.push(err.code);
          // Preserve this blocked URL AND all remaining wave items (including un-processed fulfilled/rejected after it)
          blockedOrDeferredUrls.push(requestedLink);
          for (let rem = wi + 1; rem < wave.length; rem++) {
            const remRes = results[rem];
            if (remRes.status !== 'fulfilled') {
              blockedOrDeferredUrls.push(wave[rem]);
            }
          }
          break;
        }
        if (err instanceof ExternalFetchError && err.code === 'TOTAL_BUDGET_LIMIT') {
          hitResourceLimit = true;
          stopReasons.push('TOTAL_BUDGET_LIMIT');
          blockedOrDeferredUrls.push(requestedLink);
          for (let rem = wi + 1; rem < wave.length; rem++) {
            if (results[rem].status !== 'fulfilled') {
              blockedOrDeferredUrls.push(wave[rem]);
            }
          }
          break;
        }
        processedCandidates++;
      }
    }
  }

  // 6. Fallback: landing page itself is a single product page
  if (!activeCheckpoint && discovered.length === 0 && rootHtml) {
    const rootDraft = extractProductFromHtml(rootHtml, finalUrl);
    const rootCat = extractBreadcrumbCategoryFromHtml(rootHtml, rootDraft.name);
    const rootBrand = extractProductBrandFromHtml(rootHtml);
    if (
      rootDraft.name &&
      rootDraft.name.trim().length >= 2 &&
      (rootDraft.extractionMethod === 'json-ld' || rootDraft.price > 0 || (rootDraft.extractionMethod === 'opengraph' && rootDraft.images.length > 0))
    ) {
      pushCandidate(rootDraft, finalUrl, rootCat, rootBrand);
    }
  }

  if (discovered.length === 0 && rootOversizedFallback) {
    throw new ExternalFetchError(
      'Trang chủ vượt quá giới hạn dung lượng an toàn (3.5 MB) và không tìm thấy sản phẩm công khai trong sitemap.',
      'SIZE_LIMIT'
    );
  }

  const pendingProductUrls =
    discovered.length >= targetCount
      ? []
      : Array.from(
          new Set(
            [...blockedOrDeferredUrls, ...candidateLinks.slice(nextIdx)].filter(
              (u) => !seenUrls.has(normalizeDiscoveryUrl(u))
            )
          )
        );
  const pagesScanned = pagesAttempted;
  const outboundRequests = budget.outboundRequests ?? pagesAttempted;

  const totalDiscoveredUrls = activeCheckpoint
    ? activeCheckpoint.totalDiscoveredUrls
    : candidateLinks.length;
  const cumulativeProcessedUrls = (activeCheckpoint?.cumulativeProcessedUrls ?? 0) + processedCandidates;
  const cumulativeValidUnique = (activeCheckpoint?.cumulativeValidUnique ?? 0) + discovered.length;
  const cumulativeDuplicateUrls = (activeCheckpoint?.cumulativeDuplicateUrls ?? 0) + duplicateUrlCount;
  const cumulativeDuplicateProducts = (activeCheckpoint?.cumulativeDuplicateProducts ?? 0) + duplicateProductCount;
  const cumulativeNonProductPages = (activeCheckpoint?.cumulativeNonProductPages ?? 0) + nonProductPages;
  const cumulativeHttpFailures = (activeCheckpoint?.cumulativeHttpFailures ?? 0) + networkErrors;
  const cumulativeExtractionFailures = (activeCheckpoint?.cumulativeExtractionFailures ?? 0) + extractionFailures;
  const cumulativeBlockedBySecurity = (activeCheckpoint?.cumulativeBlockedBySecurity ?? 0) + blockedErrors;
  const cumulativeFailedUrls = [
    ...(activeCheckpoint?.failedUrls ?? []),
    ...failedUrls,
  ].slice(0, 50);

  // Persist bounded in-memory continuation checkpoint if pending product URLs remain
  let checkpoint: WebsiteCrawlCheckpointInfo = {
    hasMore: false,
    checkpointToken: null,
    batchIndex,
    pendingPagesCount: 0,
    expiresAt: null,
  };
  if (pendingProductUrls.length > 0) {
    const nextToken = `chk-${randomBytes(12).toString('hex')}`;
    const expiresAt = Date.now() + CHECKPOINT_TTL_MS;
    crawlCheckpointStore.set(nextToken, {
      token: nextToken,
      siteUrl: finalUrl,
      rootOrigin,
      batchIndex,
      discoveryMode,
      pendingProductUrls,
      seenUrls: Array.from(seenUrls),
      seenNames: Array.from(seenNames),
      seenSkus: Array.from(seenSkus),
      detectedSeller,
      totalDiscoveredUrls,
      cumulativeProcessedUrls,
      cumulativeValidUnique,
      cumulativeDuplicateUrls,
      cumulativeDuplicateProducts,
      cumulativeNonProductPages,
      cumulativeHttpFailures,
      cumulativeExtractionFailures,
      cumulativeBlockedBySecurity,
      failedUrls: cumulativeFailedUrls,
      expiresAt,
    });
    pruneExpiredCheckpoints();
    checkpoint = {
      hasMore: true,
      checkpointToken: nextToken,
      batchIndex,
      pendingPagesCount: pendingProductUrls.length,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  // Classify exact semantic stopReason (never mark DISCOVERY_COMPLETE when pending URLs or circuit breaker remain!)
  const effectiveMode = activeCheckpoint?.discoveryMode ?? discoveryMode;
  let stopReason: CrawlStopReason;
  if (circuitBreakerCode === 'HTTP_429') {
    stopReason = 'RATE_LIMITED';
  } else if (circuitBreakerCode === 'CAPTCHA_BLOCKED') {
    stopReason = 'ACCESS_BLOCKED';
  } else if (discovered.length >= targetCount) {
    stopReason = 'TARGET_REACHED';
  } else if (hitResourceLimit || pendingProductUrls.length > 0) {
    stopReason = 'RESOURCE_LIMIT';
  } else if (blockedErrors > 0 && cumulativeValidUnique === 0) {
    stopReason = 'ACCESS_BLOCKED';
  } else if (networkErrors > 0 && cumulativeValidUnique === 0 && pageErrors === candidateLinks.length && candidateLinks.length > 0) {
    stopReason = 'NETWORK_ERROR';
  } else if (effectiveMode === 'full' && cumulativeValidUnique > 0) {
    stopReason = 'DISCOVERY_COMPLETE';
  } else {
    stopReason = 'SOURCE_EXHAUSTED';
  }

  const shortfall = Math.max(0, targetCount - cumulativeValidUnique);
  const duplicateCount = discovered.filter((d) => d.alreadyInCatalog).length;
  const newCount = discovered.length - duplicateCount;
  const uniqueStopReasons = Array.from(new Set([...stopReasons, stopReason]));
  const fullCatalogVerified =
    !circuitBreakerCode &&
    pendingProductUrls.length === 0 &&
    !hitResourceLimit &&
    (stopReason === 'DISCOVERY_COMPLETE' || (effectiveMode === 'full' && cumulativeValidUnique > 0));

  const coverageStatus: WebsiteCrawlCoverageReport['coverageStatus'] =
    circuitBreakerCode && discovered.length === 0
      ? 'BLOCKED'
      : pendingProductUrls.length > 0 || hitResourceLimit || Boolean(circuitBreakerCode)
        ? 'PARTIAL'
        : stopReason === 'DISCOVERY_COMPLETE'
          ? 'DISCOVERY_COMPLETE'
          : discovered.length >= targetCount
            ? 'TARGET_REACHED'
            : cumulativeValidUnique > 0
              ? 'PARTIAL'
              : 'EMPTY';

  const reasonLabelMap: Record<CrawlStopReason, string> = {
    TARGET_REACHED: `Đã đạt đủ mục tiêu ${discovered.length}/${targetCount} SP`,
    DISCOVERY_COMPLETE: `Hoàn tất quét 100% danh mục (${cumulativeValidUnique} SP hợp lệ / ${totalDiscoveredUrls} URL)`,
    SOURCE_EXHAUSTED: `Website chỉ có ${discovered.length}/${targetCount} SP hợp lệ (thiếu ${shortfall} SP)`,
    RESOURCE_LIMIT: `Dừng tạm tại ${cumulativeValidUnique}/${totalDiscoveredUrls || targetCount} SP do chạm giới hạn tài nguyên crawl an toàn (còn ${pendingProductUrls.length} URL chờ quét tiếp)`,
    RATE_LIMITED: `Website nguồn giới hạn tần suất (HTTP 429)${circuitBreakerRetryAfterSec !== null ? ` · Retry-After: ${circuitBreakerRetryAfterSec}s` : ''} (còn ${pendingProductUrls.length} URL được giữ trong checkpoint)`,
    ACCESS_BLOCKED: `Bị website nguồn chặn truy cập (403/429/CAPTCHA)`,
    NETWORK_ERROR: `Lỗi kết nối mạng / timeout khi quét website`,
  };

  return {
    siteUrl: finalUrl,
    pagesScanned,
    totalBytesRead: budget.totalBytesRead,
    detectedSeller,
    discoveredProducts: discovered,
    coverageReport: {
      targetCount,
      shortfall,
      stopReason,
      pagesScanned,
      pagesAttempted,
      pagesSucceeded,
      pagesFailed,
      outboundRequests,
      retryAfterSec: circuitBreakerRetryAfterSec,
      maxPagesBudget: maxPages,
      productUrlsDiscovered: totalDiscoveredUrls,
      extractedValidCount: discovered.length,
      failedExtractionCount: extractionFailures + pageErrors,
      uniqueProductCount: cumulativeValidUnique,
      pendingPagesCount: pendingProductUrls.length,
      newCount,
      duplicateCount,
      inCrawlDuplicatesSkipped,
      errorCount: pageErrors,
      totalBytesRead: budget.totalBytesRead,
      stopReasons: uniqueStopReasons,
      coverageStatus,
      fullCatalogVerified,
    },
    checkpoint,
    urlAccounting: {
      totalDiscoveredUrls,
      processedUrls: cumulativeProcessedUrls,
      pendingUrls: pendingProductUrls.length,
      validUniqueProducts: cumulativeValidUnique,
      duplicateUrls: cumulativeDuplicateUrls,
      duplicateProducts: cumulativeDuplicateProducts,
      nonProductPages: cumulativeNonProductPages,
      httpFailures: cumulativeHttpFailures,
      extractionFailures: cumulativeExtractionFailures,
      blockedBySecurity: cumulativeBlockedBySecurity,
      failedUrls: cumulativeFailedUrls,
    },
    note: `${reasonLabelMap[stopReason]} · Quét ${pagesScanned}/${maxPages} trang · Trùng bỏ qua: ${inCrawlDuplicatesSkipped} · ${(budget.totalBytesRead / (1024 * 1024)).toFixed(2)} MB.`,
  };
}
