import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { describe, expect, it } from 'vitest';
import { ExpoDatabase } from '../database/db.js';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createApp } from '../server.js';

describe('Grand Expo V28 Phase H4 — Draft/Published Preview API Security & Context Isolation', () => {
  it('enforces Published-only public access, 401 unauthorized Draft, 404 invalid previewVersionId, and 200 Admin Draft Preview audio/consultation', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-h4-preview-'));
    const legacyDb = new ExpoDatabase(path.join(tmpDir, 'legacy.db'));
    const v28Db = new V28CatalogDatabase(path.join(tmpDir, 'v28.db'));
    const app = createApp(legacyDb, '*', undefined, v28Db);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}/api/v28`;

    try {
      // 1. Admin login (demo-admin)
      const loginRes = await fetch(`http://127.0.0.1:${addr.port}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: process.env.ADMIN_USERNAME || 'demo-admin',
          password: process.env.ADMIN_PASSWORD || 'demo-expo-2026',
        }),
      });
      expect(loginRes.status).toBe(200);
      const { token } = (await loginRes.json()) as { token: string };
      const authH = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

      // 2. Check Published world & create a new Draft with a new product/booth not in Published
      const pubRes = await fetch(`${base}/exhibitions/active`);
      expect(pubRes.status).toBe(200);
      const pubData = (await pubRes.json()) as { world: { versionId: string; booths: Array<{ boothId: string }> } };
      const pubBoothId = pubData.world.booths[0].boothId;

      // Published booth audio works publicly
      const pubAudio = await fetch(`${base}/booths/${encodeURIComponent(pubBoothId)}/audio?voice=vi-north`);
      expect(pubAudio.status).toBe(200);

      // Create an exhibition with a 30-booth Draft (booths not in Published)
      const exhRes = await fetch(`${base}/exhibitions`, {
        method: 'POST',
        headers: authH,
        body: JSON.stringify({ name: 'Draft H4 Test', targetBoothCount: 30, preferredZoneCapacity: 6 }),
      });
      expect(exhRes.status).toBe(201);
      const { exhibition } = (await exhRes.json()) as { exhibition: { id: string; latestDraftVersionId: string } };
      const draftDetailRes = await fetch(`${base}/exhibitions/${exhibition.id}/versions/${exhibition.latestDraftVersionId}`, { headers: authH });
      expect(draftDetailRes.status).toBe(200);
      const { version: draftVersion } = (await draftDetailRes.json()) as { version: { versionId: string; booths: Array<{ boothId: string }> } };
      const pubBoothSet = new Set(pubData.world.booths.map((b) => b.boothId));
      const draftOnlyBooth = draftVersion.booths.find((b) => !pubBoothSet.has(b.boothId));
      expect(draftOnlyBooth).toBeDefined();
      const draftBoothId = draftOnlyBooth!.boothId;

      // 3. Public visitor accessing Draft-only booth without previewVersionId -> 404 (never falls back to Draft!)
      const noPreviewRes = await fetch(`${base}/booths/${encodeURIComponent(draftBoothId)}/audio?voice=vi-north`);
      expect(noPreviewRes.status).toBe(404);

      // 4. Unauthorized Draft access (previewVersionId without Admin token) -> 401
      const unauthAudio = await fetch(
        `${base}/booths/${encodeURIComponent(draftBoothId)}/audio?voice=vi-north&previewVersionId=${encodeURIComponent(draftVersion.versionId)}`
      );
      expect(unauthAudio.status).toBe(401);

      const unauthConsult = await fetch(
        `${base}/booths/${encodeURIComponent(draftBoothId)}/products/non-existent/consultation?voice=vi-north&previewVersionId=${encodeURIComponent(draftVersion.versionId)}`
      );
      expect(unauthConsult.status).toBe(401);

      // 5. Invalid previewVersionId (even with Admin token) -> 404
      const invalidPreview = await fetch(
        `${base}/booths/${encodeURIComponent(draftBoothId)}/audio?voice=vi-north&previewVersionId=ver-does-not-exist`,
        { headers: authH }
      );
      expect(invalidPreview.status).toBe(404);

      // 6. Authenticated Admin Draft Preview -> 200 OK
      const adminDraftAudio = await fetch(
        `${base}/booths/${encodeURIComponent(draftBoothId)}/audio?voice=vi-north&previewVersionId=${encodeURIComponent(draftVersion.versionId)}`,
        { headers: authH }
      );
      expect(adminDraftAudio.status).toBe(200);

      // Cross-version / non-existent product ID in Draft -> 404
      const missingProdConsult = await fetch(
        `${base}/booths/${encodeURIComponent(draftBoothId)}/products/prod-not-in-booth/consultation?voice=vi-north&previewVersionId=${encodeURIComponent(draftVersion.versionId)}`,
        { headers: authH }
      );
      expect(missingProdConsult.status).toBe(404);
    } finally {
      server.close();
      v28Db.close();
      legacyDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
