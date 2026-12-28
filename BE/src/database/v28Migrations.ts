import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_BOOTHS,
  DEFAULT_PRODUCTS,
  DEFAULT_SLOT_ASSIGNMENTS,
} from '../schemas/expoSchemas.js';
import { slugifyCompanyName } from '../schemas/v28Schemas.js';
import type { V28MigrationReport } from './v28Types.js';

  export function ensureBaseTablesIfEmpty(db: DatabaseSync): void {
    const existing = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='booths'")
      .get() as { name?: string } | undefined;

    if (existing?.name === 'booths') {
      return;
    }

    // Fresh :memory: or brand-new dev DB: bootstrap with V27 base tables & default seed first
    db.exec(`
      CREATE TABLE IF NOT EXISTS booths (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        company_name TEXT NOT NULL DEFAULT '',
        tagline TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'General',
        color TEXT NOT NULL DEFAULT '#0ea5e9',
        logo_url TEXT NOT NULL DEFAULT '',
        banner_url TEXT NOT NULL DEFAULT '',
        contact_email TEXT NOT NULL DEFAULT '',
        contact_url TEXT NOT NULL DEFAULT '',
        position_x REAL NOT NULL,
        position_z REAL NOT NULL,
        rotation_y REAL NOT NULL DEFAULT 0,
        width REAL NOT NULL DEFAULT 4.8,
        depth REAL NOT NULL DEFAULT 3.8
      );
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        booth_id TEXT NOT NULL,
        name TEXT NOT NULL,
        price REAL NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'VND',
        description TEXT NOT NULL DEFAULT '',
        images_json TEXT NOT NULL DEFAULT '[]',
        video_url TEXT NOT NULL DEFAULT '',
        model_url TEXT NOT NULL DEFAULT '',
        source_url TEXT NOT NULL,
        contact_url TEXT NOT NULL DEFAULT '',
        sku TEXT NOT NULL DEFAULT '',
        in_stock INTEGER NOT NULL DEFAULT 1,
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS booth_slot_assignments (
        booth_id TEXT NOT NULL,
        slot_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (booth_id, slot_id),
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      );
    `);

    const insBooth = db.prepare(`
      INSERT INTO booths (id, name, company_name, tagline, description, category, color,
        logo_url, banner_url, contact_email, contact_url, position_x, position_z, rotation_y, width, depth)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const b of DEFAULT_BOOTHS) {
      insBooth.run(
        b.id,
        b.name,
        b.companyName || b.name,
        b.tagline,
        b.description,
        b.category,
        b.color,
        b.logoUrl || '',
        b.bannerUrl || '',
        b.contactEmail || '',
        b.contactUrl || '',
        b.positionX,
        b.positionZ,
        b.rotationY || 0,
        b.width || 4.8,
        b.depth || 3.8
      );
    }

    const insProd = db.prepare(`
      INSERT INTO products (id, booth_id, name, price, currency, description, images_json,
        video_url, model_url, source_url, contact_url, sku, in_stock)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of DEFAULT_PRODUCTS) {
      insProd.run(
        p.id,
        p.boothId,
        p.name,
        p.price,
        p.currency,
        p.description,
        JSON.stringify(p.images || []),
        p.videoUrl || '',
        p.modelUrl || '',
        p.sourceUrl || '',
        p.contactUrl || '',
        p.sku || '',
        p.inStock ? 1 : 0
      );
    }

    const insSlot = db.prepare(`
      INSERT INTO booth_slot_assignments (booth_id, slot_id, product_id, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    `);
    for (const s of DEFAULT_SLOT_ASSIGNMENTS) {
      insSlot.run(s.boothId, s.slotId, s.productId);
    }
    db.exec('PRAGMA user_version = 2;');
  }

  /**
   * Idempotent V28 Phase 1 Migration (user_version 2 -> 3).
   * Safe SQLite table-rebuild sequence: PRAGMA foreign_keys = OFF during BEGIN IMMEDIATE,
   * backfills deterministic Company records, rebuilds products with nullable booth_id
   * (ON DELETE SET NULL) & company_id (ON DELETE RESTRICT), preserves 100% of original
   * Booth IDs, Product IDs, and Slot Assignments, then verifies PRAGMA foreign_key_check & integrity_check.
   */

  export function runV28Migration(db: DatabaseSync): V28MigrationReport {
    const vRow = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
    const fromVersion = Number(vRow?.user_version || 0);

    const preCompanyCols = db.prepare('PRAGMA table_info(companies)').all() as { name: string }[];
    if (preCompanyCols.length > 0 && !preCompanyCols.some((c) => c.name === 'contact_phone')) {
      db.exec("ALTER TABLE companies ADD COLUMN contact_phone TEXT NOT NULL DEFAULT '';");
    }

    if (fromVersion < 3) {
      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec('BEGIN IMMEDIATE;');
      try {
        // 1. Create companies table
        db.exec(`
          CREATE TABLE IF NOT EXISTS companies (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            slug TEXT NOT NULL UNIQUE,
            description TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'General',
            logo_url TEXT NOT NULL DEFAULT '',
            banner_url TEXT NOT NULL DEFAULT '',
            contact_email TEXT NOT NULL DEFAULT '',
            contact_phone TEXT NOT NULL DEFAULT '',
            contact_url TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'active',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        const companyCols = db.prepare('PRAGMA table_info(companies)').all() as { name: string }[];
        if (!companyCols.some((c) => c.name === 'contact_phone')) {
          db.exec("ALTER TABLE companies ADD COLUMN contact_phone TEXT NOT NULL DEFAULT '';");
        }

        // 2. Extend booths table non-destructively
        const boothCols = db.prepare('PRAGMA table_info(booths)').all() as { name: string }[];
        if (!boothCols.some((c) => c.name === 'company_id')) {
          db.exec('ALTER TABLE booths ADD COLUMN company_id TEXT REFERENCES companies(id) ON DELETE SET NULL;');
        }
        if (!boothCols.some((c) => c.name === 'status')) {
          db.exec("ALTER TABLE booths ADD COLUMN status TEXT NOT NULL DEFAULT 'active';");
        }

        // 3. Deterministic Company backfill for all existing booths (idempotent — zero duplicates on re-run)
        const existingBooths = db
          .prepare('SELECT id, name, company_name, description, category, logo_url, banner_url, contact_email, contact_url, company_id FROM booths ORDER BY id ASC')
          .all() as Array<Record<string, unknown>>;

        const insertCompany = db.prepare(`
          INSERT OR IGNORE INTO companies (
            id, name, slug, description, category, logo_url, banner_url, contact_email, contact_url, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `);
        const linkBoothCompany = db.prepare('UPDATE booths SET company_id = ? WHERE id = ?');

        const usedSlugs = new Set<string>(
          (db.prepare('SELECT slug FROM companies').all() as Array<{ slug: string }>).map((r) => r.slug)
        );

        for (const b of existingBooths) {
          const boothId = String(b.id);
          const companyId = b.company_id ? String(b.company_id) : `company-${boothId}`;
          const compName = String(b.company_name || b.name || boothId).trim();
          let baseSlug = slugifyCompanyName(compName);
          let slug = baseSlug;
          let suffix = 2;
          while (usedSlugs.has(slug)) {
            slug = `${baseSlug}-${suffix++}`;
          }
          usedSlugs.add(slug);

          insertCompany.run(
            companyId,
            compName,
            slug,
            String(b.description || ''),
            String(b.category || 'General'),
            String(b.logo_url || ''),
            String(b.banner_url || ''),
            String(b.contact_email || ''),
            String(b.contact_url || '')
          );
          linkBoothCompany.run(companyId, boothId);
        }

        // Fallback default company in case an orphan product existed without a matching booth
        insertCompany.run(
          'company-default',
          'Grand Expo Default Company',
          'grand-expo-default',
          '',
          'General',
          '',
          '',
          '',
          ''
        );

        // 4. Rebuild products table: decouple booth_id (nullable, ON DELETE SET NULL) + bind company_id (NOT NULL, ON DELETE RESTRICT)
        db.exec(`
          CREATE TABLE products_v28_new (
            id TEXT PRIMARY KEY,
            company_id TEXT NOT NULL,
            booth_id TEXT NULL,
            name TEXT NOT NULL,
            price REAL NOT NULL DEFAULT 0,
            currency TEXT NOT NULL DEFAULT 'VND',
            description TEXT NOT NULL DEFAULT '',
            images_json TEXT NOT NULL DEFAULT '[]',
            video_url TEXT NOT NULL DEFAULT '',
            model_url TEXT NOT NULL DEFAULT '',
            source_url TEXT NOT NULL DEFAULT '',
            contact_url TEXT NOT NULL DEFAULT '',
            sku TEXT NOT NULL DEFAULT '',
            in_stock INTEGER NOT NULL DEFAULT 1,
            status TEXT NOT NULL DEFAULT 'active',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT,
            FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE SET NULL
          );
        `);

        db.exec(`
          INSERT INTO products_v28_new (
            id, company_id, booth_id, name, price, currency, description, images_json,
            video_url, model_url, source_url, contact_url, sku, in_stock, status, created_at, updated_at
          )
          SELECT
            p.id,
            COALESCE(b.company_id, 'company-default'),
            p.booth_id,
            p.name,
            p.price,
            p.currency,
            p.description,
            p.images_json,
            p.video_url,
            p.model_url,
            p.source_url,
            p.contact_url,
            p.sku,
            p.in_stock,
            'active',
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
          FROM products p
          LEFT JOIN booths b ON b.id = p.booth_id;
        `);

        // Rebuild booth_slot_assignments cleanly so FK points to the new products table
        db.exec(`
          CREATE TABLE booth_slot_assignments_v28_new (
            booth_id TEXT NOT NULL,
            slot_id TEXT NOT NULL,
            product_id TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (booth_id, slot_id),
            FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE RESTRICT,
            FOREIGN KEY (product_id) REFERENCES products_v28_new(id) ON DELETE CASCADE
          );
        `);
        db.exec(`
          INSERT INTO booth_slot_assignments_v28_new (booth_id, slot_id, product_id, updated_at)
          SELECT booth_id, slot_id, product_id, updated_at FROM booth_slot_assignments;
        `);

        db.exec('DROP TABLE booth_slot_assignments;');
        db.exec('DROP TABLE products;');
        db.exec('ALTER TABLE products_v28_new RENAME TO products;');
        db.exec('ALTER TABLE booth_slot_assignments_v28_new RENAME TO booth_slot_assignments;');

        // 5. Create import_jobs table
        db.exec(`
          CREATE TABLE IF NOT EXISTS import_jobs (
            id TEXT PRIMARY KEY,
            company_id TEXT NOT NULL,
            source_type TEXT NOT NULL,
            filename TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL,
            duplicate_strategy TEXT NOT NULL DEFAULT 'skip',
            total_rows INTEGER NOT NULL DEFAULT 0,
            created_count INTEGER NOT NULL DEFAULT 0,
            updated_count INTEGER NOT NULL DEFAULT 0,
            skipped_count INTEGER NOT NULL DEFAULT 0,
            failed_count INTEGER NOT NULL DEFAULT 0,
            duration_ms INTEGER NOT NULL DEFAULT 0,
            report_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT
          );
        `);

        // 6. Indexes & Unique SKU constraint per company (when SKU is non-empty)
        db.exec(`
          CREATE UNIQUE INDEX IF NOT EXISTS idx_products_company_sku_unique
            ON products(company_id, lower(trim(sku)))
            WHERE trim(sku) <> '';
          CREATE INDEX IF NOT EXISTS idx_products_company_status ON products(company_id, status);
          CREATE INDEX IF NOT EXISTS idx_booths_company_status ON booths(company_id, status);
          CREATE INDEX IF NOT EXISTS idx_import_jobs_company ON import_jobs(company_id, created_at);
        `);

        // Remove unused default company if no products/booths reference it
        const defaultRefs = Number(
          (
            db
              .prepare("SELECT COUNT(*) as c FROM products WHERE company_id = 'company-default'")
              .get() as { c: number }
          ).c
        );
        if (defaultRefs === 0) {
          db.exec("DELETE FROM companies WHERE id = 'company-default';");
        }

        db.exec('PRAGMA user_version = 3;');
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        db.exec('PRAGMA foreign_keys = ON;');
        throw err;
      }
      db.exec('PRAGMA foreign_keys = ON;');
    }

    // Phase 2 Migration: user_version 3 -> 4 (exhibitions, exhibition_versions, zones, exhibition_version_booths)
    const vAfterP1 = Number(
      ((db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined)?.user_version) || 0
    );
    if (vAfterP1 < 4) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(`
          CREATE TABLE IF NOT EXISTS exhibitions (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'active',
            active_version_id TEXT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS exhibition_versions (
            id TEXT PRIMARY KEY,
            exhibition_id TEXT NOT NULL,
            version_number INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'draft',
            target_booth_count INTEGER NOT NULL,
            layout_config_json TEXT NOT NULL,
            roof_config_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            published_at TEXT NULL,
            UNIQUE (exhibition_id, version_number),
            FOREIGN KEY (exhibition_id) REFERENCES exhibitions(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS zones (
            id TEXT PRIMARY KEY,
            version_id TEXT NOT NULL,
            code TEXT NOT NULL,
            display_name TEXT NOT NULL,
            category_tag TEXT NOT NULL DEFAULT '',
            bounds_json TEXT NOT NULL DEFAULT '{}',
            sort_order INTEGER NOT NULL DEFAULT 1,
            UNIQUE (version_id, code),
            FOREIGN KEY (version_id) REFERENCES exhibition_versions(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS exhibition_version_booths (
            version_id TEXT NOT NULL,
            booth_id TEXT NOT NULL,
            zone_id TEXT NOT NULL,
            slot_index INTEGER NOT NULL DEFAULT 0,
            position_x REAL NOT NULL,
            position_z REAL NOT NULL,
            rotation_y REAL NOT NULL DEFAULT 0,
            archetype_id TEXT NOT NULL DEFAULT 'grand_portal',
            placement_status TEXT NOT NULL DEFAULT 'placed',
            PRIMARY KEY (version_id, booth_id),
            FOREIGN KEY (version_id) REFERENCES exhibition_versions(id) ON DELETE CASCADE,
            FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE RESTRICT,
            FOREIGN KEY (zone_id) REFERENCES zones(id) ON DELETE RESTRICT
          );

          CREATE INDEX IF NOT EXISTS idx_exhibition_versions_exh ON exhibition_versions(exhibition_id, status);
          CREATE INDEX IF NOT EXISTS idx_zones_version ON zones(version_id, sort_order);
          CREATE INDEX IF NOT EXISTS idx_evb_version_zone ON exhibition_version_booths(version_id, zone_id);
          CREATE INDEX IF NOT EXISTS idx_evb_booth ON exhibition_version_booths(booth_id);
        `);

        db.exec('PRAGMA user_version = 4;');
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }

    // Phase 4.2 + 5 + 6 Migration: user_version 4 -> 5 (categories, audio_assets, booth_faqs, ai_usage_logs)
    const vAfterP2 = Number(
      ((db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined)?.user_version) || 0
    );
    if (vAfterP2 < 5) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(`
          CREATE TABLE IF NOT EXISTS categories (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            slug TEXT NOT NULL UNIQUE,
            description TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT '#0ea5e9',
            sort_order INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS audio_assets (
            audio_id TEXT PRIMARY KEY,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            slot_key TEXT NOT NULL,
            content_hash TEXT NOT NULL,
            language TEXT NOT NULL DEFAULT 'vi-VN',
            voice_id TEXT NOT NULL DEFAULT 'vi-VN-default',
            model_id TEXT NOT NULL DEFAULT 'gemini-3.8-flash-lite-tts',
            storage_key TEXT NOT NULL,
            mime_type TEXT NOT NULL DEFAULT 'audio/wav',
            duration_sec REAL NOT NULL DEFAULT 0,
            transcript TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'ready',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (entity_type, entity_id, slot_key, content_hash)
          );

          CREATE TABLE IF NOT EXISTS booth_faqs (
            id TEXT PRIMARY KEY,
            booth_id TEXT NOT NULL,
            company_id TEXT NOT NULL,
            question TEXT NOT NULL,
            answer TEXT NOT NULL,
            approved INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE,
            FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS ai_usage_logs (
            id TEXT PRIMARY KEY,
            booth_id TEXT NOT NULL,
            company_id TEXT NOT NULL,
            session_id TEXT NOT NULL DEFAULT '',
            mode TEXT NOT NULL,
            provider TEXT NOT NULL,
            model_id TEXT NOT NULL,
            prompt_tokens INTEGER NOT NULL DEFAULT 0,
            output_tokens INTEGER NOT NULL DEFAULT 0,
            duration_sec REAL NOT NULL DEFAULT 0,
            estimated_cost_usd REAL NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          );

          CREATE INDEX IF NOT EXISTS idx_audio_entity ON audio_assets(entity_type, entity_id, slot_key);
          CREATE INDEX IF NOT EXISTS idx_audio_hash ON audio_assets(content_hash);
          CREATE INDEX IF NOT EXISTS idx_faqs_booth ON booth_faqs(booth_id, approved);
          CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage_logs(created_at, mode);
        `);

        // Add nullable category_id columns safely
        const prodCols = db.prepare('PRAGMA table_info(products)').all() as { name: string }[];
        if (!prodCols.some((c) => c.name === 'category_id')) {
          db.exec('ALTER TABLE products ADD COLUMN category_id TEXT NULL REFERENCES categories(id) ON DELETE SET NULL;');
        }
        const zoneCols = db.prepare('PRAGMA table_info(zones)').all() as { name: string }[];
        if (!zoneCols.some((c) => c.name === 'category_id')) {
          db.exec('ALTER TABLE zones ADD COLUMN category_id TEXT NULL REFERENCES categories(id) ON DELETE SET NULL;');
        }
        const evbCols = db.prepare('PRAGMA table_info(exhibition_version_booths)').all() as { name: string }[];
        if (!evbCols.some((c) => c.name === 'category_id')) {
          db.exec('ALTER TABLE exhibition_version_booths ADD COLUMN category_id TEXT NULL REFERENCES categories(id) ON DELETE SET NULL;');
        }

        // Seed 6 standard stable exhibition categories idempotently
        const defaultCats = [
          ['cat-tech', 'Công nghệ & Điện tử', 'cong-nghe-dien-tu', 'Thiết bị thông minh, AI, phần cứng & phần mềm', '#0ea5e9', 1],
          ['cat-living', 'Nội thất & Trang trí', 'noi-that-trang-tri', 'Kiến trúc, nội thất hiện đại & chiếu sáng', '#8b5cf6', 2],
          ['cat-food', 'Thực phẩm & Đồ uống', 'thuc-pham-do-uong', 'Nông sản, cà phê đặc sản & đồ uống hữu cơ', '#10b981', 3],
          ['cat-industrial', 'Thiết bị công nghiệp', 'thiet-bi-cong-nghiep', 'Tự động hóa, robot & sản xuất thông minh', '#f59e0b', 4],
          ['cat-energy', 'Năng lượng & Xanh', 'nang-luong-xanh', 'Điện mặt trời, lưu trữ & giải pháp bền vững', '#14b8a6', 5],
          ['cat-lifestyle', 'Thời trang & Mỹ phẩm', 'thoi-trang-my-pham', 'Thời trang thiết kế, làm đẹp & chăm sóc cá nhân', '#ec4899', 6],
        ] as const;
        const insCat = db.prepare(`
          INSERT OR IGNORE INTO categories (id, name, slug, description, color, sort_order)
          VALUES (?, ?, ?, ?, ?, ?)
        `);
        for (const c of defaultCats) {
          insCat.run(c[0], c[1], c[2], c[3], c[4], c[5]);
        }

        db.exec('PRAGMA user_version = 5;');
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }

    // Phase 1 Hybrid TTS & Audio Management: Additive, non-destructive extension of audio_assets
    // Preserves 100% of existing audio_assets rows while adding provider, source_type, staleness, and batch job tracking.
    const audioCols = db.prepare('PRAGMA table_info(audio_assets)').all() as { name: string }[];
    const hasAudioCol = (name: string) => audioCols.some((c) => c.name === name);
    if (audioCols.length > 0) {
      const additiveColumns: Array<[string, string]> = [
        ['source_type', "TEXT NOT NULL DEFAULT 'pre_generated'"],
        ['provider', "TEXT NOT NULL DEFAULT 'gemini'"],
        ['speed', 'REAL NOT NULL DEFAULT 1.0'],
        ['style', "TEXT NOT NULL DEFAULT ''"],
        ['config_version', "TEXT NOT NULL DEFAULT 'v1'"],
        ['needs_update', 'INTEGER NOT NULL DEFAULT 0'],
        ['is_active', 'INTEGER NOT NULL DEFAULT 1'],
        ['original_filename', "TEXT NOT NULL DEFAULT ''"],
        ['error_message', "TEXT NOT NULL DEFAULT ''"],
        ['updated_at', "TEXT NOT NULL DEFAULT ''"],
        ['logical_voice_id', "TEXT NOT NULL DEFAULT ''"],
        ['style_hash', "TEXT NOT NULL DEFAULT ''"],
      ];
      for (const [colName, colDef] of additiveColumns) {
        if (!hasAudioCol(colName)) {
          db.exec(`ALTER TABLE audio_assets ADD COLUMN ${colName} ${colDef};`);
        }
      }
      db.exec(`
        UPDATE audio_assets
        SET updated_at = COALESCE(NULLIF(updated_at, ''), created_at)
        WHERE updated_at = '';
        UPDATE audio_assets
        SET provider = 'local-fallback'
        WHERE provider = 'gemini' AND model_id LIKE '%local-fallback%';
        CREATE INDEX IF NOT EXISTS idx_audio_entity_active
          ON audio_assets(entity_type, entity_id, slot_key, is_active, status);
        CREATE INDEX IF NOT EXISTS idx_audio_logical_voice
          ON audio_assets(entity_type, entity_id, slot_key, logical_voice_id, is_active, status);
        CREATE INDEX IF NOT EXISTS idx_audio_storage_key
          ON audio_assets(storage_key);
      `);
    }

    db.exec(`
      CREATE TABLE IF NOT EXISTS audio_batch_jobs (
        job_id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'queued',
        total_items INTEGER NOT NULL DEFAULT 0,
        completed_items INTEGER NOT NULL DEFAULT 0,
        succeeded_items INTEGER NOT NULL DEFAULT 0,
        failed_items INTEGER NOT NULL DEFAULT 0,
        skipped_items INTEGER NOT NULL DEFAULT 0,
        concurrency INTEGER NOT NULL DEFAULT 2,
        provider_override TEXT NOT NULL DEFAULT '',
        voice_id TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL DEFAULT 'admin',
        errors_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      -- Phase 1.1: Per-entity audio mode management (AUTO | AI_GENERATED | RECORDED)
      CREATE TABLE IF NOT EXISTS audio_entity_configs (
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        audio_mode TEXT NOT NULL DEFAULT 'AUTO',
        preferred_provider TEXT NOT NULL DEFAULT '',
        model_id TEXT NOT NULL DEFAULT '',
        voice_id TEXT NOT NULL DEFAULT '',
        speed REAL NOT NULL DEFAULT 1.0,
        style TEXT NOT NULL DEFAULT '',
        custom_transcript TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (entity_type, entity_id)
      );

      -- Phase 1.1: Backend-enforced Voice Sample Approval registry
      CREATE TABLE IF NOT EXISTS audio_voice_approvals (
        approval_id TEXT PRIMARY KEY,
        config_signature TEXT NOT NULL UNIQUE,
        provider TEXT NOT NULL,
        model_id TEXT NOT NULL,
        voice_id TEXT NOT NULL,
        speed REAL NOT NULL DEFAULT 1.0,
        style TEXT NOT NULL DEFAULT '',
        sample_audio_id TEXT NOT NULL DEFAULT '',
        sample_transcript TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'previewed',
        approved_by TEXT NOT NULL DEFAULT '',
        approved_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      -- Phase 1 (Automatic Product Asset Lifecycle): Persistent Outbox Table
      CREATE TABLE IF NOT EXISTS product_asset_jobs (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        asset_type TEXT NOT NULL CHECK(asset_type IN ('image', 'audio_north', 'audio_south')),
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'processing', 'ready', 'failed', 'paused', 'cancelled')),
        content_hash TEXT NOT NULL,
        source_url TEXT NOT NULL DEFAULT '',
        target_key TEXT NOT NULL DEFAULT '',
        priority INTEGER NOT NULL DEFAULT 100,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        next_retry_at TEXT,
        lease_owner TEXT,
        lease_expires_at TEXT,
        last_error_code TEXT,
        last_error_message TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        completed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_product_asset_jobs_claim
        ON product_asset_jobs(status, next_retry_at, priority, created_at);
      CREATE INDEX IF NOT EXISTS idx_product_asset_jobs_product
        ON product_asset_jobs(product_id, asset_type, status);
      CREATE INDEX IF NOT EXISTS idx_product_asset_jobs_company
        ON product_asset_jobs(company_id, status);
      CREATE INDEX IF NOT EXISTS idx_product_asset_jobs_lease
        ON product_asset_jobs(status, lease_expires_at);
    `);

    // Phase 1.1 & 7B.3 additive columns on audio_batch_jobs for pause_reason, approval_id, voice context, recovery & quota metadata
    const batchCols = db.prepare('PRAGMA table_info(audio_batch_jobs)').all() as { name: string }[];
    const ensureBatchCol = (colName: string, ddlType: string) => {
      if (!batchCols.some((c) => c.name === colName)) {
        db.exec(`ALTER TABLE audio_batch_jobs ADD COLUMN ${colName} ${ddlType};`);
      }
    };
    ensureBatchCol('pause_reason', "TEXT NOT NULL DEFAULT ''");
    ensureBatchCol('approval_id', "TEXT NOT NULL DEFAULT ''");
    ensureBatchCol('logical_voice_id', "TEXT NOT NULL DEFAULT ''");
    ensureBatchCol('model_id', "TEXT NOT NULL DEFAULT ''");
    ensureBatchCol('speed', 'REAL NOT NULL DEFAULT 1.0');
    ensureBatchCol('style', "TEXT NOT NULL DEFAULT ''");
    ensureBatchCol('config_signature', "TEXT NOT NULL DEFAULT ''");
    ensureBatchCol('entity_type', "TEXT NOT NULL DEFAULT 'all'");
    ensureBatchCol('company_id', "TEXT NOT NULL DEFAULT ''");
    ensureBatchCol('pending_items_json', "TEXT NOT NULL DEFAULT '[]'");
    ensureBatchCol('quota_metadata_json', "TEXT NOT NULL DEFAULT '{}'");
    ensureBatchCol('worker_pid', 'INTEGER NOT NULL DEFAULT 0');
    ensureBatchCol('request_pacing_ms', 'INTEGER NOT NULL DEFAULT 0');
    ensureBatchCol('hard_limit', 'INTEGER NOT NULL DEFAULT 0');

    // Safe non-destructive backfill for existing entities that already have uploaded or pre_generated audio
    db.exec(`
      INSERT OR IGNORE INTO audio_entity_configs (entity_type, entity_id, audio_mode, updated_at)
      SELECT DISTINCT entity_type, entity_id, 'RECORDED', CURRENT_TIMESTAMP
      FROM audio_assets
      WHERE is_active = 1 AND status = 'ready' AND source_type = 'uploaded';

      INSERT OR IGNORE INTO audio_entity_configs (entity_type, entity_id, audio_mode, preferred_provider, model_id, voice_id, updated_at)
      SELECT entity_type, entity_id, 'AI_GENERATED', provider, model_id, voice_id, CURRENT_TIMESTAMP
      FROM audio_assets
      WHERE is_active = 1 AND status = 'ready' AND source_type = 'pre_generated'
        AND model_id NOT LIKE '%local-fallback%' AND provider != 'local-fallback'
      GROUP BY entity_type, entity_id;
    `);

    // Additive, idempotent per-version snapshot tables (V28-AUDIT-001: strict Draft/Published isolation)
    db.exec(`
      CREATE TABLE IF NOT EXISTS exhibition_version_booth_meta (
        version_id TEXT NOT NULL,
        booth_id TEXT NOT NULL,
        booth_name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'General',
        company_id TEXT NULL,
        company_name TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (version_id, booth_id),
        FOREIGN KEY (version_id) REFERENCES exhibition_versions(id) ON DELETE CASCADE,
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS exhibition_version_booth_slots (
        version_id TEXT NOT NULL,
        booth_id TEXT NOT NULL,
        slot_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (version_id, booth_id, slot_id),
        FOREIGN KEY (version_id) REFERENCES exhibition_versions(id) ON DELETE CASCADE,
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_evbm_version ON exhibition_version_booth_meta(version_id);
      CREATE INDEX IF NOT EXISTS idx_evbs_version ON exhibition_version_booth_slots(version_id, booth_id);

      -- Phase 4: Server-Verified Visitor Journey Tracking (additive, idempotent, zero PII)
      CREATE TABLE IF NOT EXISTS visitor_sessions (
        visitor_id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS visitor_booth_visits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        visitor_id TEXT NOT NULL,
        exhibition_id TEXT NOT NULL,
        version_id TEXT NOT NULL,
        booth_id TEXT NOT NULL,
        interaction_type TEXT NOT NULL DEFAULT 'booth_focus',
        first_visited_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (visitor_id, version_id, booth_id),
        FOREIGN KEY (visitor_id) REFERENCES visitor_sessions(visitor_id) ON DELETE CASCADE,
        FOREIGN KEY (version_id) REFERENCES exhibition_versions(id) ON DELETE CASCADE,
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_vbv_visitor_version
        ON visitor_booth_visits(visitor_id, version_id);

      -- Phase 5: Visitor Rewards Redemption & Admin Verification (additive, idempotent)
      CREATE TABLE IF NOT EXISTS reward_policies (
        version_id TEXT PRIMARY KEY,
        required_unique_booths INTEGER NOT NULL DEFAULT 30,
        reward_title TEXT NOT NULL DEFAULT 'Quà tặng tham quan Grand Expo V28',
        reward_description TEXT NOT NULL DEFAULT 'Đăng ký xác minh nhận quà sau khi tham quan đủ số gian hàng quy định.',
        enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (version_id) REFERENCES exhibition_versions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS reward_redemptions (
        id TEXT PRIMARY KEY,
        redemption_code TEXT NOT NULL UNIQUE,
        visitor_id TEXT NOT NULL,
        exhibition_id TEXT NOT NULL,
        version_id TEXT NOT NULL,
        recipient_name TEXT NOT NULL,
        contact_phone TEXT NULL,
        contact_email TEXT NULL,
        consent_accepted INTEGER NOT NULL DEFAULT 1,
        recorded_unique_booths INTEGER NOT NULL,
        required_unique_booths INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        risk_flags_json TEXT NOT NULL DEFAULT '[]',
        risk_level TEXT NOT NULL DEFAULT 'low',
        reviewed_by TEXT NULL,
        reviewed_at TEXT NULL,
        rejection_reason TEXT NULL,
        fulfilled_by TEXT NULL,
        fulfilled_at TEXT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (visitor_id, version_id),
        FOREIGN KEY (visitor_id) REFERENCES visitor_sessions(visitor_id) ON DELETE CASCADE,
        FOREIGN KEY (version_id) REFERENCES exhibition_versions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS reward_redemption_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        redemption_id TEXT NOT NULL,
        action TEXT NOT NULL,
        from_status TEXT NULL,
        to_status TEXT NOT NULL,
        actor TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (redemption_id) REFERENCES reward_redemptions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_rr_version_status
        ON reward_redemptions(version_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_rral_redemption
        ON reward_redemption_audit_logs(redemption_id, created_at);

      -- Multi-Shop Phase 1: Exhibitor Accounts & Per-Booth Submissions (additive, idempotent)
      CREATE TABLE IF NOT EXISTS company_accounts (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        company_id TEXT NOT NULL,
        booth_id TEXT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_company_accounts_company
        ON company_accounts(company_id);

      CREATE TABLE IF NOT EXISTS booth_submissions (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        booth_id TEXT NOT NULL,
        submitted_by TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        payload_json TEXT NOT NULL DEFAULT '{}',
        reviewer_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        reviewed_at TEXT NULL,
        FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_booth_submissions_status
        ON booth_submissions(status, created_at);

      -- Phase 2: Per-Booth Livestream & Backdrop Studio Config (additive, idempotent)
      CREATE TABLE IF NOT EXISTS booth_live_configs (
        booth_id TEXT PRIMARY KEY,
        company_id TEXT NULL,
        live_platform TEXT NOT NULL DEFAULT 'off' CHECK (live_platform IN ('off', 'facebook', 'tiktok', 'hls', 'ai_247')),
        live_url TEXT NOT NULL DEFAULT '',
        live_status TEXT NOT NULL DEFAULT 'off' CHECK (live_status IN ('off', 'scheduled', 'live')),
        live_title TEXT NOT NULL DEFAULT '',
        backdrop_config_json TEXT NOT NULL DEFAULT '{}',
        backdrop_image_url TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE,
        FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL
      );

      -- Phase 3: Per-Booth Livestream Room Comments (additive, idempotent)
      CREATE TABLE IF NOT EXISTS booth_live_comments (
        id TEXT PRIMARY KEY,
        booth_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        message TEXT NOT NULL,
        reply_text TEXT NULL,
        language TEXT NOT NULL DEFAULT 'vi-south',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_booth_live_comments_booth
        ON booth_live_comments(booth_id, created_at);

      -- Phase 5: Domain Onboarding Pending Approval Queue (additive, idempotent)
      CREATE TABLE IF NOT EXISTS domain_onboarding_requests (
        id TEXT PRIMARY KEY,
        domain_url TEXT NOT NULL,
        company_name TEXT NOT NULL,
        company_intro TEXT NOT NULL DEFAULT '',
        company_id TEXT NULL,
        booth_id TEXT NULL,
        submitted_by TEXT NOT NULL,
        requested_products_count INTEGER NOT NULL DEFAULT 50,
        extracted_products_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'approved', 'rejected')),
        review_note TEXT NOT NULL DEFAULT '',
        reviewed_by TEXT NULL,
        reviewed_at TEXT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_domain_onboarding_status
        ON domain_onboarding_requests(status, created_at);

      CREATE TABLE IF NOT EXISTS pending_booth_placements (
        id TEXT PRIMARY KEY,
        booth_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        product_ids_json TEXT NOT NULL DEFAULT '[]',
        replace_existing INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'waiting_assets' CHECK (status IN ('waiting_assets', 'placed', 'cancelled')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        placed_at TEXT NULL,
        FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE CASCADE,
        FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_pending_booth_placements_status
        ON pending_booth_placements(status, created_at);
    `);

    // Phase 2 Booth Pagination Migration: user_version -> 6 (additive display_order & unique product-per-booth)
    const vBeforeP2Pagination = Number(
      ((db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined)?.user_version) || 0
    );
    if (vBeforeP2Pagination < 6) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        const bsaCols = new Set(
          (db.prepare('PRAGMA table_info(booth_slot_assignments)').all() as Array<{ name: string }>).map(
            (c) => c.name
          )
        );
        if (!bsaCols.has('display_order')) {
          db.exec('ALTER TABLE booth_slot_assignments ADD COLUMN display_order INTEGER NOT NULL DEFAULT 0;');
        }

        const evbsCols = new Set(
          (db.prepare('PRAGMA table_info(exhibition_version_booth_slots)').all() as Array<{ name: string }>).map(
            (c) => c.name
          )
        );
        if (!evbsCols.has('display_order')) {
          db.exec(
            'ALTER TABLE exhibition_version_booth_slots ADD COLUMN display_order INTEGER NOT NULL DEFAULT 0;'
          );
        }

        db.exec(`
          UPDATE booth_slot_assignments
          SET display_order = CASE
            WHEN slot_id GLOB 'slot_[0-9]*' THEN MAX(0, CAST(substr(slot_id, 6) AS INTEGER) - 1)
            ELSE 0
          END;

          UPDATE exhibition_version_booth_slots
          SET display_order = CASE
            WHEN slot_id GLOB 'slot_[0-9]*' THEN MAX(0, CAST(substr(slot_id, 6) AS INTEGER) - 1)
            ELSE 0
          END;

          DELETE FROM booth_slot_assignments
          WHERE rowid NOT IN (
            SELECT MIN(rowid) FROM booth_slot_assignments GROUP BY booth_id, product_id
          );

          DELETE FROM exhibition_version_booth_slots
          WHERE rowid NOT IN (
            SELECT MIN(rowid) FROM exhibition_version_booth_slots GROUP BY version_id, booth_id, product_id
          );

          CREATE UNIQUE INDEX IF NOT EXISTS idx_bsa_booth_product_unique
            ON booth_slot_assignments(booth_id, product_id);
          CREATE UNIQUE INDEX IF NOT EXISTS idx_evbs_version_booth_product_unique
            ON exhibition_version_booth_slots(version_id, booth_id, product_id);
          CREATE INDEX IF NOT EXISTS idx_bsa_booth_order
            ON booth_slot_assignments(booth_id, display_order, slot_id);
          CREATE INDEX IF NOT EXISTS idx_evbs_version_booth_order
            ON exhibition_version_booth_slots(version_id, booth_id, display_order, slot_id);

          PRAGMA user_version = 6;
        `);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }

    // Ensure companies.max_products column exists (additive, nullable -> defaults to MAX_PRODUCTS_PER_COMPANY=300 for legacy)
    const companyCols = (db.prepare('PRAGMA table_info(companies)').all() as Array<{ name: string }>).map(
      (c) => c.name
    );
    if (!companyCols.includes('max_products')) {
      db.exec('ALTER TABLE companies ADD COLUMN max_products INTEGER NULL;');
    }

    // Ensure booth_live_configs.live_videos_json column exists (Phase A1 additive, idempotent)
    const liveCfgCols = (db.prepare('PRAGMA table_info(booth_live_configs)').all() as Array<{ name: string }>).map(
      (c) => c.name
    );
    if (!liveCfgCols.includes('live_videos_json')) {
      db.exec("ALTER TABLE booth_live_configs ADD COLUMN live_videos_json TEXT NOT NULL DEFAULT '[]';");
    }

    // Phase 7 Migration: user_version 6 -> 7 (consolidate COTAB AI chat session/lead tables & indexes into central migrations)
    const currentV7 = Number(
      ((db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined)?.user_version) || 0
    );
    if (currentV7 < 7) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(`
          CREATE TABLE IF NOT EXISTS cotab_ai_sessions (
            session_id TEXT PRIMARY KEY,
            channel TEXT NOT NULL DEFAULT 'website',
            locale TEXT NOT NULL DEFAULT 'vi',
            mode TEXT NOT NULL DEFAULT 'concise',
            intent TEXT NOT NULL DEFAULT 'sales',
            customer_phone TEXT,
            customer_email TEXT,
            lead_synced_phones TEXT NOT NULL DEFAULT '[]',
            is_support_or_renewal INTEGER NOT NULL DEFAULT 0,
            phone_confirmed_once INTEGER NOT NULL DEFAULT 0,
            human_paused_until TEXT,
            messages_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS cotab_ai_leads (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            channel TEXT NOT NULL DEFAULT 'website',
            intent TEXT NOT NULL DEFAULT 'sales',
            customer_phone TEXT NOT NULL,
            customer_email TEXT,
            topic TEXT,
            summary TEXT,
            relay_status TEXT NOT NULL DEFAULT 'saved',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          );

          CREATE INDEX IF NOT EXISTS idx_cotab_ai_leads_phone ON cotab_ai_leads(customer_phone);
          CREATE INDEX IF NOT EXISTS idx_cotab_ai_leads_updated ON cotab_ai_leads(updated_at DESC);
          CREATE INDEX IF NOT EXISTS idx_cotab_ai_sessions_updated ON cotab_ai_sessions(updated_at DESC);

          PRAGMA user_version = 7;
        `);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }

    const fkRows = db.prepare('PRAGMA foreign_key_check').all();
    const integrityRow = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    const jmRow = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };

    if (fkRows.length > 0) {
      throw new Error(`SQLite foreign_key_check failed after V28 migration: ${JSON.stringify(fkRows)}`);
    }
    if (integrityRow.integrity_check !== 'ok') {
      throw new Error(`SQLite integrity_check failed: ${integrityRow.integrity_check}`);
    }

    return {
      fromVersion,
      toVersion: 7,
      journalMode: String(jmRow?.journal_mode || ''),
      foreignKeyCheckOk: fkRows.length === 0,
      integrityCheckOk: integrityRow.integrity_check === 'ok',
      counts: {
        companies: Number((db.prepare('SELECT COUNT(*) as c FROM companies').get() as { c: number }).c),
        booths: Number((db.prepare('SELECT COUNT(*) as c FROM booths').get() as { c: number }).c),
        products: Number((db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c),
        boothSlotAssignments: Number(
          (db.prepare('SELECT COUNT(*) as c FROM booth_slot_assignments').get() as { c: number }).c
        ),
        importJobs: Number((db.prepare('SELECT COUNT(*) as c FROM import_jobs').get() as { c: number }).c),
      },
    };
  }

