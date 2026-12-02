import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { extractBreadcrumbCategoryFromHtml } from '../integrations/productAdapter.js';
import {
  clearCrawlCheckpointsForTests,
  crawlWebsiteForProducts,
} from '../services/v28WebsiteCrawlerService.js';
import { issueAdminToken } from '../middleware/adminAuth.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';

function makeTrienLamProductHtml(
  id: number,
  category: string,
  opts?: { name?: string; sku?: string; price?: number; breadcrumbMode?: 'two-item' | 'three-item' | 'home-only' | 'none' }
) {
  const name = opts?.name ?? `Đặc sản tuyển chọn Sản phẩm #${id}`;
  const sku = opts?.sku ?? `TLS-${String(id).padStart(3, '0')}`;
  const price = opts?.price ?? 150_000 + id * 1000;
  const mode = opts?.breadcrumbMode ?? 'two-item';

  let breadcrumbScript = '';
  if (mode === 'two-item') {
    breadcrumbScript = `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: category, item: `https://demo-expo.example/danh-muc/cat-${id}` },
        { '@type': 'ListItem', position: 2, name, item: `https://demo-expo.example/san-pham/sp-${id}` },
      ],
    })}</script>`;
  } else if (mode === 'three-item') {
    breadcrumbScript = `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, item: { name: 'Trang chủ' } },
        { '@type': 'ListItem', position: 2, item: { name: category } },
        { '@type': 'ListItem', position: 3, item: { name } },
      ],
    })}</script>`;
  } else if (mode === 'home-only') {
    breadcrumbScript = `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: 'https://demo-expo.example/' },
        { '@type': 'ListItem', position: 2, name, item: `https://demo-expo.example/san-pham/sp-${id}` },
      ],
    })}</script>`;
  }

  return `<html><head>
    <script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Triển lãm Nông Sản Demo',
      url: 'https://demo-expo.example',
    })}</script>
    ${breadcrumbScript}
    <script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name,
      sku,
      description: `Mô tả chi tiết sản phẩm nông sản #${id}`,
      image: [`https://demo-expo.example/images/sp-${id}.webp`],
      offers: { '@type': 'Offer', price: String(price), priceCurrency: 'VND', availability: 'https://schema.org/InStock' },
    })}</script>
  </head><body><h1>${name}</h1></body></html>`;
}

describe('Item 8 — Full Website Import Coverage & Data Integrity Closure', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let server: Server;
  let baseUrl: string;
  let adminToken: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-item8-'));
    const audioDir = path.join(tmpDir, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });
    db = new V28CatalogDatabase(path.join(tmpDir, 'item8.db'));
    adminToken = issueAdminToken('admin');

    const ttsService = new MultiProviderTtsService();
    const audioCache = new V28AudioCacheService(db, new LocalAudioStorageAdapter(audioDir), ttsService);
    const exhService = new V28ExhibitionService(db);
    exhService.ensureDefaultExhibition(20);

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/v28', createV28ApiRoutes(db, exhService, undefined, audioCache));

    await new Promise<void>((resolve) => {
      server = createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    clearCrawlCheckpointsForTests();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (db) {
      db.close();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('7–8. Extracts authentic category from 2-item & 3-item BreadcrumbList and safely returns empty when unknown (never mirrors product name)', () => {
    const html2 = makeTrienLamProductHtml(1, 'Sản phẩm OCOP', {
      name: 'Đặc sản tuyển chọn Trà Tân Cương Hoàng Bình',
      breadcrumbMode: 'two-item',
    });
    expect(extractBreadcrumbCategoryFromHtml(html2, 'Đặc sản tuyển chọn Trà Tân Cương Hoàng Bình')).toBe('Sản phẩm OCOP');
    expect(extractBreadcrumbCategoryFromHtml(html2)).toBe('Sản phẩm OCOP');

    const html3 = makeTrienLamProductHtml(2, 'Nông nghiệp', {
      name: 'Mận hậu sấy dẻo Mộc Châu',
      breadcrumbMode: 'three-item',
    });
    expect(extractBreadcrumbCategoryFromHtml(html3, 'Mận hậu sấy dẻo Mộc Châu')).toBe('Nông nghiệp');

    // Home + ProductName only -> MUST NOT mirror product name or fabricate a category
    const htmlHomeOnly = makeTrienLamProductHtml(3, '', {
      name: 'Mật ong hoa nhãn Hưng Yên',
      breadcrumbMode: 'home-only',
    });
    expect(extractBreadcrumbCategoryFromHtml(htmlHomeOnly, 'Mật ong hoa nhãn Hưng Yên')).toBe('');

    // No breadcrumb or category metadata at all -> safely unclassified ('')
    const htmlNone = makeTrienLamProductHtml(4, '', {
      name: 'Cà phê Robusta Đắk Lắk',
      breadcrumbMode: 'none',
    });
    expect(extractBreadcrumbCategoryFromHtml(htmlNone, 'Cà phê Robusta Đắk Lắk')).toBe('');
  });

  it('4–6. Continues discovery safely past duration limit via checkpoint without losing pending URLs, re-fetching processed URLs, or creating duplicates', async () => {
    clearCrawlCheckpointsForTests();
    const totalItems = 24;
    const links = Array.from({ length: totalItems }, (_, i) => `<a href="/san-pham/sp-${i + 1}">SP ${i + 1}</a>`).join('\n');
    const routes: Record<string, string> = {
      'https://demo-expo.example/': `<html><body>${links}</body></html>`,
    };
    for (let i = 1; i <= totalItems; i++) {
      const cat = i <= 12 ? 'Sản phẩm OCOP' : 'Nông nghiệp';
      routes[`https://demo-expo.example/san-pham/sp-${i}`] = makeTrienLamProductHtml(i, cat);
    }

    const fetchCounts = new Map<string, number>();
    const makeSlowMockFetch = (delayMs: number) => async (url: string) => {
      fetchCounts.set(url, (fetchCounts.get(url) ?? 0) + 1);
      await new Promise((r) => setTimeout(r, delayMs));
      const html = routes[url];
      if (!html) throw new Error(`404 ${url}`);
      return { html, finalUrl: url, bytesRead: Buffer.byteLength(html, 'utf8') };
    };

    // Batch 1: short duration limit (25ms) forces partial stop after first wave (8 of 24)
    const batch1 = await crawlWebsiteForProducts(
      { url: 'https://demo-expo.example/', discoveryMode: 'full', targetCount: 1800 },
      { fetchHtml: makeSlowMockFetch(15), maxDurationMs: 25 }
    );
    expect(batch1.coverageReport.stopReason).toBe('RESOURCE_LIMIT');
    expect(batch1.coverageReport.coverageStatus).toBe('PARTIAL');
    expect(batch1.coverageReport.fullCatalogVerified).toBe(false);
    expect(batch1.checkpoint.hasMore).toBe(true);
    expect(batch1.checkpoint.checkpointToken).toBeTruthy();
    expect(batch1.checkpoint.pendingPagesCount).toBeGreaterThan(0);
    expect(batch1.discoveredProducts.length + batch1.checkpoint.pendingPagesCount).toBe(totalItems);

    // Continue batches until checkpoint.hasMore === false
    const allProducts = [...batch1.discoveredProducts];
    let token = batch1.checkpoint.checkpointToken;
    let lastBatch = batch1;
    let guard = 0;
    while (token && guard < 10) {
      guard++;
      lastBatch = await crawlWebsiteForProducts(
        { url: 'https://demo-expo.example/', discoveryMode: 'full', targetCount: 1800, checkpointToken: token },
        { fetchHtml: makeSlowMockFetch(1), maxDurationMs: 5000 }
      );
      allProducts.push(...lastBatch.discoveredProducts);
      token = lastBatch.checkpoint.hasMore ? lastBatch.checkpoint.checkpointToken : null;
    }

    expect(lastBatch.checkpoint.hasMore).toBe(false);
    expect(lastBatch.checkpoint.pendingPagesCount).toBe(0);
    expect(lastBatch.coverageReport.stopReason).toBe('DISCOVERY_COMPLETE');
    expect(lastBatch.coverageReport.fullCatalogVerified).toBe(true);

    // 100% of 24 products extracted with ZERO duplicates and ZERO re-fetches of product pages
    expect(allProducts).toHaveLength(totalItems);
    const uniqueUrls = new Set(allProducts.map((p) => p.sourceUrl));
    expect(uniqueUrls.size).toBe(totalItems);
    for (let i = 1; i <= totalItems; i++) {
      expect(fetchCounts.get(`https://demo-expo.example/san-pham/sp-${i}`)).toBe(1);
    }

    // Categories grouped accurately (12 OCOP, 12 Nông nghiệp) and never mirror product name
    const ocopCount = allProducts.filter((p) => p.category === 'Sản phẩm OCOP').length;
    const agriCount = allProducts.filter((p) => p.category === 'Nông nghiệp').length;
    expect(ocopCount).toBe(12);
    expect(agriCount).toBe(12);
    expect(allProducts.some((p) => p.category === p.name)).toBe(false);
  });

  it('1–3, 9–11. Preview creates zero DB records, audio-estimate computes N×2 read-only, company persists ONLY on confirmed import, and G2/Published isolation hold', async () => {
    const countTable = (table: string) =>
      Number((db.getConnection().prepare(`SELECT COUNT(*) as c FROM ${table}`).get() as { c: number }).c);
    const getPublishedVersionId = () =>
      ((db.getConnection().prepare(`SELECT id FROM exhibition_versions WHERE status='published' LIMIT 1`).get() as { id?: string } | undefined)?.id) ?? null;

    const companiesBefore = countTable('companies');
    const productsBefore = countTable('products');
    const jobsBefore = countTable('audio_batch_jobs');
    const publishedBefore = getPublishedVersionId();

    // Preview read-only check on audio-estimate for 5 valid products
    const previewProducts = Array.from({ length: 5 }, (_, i) => ({
      name: `Sản phẩm OCOP Test #${i + 1}`,
      description: `Mô tả chi tiết sản phẩm đặc sản vùng miền số ${i + 1}`,
      price: 180_000 + i * 10_000,
      currency: 'VND',
      category: 'Sản phẩm OCOP',
      sourceUrl: `https://new-seller.example/san-pham/sp-${i + 1}`,
      images: [],
    }));

    const estRes = await fetch(`${baseUrl}/api/v28/imports/website/audio-estimate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ products: previewProducts }),
    });
    expect(estRes.status).toBe(200);
    const estJson = (await estRes.json()) as { totalProducts: number; totalAudioIdentities: number; totalAudioNeeded: number };
    expect(estJson.totalProducts).toBe(5);
    expect(estJson.totalAudioIdentities).toBe(10); // 5 × 2 voices
    expect(estJson.totalAudioNeeded).toBe(10);

    // Zero DB writes after estimate
    expect(countTable('companies')).toBe(companiesBefore);
    expect(countTable('products')).toBe(productsBefore);
    expect(countTable('audio_batch_jobs')).toBe(jobsBefore);

    // Calling findOrCreateCompanyByWebsite with allowCreate: false (the preview path) MUST NOT insert a company
    const previewMatch = db.findOrCreateCompanyByWebsite({
      name: 'HTX Đặc Sản Chưa Lưu',
      canonicalDomain: 'new-seller.example',
      websiteUrl: 'https://new-seller.example',
      allowCreate: false,
    });
    expect(previewMatch.company).toBeNull();
    expect(previewMatch.created).toBe(false);
    expect(countTable('companies')).toBe(companiesBefore);

    // Confirm import WITH confirmCreateCompany: true + autoPrepareAudio: true (budget unconfirmed -> deferred paused, 0 TTS calls)
    const batchRes = await fetch(`${baseUrl}/api/v28/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        confirmCreateCompany: true,
        detectedCompany: {
          companyName: 'HTX Đặc Sản Chưa Lưu',
          canonicalDomain: 'new-seller.example',
          websiteUrl: 'https://new-seller.example',
        },
        autoPrepareAudio: true,
        audioBudgetConfirmed: false,
        products: previewProducts,
      }),
    });
    expect(batchRes.status).toBe(201);
    const batchJson = (await batchRes.json()) as {
      createdCount: number;
      audioPipeline?: { job?: { status: string; totalItems: number } };
    };
    expect(batchJson.createdCount).toBe(5);
    // Company now persisted ONLY on confirmed import
    expect(countTable('companies')).toBe(companiesBefore + 1);
    expect(countTable('products')).toBe(productsBefore + 5);
    // G2 deferred paused job (0 real TTS calls, 5 × 2 = 10 items)
    expect(batchJson.audioPipeline?.job?.status).toBe('paused');
    expect(batchJson.audioPipeline?.job?.totalItems).toBe(10);
    // Published exhibition untouched
    expect(getPublishedVersionId()).toBe(publishedBefore);
  });
});
