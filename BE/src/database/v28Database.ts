import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  DEFAULT_BOOTHS,
  DEFAULT_PRODUCTS,
  DEFAULT_SLOT_ASSIGNMENTS,
  VALID_BOOTH_SLOT_IDS,
  formatBoothSlotId,
  isValidBoothSlotId,
  parseBoothSlotOrder,
  type Booth,
  type BoothSlotAssignment,
} from '../schemas/expoSchemas.js';
import {
  type Company,
  type CreateCompanyInput,
  type UpdateCompanyInput,
  type V28Product,
  type CreateV28ProductInput,
  type UpdateV28ProductInput,
  type ImportJobReport,
  type BoothLifecycleStatus,
  slugifyCompanyName,
} from '../schemas/v28Schemas.js';

import {
  MAX_PRODUCTS_PER_COMPANY,
  DEFAULT_EXHIBITOR_MAX_PRODUCTS,
  type V28CompanyAccount,
  type V28BoothLiveVideoItem,
  type V28McAvatarConfig,
  type V28BoothLiveConfig,
  type V28BoothLiveComment,
  type V28BoothSubmission,
  type V28DomainOnboardingProduct,
  type V28DomainOnboardingRequest,
  type V28BoothRecord,
  type V28MigrationReport,
} from './v28Types.js';
export * from './v28Types.js';
import { ensureBaseTablesIfEmpty, runV28Migration } from './v28Migrations.js';


/**
 * Isolated V28 Phase 1 Database (BE/data/expo_v28_dev.db).
 * NEVER opens or modifies the legacy V27.5 database (BE/data/expo.db).
 *
 * Key invariants:
 * - Company 1..N Booths, Company 1..N Products (independent catalog, booth_id nullable ON DELETE SET NULL).
 * - Booths are archived (status = 'archived'), never hard-deleted with product cascade.
 * - Booth slot assignments strictly enforce product.company_id === booth.company_id.
 * - Migration v2 -> v3 is idempotent, runs inside BEGIN IMMEDIATE, and verifies PRAGMA foreign_key_check + integrity_check.
 */
export class V28CatalogDatabase {
  private db: DatabaseSync;
  public readonly dbPath: string;
  public lastMigrationReport: V28MigrationReport;

  constructor(dbPath = process.env.V28_SQLITE_DB_PATH || './data/expo_v28_dev.db') {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.ensureBaseTablesIfEmpty();
    this.lastMigrationReport = this.runV28Migration();
  }

  private ensureBaseTablesIfEmpty(): void {
    ensureBaseTablesIfEmpty(this.db);
  }

  public runV28Migration(): V28MigrationReport {
    return runV28Migration(this.db);
  }

  public getConnection(): DatabaseSync {
    return this.db;
  }

  // ============================================================================
  // COMPANY MANAGEMENT
  // ============================================================================
  private mapCompany(row: Record<string, unknown>): Company {
    return {
      id: String(row.id),
      name: String(row.name),
      slug: String(row.slug),
      description: String(row.description || ''),
      category: String(row.category || 'General'),
      logoUrl: String(row.logo_url || ''),
      bannerUrl: String(row.banner_url || ''),
      contactEmail: String(row.contact_email || ''),
      contactPhone: String(row.contact_phone || ''),
      contactUrl: String(row.contact_url || ''),
      status: row.status === 'inactive' ? 'inactive' : 'active',
      createdAt: String(row.created_at || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  listCompanies(filter?: { q?: string; status?: 'active' | 'inactive' | 'all' }): Array<
    Company & { boothCount: number; productCount: number }
  > {
    const where: string[] = [];
    const params: string[] = [];
    if (filter?.status && filter.status !== 'all') {
      where.push('c.status = ?');
      params.push(filter.status);
    }
    if (filter?.q && filter.q.trim()) {
      where.push('(lower(c.name) LIKE ? OR lower(c.slug) LIKE ? OR lower(c.category) LIKE ?)');
      const pat = `%${filter.q.trim().toLowerCase()}%`;
      params.push(pat, pat, pat);
    }
    const sql = `
      SELECT c.*,
        (SELECT COUNT(*) FROM booths b WHERE b.company_id = c.id AND b.status = 'active') as booth_count,
        (SELECT COUNT(*) FROM products p WHERE p.company_id = c.id AND p.status = 'active') as product_count
      FROM companies c
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY c.created_at ASC, c.name ASC
    `;
    const rows = this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      ...this.mapCompany(r),
      boothCount: Number(r.booth_count || 0),
      productCount: Number(r.product_count || 0),
    }));
  }

  getCompanyById(id: string): (Company & { booths: V28BoothRecord[]; productCount: number }) | null {
    const row = this.db.prepare('SELECT * FROM companies WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const booths = this.listBooths({ companyId: id, includeArchived: true });
    const productCount = Number(
      (
        this.db
          .prepare('SELECT COUNT(*) as c FROM products WHERE company_id = ?')
          .get(id) as { c: number }
      ).c
    );
    return {
      ...this.mapCompany(row),
      booths,
      productCount,
    };
  }

  createCompany(input: CreateCompanyInput): Company {
    const id = `company-${crypto.randomUUID().slice(0, 8)}`;
    let slug = input.slug || slugifyCompanyName(input.name);
    const existingSlug = this.db.prepare('SELECT id FROM companies WHERE slug = ?').get(slug);
    if (existingSlug) {
      slug = `${slug}-${crypto.randomUUID().slice(0, 4)}`;
    }
    this.db
      .prepare(
        `INSERT INTO companies (
          id, name, slug, description, category, logo_url, banner_url, contact_email, contact_phone, contact_url, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
      )
      .run(
        id,
        input.name,
        slug,
        input.description || '',
        input.category || 'General',
        input.logoUrl || '',
        input.bannerUrl || '',
        input.contactEmail || '',
        input.contactPhone || '',
        input.contactUrl || ''
      );
    const created = this.db.prepare('SELECT * FROM companies WHERE id = ?').get(id) as Record<string, unknown>;
    return this.mapCompany(created);
  }

  /**
   * Matches an existing active Company by canonical domain or normalized name to prevent
   * duplicate companies on repeated URL imports. Creates a new Company only when `verified`
   * seller evidence is present and no match exists.
   */
  findOrCreateCompanyByWebsite(input: {
    name: string;
    canonicalDomain: string;
    websiteUrl: string;
    logoUrl?: string;
    contactEmail?: string;
    description?: string;
    allowCreate: boolean;
  }): { company: Company | null; created: boolean; matchedBy: 'domain' | 'name' | 'created' | 'none' } {
    const cleanDomain = input.canonicalDomain.trim().toLowerCase().replace(/^www\./, '');
    const normName = input.name
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

    const activeCompanies = this.listCompanies({ status: 'active' });
    if (cleanDomain) {
      for (const c of activeCompanies) {
        try {
          const host = c.contactUrl ? new URL(c.contactUrl).hostname.toLowerCase().replace(/^www\./, '') : '';
          if (host && host === cleanDomain) {
            return { company: c, created: false, matchedBy: 'domain' };
          }
        } catch {
          // ignore malformed stored URL
        }
      }
    }

    if (normName.length >= 2) {
      for (const c of activeCompanies) {
        const cn = c.name
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
        if (cn && cn === normName) {
          return { company: c, created: false, matchedBy: 'name' };
        }
      }
    }

    if (!input.allowCreate || input.name.trim().length < 2) {
      return { company: null, created: false, matchedBy: 'none' };
    }

    const created = this.createCompany({
      name: input.name.trim().slice(0, 120),
      description: input.description || `Đơn vị bán hàng được nhận diện từ ${cleanDomain || input.websiteUrl}`,
      category: 'Thương mại điện tử',
      logoUrl: input.logoUrl || '',
      bannerUrl: '',
      contactEmail: input.contactEmail || '',
      contactPhone: '',
      contactUrl: input.websiteUrl || (cleanDomain ? `https://${cleanDomain}` : ''),
    });
    return { company: created, created: true, matchedBy: 'created' };
  }

