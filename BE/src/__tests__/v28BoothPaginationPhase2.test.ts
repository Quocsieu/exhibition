import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { issueAdminToken } from '../middleware/adminAuth.js';

describe('Phase 2 — Dynamic Booth Product Assignment (>6 products/booth, 300-product auto-allocation, consultation)', () => {
  it('enforces schema migration v6, Draft pagination APIs (batch add/remove/reorder/move), guards, 300-product auto-allocate, and consultation across pages', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-p2-pagination-'));
    const dbPath = path.join(tmpDir, 'test-pagination.db');
    const v28Db = new V28CatalogDatabase(dbPath);
    const report2 = new V28CatalogDatabase(dbPath);
    expect(v28Db.lastMigrationReport.toVersion).toBeGreaterThanOrEqual(6);
    expect(v28Db.lastMigrationReport.foreignKeyCheckOk).toBe(true);
    expect(v28Db.lastMigrationReport.integrityCheckOk).toBe(true);
    expect(report2.lastMigrationReport.fromVersion).toBeGreaterThanOrEqual(6);
    report2.getConnection().close();

    const app = express();
    app.use('/api/v28', createV28ApiRoutes(v28Db));
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}/api/v28`;
    const token = issueAdminToken('admin');
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    try {
      // 1. Fetch active exhibition & create a company with 25 active products + another company with 1 product
      const activeRes = await fetch(`${baseUrl}/exhibitions/active`);
      expect(activeRes.status).toBe(200);
      const activeJson = (await activeRes.json()) as {
        world: {
          exhibitionId: string;
          versionId: string;
          booths: Array<{ boothId: string; companyId: string | null }>;
        };
      };
      const exhibitionId = activeJson.world.exhibitionId;
      const publishedVersionId = activeJson.world.versionId;
      const firstBooth = activeJson.world.booths[0];
      expect(firstBooth).toBeTruthy();

      const compRes = await fetch(`${baseUrl}/companies`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Công Ty Thử Nghiệm Phân Trang' }),
      });
      expect(compRes.status).toBe(201);
      const { company } = (await compRes.json()) as { company: { id: string } };

      const otherCompRes = await fetch(`${baseUrl}/companies`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Công Ty Khác' }),
      });
      expect(otherCompRes.status).toBe(201);
      const { company: otherCompany } = (await otherCompRes.json()) as { company: { id: string } };

      // Create 25 products for main test company + 1 inactive product + 1 foreign company product
      const createdIds: string[] = [];
      for (let i = 1; i <= 25; i++) {
        const pRes = await fetch(`${baseUrl}/products`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            companyId: company.id,
            name: `Sản phẩm Trà OCOP #${String(i).padStart(2, '0')}`,
            price: 100000 + i * 1000,
            description: `Mô tả trà OCOP số ${i}`,
          }),
        });
        expect(pRes.status).toBe(201);
        const { product } = (await pRes.json()) as { product: { id: string } };
        createdIds.push(product.id);
      }

      const inactiveRes = await fetch(`${baseUrl}/products`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          companyId: company.id,
          name: 'Sản phẩm Đã Ẩn',
          price: 50000,
          status: 'inactive',
        }),
      });
      const { product: inactiveProd } = (await inactiveRes.json()) as { product: { id: string } };

      const foreignRes = await fetch(`${baseUrl}/products`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          companyId: otherCompany.id,
          name: 'Sản phẩm Công Ty Khác',
          price: 50000,
        }),
      });
      const { product: foreignProd } = (await foreignRes.json()) as { product: { id: string } };

      // 2. Create Draft version owned by test company (48 booths)
      const draftRes = await fetch(`${baseUrl}/exhibitions/${exhibitionId}/drafts`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          targetBoothCount: 48,
          ownerCompanyId: company.id,
        }),
      });
      expect(draftRes.status).toBe(201);
      const { version: draft } = (await draftRes.json()) as {
        version: {
          versionId: string;
          booths: Array<{ boothId: string; companyId: string | null }>;
        };
      };
      const boothA = draft.booths[0].boothId;
      const boothB = draft.booths[1].boothId;

      // 3. Guard checks: Published mutation blocked (409), cross-company blocked (403), inactive blocked (400)
      const pubAddRes = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${publishedVersionId}/booths/${firstBooth.boothId}/products`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ productIds: [createdIds[0]] }),
        }
      );
      expect(pubAddRes.status).toBe(409);

      const foreignAddRes = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/booths/${boothA}/products`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ productIds: [foreignProd.id] }),
        }
      );
      expect(foreignAddRes.status).toBe(403);

      const inactiveAddRes = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/booths/${boothA}/products`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ productIds: [inactiveProd.id] }),
        }
      );
      expect(inactiveAddRes.status).toBe(400);

      // 4. Batch add 20 products to boothA (4 pages: 6, 6, 6, 2)
      const batchAddRes = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/booths/${boothA}/products`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ productIds: createdIds.slice(0, 20) }),
        }
      );
      expect(batchAddRes.status).toBe(200);
      const batchAddJson = (await batchAddRes.json()) as {
        addedCount: number;
        version: { booths: Array<{ boothId: string; totalProducts?: number; totalPages?: number; slots: Array<{ slotId: string; product: { id: string } | null }> }> };
      };
      expect(batchAddJson.addedCount).toBe(20);
      const updatedBoothA = batchAddJson.version.booths.find((b) => b.boothId === boothA)!;
      expect(updatedBoothA.totalProducts).toBe(20);
      expect(updatedBoothA.totalPages).toBe(4);
      expect(updatedBoothA.slots.length).toBe(20);
      expect(updatedBoothA.slots[19].slotId).toBe('slot_20');

      // 5. Paginated query check (page 4 should have 2 items with pageIndex=3, physicalSlotIndex=0..1)
      const page4Res = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/booths/${boothA}/products?page=4&limit=6`
      );
      expect(page4Res.status).toBe(200);
      const page4Json = (await page4Res.json()) as {
        totalProducts: number;
        totalPages: number;
        items: Array<{ slotId: string; displayOrder: number; pageIndex: number; physicalSlotIndex: number; product: { id: string } }>;
      };
      expect(page4Json.totalProducts).toBe(20);
      expect(page4Json.totalPages).toBe(4);
      expect(page4Json.items.length).toBe(2);
      expect(page4Json.items[0].pageIndex).toBe(3);
      expect(page4Json.items[0].physicalSlotIndex).toBe(0);
      expect(page4Json.items[1].product.id).toBe(createdIds[19]);

      // 6. Reorder: swap last item (index 19) to index 0
      const reordered = [createdIds[19], ...createdIds.slice(0, 19)];
      const reorderRes = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/booths/${boothA}/products/reorder`,
        {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify({ productIds: reordered }),
        }
      );
      expect(reorderRes.status).toBe(200);
      const afterReorderRes = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/booths/${boothA}/products?page=1&limit=6`
      );
      const afterReorderJson = (await afterReorderRes.json()) as {
        items: Array<{ product: { id: string } }>;
      };
      expect(afterReorderJson.items[0].product.id).toBe(createdIds[19]);

      // 7. Move 1 product from boothA to boothB, then remove 1 product from boothA without deleting product from catalog
      const moveRes = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/booths/${boothA}/products/move`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ productId: createdIds[19], targetBoothId: boothB }),
        }
      );
      expect(moveRes.status).toBe(200);

      const delRes = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/booths/${boothA}/products/${createdIds[0]}`,
        { method: 'DELETE', headers: authHeaders }
      );
      expect(delRes.status).toBe(200);
      // Product still exists in Catalog!
      expect(v28Db.getProductById(createdIds[0])).toBeTruthy();

      // 8. Publish draft and verify consultation endpoint works on Page 1 and Page 3 (> 6 products) and returns 404 for unassigned
      // First add back to 15 products in boothA so it spans 3 pages
      await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/booths/${boothA}/products`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ productIds: [createdIds[0], ...createdIds.slice(20, 25)] }),
        }
      );
      // Mark test company asset jobs completed so publish readiness passes in isolated unit test
      v28Db.getConnection().prepare('DELETE FROM product_asset_jobs WHERE company_id = ?').run(company.id);
      const pubRes = await fetch(`${baseUrl}/exhibitions/${exhibitionId}/versions/${draft.versionId}/publish`, {
        method: 'POST',
        headers: authHeaders,
      });
      expect(pubRes.status).toBe(200);

      // Consult product on page 3 (createdIds[24]) -> 200 OK
      const consultPage3 = await fetch(`${baseUrl}/booths/${boothA}/products/${createdIds[24]}/consultation`);
      expect(consultPage3.status).toBe(200);
      const consultJson = (await consultPage3.json()) as { productId: string; boothId: string; script: string };
      expect(consultJson.productId).toBe(createdIds[24]);
      expect(consultJson.boothId).toBe(boothA);

      // Consult unassigned product (createdIds[19] moved to boothB) on boothA -> 404
      const consultUnassigned = await fetch(`${baseUrl}/booths/${boothA}/products/${createdIds[19]}/consultation`);
      expect(consultUnassigned.status).toBe(404);

      // 9. Auto-allocate 300 active products on a 48-booth Draft -> zero overflow (passes 288-slot old limit)
      const capCompRes = await fetch(`${baseUrl}/companies`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Công Ty 300 Sản Phẩm' }),
      });
      const { company: capCompany } = (await capCompRes.json()) as { company: { id: string } };
      for (let i = 1; i <= 300; i++) {
        v28Db.createProduct({
          companyId: capCompany.id,
          name: `Sản phẩm quy mô lớn #${i}`,
          price: 90000 + i,
          description: 'Sản phẩm nông sản đặc sản',
          status: 'active',
        });
      }
      const capDraftRes = await fetch(`${baseUrl}/exhibitions/${exhibitionId}/drafts`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          targetBoothCount: 48,
          ownerCompanyId: capCompany.id,
        }),
      });
      expect(capDraftRes.status).toBe(201);
      const { version: capDraft } = (await capDraftRes.json()) as { version: { versionId: string } };
      const autoRes = await fetch(
        `${baseUrl}/exhibitions/${exhibitionId}/versions/${capDraft.versionId}/auto-allocate`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ replaceExisting: true }),
        }
      );
      expect(autoRes.status).toBe(200);
      const autoJson = (await autoRes.json()) as {
        assignedSlots: number;
        overflowProductIds: string[];
      };
      expect(autoJson.assignedSlots).toBe(300);
      expect(autoJson.overflowProductIds.length).toBe(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      v28Db.getConnection().close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
