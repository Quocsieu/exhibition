import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { V28ProductAssetLifecycleService } from '../services/v28ProductAssetLifecycleService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import {
  optimizeImageBufferToWebP,
  V28ProductImageService,
} from '../services/v28ProductImageService.js';
import { V28ImageAssetWorker } from '../services/v28ImageAssetWorker.js';

async function makePngBuffer(width: number, height: number, alpha = false): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: alpha ? 4 : 3,
      background: alpha ? { r: 20, g: 140, b: 220, alpha: 0.5 } : { r: 200, g: 80, b: 40 },
    },
  })
    .png()
    .toBuffer();
}

describe('Phase 2 — Image Download, Sharp WebP Optimization & Image Worker', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let imageDir: string;
  let store: LocalDiskProductImageStore;
  let imageService: V28ProductImageService;
  let worker: V28ImageAssetWorker;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase2-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'test.db'));
    imageDir = path.join(tmpDir, 'images');
    store = new LocalDiskProductImageStore(imageDir);
    imageService = new V28ProductImageService(store);
    worker = new V28ImageAssetWorker(db, imageService);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('G2.01-G2.02: sharp optimizes >1024px to <=1024px WebP, preserves aspect ratio & alpha, does not upscale small images, and rejects corrupt/HTML bytes', async () => {
    const bigPng = await makePngBuffer(2048, 1024, true);
    const bigRes = await optimizeImageBufferToWebP(bigPng);
    expect(bigRes.ok).toBe(true);
    expect(bigRes.width).toBe(1024);
    expect(bigRes.height).toBe(512);
    expect(bigRes.hasAlpha).toBe(true);

    const smallPng = await makePngBuffer(240, 120, false);
    const smallRes = await optimizeImageBufferToWebP(smallPng);
    expect(smallRes.ok).toBe(true);
    expect(smallRes.width).toBe(240);
    expect(smallRes.height).toBe(120);

    const htmlBuf = Buffer.from('<html><body>not an image</body></html>', 'utf-8');
    const htmlIngest = await imageService.ingestImageUrl(
      'https://cdn.example.com/fake.png',
      {
        validateUrl: async (u) => ({ url: new URL(u), resolvedAddresses: ['93.184.216.34'] }),
        fetchFn: async () => new Response(htmlBuf, { status: 200, headers: { 'content-type': 'text/html' } }),
      },
      { optimizeToWebp: true }
    );
    expect(htmlIngest.ok).toBe(false);
    expect(htmlIngest.errorCode).toBe('UNSUPPORTED_CONTENT');
  });

  it('G2.03-G2.06: worker enforces concurrency<=2, deduplicates identical images, handles transient retry and permanent failure gracefully', async () => {
    const company = db.createCompany({ name: 'Img Co', slug: 'img-co' });
    const lifecycle = new V28ProductAssetLifecycleService(db);
    const sharedPng = await makePngBuffer(1600, 800, true);
    const secondaryPng = await makePngBuffer(600, 600, false);

    const p1 = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP 1',
      sku: 'IMG-1',
      price: 10000,
      currency: 'VND',
      description: 'Desc 1',
      images: ['https://cdn.example.com/shared.png', 'https://cdn.example.com/sec.png'],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });
    const p2 = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP 2',
      sku: 'IMG-2',
      price: 20000,
      currency: 'VND',
      description: 'Desc 2',
      images: ['https://cdn.example.com/shared.png'],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });
    const pTransient = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP Retry',
      sku: 'IMG-RETRY',
      price: 30000,
      currency: 'VND',
      description: 'Desc 3',
      images: ['https://cdn.example.com/flaky.png'],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });
    const pPermFail = db.createProduct({
      companyId: company.id,
      boothId: null,
      name: 'SP Bad',
      sku: 'IMG-BAD',
      price: 40000,
      currency: 'VND',
      description: 'Desc 4',
      images: ['http://127.0.0.1/private.png'],
      videoUrl: '',
      modelUrl: '',
      sourceUrl: '',
      contactUrl: '',
      inStock: true,
      status: 'active',
    });

    lifecycle.enqueueIntentsForProductChange({ product: p1 });
    lifecycle.enqueueIntentsForProductChange({ product: p2 });
    lifecycle.enqueueIntentsForProductChange({ product: pTransient });
    lifecycle.enqueueIntentsForProductChange({ product: pPermFail });

    let flakyCalls = 0;
    const summary1 = await worker.processPendingBatch({
      companyId: company.id,
      limit: 10,
      concurrency: 2,
      backoffBaseMs: 1,
      deps: {
        validateUrl: async (raw) => {
          const u = new URL(raw);
          if (u.hostname === '127.0.0.1') {
            throw new Error('SSRF private IP blocked');
          }
          return { url: u, resolvedAddresses: ['93.184.216.34'] };
        },
        fetchFn: async (url) => {
          const s = String(url);
          await new Promise((r) => setTimeout(r, 15));
          if (s.includes('flaky.png')) {
            flakyCalls++;
            if (flakyCalls === 1) {
              return new Response('unavailable', { status: 503 });
            }
            return new Response(new Uint8Array(sharedPng), { status: 200 });
          }
          if (s.includes('sec.png')) {
            return new Response(new Uint8Array(secondaryPng), { status: 200 });
          }
          return new Response(new Uint8Array(sharedPng), { status: 200 });
        },
      },
    });

    expect(summary1.maxObservedConcurrency).toBeLessThanOrEqual(2);
    expect(summary1.succeeded).toBe(2);
    expect(summary1.retried).toBe(1);
    expect(summary1.failed).toBe(1);

    // Deduplication: p1 and p2 share exact same stored WebP URL
    const p1After = db.getProductById(p1.id)!;
    const p2After = db.getProductById(p2.id)!;
    expect(p1After.images[0]).toMatch(/^\/api\/v28\/product-images\/[a-f0-9]{16}\.webp$/);
    expect(p1After.images[1]).toMatch(/^\/api\/v28\/product-images\/[a-f0-9]{16}\.webp$/);
    expect(p2After.images[0]).toBe(p1After.images[0]);

    // Permanent failure leaves product active
    const pBadAfter = db.getProductById(pPermFail.id)!;
    expect(pBadAfter.status).toBe('active');

    // Retry pass succeeds on pTransient
    await new Promise((r) => setTimeout(r, 10));
    const summary2 = await worker.processPendingBatch({
      companyId: company.id,
      limit: 10,
      concurrency: 2,
      backoffBaseMs: 1,
      deps: {
        validateUrl: async (raw) => ({ url: new URL(raw), resolvedAddresses: ['93.184.216.34'] }),
        fetchFn: async () => new Response(new Uint8Array(sharedPng), { status: 200 }),
      },
    });
    expect(summary2.succeeded).toBe(1);
    const pTransientAfter = db.getProductById(pTransient.id)!;
    expect(pTransientAfter.images[0]).toMatch(/\.webp$/);
  });
});