  updateCompany(id: string, patch: UpdateCompanyInput): Company | null {
    const current = this.db.prepare('SELECT * FROM companies WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!current) return null;

    const nextName = patch.name ?? String(current.name);
    const nextSlug = patch.slug ?? String(current.slug);
    if (nextSlug !== current.slug) {
      const clash = this.db
        .prepare('SELECT id FROM companies WHERE slug = ? AND id <> ?')
        .get(nextSlug, id);
      if (clash) {
        throw new Error(`Slug doanh nghiệp '${nextSlug}' đã tồn tại.`);
      }
    }

    this.db
      .prepare(
        `UPDATE companies
         SET name = ?, slug = ?, description = ?, category = ?, logo_url = ?, banner_url = ?,
             contact_email = ?, contact_phone = ?, contact_url = ?, status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .run(
        nextName,
        nextSlug,
        patch.description ?? String(current.description || ''),
        patch.category ?? String(current.category || 'General'),
        patch.logoUrl ?? String(current.logo_url || ''),
        patch.bannerUrl ?? String(current.banner_url || ''),
        patch.contactEmail ?? String(current.contact_email || ''),
        patch.contactPhone ?? String(current.contact_phone || ''),
        patch.contactUrl ?? String(current.contact_url || ''),
        patch.status ?? (current.status === 'inactive' ? 'inactive' : 'active'),
        id
      );

    // Sync company_name onto owned booths for signage consistency
    if (patch.name) {
      this.db.prepare('UPDATE booths SET company_name = ? WHERE company_id = ?').run(nextName, id);
    }

    const updated = this.db.prepare('SELECT * FROM companies WHERE id = ?').get(id) as Record<string, unknown>;
    return this.mapCompany(updated);
  }

  // ============================================================================
  // BOOTHS & DISPLAY SLOTS (OWNERSHIP GUARD + NON-DESTRUCTIVE ARCHIVE)
  // ============================================================================
  private mapBooth(row: Record<string, unknown>): V28BoothRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      companyName: String(row.company_name || row.name),
      tagline: String(row.tagline || ''),
      description: String(row.description || ''),
      category: String(row.category || 'General'),
      color: String(row.color || '#0ea5e9'),
      logoUrl: String(row.logo_url || ''),
      bannerUrl: String(row.banner_url || ''),
      contactEmail: String(row.contact_email || ''),
      contactUrl: String(row.contact_url || ''),
      positionX: Number(row.position_x),
      positionZ: Number(row.position_z),
      rotationY: Number(row.rotation_y || 0),
      width: Number(row.width || 4.8),
      depth: Number(row.depth || 3.8),
      companyId: row.company_id ? String(row.company_id) : null,
      status: row.status === 'archived' ? 'archived' : 'active',
    };
  }

  listBooths(filter?: { companyId?: string; includeArchived?: boolean }): V28BoothRecord[] {
    const where: string[] = [];
    const params: string[] = [];
    if (filter?.companyId) {
      where.push('company_id = ?');
      params.push(filter.companyId);
    }
    if (!filter?.includeArchived) {
      where.push("status = 'active'");
    }
    const sql = `SELECT * FROM booths ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id ASC`;
    const rows = this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapBooth(r));
  }

  getBoothById(id: string): V28BoothRecord | null {
    const row = this.db.prepare('SELECT * FROM booths WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapBooth(row) : null;
  }

  assignBoothCompany(boothId: string, companyId: string, options?: { enforceSlotCheck?: boolean }): V28BoothRecord | null {
    const booth = this.getBoothById(boothId);
    const company = this.getCompanyById(companyId);
    if (!booth || !company) return null;
    if (options?.enforceSlotCheck && booth.companyId && booth.companyId !== companyId) {
      const foreignSlot = this.db
        .prepare(
          `SELECT 1 FROM booth_slot_assignments bsa
           JOIN products p ON p.id = bsa.product_id
           WHERE bsa.booth_id = ? AND p.company_id != ?
           LIMIT 1`
        )
        .get(boothId, companyId);
      if (foreignSlot) {
        const err = new Error(
          `Không thể đổi doanh nghiệp sở hữu gian '${boothId}' khi gian đang có sản phẩm thuộc doanh nghiệp cũ. Hãy gỡ slot trước.`
        ) as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }
    }
    this.db
      .prepare('UPDATE booths SET company_id = ?, company_name = ? WHERE id = ?')
      .run(companyId, company.name, boothId);
    return this.getBoothById(boothId);
  }

  /**
   * Non-destructive archive: NEVER deletes products or slot history!
   */
  archiveBooth(boothId: string): V28BoothRecord | null {
    const booth = this.getBoothById(boothId);
    if (!booth) return null;
    this.db.prepare("UPDATE booths SET status = 'archived' WHERE id = ?").run(boothId);
    return this.getBoothById(boothId);
  }

  restoreBooth(boothId: string): V28BoothRecord | null {
    const booth = this.getBoothById(boothId);
    if (!booth) return null;
    this.db.prepare("UPDATE booths SET status = 'active' WHERE id = ?").run(boothId);
    return this.getBoothById(boothId);
  }

  listBoothSlotAssignments(boothId?: string): BoothSlotAssignment[] {
    const rows = boothId
      ? (this.db
        .prepare(
          'SELECT booth_id, slot_id, product_id, display_order, updated_at FROM booth_slot_assignments WHERE booth_id = ? ORDER BY display_order ASC, slot_id ASC'
        )
        .all(boothId) as Array<Record<string, unknown>>)
      : (this.db
        .prepare(
          'SELECT booth_id, slot_id, product_id, display_order, updated_at FROM booth_slot_assignments ORDER BY booth_id ASC, display_order ASC, slot_id ASC'
        )
        .all() as Array<Record<string, unknown>>);

    return rows.map((r) => ({
      boothId: String(r.booth_id),
      slotId: String(r.slot_id),
      productId: String(r.product_id),
      displayOrder: Number(r.display_order ?? parseBoothSlotOrder(String(r.slot_id))),
      updatedAt: String(r.updated_at || ''),
    }));
  }

  /**
   * Assigns a Product from Company Catalog to a Booth Display Slot (slot_01..slot_06, or slot_07+ for paginated booths).
   * Enforces strict Company Ownership: product.companyId MUST equal booth.companyId.
   */
  assignBoothSlot(boothId: string, slotId: string, productId: string): BoothSlotAssignment {
    if (!isValidBoothSlotId(slotId)) {
      throw new Error(`Slot '${slotId}' không hợp lệ (định dạng slot_01, slot_02, ...).`);
    }
    const displayOrder = parseBoothSlotOrder(slotId);
    const booth = this.getBoothById(boothId);
    if (!booth) {
      throw new Error(`Không tìm thấy gian hàng '${boothId}'.`);
    }
    if (booth.status === 'archived') {
      const inActiveDraft = this.db
        .prepare(
          `SELECT 1
           FROM exhibition_version_booths vb
           JOIN exhibition_versions v ON v.id = vb.version_id
           WHERE vb.booth_id = ? AND v.status = 'draft'
           LIMIT 1`
        )
        .get(boothId);
      if (!inActiveDraft) {
        throw new Error(`Gian hàng '${boothId}' đang ở trạng thái lưu trữ.`);
      }
    }
    const product = this.getProductById(productId);
    if (!product) {
      throw new Error(`Không tìm thấy sản phẩm '${productId}'.`);
    }
    if (product.status !== 'active') {
      const err = new Error(`Sản phẩm '${product.name}' đang ở trạng thái tạm ẩn (inactive), không thể gán trưng bày.`) as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      throw err;
    }
    if (!booth.companyId || booth.companyId !== product.companyId) {
      const err = new Error(
        `Không thể gán sản phẩm thuộc doanh nghiệp '${product.companyId}' vào gian hàng của doanh nghiệp '${booth.companyId || 'chưa gắn'}'.`
      ) as Error & { statusCode?: number };
      err.statusCode = 403;
      throw err;
    }

    this.db
      .prepare(
        `INSERT INTO booth_slot_assignments (booth_id, slot_id, product_id, display_order, updated_at)
         VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(booth_id, slot_id) DO UPDATE SET product_id = excluded.product_id, display_order = excluded.display_order, updated_at = CURRENT_TIMESTAMP`
      )
      .run(boothId, slotId, productId, displayOrder);

    // Keep version-scoped snapshot in sync for active published version or initial unpublished draft
    this.db
      .prepare(
        `INSERT INTO exhibition_version_booth_slots (version_id, booth_id, slot_id, product_id, display_order, updated_at)
         SELECT evb.version_id, ?, ?, ?, ?, CURRENT_TIMESTAMP
         FROM exhibition_version_booths evb
         JOIN exhibition_versions v ON v.id = evb.version_id
         JOIN exhibitions e ON e.id = v.exhibition_id
         WHERE evb.booth_id = ?
           AND (v.status = 'published' OR (v.status = 'draft' AND e.active_version_id IS NULL))
         ON CONFLICT(version_id, booth_id, slot_id) DO UPDATE SET
           product_id = excluded.product_id,
           display_order = excluded.display_order,
           updated_at = CURRENT_TIMESTAMP`
      )
      .run(boothId, slotId, productId, displayOrder, boothId);

    const row = this.db
      .prepare(
        'SELECT booth_id, slot_id, product_id, display_order, updated_at FROM booth_slot_assignments WHERE booth_id = ? AND slot_id = ?'
      )
      .get(boothId, slotId) as Record<string, unknown>;
    return {
      boothId: String(row.booth_id),
      slotId: String(row.slot_id),
      productId: String(row.product_id),
      displayOrder: Number(row.display_order ?? displayOrder),
      updatedAt: String(row.updated_at || ''),
    };
  }

  clearBoothSlot(boothId: string, slotId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM booth_slot_assignments WHERE booth_id = ? AND slot_id = ?')
      .run(boothId, slotId);
    this.db
      .prepare(
        `DELETE FROM exhibition_version_booth_slots
         WHERE booth_id = ? AND slot_id = ?
           AND version_id IN (
             SELECT v.id FROM exhibition_versions v
             JOIN exhibitions e ON e.id = v.exhibition_id
             WHERE v.status = 'published' OR (v.status = 'draft' AND e.active_version_id IS NULL)
           )`
      )
      .run(boothId, slotId);
    return Number(res.changes) > 0;
  }

  // ============================================================================
  // INDEPENDENT PRODUCT CATALOG (PAGINATION, FILTER, SEARCH)
  // ============================================================================
  private mapProduct(row: Record<string, unknown>): V28Product {
    let images: string[] = [];
    try {
      const parsed = JSON.parse(String(row.images_json || '[]'));
      if (Array.isArray(parsed)) images = parsed.map(String);
    } catch {
      images = [];
    }
    return {
      id: String(row.id),
      companyId: String(row.company_id),
      boothId: row.booth_id ? String(row.booth_id) : null,
      name: String(row.name),
      sku: String(row.sku || ''),
      price: Number(row.price || 0),
      currency: String(row.currency || 'VND'),
      description: String(row.description || ''),
      images,
      videoUrl: String(row.video_url || ''),
      modelUrl: String(row.model_url || ''),
      sourceUrl: String(row.source_url || ''),
      contactUrl: String(row.contact_url || ''),
      inStock: Boolean(row.in_stock),
      status: row.status === 'inactive' ? 'inactive' : 'active',
      createdAt: String(row.created_at || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  listProducts(query?: {
    companyId?: string;
    boothId?: string;
    q?: string;
    status?: 'active' | 'inactive' | 'all';
    page?: number;
    limit?: number;
  }): {
    items: V28Product[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  } {
    const page = Math.max(1, Math.floor(query?.page || 1));
    const limit = Math.min(500, Math.max(1, Math.floor(query?.limit || 20)));
    const offset = (page - 1) * limit;

    const where: string[] = [];
    const params: (string | number)[] = [];

    if (query?.companyId) {
      where.push('company_id = ?');
      params.push(query.companyId);
    }
    if (query?.boothId) {
      where.push('booth_id = ?');
      params.push(query.boothId);
    }
    if (query?.status && query.status !== 'all') {
      where.push('status = ?');
      params.push(query.status);
    }
    if (query?.q && query.q.trim()) {
      where.push('(lower(name) LIKE ? OR lower(sku) LIKE ? OR lower(description) LIKE ?)');
      const pat = `%${query.q.trim().toLowerCase()}%`;
      params.push(pat, pat, pat);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number(
      (
        this.db.prepare(`SELECT COUNT(*) as c FROM products ${whereSql}`).get(...params) as {
          c: number;
        }
      ).c
    );
    const rows = this.db
      .prepare(
        `SELECT * FROM products ${whereSql} ORDER BY updated_at DESC, id ASC LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as Array<Record<string, unknown>>;

    return {
      items: rows.map((r) => this.mapProduct(r)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  getProductById(id: string): V28Product | null {
    const row = this.db.prepare('SELECT * FROM products WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapProduct(row) : null;
  }

  findProductByCompanyAndSku(companyId: string, sku: string): V28Product | null {
    const normalized = sku.trim().toLowerCase();
    if (!normalized) return null;
    const row = this.db
      .prepare('SELECT * FROM products WHERE company_id = ? AND lower(trim(sku)) = ?')
      .get(companyId, normalized) as Record<string, unknown> | undefined;
    return row ? this.mapProduct(row) : null;
  }

  get rawDb(): DatabaseSync {
    return this.db;
  }

  countActiveProductsByCompany(companyId: string): number {
    const row = this.db
      .prepare("SELECT COUNT(*) as total FROM products WHERE company_id = ? AND status = 'active'")
      .get(companyId) as { total: number } | undefined;
    return Number(row?.total || 0);
  }

  getCompanyMaxProducts(companyId: string): number {
    const row = this.db
      .prepare('SELECT max_products FROM companies WHERE id = ?')
      .get(companyId) as { max_products?: number | null } | undefined;
    const raw = Number(row?.max_products);
    if (Number.isFinite(raw) && raw > 0) {
      return Math.floor(raw);
    }
    return MAX_PRODUCTS_PER_COMPANY;
  }

  getRemainingProductQuota(companyId: string): number {
    const maxAllowed = this.getCompanyMaxProducts(companyId);
    return Math.max(0, maxAllowed - this.countActiveProductsByCompany(companyId));
  }

  assertProductQuotaAvailable(companyId: string, additionalActive = 1): void {
    if (additionalActive <= 0) return;
    const maxAllowed = this.getCompanyMaxProducts(companyId);
    const current = this.countActiveProductsByCompany(companyId);
    if (current + additionalActive > maxAllowed) {
      const err = new Error(
        `Doanh nghiệp đã đạt giới hạn tối đa ${maxAllowed} sản phẩm đang hoạt động (hiện có ${current}/${maxAllowed}).`
      ) as Error & { statusCode?: number; code?: string };
      err.statusCode = 409;
      err.code = 'PRODUCT_QUOTA_EXCEEDED';
      throw err;
    }
  }

  createProduct(input: CreateV28ProductInput): V28Product {
    const company = this.getCompanyById(input.companyId);
    if (!company) {
      throw new Error(`Doanh nghiệp '${input.companyId}' không tồn tại.`);
    }
    const nextStatus = input.status || 'active';
    if (nextStatus === 'active') {
      this.assertProductQuotaAvailable(input.companyId, 1);
    }
    if (input.boothId) {
      const booth = this.getBoothById(input.boothId);
      if (!booth || booth.companyId !== input.companyId) {
        const err = new Error('Gian hàng không thuộc doanh nghiệp đã chọn.') as Error & {
          statusCode?: number;
        };
        err.statusCode = 403;
        throw err;
      }
    }
    if (input.sku && input.sku.trim()) {
      const dup = this.findProductByCompanyAndSku(input.companyId, input.sku);
      if (dup) {
        const err = new Error(
          `Mã SKU '${input.sku.trim()}' đã tồn tại trong kho sản phẩm của doanh nghiệp.`
        ) as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }
    }

    const id = `prod-${crypto.randomUUID().slice(0, 10)}`;
    this.db
      .prepare(
        `INSERT INTO products (
          id, company_id, booth_id, name, price, currency, description, images_json,
          video_url, model_url, source_url, contact_url, sku, in_stock, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
      )
      .run(
        id,
        input.companyId,
        input.boothId || null,
        input.name,
        input.price,
        input.currency || 'VND',
        input.description || '',
        JSON.stringify(input.images || []),
        input.videoUrl || '',
        input.modelUrl || '',
        input.sourceUrl || '',
        input.contactUrl || '',
        input.sku || '',
        input.inStock === false ? 0 : 1,
        input.status || 'active'
      );

    return this.getProductById(id)!;
  }

  updateProduct(id: string, patch: UpdateV28ProductInput): V28Product | null {
    const current = this.getProductById(id);
    if (!current) return null;

    if (patch.boothId !== undefined && patch.boothId !== null) {
      const booth = this.getBoothById(patch.boothId);
      if (!booth || booth.companyId !== current.companyId) {
        const err = new Error('Gian hàng không thuộc cùng doanh nghiệp với sản phẩm.') as Error & {
          statusCode?: number;
        };
        err.statusCode = 403;
        throw err;
      }
    }

    const nextStatus = patch.status ?? current.status;
    if (current.status !== 'active' && nextStatus === 'active') {
      this.assertProductQuotaAvailable(current.companyId, 1);
    }

    const nextSku = patch.sku !== undefined ? patch.sku.trim() : current.sku;
    if (nextSku && nextSku.toLowerCase() !== current.sku.trim().toLowerCase()) {
      const dup = this.findProductByCompanyAndSku(current.companyId, nextSku);
      if (dup && dup.id !== id) {
        const err = new Error(`Mã SKU '${nextSku}' đã tồn tại trong doanh nghiệp.`) as Error & {
          statusCode?: number;
        };
        err.statusCode = 409;
        throw err;
      }
    }

    this.db
      .prepare(
        `UPDATE products
         SET booth_id = ?, name = ?, sku = ?, price = ?, currency = ?, description = ?,
             images_json = ?, video_url = ?, model_url = ?, source_url = ?, contact_url = ?,
             in_stock = ?, status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .run(
        patch.boothId !== undefined ? patch.boothId : current.boothId,
        patch.name ?? current.name,
        nextSku,
        patch.price ?? current.price,
        patch.currency ?? current.currency,
        patch.description ?? current.description,
        JSON.stringify(patch.images ?? current.images),
        patch.videoUrl ?? current.videoUrl,
        patch.modelUrl ?? current.modelUrl,
        patch.sourceUrl ?? current.sourceUrl,
        patch.contactUrl ?? current.contactUrl,
        (patch.inStock ?? current.inStock) ? 1 : 0,
        patch.status ?? current.status,
        id
      );

    return this.getProductById(id);
  }

  // ============================================================================
  // TRANSACTIONAL HELPER & IMPORT JOB REPORTS
  // ============================================================================
  runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  saveImportJobReport(report: ImportJobReport): void {
    this.db
      .prepare(
        `INSERT INTO import_jobs (
          id, company_id, source_type, filename, status, duplicate_strategy,
          total_rows, created_count, updated_count, skipped_count, failed_count,
          duration_ms, report_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        report.jobId,
        report.companyId,
        report.sourceType,
        report.filename,
        report.status,
        report.duplicateStrategy,
        report.totalRows,
        report.createdCount,
        report.updatedCount,
        report.skippedCount,
        report.failedCount,
        report.durationMs,
        JSON.stringify(report.errors || []),
        report.createdAt
      );
  }

  getImportJobReport(jobId: string): ImportJobReport | null {
    const row = this.db.prepare('SELECT * FROM import_jobs WHERE id = ?').get(jobId) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    let errors: Array<{ rowNumber: number; sku?: string; reason: string }> = [];
    try {
      const parsed = JSON.parse(String(row.report_json || '[]'));
      if (Array.isArray(parsed)) errors = parsed;
    } catch {
      errors = [];
    }
    return {
      jobId: String(row.id),
      companyId: String(row.company_id),
      sourceType: row.source_type === 'url' ? 'url' : 'excel',
      filename: String(row.filename || ''),
      status: row.status === 'failed' ? 'failed' : 'committed',
      duplicateStrategy:
        row.duplicate_strategy === 'update' || row.duplicate_strategy === 'create'
          ? row.duplicate_strategy
          : 'skip',
      totalRows: Number(row.total_rows || 0),
      createdCount: Number(row.created_count || 0),
      updatedCount: Number(row.updated_count || 0),
      skippedCount: Number(row.skipped_count || 0),
      failedCount: Number(row.failed_count || 0),
      durationMs: Number(row.duration_ms || 0),
      errors,
      createdAt: String(row.created_at || ''),
    };
  }

  // ============================================================================
  // MULTI-SHOP PHASE 1: EXHIBITOR ACCOUNTS, BOOTH ASSIGNMENT & SUBMISSIONS
  // ============================================================================
  private hashAccountPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  private verifyAccountPassword(password: string, storedHash: string): boolean {
    const [salt, expectedHex] = String(storedHash || '').split(':');
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }

  setCompanyMaxProducts(companyId: string, maxProducts: number | null): void {
    const normalized =
      maxProducts !== null && Number.isFinite(maxProducts) && maxProducts > 0
        ? Math.floor(maxProducts)
        : null;
    this.db
      .prepare('UPDATE companies SET max_products = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(normalized, companyId);
  }

  assignBoothToCompany(boothId: string, companyId: string): V28BoothRecord {
    const booth = this.getBoothById(boothId);
    if (!booth) {
      throw Object.assign(new Error(`Gian hàng '${boothId}' không tồn tại.`), { statusCode: 404 });
    }
    const company = this.getCompanyById(companyId);
    if (!company) {
      throw Object.assign(new Error(`Doanh nghiệp '${companyId}' không tồn tại.`), { statusCode: 404 });
    }

    this.runInTransaction(() => {
      // Enforce 1-to-1 Company <-> Booth ownership: unbind any previous booth owned by this company
      this.db
        .prepare(`UPDATE booths SET company_id = NULL, company_name = '' WHERE company_id = ? AND id != ?`)
        .run(companyId, boothId);
      this.db
        .prepare(
          `UPDATE exhibition_version_booth_meta
           SET company_id = NULL, company_name = ''
           WHERE company_id = ? AND booth_id != ?
             AND version_id IN (SELECT id FROM exhibition_versions WHERE status IN ('published', 'draft'))`
        )
        .run(companyId, boothId);

      this.db
        .prepare(
          `UPDATE booths
           SET company_id = ?, company_name = ?
           WHERE id = ?`
        )
        .run(companyId, company.name, boothId);

      // Update active published & draft version metadata for this booth (never touch other booths)
      this.db
        .prepare(
          `UPDATE exhibition_version_booth_meta
           SET company_id = ?, company_name = ?
           WHERE booth_id = ?
             AND version_id IN (SELECT id FROM exhibition_versions WHERE status IN ('published', 'draft'))`
        )
        .run(companyId, company.name, boothId);

      // Persist permanent booth binding on company_accounts and unbind any displaced account
      this.db
        .prepare('UPDATE company_accounts SET booth_id = NULL, updated_at = CURRENT_TIMESTAMP WHERE booth_id = ? AND company_id != ?')
        .run(boothId, companyId);
      this.db
        .prepare('UPDATE company_accounts SET booth_id = ?, updated_at = CURRENT_TIMESTAMP WHERE company_id = ?')
        .run(boothId, companyId);
    });

    return this.getBoothById(boothId)!;
  }

  createCompanyAccount(input: {
    username: string;
    password: string;
    companyId: string;
    boothId?: string | null;
  }): V28CompanyAccount {
    const cleanUser = input.username.trim();
    if (cleanUser.length < 3) {
      throw Object.assign(new Error('Tên đăng nhập phải có ít nhất 3 ký tự.'), { statusCode: 400 });
    }
    if (input.password.length < 6) {
      throw Object.assign(new Error('Mật khẩu phải có ít nhất 6 ký tự.'), { statusCode: 400 });
    }
    const company = this.getCompanyById(input.companyId);
    if (!company) {
      throw Object.assign(new Error(`Doanh nghiệp '${input.companyId}' không tồn tại.`), { statusCode: 404 });
    }
    if (input.boothId) {
      this.assignBoothToCompany(input.boothId, input.companyId);
    }

    const id = `acc-${crypto.randomUUID().slice(0, 8)}`;
    const passwordHash = this.hashAccountPassword(input.password);
    try {
      this.db
        .prepare(
          `INSERT INTO company_accounts (
            id, username, password_hash, company_id, booth_id, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
        )
        .run(id, cleanUser, passwordHash, input.companyId, input.boothId || null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/UNIQUE/i.test(msg)) {
        throw Object.assign(new Error(`Tên đăng nhập '${cleanUser}' đã tồn tại.`), { statusCode: 409 });
      }
      throw err;
    }

    return this.listCompanyAccounts().find((a) => a.id === id)!;
  }

  authenticateCompanyAccount(username: string, password: string): V28CompanyAccount | null {
    const cleanUser = String(username || '').trim();
    if (!cleanUser || typeof password !== 'string' || !password) return null;
    const row = this.db
      .prepare('SELECT * FROM company_accounts WHERE username = ?')
      .get(cleanUser) as Record<string, unknown> | undefined;
    if (!row || row.status !== 'active') return null;
    if (!this.verifyAccountPassword(password, String(row.password_hash || ''))) {
      return null;
    }
    return this.listCompanyAccounts().find((a) => a.id === String(row.id)) || null;
  }

  listCompanyAccounts(): V28CompanyAccount[] {
    const rows = this.db
      .prepare(
        `SELECT a.id, a.username, a.company_id, c.name AS company_name, c.max_products,
                a.booth_id, b.name AS booth_name, a.status, a.created_at, a.updated_at
         FROM company_accounts a
         LEFT JOIN companies c ON c.id = a.company_id
         LEFT JOIN booths b ON b.id = a.booth_id
         ORDER BY a.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      username: String(r.username),
      companyId: String(r.company_id),
      companyName: r.company_name ? String(r.company_name) : undefined,
      boothId: r.booth_id ? String(r.booth_id) : null,
      boothName: r.booth_name ? String(r.booth_name) : null,
      maxProducts:
        Number.isFinite(Number(r.max_products)) && Number(r.max_products) > 0
          ? Number(r.max_products)
          : MAX_PRODUCTS_PER_COMPANY,
      status: r.status === 'disabled' ? 'disabled' : 'active',
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));
  }

  updateCompanyAccount(
    accountId: string,
    patch: { status?: 'active' | 'disabled'; password?: string; boothId?: string | null }
  ): V28CompanyAccount | null {
    const existing = this.db
      .prepare('SELECT * FROM company_accounts WHERE id = ?')
      .get(accountId) as Record<string, unknown> | undefined;
    if (!existing) return null;

    if (patch.boothId !== undefined && patch.boothId !== null) {
      this.assignBoothToCompany(patch.boothId, String(existing.company_id));
    }

    const nextStatus = patch.status ?? (existing.status === 'disabled' ? 'disabled' : 'active');
    const nextBoothId = patch.boothId !== undefined ? patch.boothId : (existing.booth_id ? String(existing.booth_id) : null);
    const nextHash =
      typeof patch.password === 'string' && patch.password.length >= 6
        ? this.hashAccountPassword(patch.password)
        : String(existing.password_hash);

    this.db
      .prepare(
        `UPDATE company_accounts
         SET status = ?, booth_id = ?, password_hash = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .run(nextStatus, nextBoothId, nextHash, accountId);

    return this.listCompanyAccounts().find((a) => a.id === accountId) || null;
  }

  createBoothSubmission(input: {
    companyId: string;
    boothId: string;
    submittedBy: string;
    payload: V28BoothSubmission['payload'];
  }): V28BoothSubmission {
    const booth = this.getBoothById(input.boothId);
    if (!booth || booth.companyId !== input.companyId) {
      throw Object.assign(new Error('Gian hàng không thuộc doanh nghiệp hiện tại.'), { statusCode: 403 });
    }
    // Validate slotProductIds belong to this company
    if (Array.isArray(input.payload.slotProductIds)) {
      if (input.payload.slotProductIds.length > 6) {
        throw Object.assign(new Error('Mỗi gian hàng chỉ có tối đa 6 slot sản phẩm.'), { statusCode: 400 });
      }
      for (const pid of input.payload.slotProductIds) {
        if (!pid) continue;
        const prod = this.getProductById(pid);
        if (!prod || prod.companyId !== input.companyId || prod.status !== 'active') {
          throw Object.assign(new Error(`Sản phẩm '${pid}' không hợp lệ hoặc không thuộc doanh nghiệp này.`), {
            statusCode: 400,
          });
        }
      }
    }
    const id = `sub-${crypto.randomUUID().slice(0, 8)}`;
    this.db
      .prepare(
        `INSERT INTO booth_submissions (
          id, company_id, booth_id, submitted_by, status, payload_json, created_at
        ) VALUES (?, ?, ?, ?, 'pending', ?, CURRENT_TIMESTAMP)`
      )
      .run(id, input.companyId, input.boothId, input.submittedBy, JSON.stringify(input.payload || {}));

    return this.listBoothSubmissions().find((s) => s.id === id)!;
  }

  listBoothSubmissions(filter?: { companyId?: string; status?: 'pending' | 'approved' | 'rejected' }): V28BoothSubmission[] {
    const where: string[] = [];
    const params: string[] = [];
    if (filter?.companyId) {
      where.push('s.company_id = ?');
      params.push(filter.companyId);
    }
    if (filter?.status) {
      where.push('s.status = ?');
      params.push(filter.status);
    }
    const sql = `
      SELECT s.*, c.name AS company_name, b.name AS booth_name
      FROM booth_submissions s
      LEFT JOIN companies c ON c.id = s.company_id
      LEFT JOIN booths b ON b.id = s.booth_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY s.created_at DESC, s.rowid DESC
    `;
    const rows = this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      let payload: V28BoothSubmission['payload'] = {};
      try {
        payload = JSON.parse(String(r.payload_json || '{}'));
      } catch {
        payload = {};
      }
      return {
        id: String(r.id),
        companyId: String(r.company_id),
        companyName: r.company_name ? String(r.company_name) : undefined,
        boothId: String(r.booth_id),
        boothName: r.booth_name ? String(r.booth_name) : undefined,
        submittedBy: String(r.submitted_by || ''),
        status: r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending',
        payload,
        reviewerNote: String(r.reviewer_note || ''),
        createdAt: String(r.created_at || ''),
        reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
      };
    });
  }

  reviewBoothSubmission(
    submissionId: string,
    decision: 'approved' | 'rejected',
    reviewerNote = '',
    options?: { deferSlotPlacement?: boolean }
  ): V28BoothSubmission {
    const sub = this.listBoothSubmissions().find((s) => s.id === submissionId);
    if (!sub) {
      throw Object.assign(new Error('Không tìm thấy yêu cầu duyệt gian hàng.'), { statusCode: 404 });
    }
    if (sub.status !== 'pending') {
      throw Object.assign(new Error(`Yêu cầu '${submissionId}' đã được xử lý (${sub.status}).`), { statusCode: 409 });
    }

    this.runInTransaction(() => {
      if (decision === 'approved') {
        const booth = this.getBoothById(sub.boothId);
        const company = this.getCompanyById(sub.companyId);
        if (!booth || !company) {
          throw new Error('Gian hàng hoặc doanh nghiệp không tồn tại.');
        }

        const p = sub.payload || {};
        const nextName = p.boothName?.trim() || booth.name;
        this.db
          .prepare(
            `UPDATE booths
             SET name = ?, company_id = ?, company_name = ?, tagline = ?, description = ?,
                 color = ?, logo_url = ?, contact_email = ?, contact_url = ?
             WHERE id = ?`
          )
          .run(
            nextName,
            sub.companyId,
            company.name,
            p.tagline ?? booth.tagline,
            p.description ?? booth.description,
            p.color ?? booth.color,
            p.logoUrl ?? booth.logoUrl,
            p.contactEmail ?? booth.contactEmail,
            p.contactUrl ?? booth.contactUrl,
            sub.boothId
          );

        const rawSlotIds = Array.isArray(p.slotProductIds) ? p.slotProductIds : null;
        const slotIds =
          !options?.deferSlotPlacement && rawSlotIds
            ? Array.from(new Set(rawSlotIds.filter((pid): pid is string => typeof pid === 'string' && pid.trim().length > 0)))
            : null;
        if (slotIds) {
          this.db.prepare('DELETE FROM booth_slot_assignments WHERE booth_id = ?').run(sub.boothId);
          for (let i = 0; i < slotIds.length; i++) {
            const pid = slotIds[i];
            const slotId = formatBoothSlotId(i);
            this.db
              .prepare(
                `INSERT INTO booth_slot_assignments (booth_id, slot_id, product_id, display_order, updated_at)
                 VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`
              )
              .run(sub.boothId, slotId, pid, i);
          }
        }

        // Apply ONLY to this booth inside active published and latest draft versions (never overwrite other 47 booths)
        const targetVersions = this.db
          .prepare("SELECT id FROM exhibition_versions WHERE status IN ('published', 'draft')")
          .all() as Array<{ id: string }>;
        for (const { id: verId } of targetVersions) {
          const inVer = this.db
            .prepare('SELECT 1 FROM exhibition_version_booths WHERE version_id = ? AND booth_id = ?')
            .get(verId, sub.boothId);
          if (!inVer) continue;
          this.db
            .prepare(
              `INSERT INTO exhibition_version_booth_meta (version_id, booth_id, booth_name, category, company_id, company_name)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(version_id, booth_id) DO UPDATE SET
                 booth_name = excluded.booth_name,
                 company_id = excluded.company_id,
                 company_name = excluded.company_name`
            )
            .run(verId, sub.boothId, nextName, booth.category, sub.companyId, company.name);

          if (slotIds) {
            this.db
              .prepare('DELETE FROM exhibition_version_booth_slots WHERE version_id = ? AND booth_id = ?')
              .run(verId, sub.boothId);
            for (let i = 0; i < slotIds.length; i++) {
              const pid = slotIds[i];
              this.db
                .prepare(
                  `INSERT INTO exhibition_version_booth_slots (version_id, booth_id, slot_id, product_id, display_order, updated_at)
                   VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`
                )
                .run(verId, sub.boothId, formatBoothSlotId(i), pid, i);
            }
          }
        }
      }

      this.db
        .prepare(
          `UPDATE booth_submissions
           SET status = ?, reviewer_note = ?, reviewed_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        )
        .run(decision, reviewerNote || '', submissionId);
    });

    return this.listBoothSubmissions().find((s) => s.id === submissionId)!;
  }

  /**
   * Appends (or replaces) active products on a booth (and active published/draft version snapshots)
   * starting after the current max display_order, supporting > 6 paginated products.
   */
  appendProductsToBooth(
    boothId: string,
    productIds: string[],
    options?: { replaceExisting?: boolean }
  ): number {
    const booth = this.getBoothById(boothId);
    if (!booth) return 0;
    const uniqueIds = Array.from(
      new Set(productIds.map((id) => String(id || '').trim()).filter(Boolean))
    );
    if (uniqueIds.length === 0 && !options?.replaceExisting) return 0;

    let added = 0;
    this.runInTransaction(() => {
      if (options?.replaceExisting) {
        this.db.prepare('DELETE FROM booth_slot_assignments WHERE booth_id = ?').run(boothId);
        this.db
          .prepare(
            `DELETE FROM exhibition_version_booth_slots
             WHERE booth_id = ?
               AND version_id IN (SELECT id FROM exhibition_versions WHERE status IN ('published', 'draft'))`
          )
          .run(boothId);
      }
      const existingRows = this.db
        .prepare(
          'SELECT product_id, display_order FROM booth_slot_assignments WHERE booth_id = ? ORDER BY display_order ASC, slot_id ASC'
        )
        .all(boothId) as Array<{ product_id: string; display_order: number }>;
      const existingSet = new Set(existingRows.map((r) => r.product_id));
      let nextOrder =
        existingRows.length > 0
          ? Math.max(...existingRows.map((r) => Number(r.display_order || 0))) + 1
          : 0;

      const insLive = this.db.prepare(
        `INSERT INTO booth_slot_assignments (booth_id, slot_id, product_id, display_order, updated_at)
         VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`
      );
      const insVer = this.db.prepare(
        `INSERT INTO exhibition_version_booth_slots (version_id, booth_id, slot_id, product_id, display_order, updated_at)
         SELECT evb.version_id, ?, ?, ?, ?, CURRENT_TIMESTAMP
         FROM exhibition_version_booths evb
         JOIN exhibition_versions v ON v.id = evb.version_id
         WHERE evb.booth_id = ? AND v.status IN ('published', 'draft')
         ON CONFLICT(version_id, booth_id, slot_id) DO UPDATE SET
           product_id = excluded.product_id,
           display_order = excluded.display_order,
           updated_at = CURRENT_TIMESTAMP`
      );

      for (const pid of uniqueIds) {
        if (existingSet.has(pid)) continue;
        const prod = this.getProductById(pid);
        if (!prod || prod.status !== 'active') continue;
        if (booth.companyId && prod.companyId !== booth.companyId) continue;

        const slotId = formatBoothSlotId(nextOrder);
        insLive.run(boothId, slotId, pid, nextOrder);
        insVer.run(boothId, slotId, pid, nextOrder, boothId);
        existingSet.add(pid);
        nextOrder++;
        added++;
      }
    });
    return added;
  }

  hasPendingAssetJobsForProducts(productIds: string[]): boolean {
    const clean = Array.from(new Set(productIds.map((id) => String(id || '').trim()).filter(Boolean)));
    if (clean.length === 0) return false;
    const placeholders = clean.map(() => '?').join(',');
    const row = this.db
      .prepare(
        `SELECT COUNT(*) as c
         FROM product_asset_jobs
         WHERE product_id IN (${placeholders})
           AND status IN ('pending', 'processing')`
      )
      .get(...clean) as { c: number } | undefined;
    return Number(row?.c || 0) > 0;
  }

  enqueuePendingBoothPlacement(input: {
    boothId: string;
    companyId: string;
    productIds: string[];
    replaceExisting?: boolean;
  }): string {
    const id = `pbp-${crypto.randomUUID().slice(0, 12)}`;
    const clean = Array.from(new Set(input.productIds.map((p) => String(p || '').trim()).filter(Boolean)));
    this.db
      .prepare(
        `INSERT INTO pending_booth_placements (id, booth_id, company_id, product_ids_json, replace_existing, status)
         VALUES (?, ?, ?, ?, ?, 'waiting_assets')`
      )
      .run(id, input.boothId, input.companyId, JSON.stringify(clean), input.replaceExisting ? 1 : 0);
    return id;
  }

  flushReadyBoothPlacements(): Array<{ id: string; boothId: string; companyId: string; addedCount: number }> {
    const rows = this.db
      .prepare(
        `SELECT id, booth_id, company_id, product_ids_json, replace_existing
         FROM pending_booth_placements
         WHERE status = 'waiting_assets'
         ORDER BY created_at ASC`
      )
      .all() as Array<{
        id: string;
        booth_id: string;
        company_id: string;
        product_ids_json: string;
        replace_existing: number;
      }>;

    const placed: Array<{ id: string; boothId: string; companyId: string; addedCount: number }> = [];
    for (const row of rows) {
      let productIds: string[] = [];
      try {
        const parsed = JSON.parse(row.product_ids_json || '[]');
        if (Array.isArray(parsed)) productIds = parsed.map(String);
      } catch {
        productIds = [];
      }
      if (this.hasPendingAssetJobsForProducts(productIds)) {
        continue;
      }
      const addedCount = this.appendProductsToBooth(row.booth_id, productIds, {
        replaceExisting: Boolean(row.replace_existing),
      });
      this.db
        .prepare("UPDATE pending_booth_placements SET status = 'placed', placed_at = CURRENT_TIMESTAMP WHERE id = ?")
        .run(row.id);
      placed.push({
        id: row.id,
        boothId: row.booth_id,
        companyId: row.company_id,
        addedCount,
      });
    }
    return placed;
  }

  getBoothLiveConfig(boothId: string): V28BoothLiveConfig | null {
    const booth = this.getBoothById(boothId);
    if (!booth) return null;
    const company = booth.companyId ? this.getCompanyById(booth.companyId) : null;
    const row = this.db
      .prepare('SELECT * FROM booth_live_configs WHERE booth_id = ?')
      .get(boothId) as Record<string, unknown> | undefined;

    // Auto-build sensible defaults from booth, company, and up to 4 assigned/company products
    const slotProds = this.db
      .prepare(
        `SELECT p.name, p.price, p.currency
         FROM booth_slot_assignments s
         JOIN products p ON p.id = s.product_id
         WHERE s.booth_id = ? AND p.status = 'active'
         ORDER BY s.slot_id ASC LIMIT 4`
      )
      .all(boothId) as Array<{ name: string; price: number; currency: string }>;

    const defaultPromoTags = slotProds.map((p) => ({
      label: p.name.slice(0, 18),
      price: p.price > 0 ? `${Math.round(p.price / 1000)}k` : 'Liên hệ',
    }));

    const defaultBackdrop: V28BoothLiveConfig['backdropConfig'] = {
      templateStyle: 'agri_green',
      campaignTitle: 'MEGA LIVE · TRIỂN LÃM SỐ',
      shopName: company?.name || booth.companyName || booth.name,
      scheduleText: 'Phát trực tiếp hàng ngày',
      hotline: company?.contactPhone || '',
      websiteText: company?.contactUrl || booth.contactUrl || '3dtrienlamso.mbws.vn',
      primaryColor: booth.color || '#15803d',
      accentColor: '#facc15',
      promoTags: defaultPromoTags,
      showQr: true,
    };

    const DEFAULT_FEMALE_MC_PORTRAIT = '/mc/mc-female-portrait.jpg';
    const DEFAULT_FEMALE_MC_TALKING = '/mc/mc-female-talking.mp4';

    const defaultMcAvatar: V28McAvatarConfig = {
      mode: 'human_avatar',
      presetGender: 'female',
      portraitUrl: DEFAULT_FEMALE_MC_PORTRAIT,
      idleVideoUrl: '',
      talkingVideoUrl: DEFAULT_FEMALE_MC_TALKING,
      updatedAt: '',
    };

    if (!row) {
      return {
        boothId: booth.id,
        companyId: booth.companyId,
        livePlatform: 'off',
        liveUrl: '',
        liveStatus: 'off',
        liveTitle: `${defaultBackdrop.shopName} — Phiên Live Trực Tiếp`,
        backdropConfig: defaultBackdrop,
        backdropImageUrl: '',
        liveVideos: [],
        mcAvatarConfig: defaultMcAvatar,
        updatedAt: new Date().toISOString(),
      };
    }

    let parsedBackdrop = defaultBackdrop;
    let parsedMcAvatar: V28McAvatarConfig = defaultMcAvatar;
    try {
      const rawCfg = JSON.parse(String(row.backdrop_config_json || '{}')) as Record<string, unknown>;
      if (rawCfg && typeof rawCfg === 'object') {
        const { mcAvatarConfig: rawAvatar, ...restBackdrop } = rawCfg;
        parsedBackdrop = {
          ...defaultBackdrop,
          ...(restBackdrop as Partial<V28BoothLiveConfig['backdropConfig']>),
          promoTags: Array.isArray(rawCfg.promoTags)
            ? (rawCfg.promoTags as Array<{ label: string; price: string }>).slice(0, 4)
            : defaultPromoTags,
        };
        if (rawAvatar && typeof rawAvatar === 'object') {
          const av = rawAvatar as Partial<V28McAvatarConfig>;
          const parsedMode = av.mode === '3d_npc' ? '3d_npc' : 'human_avatar';
          const parsedGender =
            av.presetGender === 'male'
              ? 'male'
              : av.presetGender === 'custom'
                ? 'custom'
                : 'female';
          const rawPortrait = typeof av.portraitUrl === 'string' ? av.portraitUrl : '';
          const rawIdle = typeof av.idleVideoUrl === 'string' ? av.idleVideoUrl : '';
          const rawTalking = typeof av.talkingVideoUrl === 'string' ? av.talkingVideoUrl : '';
          const isFemaleHuman = parsedMode === 'human_avatar' && parsedGender === 'female';
          parsedMcAvatar = {
            mode: parsedMode,
            presetGender: parsedGender,
            portraitUrl: rawPortrait || (isFemaleHuman ? DEFAULT_FEMALE_MC_PORTRAIT : ''),
            idleVideoUrl: rawIdle,
            talkingVideoUrl: rawTalking || (isFemaleHuman ? DEFAULT_FEMALE_MC_TALKING : ''),
            updatedAt: typeof av.updatedAt === 'string' ? av.updatedAt : '',
          };
        }
      }
    } catch {
      parsedBackdrop = defaultBackdrop;
      parsedMcAvatar = defaultMcAvatar;
    }

    let parsedVideos: V28BoothLiveVideoItem[] = [];
    try {
      const rawVideos = JSON.parse(String(row.live_videos_json || '[]'));
      if (Array.isArray(rawVideos)) parsedVideos = rawVideos;
    } catch {
      parsedVideos = [];
    }

    return {
      boothId: String(row.booth_id),
      companyId: row.company_id ? String(row.company_id) : booth.companyId,
      livePlatform: (row.live_platform as V28BoothLiveConfig['livePlatform']) || 'off',
      liveUrl: String(row.live_url || ''),
      liveStatus: (row.live_status as V28BoothLiveConfig['liveStatus']) || 'off',
      liveTitle: String(row.live_title || `${defaultBackdrop.shopName} — Phiên Live Trực Tiếp`),
      backdropConfig: parsedBackdrop,
      backdropImageUrl: String(row.backdrop_image_url || ''),
      liveVideos: parsedVideos,
      mcAvatarConfig: parsedMcAvatar,
      updatedAt: String(row.updated_at || ''),
    };
  }

  upsertBoothLiveConfig(
    boothId: string,
    patch: {
      livePlatform?: V28BoothLiveConfig['livePlatform'];
      liveUrl?: string;
      liveStatus?: V28BoothLiveConfig['liveStatus'];
      liveTitle?: string;
      backdropConfig?: Partial<V28BoothLiveConfig['backdropConfig']>;
      backdropImageUrl?: string;
      liveVideos?: V28BoothLiveVideoItem[];
      mcAvatarConfig?: Partial<V28McAvatarConfig>;
    }
  ): V28BoothLiveConfig {
    const current = this.getBoothLiveConfig(boothId);
    if (!current) {
      throw Object.assign(new Error(`Gian hàng '${boothId}' không tồn tại.`), { statusCode: 404 });
    }
    const nextPlatform = patch.livePlatform ?? current.livePlatform;
    const nextUrl = patch.liveUrl !== undefined ? patch.liveUrl.trim() : current.liveUrl;
    const nextStatus = patch.liveStatus ?? current.liveStatus;
    const nextTitle = patch.liveTitle !== undefined ? patch.liveTitle.trim() : current.liveTitle;
    const rawPatchZalo = (patch.backdropConfig as Record<string, unknown> | undefined)?.zaloPhone;
    const syncedZalo =
      typeof rawPatchZalo === 'string'
        ? rawPatchZalo.trim()
        : typeof (current.backdropConfig as Record<string, unknown>)?.zaloPhone === 'string'
          ? String((current.backdropConfig as Record<string, unknown>).zaloPhone).trim()
          : '';
    const nextBackdrop: V28BoothLiveConfig['backdropConfig'] = {
      ...current.backdropConfig,
      ...(patch.backdropConfig || {}),
      hotline:
        (patch.backdropConfig?.hotline !== undefined
          ? patch.backdropConfig.hotline
          : current.backdropConfig.hotline) || syncedZalo,
      promoTags: Array.isArray(patch.backdropConfig?.promoTags)
        ? patch.backdropConfig.promoTags.slice(0, 4)
        : current.backdropConfig.promoTags,
    };
    if (syncedZalo && current.companyId) {
      this.db
        .prepare(`UPDATE companies SET contact_phone = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
        .run(syncedZalo, current.companyId);
    }
    const nextImageUrl =
      patch.backdropImageUrl !== undefined ? patch.backdropImageUrl.trim() : current.backdropImageUrl;
    const nextVideos = Array.isArray(patch.liveVideos)
      ? patch.liveVideos.slice(0, 20)
      : current.liveVideos;
    const nextMcAvatar: V28McAvatarConfig = patch.mcAvatarConfig
      ? {
        mode:
          patch.mcAvatarConfig.mode !== undefined
            ? patch.mcAvatarConfig.mode === '3d_npc'
              ? '3d_npc'
              : 'human_avatar'
            : current.mcAvatarConfig.mode,
        presetGender:
          patch.mcAvatarConfig.presetGender !== undefined
            ? patch.mcAvatarConfig.presetGender === 'male'
              ? 'male'
              : patch.mcAvatarConfig.presetGender === 'custom'
                ? 'custom'
                : 'female'
            : current.mcAvatarConfig.presetGender || 'female',
        portraitUrl:
          patch.mcAvatarConfig.portraitUrl !== undefined
            ? patch.mcAvatarConfig.portraitUrl.trim()
            : current.mcAvatarConfig.portraitUrl,
        idleVideoUrl:
          patch.mcAvatarConfig.idleVideoUrl !== undefined
            ? patch.mcAvatarConfig.idleVideoUrl.trim()
            : current.mcAvatarConfig.idleVideoUrl,
        talkingVideoUrl:
          patch.mcAvatarConfig.talkingVideoUrl !== undefined
            ? patch.mcAvatarConfig.talkingVideoUrl.trim()
            : current.mcAvatarConfig.talkingVideoUrl,
        updatedAt: new Date().toISOString(),
      }
      : current.mcAvatarConfig;

    this.db
      .prepare(
        `INSERT INTO booth_live_configs (
          booth_id, company_id, live_platform, live_url, live_status, live_title,
          backdrop_config_json, backdrop_image_url, live_videos_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(booth_id) DO UPDATE SET
          company_id = excluded.company_id,
          live_platform = excluded.live_platform,
          live_url = excluded.live_url,
          live_status = excluded.live_status,
          live_title = excluded.live_title,
          backdrop_config_json = excluded.backdrop_config_json,
          backdrop_image_url = excluded.backdrop_image_url,
          live_videos_json = excluded.live_videos_json,
          updated_at = CURRENT_TIMESTAMP`
      )
      .run(
        boothId,
        current.companyId,
        nextPlatform,
        nextUrl,
        nextStatus,
        nextTitle,
        JSON.stringify({ ...nextBackdrop, mcAvatarConfig: nextMcAvatar }),
        nextImageUrl,
        JSON.stringify(nextVideos)
      );

    return this.getBoothLiveConfig(boothId)!;
  }

  getBoothLiveConfigsMap(
    boothIds: string[]
  ): Map<
    string,
    {
      livePlatform: V28BoothLiveConfig['livePlatform'];
      liveStatus: V28BoothLiveConfig['liveStatus'];
      liveTitle: string;
      liveUrl: string;
      tiktokUrl: string;
      facebookUrl: string;
      zaloPhone: string;
      backdropImageUrl: string;
      promoTags: Array<{ label: string; price: string }>;
      mcAvatarConfig: V28McAvatarConfig;
    }
  > {
    const result = new Map<
      string,
      {
        livePlatform: V28BoothLiveConfig['livePlatform'];
        liveStatus: V28BoothLiveConfig['liveStatus'];
        liveTitle: string;
        liveUrl: string;
        tiktokUrl: string;
        facebookUrl: string;
        zaloPhone: string;
        backdropImageUrl: string;
        promoTags: Array<{ label: string; price: string }>;
        mcAvatarConfig: V28McAvatarConfig;
      }
    >();
    if (boothIds.length === 0) return result;
    const DEFAULT_FEMALE_MC_PORTRAIT = '/mc/mc-female-portrait.jpg';
    const DEFAULT_FEMALE_MC_TALKING = '/mc/mc-female-talking.mp4';
    const placeholders = boothIds.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `SELECT booth_id, live_platform, live_status, live_title, live_url, backdrop_image_url, backdrop_config_json
         FROM booth_live_configs
         WHERE booth_id IN (${placeholders})`
      )
      .all(...boothIds) as Array<Record<string, unknown>>;
    for (const row of rows) {
      let promoTags: Array<{ label: string; price: string }> = [];
      let tiktokUrl = '';
      let facebookUrl = '';
      let zaloPhone = '';
      try {
        const parsed = JSON.parse(String(row.backdrop_config_json || '{}'));
        if (Array.isArray(parsed?.promoTags)) promoTags = parsed.promoTags;
        if (typeof parsed?.tiktokUrl === 'string') tiktokUrl = parsed.tiktokUrl.trim();
        if (typeof parsed?.facebookUrl === 'string') facebookUrl = parsed.facebookUrl.trim();
        if (typeof parsed?.zaloPhone === 'string' && parsed.zaloPhone.trim()) {
          zaloPhone = parsed.zaloPhone.trim();
        } else if (typeof parsed?.hotline === 'string' && parsed.hotline.trim()) {
          zaloPhone = parsed.hotline.trim();
        }
      } catch {
        promoTags = [];
      }
      const livePlat = (row.live_platform as V28BoothLiveConfig['livePlatform']) || 'off';
      const liveUrl = String(row.live_url || '');
      if (!tiktokUrl && livePlat === 'tiktok' && liveUrl) tiktokUrl = liveUrl;
      if (!facebookUrl && livePlat === 'facebook' && liveUrl) facebookUrl = liveUrl;
      let mcAvatarConfig: V28McAvatarConfig = {
        mode: 'human_avatar',
        presetGender: 'female',
        portraitUrl: DEFAULT_FEMALE_MC_PORTRAIT,
        idleVideoUrl: '',
        talkingVideoUrl: DEFAULT_FEMALE_MC_TALKING,
        updatedAt: '',
      };
      try {
        const parsedCfg = JSON.parse(String(row.backdrop_config_json || '{}')) as {
          mcAvatarConfig?: Partial<V28McAvatarConfig> | null;
        };
        const rawAv = parsedCfg?.mcAvatarConfig;
        if (rawAv && typeof rawAv === 'object') {
          const parsedMode = rawAv.mode === '3d_npc' ? '3d_npc' : 'human_avatar';
          const parsedGender =
            rawAv.presetGender === 'male' ? 'male' : rawAv.presetGender === 'custom' ? 'custom' : 'female';
          const pUrl = typeof rawAv.portraitUrl === 'string' ? rawAv.portraitUrl : '';
          const iUrl = typeof rawAv.idleVideoUrl === 'string' ? rawAv.idleVideoUrl : '';
          const tUrl = typeof rawAv.talkingVideoUrl === 'string' ? rawAv.talkingVideoUrl : '';
          const isFemaleHuman = parsedMode === 'human_avatar' && parsedGender === 'female';
          mcAvatarConfig = {
            mode: parsedMode,
            presetGender: parsedGender,
            portraitUrl: pUrl || (isFemaleHuman ? DEFAULT_FEMALE_MC_PORTRAIT : ''),
            idleVideoUrl: iUrl,
            talkingVideoUrl: tUrl || (isFemaleHuman ? DEFAULT_FEMALE_MC_TALKING : ''),
            updatedAt: typeof rawAv.updatedAt === 'string' ? rawAv.updatedAt : '',
          };
        }
      } catch {
        // keep default female MC
      }
      result.set(String(row.booth_id), {
        livePlatform: livePlat,
        liveStatus: (row.live_status as V28BoothLiveConfig['liveStatus']) || 'off',
        liveTitle: String(row.live_title || ''),
        liveUrl,
        tiktokUrl,
        facebookUrl,
        zaloPhone,
        backdropImageUrl: String(row.backdrop_image_url || ''),
        promoTags,
        mcAvatarConfig,
      });
    }
    for (const id of boothIds) {
      if (!result.has(id)) {
        result.set(id, {
          livePlatform: 'off',
          liveStatus: 'off',
          liveTitle: '',
          liveUrl: '',
          tiktokUrl: '',
          facebookUrl: '',
          zaloPhone: '',
          backdropImageUrl: '',
          promoTags: [],
          mcAvatarConfig: {
            mode: 'human_avatar',
            presetGender: 'female',
            portraitUrl: DEFAULT_FEMALE_MC_PORTRAIT,
            idleVideoUrl: '',
            talkingVideoUrl: DEFAULT_FEMALE_MC_TALKING,
            updatedAt: '',
          },
        });
      }
    }
    return result;
  }

  listBoothLiveComments(boothId: string, limit = 50): V28BoothLiveComment[] {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT id, booth_id, author_name, message, reply_text, language, created_at
         FROM booth_live_comments
         WHERE booth_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT ?`
      )
      .all(boothId, safeLimit) as Array<Record<string, unknown>>;
    return rows.reverse().map((r) => ({
      id: String(r.id),
      boothId: String(r.booth_id),
      authorName: String(r.author_name),
      message: String(r.message),
      replyText: r.reply_text ? String(r.reply_text) : null,
      language: String(r.language || 'vi-south'),
      createdAt: String(r.created_at),
    }));
  }

  addBoothLiveComment(
    boothId: string,
    input: { authorName: string; message: string; language?: string; replyText?: string | null }
  ): V28BoothLiveComment {
    const booth = this.getBoothById(boothId);
    if (!booth) {
      throw Object.assign(new Error(`Gian hàng '${boothId}' không tồn tại.`), { statusCode: 404 });
    }
    const id = `lc-${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO booth_live_comments (id, booth_id, author_name, message, reply_text, language, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        boothId,
        input.authorName.trim().slice(0, 60),
        input.message.trim().slice(0, 400),
        input.replyText ? input.replyText.trim().slice(0, 500) : null,
        (input.language || 'vi-south').trim(),
        now
      );
    return {
      id,
      boothId,
      authorName: input.authorName.trim().slice(0, 60),
      message: input.message.trim().slice(0, 400),
      replyText: input.replyText ? input.replyText.trim().slice(0, 500) : null,
      language: (input.language || 'vi-south').trim(),
      createdAt: now,
    };
  }

  private mapOnboardingRow(row: Record<string, unknown>): V28DomainOnboardingRequest {
    let extractedProducts: V28DomainOnboardingProduct[] = [];
    try {
      const parsed = JSON.parse(String(row.extracted_products_json || '[]'));
      if (Array.isArray(parsed)) extractedProducts = parsed;
    } catch {
      extractedProducts = [];
    }
    return {
      id: String(row.id),
      domainUrl: String(row.domain_url),
      companyName: String(row.company_name),
      companyIntro: String(row.company_intro || ''),
      companyId: row.company_id ? String(row.company_id) : null,
      boothId: row.booth_id ? String(row.booth_id) : null,
      submittedBy: String(row.submitted_by),
      requestedProductsCount: Number(row.requested_products_count || 50),
      extractedProducts,
      status: (row.status as V28DomainOnboardingRequest['status']) || 'pending_approval',
      reviewNote: String(row.review_note || ''),
      reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
      reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
      createdAt: String(row.created_at),
    };
  }

  createDomainOnboardingRequest(input: {
    domainUrl: string;
    companyName: string;
    companyIntro: string;
    companyId?: string | null;
    boothId?: string | null;
    submittedBy: string;
    requestedProductsCount: number;
    extractedProducts: V28DomainOnboardingProduct[];
  }): V28DomainOnboardingRequest {
    const id = `onb-${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO domain_onboarding_requests (
          id, domain_url, company_name, company_intro, company_id, booth_id,
          submitted_by, requested_products_count, extracted_products_json, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?)`
      )
      .run(
        id,
        input.domainUrl,
        input.companyName,
        input.companyIntro,
        input.companyId || null,
        input.boothId || null,
        input.submittedBy,
        Math.min(DEFAULT_EXHIBITOR_MAX_PRODUCTS, Math.max(1, input.requestedProductsCount)),
        JSON.stringify(input.extractedProducts),
        now
      );
    return this.getDomainOnboardingRequestById(id)!;
  }

  getDomainOnboardingRequestById(id: string): V28DomainOnboardingRequest | null {
    const row = this.db
      .prepare('SELECT * FROM domain_onboarding_requests WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapOnboardingRow(row) : null;
  }

  listDomainOnboardingRequests(status?: V28DomainOnboardingRequest['status']): V28DomainOnboardingRequest[] {
    const rows = status
      ? (this.db
        .prepare('SELECT * FROM domain_onboarding_requests WHERE status = ? ORDER BY created_at DESC')
        .all(status) as Array<Record<string, unknown>>)
      : (this.db
        .prepare('SELECT * FROM domain_onboarding_requests ORDER BY created_at DESC')
        .all() as Array<Record<string, unknown>>);
    return rows.map((r) => this.mapOnboardingRow(r));
  }

  updateDomainOnboardingDecision(
    id: string,
    decision: {
      status: 'approved' | 'rejected';
      reviewedBy: string;
      reviewNote?: string;
      companyId?: string | null;
      boothId?: string | null;
    }
  ): V28DomainOnboardingRequest {
    const existing = this.getDomainOnboardingRequestById(id);
    if (!existing) {
      throw Object.assign(new Error(`Yêu cầu onboarding '${id}' không tồn tại.`), { statusCode: 404 });
    }
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE domain_onboarding_requests
         SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = ?,
             company_id = COALESCE(?, company_id),
             booth_id = COALESCE(?, booth_id)
         WHERE id = ?`
      )
      .run(
        decision.status,
        decision.reviewedBy,
        decision.reviewNote || '',
        now,
        decision.companyId ?? null,
        decision.boothId ?? null,
        id
      );
    return this.getDomainOnboardingRequestById(id)!;
  }

  /**
   * Fill missing booth slots (slot_01..slot_0N) by reusing existing active products
   * and their ALREADY-CACHED audio assets — zero new TTS generation.
   */
  fillMissingBoothSlotsFromCachedProducts(options?: {
    targetSlotsPerBooth?: number;
    versionId?: string;
    dryRun?: boolean;
  }): {
    targetSlotsPerBooth: number;
    poolSize: number;
    cachedAudioPoolSize: number;
    versionSlotsAdded: number;
    legacySlotsAdded: number;
    boothsUpdated: number;
    dryRun: boolean;
  } {
    const targetSlots = Math.max(1, Math.min(18, Math.floor(options?.targetSlotsPerBooth ?? 6)));
    const dryRun = Boolean(options?.dryRun);
    const versionFilter = (options?.versionId || '').trim();

    const poolRows = this.db
      .prepare(
        `SELECT p.id,
                CASE WHEN p.source_url LIKE '%trienlamso.vn%' THEN 1 ELSE 0 END AS is_trienlamso,
                CASE WHEN EXISTS (
                  SELECT 1 FROM audio_assets a
                  WHERE a.entity_type = 'product'
                    AND a.entity_id = p.id
                    AND a.status = 'ready'
                    AND a.is_active = 1
                ) THEN 1 ELSE 0 END AS has_audio,
                CASE WHEN p.images_json LIKE '%product-images%' THEN 1 ELSE 0 END AS has_cutout
         FROM products p
         WHERE p.status = 'active'
           AND COALESCE(p.source_url, '') NOT LIKE '%example.com%'
         ORDER BY is_trienlamso DESC, has_audio DESC, has_cutout DESC, p.updated_at DESC, p.id ASC`
      )
      .all() as Array<{ id: string; has_audio: number; has_cutout: number }>;

    const pool = poolRows.map((r) => r.id);
    const cachedAudioPoolSize = poolRows.filter((r) => Number(r.has_audio) === 1).length;
    if (pool.length === 0) {
      return {
        targetSlotsPerBooth: targetSlots,
        poolSize: 0,
        cachedAudioPoolSize: 0,
        versionSlotsAdded: 0,
        legacySlotsAdded: 0,
        boothsUpdated: 0,
        dryRun,
      };
    }

    const slotIds = Array.from({ length: targetSlots }, (_, idx) => `slot_${String(idx + 1).padStart(2, '0')}`);
    const now = new Date().toISOString();
    let cursor = 0;
    let versionSlotsAdded = 0;
    let legacySlotsAdded = 0;
    const touchedBooths = new Set<string>();

    const pickNextProduct = (used: Set<string>): string => {
      for (let i = 0; i < pool.length; i++) {
        const cand = pool[(cursor + i) % pool.length];
        if (!used.has(cand)) {
          cursor = (cursor + i + 1) % pool.length;
          return cand;
        }
      }
      const fallback = pool[cursor % pool.length];
      cursor = (cursor + 1) % pool.length;
      return fallback;
    };

    const versionBooths = (versionFilter
      ? this.db
          .prepare('SELECT version_id, booth_id FROM exhibition_version_booths WHERE version_id = ? ORDER BY version_id, booth_id')
          .all(versionFilter)
      : this.db
          .prepare('SELECT version_id, booth_id FROM exhibition_version_booths ORDER BY version_id, booth_id')
          .all()) as Array<{ version_id: string; booth_id: string }>;

    const selectVerSlots = this.db.prepare(
      'SELECT slot_id, product_id FROM exhibition_version_booth_slots WHERE version_id = ? AND booth_id = ?'
    );
    const upsertVerSlot = this.db.prepare(
      `INSERT INTO exhibition_version_booth_slots (version_id, booth_id, slot_id, product_id, updated_at, display_order)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(version_id, booth_id, slot_id)
       DO UPDATE SET product_id = excluded.product_id, updated_at = excluded.updated_at, display_order = excluded.display_order`
    );

    const selectLegacySlots = this.db.prepare(
      'SELECT slot_id, product_id FROM booth_slot_assignments WHERE booth_id = ?'
    );
    const upsertLegacySlot = this.db.prepare(
      `INSERT INTO booth_slot_assignments (booth_id, slot_id, product_id, updated_at, display_order)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(booth_id, slot_id)
       DO UPDATE SET product_id = excluded.product_id, updated_at = excluded.updated_at, display_order = excluded.display_order`
    );

    if (!dryRun) this.db.exec('BEGIN');
    try {
      for (const vb of versionBooths) {
        const existing = selectVerSlots.all(vb.version_id, vb.booth_id) as Array<{
          slot_id: string;
          product_id: string | null;
        }>;
        const filledMap = new Map<string, string>();
        const usedProducts = new Set<string>();
        for (const row of existing) {
          if (row.product_id) {
            filledMap.set(row.slot_id, row.product_id);
            usedProducts.add(row.product_id);
          }
        }
        let changed = false;
        slotIds.forEach((slotId, order) => {
          if (!filledMap.has(slotId)) {
            const productId = pickNextProduct(usedProducts);
            usedProducts.add(productId);
            if (!dryRun) {
              upsertVerSlot.run(vb.version_id, vb.booth_id, slotId, productId, now, order);
            }
            versionSlotsAdded += 1;
            changed = true;
          }
        });
        if (changed) touchedBooths.add(vb.booth_id);
      }

      if (!versionFilter) {
        const legacyBooths = this.db
          .prepare('SELECT id FROM booths ORDER BY id')
          .all() as Array<{ id: string }>;
        for (const b of legacyBooths) {
          const existing = selectLegacySlots.all(b.id) as Array<{
            slot_id: string;
            product_id: string | null;
          }>;
          const filledMap = new Map<string, string>();
          const usedProducts = new Set<string>();
          for (const row of existing) {
            if (row.product_id) {
              filledMap.set(row.slot_id, row.product_id);
              usedProducts.add(row.product_id);
            }
          }
          let changed = false;
          slotIds.forEach((slotId, order) => {
            if (!filledMap.has(slotId)) {
              const productId = pickNextProduct(usedProducts);
              usedProducts.add(productId);
              if (!dryRun) {
                upsertLegacySlot.run(b.id, slotId, productId, now, order);
              }
              legacySlotsAdded += 1;
              changed = true;
            }
          });
          if (changed) touchedBooths.add(b.id);
        }
      }

      if (!dryRun) this.db.exec('COMMIT');
    } catch (err) {
      if (!dryRun) this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      targetSlotsPerBooth: targetSlots,
      poolSize: pool.length,
      cachedAudioPoolSize,
      versionSlotsAdded,
      legacySlotsAdded,
      boothsUpdated: touchedBooths.size,
      dryRun,
    };
  }

  close(): void {
    this.db.close();
  }
}
