import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { issueAdminToken } from '../middleware/adminAuth.js';

describe('Phase 13 — Admin Draft Owner & Published Isolation (UX-03)', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let server: import('node:http').Server;
  let baseUrl: string;
  let token: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase13-ux-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'test.db'));
    const exhService = new V28ExhibitionService(db);
    const app = express();
    app.use('/api/v28', createV28ApiRoutes(db, undefined, exhService));
    server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = (server.address() as { port: number }).port;
    baseUrl = `http://127.0.0.1:${port}/api/v28`;
    token = issueAdminToken('admin');
  });

  afterEach(() => {
    server.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns latestDraftCompany alongside preserved currentPublishedOwnerId and scopes audio overview to Draft owner', async () => {
    const exhService = new V28ExhibitionService(db);
    const active = exhService.getActiveExhibitionWorld();
    const draftComp = db.createCompany({ name: 'Doanh nghiệp Draft Mới', status: 'active' });
    db.createProduct({ companyId: draftComp.id, name: 'Sản phẩm Draft 1', sku: 'DR-01', price: 100000, status: 'active' });

    const draft = exhService.createDraftVersion(active.exhibitionId, {
      zoneCount: 2,
      boothsPerZone: 2,
      targetBoothCount: 4,
      ownerCompanyId: draftComp.id,
      cleanSlots: true,
    });

    const compRes = await fetch(`${baseUrl}/company`).then((r) => r.json()) as any;
    expect(compRes.currentPublishedOwnerId).toBeTruthy();
    expect(compRes.currentPublishedOwnerId).not.toBe(draftComp.id);
    expect(compRes.latestDraftVersionId).toBe(draft.versionId);
    expect(compRes.latestDraftOwnerCompanyId).toBe(draftComp.id);
    expect(compRes.latestDraftCompany?.name).toBe('Doanh nghiệp Draft Mới');

    const audioItems = await fetch(`${baseUrl}/admin/audio/items?entityType=product`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(audioItems.status).toBe(200);
    const itemsJson = await audioItems.json() as any;
    expect(itemsJson.total).toBe(1);
    expect(itemsJson.items?.length).toBe(1);
  });
});
