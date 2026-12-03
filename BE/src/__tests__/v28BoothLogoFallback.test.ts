import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { ExpoDatabase } from '../database/db.js';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createApp } from '../server.js';

describe('Grand Expo V28 — Booth Logo Proxy Negative Cache, SVG Fallback & SSRF Guard', () => {
  it('returns neutral SVG fallback on upstream 404, negative-caches without retrying, and preserves SSRF 403 guard', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-logo-fallback-'));
    const legacyDb = new ExpoDatabase(path.join(tmpDir, 'legacy.db'));
    const v28Db = new V28CatalogDatabase(path.join(tmpDir, 'v28.db'));
    const app = createApp(legacyDb, '*', undefined, v28Db);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}/api/v28`;

    const origFetch = globalThis.fetch;
    let upstreamLogoCalls = 0;

    try {
      // Get active world first
      const activeRes = await origFetch(`${base}/exhibitions/active`);
      expect(activeRes.status).toBe(200);
      const activeData = (await activeRes.json()) as {
        world: { ownerCompanyId: string; booths: Array<{ boothId: string }> };
      };
      const boothId = activeData.world.booths[0].boothId;
      const companyId = activeData.world.ownerCompanyId;

      // 1. Set dead external logo URL on all companies & booths in test DB so activeWorld resolves it
      v28Db.getConnection().prepare('UPDATE companies SET logo_url = ?').run('https://example.com/dead-logo.png');
      v28Db.getConnection().prepare('UPDATE booths SET logo_url = ?').run('https://example.com/dead-logo.png');
      const app2 = createApp(legacyDb, '*', undefined, v28Db);
      const server2 = http.createServer(app2);
      await new Promise<void>((resolve) => server2.listen(0, '127.0.0.1', () => resolve()));
      const addr2 = server2.address() as { port: number };
      const base2 = `http://127.0.0.1:${addr2.port}/api/v28`;

      // Mock fetch only for the external logo URL (let localhost pass through)
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (urlStr === 'https://example.com/dead-logo.png') {
          upstreamLogoCalls++;
          return new Response('<html>404</html>', {
            status: 404,
            headers: { 'content-type': 'text/html' },
          });
        }
        return origFetch(input, init);
      });

      // First request -> fetches upstream once, gets 404, returns neutral SVG fallback
      const res1 = await origFetch(`${base2}/booths/${boothId}/logo`);
      expect(res1.status).toBe(200);
      expect(res1.headers.get('content-type')).toContain('image/svg+xml');
      expect(res1.headers.get('x-logo-fallback')).toBe('neutral-svg');
      const svgText = await res1.text();
      expect(svgText).toContain('<svg');
      expect(upstreamLogoCalls).toBe(1);

      // Second request -> served from negative cache WITHOUT calling upstream fetch again
      const res2 = await origFetch(`${base2}/booths/${boothId}/logo`);
      expect(res2.status).toBe(200);
      expect(res2.headers.get('x-logo-fallback')).toBe('neutral-svg');
      expect(upstreamLogoCalls).toBe(1);

      // 2. SSRF protection -> private/loopback URL must still return 403
      v28Db.getConnection().prepare('UPDATE companies SET logo_url = ?').run('http://127.0.0.1:4000/secret-logo.png');
      v28Db.getConnection().prepare('UPDATE booths SET logo_url = ?').run('http://127.0.0.1:4000/secret-logo.png');
      const app3 = createApp(legacyDb, '*', undefined, v28Db);
      const server3 = http.createServer(app3);
      await new Promise<void>((resolve) => server3.listen(0, '127.0.0.1', () => resolve()));
      const addr3 = server3.address() as { port: number };
      const ssrfRes = await origFetch(`http://127.0.0.1:${addr3.port}/api/v28/booths/${boothId}/logo`);
      expect(ssrfRes.status).toBe(403);
      server3.close();
      server2.close();
    } finally {
      vi.restoreAllMocks();
      server.close();
      v28Db.close();
      legacyDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
