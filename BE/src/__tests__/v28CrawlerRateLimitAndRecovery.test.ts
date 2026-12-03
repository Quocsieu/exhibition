import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  OriginRateLimiter,
  OriginRateLimitError,
  parseRetryAfterSec,
  parseRobotsDisallowAll,
} from '../integrations/originRateLimiter.js';
import { ExternalFetchError } from '../integrations/productAdapter.js';
import {
  clearCrawlCheckpointsForTests,
  crawlWebsiteForProducts,
} from '../services/v28WebsiteCrawlerService.js';

function makeProductHtml(id: number) {
  return `<!doctype html><html><head>
    <title>SP ${id}</title>
    <script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: `Sản phẩm OCOP ${id}`,
      sku: `OCOP-${id}`,
      image: `https://mock.example.com/img-${id}.webp`,
      description: `Mô tả chi tiết sản phẩm ${id}`,
      offers: { '@type': 'Offer', price: 120000 + id * 1000, priceCurrency: 'VND' },
    })}</script>
  </head><body><h1>Sản phẩm ${id}</h1></body></html>`;
}

function makeCatalogHtml(count: number) {
  const links = Array.from({ length: count }, (_, i) => `<a href="/san-pham/sp-${i + 1}">SP ${i + 1}</a>`).join('');
  return `<!doctype html><html><head><title>Catalog</title></head><body>${links}</body></html>`;
}

describe('Phases R1–R7 — Global Per-Origin Rate Limiter, Accounting, Circuit Breaker & Checkpoint Recovery', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    clearCrawlCheckpointsForTests();
    for (const d of tmpDirs.splice(0)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('1–5. Enforces rolling 40 req/60s window, minSpacing 1600ms, maxConcurrency 2, shared across concurrent jobs, and isolates distinct origins', async () => {
    let fakeNow = 1_000_000;
    const limiter = new OriginRateLimiter({
      maxRequestsPerWindow: 40,
      windowMs: 60_000,
      maxConcurrency: 2,
      minSpacingMs: 1_600,
      now: () => fakeNow,
      sleep: async (ms) => {
        fakeNow += ms;
      },
    });

    let inFlightA = 0;
    let maxInFlightA = 0;
    const startTimesA: number[] = [];

    // Two concurrent jobs sharing origin A attempting 45 requests total
    const runJob = async (count: number) => {
      for (let i = 0; i < count; i++) {
        const rel = await limiter.acquire('https://origin-a.example.com');
        const acquiredAt = fakeNow;
        try {
          inFlightA++;
          maxInFlightA = Math.max(maxInFlightA, inFlightA);
          startTimesA.push(acquiredAt);
        } finally {
          inFlightA--;
          rel();
        }
      }
    };

    await Promise.all([runJob(25), runJob(20)]);

    expect(startTimesA).toHaveLength(45);
    const sortedTimes = limiter.getRecentTimestamps('https://origin-a.example.com');
    expect(sortedTimes.length).toBeGreaterThan(0);
    expect(sortedTimes.length).toBeLessThanOrEqual(40);
    expect(maxInFlightA).toBeLessThanOrEqual(2);
    // Verify spacing >= 1600ms for sequential acquisitions
    for (let i = 1; i < sortedTimes.length; i++) {
      expect(sortedTimes[i] - sortedTimes[i - 1]).toBeGreaterThanOrEqual(1_600);
    }
    // Verify no rolling 60s window ever had > 40 requests
    for (let i = 0; i < sortedTimes.length; i++) {
      const windowCount = sortedTimes.filter((t) => t > sortedTimes[i] - 60_000 && t <= sortedTimes[i]).length;
      expect(windowCount).toBeLessThanOrEqual(40);
    }

    // Independent origin B is NOT blocked by origin A
    const tBeforeB = fakeNow;
    const relB = await limiter.acquire('https://origin-b.example.com');
    relB();
    expect(fakeNow).toBe(tBeforeB);
  });

  it('6. AbortSignal cancels waiting acquire cleanly without leaking concurrency permits', async () => {
    let fakeNow = 2_000_000;
    const limiter = new OriginRateLimiter({
      maxRequestsPerWindow: 40,
      maxConcurrency: 1,
      minSpacingMs: 1_600,
      now: () => fakeNow,
      sleep: async (ms, sig) => {
        if (sig?.aborted) throw new DOMException('Aborted', 'AbortError');
        fakeNow += ms;
      },
    });

    const rel1 = await limiter.acquire('https://abort.example.com');
    const ac = new AbortController();
    ac.abort();
    await expect(limiter.acquire('https://abort.example.com', ac.signal)).rejects.toThrow();
    rel1();
    expect(limiter.getOriginStatus('https://abort.example.com').inFlight).toBe(0);
  });

  it('7–11. Parses Retry-After (seconds & HTTP-date), persists circuit breaker across restart, and blocks without Retry-After', async () => {
    const nowMs = Date.UTC(2026, 11, 2, 12, 0, 0);
    expect(parseRetryAfterSec('120', nowMs)).toBe(120);
    expect(parseRetryAfterSec(new Date(nowMs + 90_000).toUTCString(), nowMs)).toBe(90);
    expect(parseRetryAfterSec(null, nowMs)).toBeNull();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-rl-persist-'));
    tmpDirs.push(tmpDir);
    const stateFile = path.join(tmpDir, 'origin_state.json');

    let fakeNow = nowMs;
    const l1 = new OriginRateLimiter({ now: () => fakeNow, stateFilePath: stateFile });
    l1.markBlocked('https://rate.example.com', 'HTTP_429', 'Rate limited', null);

    // Simulate process restart by constructing a new OriginRateLimiter with same stateFilePath
    fakeNow += 120_000; // Even after 120s, missing Retry-After must NOT auto-expire
    const l2 = new OriginRateLimiter({ now: () => fakeNow, stateFilePath: stateFile });
    expect(() => l2.getOriginStatus('https://rate.example.com')).not.toThrow();
    expect(l2.getOriginStatus('https://rate.example.com').blocked).toBe(true);
    await expect(l2.acquire('https://rate.example.com')).rejects.toBeInstanceOf(OriginRateLimitError);
  });

  it('12–16. Enforces maxPages across failed/429 requests, breaks immediately on HTTP 429, preserves all 118 pending URLs, and never reports false DISCOVERY_COMPLETE', async () => {
    let fakeNow = 3_000_000;
    const limiter = new OriginRateLimiter({
      maxRequestsPerWindow: 40,
      maxConcurrency: 2,
      minSpacingMs: 0,
      now: () => fakeNow,
      sleep: async (ms) => {
        fakeNow += ms;
      },
    });

    const requestedUrls: string[] = [];
    let reqCount = 0;

    const res = await crawlWebsiteForProducts(
      { url: 'https://shop144.example.com/', discoveryMode: 'full', targetCount: 300, maxPages: 40 },
      {
        rateLimiter: limiter,
        fetchHtml: async (url) => {
          reqCount++;
          requestedUrls.push(url);
          if (reqCount > 27) {
            throw new ExternalFetchError('HTTP 429 Too Many Requests (Retry-After: 180)', 'HTTP_429', {
              statusCode: 429,
              retryAfterSec: 180,
            });
          }
          if (url === 'https://shop144.example.com/') {
            return { html: makeCatalogHtml(144), finalUrl: url, bytesRead: 4000 };
          }
          const m = /sp-(\d+)/.exec(url);
          return { html: makeProductHtml(Number(m?.[1] || 1)), finalUrl: url, bytesRead: 2000 };
        },
        fetchText: async (url) => ({ text: '', finalUrl: url, bytesRead: 0, contentType: 'text/plain' }),
      }
    );

    // Must stop IMMEDIATELY on first wave hitting 429 (1 root + 1 robots + 1 sitemap + 26 ok + 2 in-wave 429 = 31, NOT 147!)
    expect(res.coverageReport.outboundRequests).toBeLessThanOrEqual(31);
    expect(res.coverageReport.stopReason).toBe('RATE_LIMITED');
    expect(res.coverageReport.stopReason).not.toBe('DISCOVERY_COMPLETE');
    expect(res.coverageReport.retryAfterSec).toBe(180);
    expect(res.coverageReport.fullCatalogVerified).toBe(false);
    expect(res.discoveredProducts).toHaveLength(26);
    expect(res.checkpoint.hasMore).toBe(true);
    expect(res.checkpoint.pendingPagesCount).toBe(118);
    expect(res.checkpoint.checkpointToken).toBeTruthy();

    // Clear block (simulating authorized access restoration) and resume from checkpoint:
    // Must crawl ONLY the 118 remaining URLs, zero re-fetches of the 26 already discovered!
    limiter.clearOriginBlock('https://shop144.example.com');
    const fetchedAfterResume: string[] = [];
    const resumed = await crawlWebsiteForProducts(
      { url: '', checkpointToken: res.checkpoint.checkpointToken!, discoveryMode: 'full', targetCount: 300, maxPages: 200 },
      {
        rateLimiter: limiter,
        fetchHtml: async (url) => {
          fetchedAfterResume.push(url);
          const m = /sp-(\d+)/.exec(url);
          return { html: makeProductHtml(Number(m?.[1] || 1)), finalUrl: url, bytesRead: 2000 };
        },
        fetchText: async (url) => ({ text: '', finalUrl: url, bytesRead: 0, contentType: 'text/plain' }),
      }
    );

    expect(fetchedAfterResume).toHaveLength(118);
    expect(resumed.discoveredProducts).toHaveLength(118);
    expect(resumed.checkpoint.hasMore).toBe(false);
    expect(resumed.coverageReport.stopReason).toBe('DISCOVERY_COMPLETE');
    // Zero overlap with the first 26 products
    const first26Urls = new Set(res.discoveredProducts.map((p) => p.sourceUrl));
    expect(resumed.discoveredProducts.every((p) => !first26Urls.has(p.sourceUrl))).toBe(true);
  });

  it('17–20. Stops immediately on WAF challenge, caches robots.txt/sitemap.xml, and honors robots.txt Disallow: /', async () => {
    const limiter = new OriginRateLimiter({ maxRequestsPerWindow: 40, minSpacingMs: 0 });
    expect(parseRobotsDisallowAll('User-agent: *\nDisallow: /')).toBe(true);
    expect(parseRobotsDisallowAll('User-agent: *\nAllow: /')).toBe(false);

    limiter.setCachedRobots('https://robots-deny.example.com', 'User-agent: *\nDisallow: /');
    await expect(
      crawlWebsiteForProducts(
        { url: 'https://robots-deny.example.com/', targetCount: 5 },
        {
          rateLimiter: limiter,
          fetchHtml: async (url) => ({ html: '<html><body>No inline products</body></html>', finalUrl: url, bytesRead: 50 }),
          fetchText: async (url) => ({ text: '', finalUrl: url, bytesRead: 0, contentType: 'text/plain' }),
        }
      )
    ).rejects.toMatchObject({ code: 'HTTP_403' });

    // WAF challenge in detail wave triggers ACCESS_BLOCKED circuit breaker without retry storm
    let wafCalls = 0;
    const wafRes = await crawlWebsiteForProducts(
      { url: 'https://waf.example.com/', discoveryMode: 'full', targetCount: 50, maxPages: 40 },
      {
        rateLimiter: limiter,
        fetchHtml: async (url) => {
          wafCalls++;
          if (url === 'https://waf.example.com/') {
            return { html: makeCatalogHtml(10), finalUrl: url, bytesRead: 500 };
          }
          throw new ExternalFetchError('WAF PoW Challenge', 'CAPTCHA_BLOCKED');
        },
        fetchText: async (url) => ({ text: '', finalUrl: url, bytesRead: 0, contentType: 'text/plain' }),
      }
    );
    expect(wafCalls).toBeLessThanOrEqual(3); // 1 root + max 2 concurrent wave items
    expect(wafRes.coverageReport.stopReason).toBe('ACCESS_BLOCKED');
    expect(wafRes.checkpoint.hasMore).toBe(true);
    expect(wafRes.checkpoint.pendingPagesCount).toBe(10);
  });
});
