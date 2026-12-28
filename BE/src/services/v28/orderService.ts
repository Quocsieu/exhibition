import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import nodemailer from 'nodemailer';

export type V28OrderStatus = 'pending' | 'confirmed' | 'shipping' | 'completed' | 'cancelled';

export const V28_ORDER_STATUSES: readonly V28OrderStatus[] = [
  'pending',
  'confirmed',
  'shipping',
  'completed',
  'cancelled',
] as const;

export const ALLOWED_ORDER_TRANSITIONS: Record<V28OrderStatus, readonly V28OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipping', 'cancelled'],
  shipping: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const ORDER_STATUS_LABEL_VI: Record<V28OrderStatus, string> = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao',
  completed: 'Hoàn tất',
  cancelled: 'Đã hủy',
};

export interface V28OrderRecord {
  id: string;
  orderCode: string;
  boothId: string;
  boothName: string;
  productId: string;
  productName: string;
  unitPrice: number;
  currency: string;
  quantity: number;
  totalPrice: number;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  note: string;
  status: V28OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface V28PublicOrderLookupItem {
  id: string;
  orderCode: string;
  boothId: string;
  boothName: string;
  productId: string;
  productName: string;
  unitPrice: number;
  currency: string;
  quantity: number;
  totalPrice: number;
  customerNameMasked: string;
  customerPhoneMasked: string;
  shippingAddressMasked: string;
  isUnmasked: boolean;
  note: string;
  status: V28OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface V28BoothOwnerAccount {
  id: string;
  boothId: string;
  boothName: string;
  username: string;
  ownerEmail: string;
  status: 'active' | 'disabled';
  orderCount: number;
  pendingCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface V28BoothOwnerSession {
  token: string;
  accountId: string;
  boothId: string;
  boothName: string;
  username: string;
  ownerEmail: string;
  expiresAt: string;
}

export function normalizeVnPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.startsWith('84') && digits.length >= 11) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export function maskCustomerName(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '***';
  if (parts.length === 1) {
    const p = parts[0];
    return p.length <= 2 ? `${p[0] || '*'}*` : `${p.slice(0, 2)}***`;
  }
  const first = parts[0];
  const last = parts[parts.length - 1];
  const firstMasked = first.length <= 2 ? `${first[0] || '*'}*` : `${first.slice(0, 2)}***`;
  return `${firstMasked} ${last}`;
}

export function maskPhone(phone: string): string {
  const clean = normalizeVnPhone(phone);
  if (clean.length < 6) return '***';
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

export function maskAddress(addr: string): string {
  const trimmed = String(addr || '').trim();
  if (!trimmed) return '***';
  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return `***, ${parts.slice(-2).join(', ')}`;
  }
  if (trimmed.length <= 10) return '***';
  return `***${trimmed.slice(-8)}`;
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, useSalt, 64).toString('hex');
  return { salt: useSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function generateOrderCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'DH-';
  for (let i = 0; i < 6; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

export class V28OrderService {
  private readonly db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolved =
      dbPath ||
      path.resolve(
        process.env.V28_ORDERS_DB_PATH ||
          path.join(process.cwd(), 'data', 'v28_orders.db')
      );
    if (resolved !== ':memory:') {
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
    }
    this.db = new DatabaseSync(resolved);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    const currentVer = Number(
      ((this.db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined)?.user_version) || 0
    );
    if (currentVer >= 1) return;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS booth_owner_accounts (
          id TEXT PRIMARY KEY,
          booth_id TEXT NOT NULL UNIQUE,
          booth_name TEXT NOT NULL DEFAULT '',
          username TEXT NOT NULL UNIQUE,
          owner_email TEXT NOT NULL DEFAULT '',
          password_salt TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS booth_owner_sessions (
          token TEXT PRIMARY KEY,
          account_id TEXT NOT NULL,
          booth_id TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (account_id) REFERENCES booth_owner_accounts(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS orders (
          id TEXT PRIMARY KEY,
          order_code TEXT NOT NULL UNIQUE,
          booth_id TEXT NOT NULL,
          booth_name TEXT NOT NULL DEFAULT '',
          product_id TEXT NOT NULL,
          product_name TEXT NOT NULL,
          unit_price INTEGER NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'VND',
          quantity INTEGER NOT NULL DEFAULT 1,
          total_price INTEGER NOT NULL DEFAULT 0,
          customer_name TEXT NOT NULL,
          customer_phone TEXT NOT NULL,
          customer_phone_norm TEXT NOT NULL,
          shipping_address TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending', 'confirmed', 'shipping', 'completed', 'cancelled')),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS booth_order_emails (
          booth_id TEXT PRIMARY KEY,
          owner_email TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS booth_order_zalo (
          booth_id TEXT PRIMARY KEY,
          owner_zalo_phone TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS booth_registration_requests (
          id TEXT PRIMARY KEY,
          company_name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Đặc sản & Nông sản',
          owner_email TEXT NOT NULL,
          contact_phone TEXT NOT NULL DEFAULT '',
          username TEXT NOT NULL,
          password_plain TEXT NOT NULL DEFAULT '',
          note TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
          assigned_booth_id TEXT,
          reviewer_note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          reviewed_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_orders_phone_norm ON orders(customer_phone_norm, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_orders_booth_status ON orders(booth_id, status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_owner_sessions_account ON booth_owner_sessions(account_id);
        CREATE INDEX IF NOT EXISTS idx_reg_requests_status ON booth_registration_requests(status, created_at DESC);

        PRAGMA user_version = 1;
      `);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  private mapOrderRow(row: Record<string, unknown>): V28OrderRecord {
    return {
      id: String(row.id),
      orderCode: String(row.order_code),
      boothId: String(row.booth_id),
      boothName: String(row.booth_name || ''),
      productId: String(row.product_id),
      productName: String(row.product_name),
      unitPrice: Number(row.unit_price || 0),
      currency: String(row.currency || 'VND'),
      quantity: Number(row.quantity || 1),
      totalPrice: Number(row.total_price || 0),
      customerName: String(row.customer_name),
      customerPhone: String(row.customer_phone),
      shippingAddress: String(row.shipping_address),
      note: String(row.note || ''),
      status: String(row.status) as V28OrderStatus,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  public createOrder(input: {
    boothId: string;
    boothName: string;
    productId: string;
    productName: string;
    unitPrice: number;
    currency?: string;
    quantity: number;
    customerName: string;
    customerPhone: string;
    shippingAddress: string;
    note?: string;
  }): { order: V28OrderRecord; ownerEmail: string | null; ownerZaloPhone: string | null } {
    const now = new Date().toISOString();
    const id = `ord_${crypto.randomUUID()}`;
    const qty = Math.max(1, Math.min(999, Math.round(input.quantity)));
    const unitPrice = Math.max(0, Math.round(Number(input.unitPrice) || 0));
    const totalPrice = unitPrice * qty;
    const phoneClean = input.customerPhone.trim();
    const phoneNorm = normalizeVnPhone(phoneClean);

    let orderCode = generateOrderCode();
    for (let i = 0; i < 6; i++) {
      const exists = this.db
        .prepare('SELECT 1 FROM orders WHERE order_code = ?')
        .get(orderCode);
      if (!exists) break;
      orderCode = generateOrderCode();
    }

    this.db
      .prepare(
        `INSERT INTO orders (
          id, order_code, booth_id, booth_name, product_id, product_name,
          unit_price, currency, quantity, total_price,
          customer_name, customer_phone, customer_phone_norm, shipping_address,
          note, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
      )
      .run(
        id,
        orderCode,
        input.boothId,
        input.boothName || '',
        input.productId,
        input.productName,
        unitPrice,
        input.currency || 'VND',
        qty,
        totalPrice,
        input.customerName.trim(),
        phoneClean,
        phoneNorm,
        input.shippingAddress.trim(),
        (input.note || '').trim(),
        now,
        now
      );

    const row = this.db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(id) as Record<string, unknown>;
    const emailRow = this.db
      .prepare('SELECT owner_email FROM booth_order_emails WHERE booth_id = ?')
      .get(input.boothId) as { owner_email?: string } | undefined;
    const ownerRow = !emailRow?.owner_email
      ? (this.db
          .prepare('SELECT owner_email FROM booth_owner_accounts WHERE booth_id = ?')
          .get(input.boothId) as { owner_email?: string } | undefined)
      : undefined;

    const zaloRow = this.db
      .prepare('SELECT owner_zalo_phone FROM booth_order_zalo WHERE booth_id = ?')
      .get(input.boothId) as { owner_zalo_phone?: string } | undefined;
    const fallbackEmail =
      process.env.DEFAULT_OWNER_ORDER_EMAIL?.trim() || 'sieunguyensal@gmail.com';
    return {
      order: this.mapOrderRow(row),
      ownerEmail: emailRow?.owner_email || ownerRow?.owner_email || fallbackEmail,
      ownerZaloPhone: zaloRow?.owner_zalo_phone || null,
    };
  }

  public lookupOrdersByPhone(params: {
    phone: string;
    status?: V28OrderStatus | 'all';
    orderCode?: string;
  }): {
    orders: V28PublicOrderLookupItem[];
    counts: Record<V28OrderStatus | 'all', number>;
  } {
    const phoneNorm = normalizeVnPhone(params.phone);
    const counts: Record<V28OrderStatus | 'all', number> = {
      all: 0,
      pending: 0,
      confirmed: 0,
      shipping: 0,
      completed: 0,
      cancelled: 0,
    };
    if (phoneNorm.length < 8) {
      return { orders: [], counts };
    }

    const allRows = this.db
      .prepare(
        `SELECT * FROM orders
         WHERE customer_phone_norm = ?
         ORDER BY
           CASE status
             WHEN 'cancelled' THEN 2
             WHEN 'completed' THEN 1
             ELSE 0
           END,
           created_at DESC
         LIMIT 100`
      )
      .all(phoneNorm) as Record<string, unknown>[];

    for (const r of allRows) {
      const st = String(r.status) as V28OrderStatus;
      counts.all += 1;
      if (st in counts) counts[st] += 1;
    }

    const filterStatus = params.status && params.status !== 'all' ? params.status : null;
    const matchCode = (params.orderCode || '').trim().toUpperCase();

    const filtered = allRows
      .filter((r) => (!filterStatus ? true : String(r.status) === filterStatus))
      .map((r) => {
        const ord = this.mapOrderRow(r);
        const isUnmasked = Boolean(matchCode && ord.orderCode.toUpperCase() === matchCode);
        return {
          id: ord.id,
          orderCode: ord.orderCode,
          boothId: ord.boothId,
          boothName: ord.boothName,
          productId: ord.productId,
          productName: ord.productName,
          unitPrice: ord.unitPrice,
          currency: ord.currency,
          quantity: ord.quantity,
          totalPrice: ord.totalPrice,
          customerNameMasked: isUnmasked ? ord.customerName : maskCustomerName(ord.customerName),
          customerPhoneMasked: isUnmasked ? ord.customerPhone : maskPhone(ord.customerPhone),
          shippingAddressMasked: isUnmasked ? ord.shippingAddress : maskAddress(ord.shippingAddress),
          isUnmasked,
          note: ord.note,
          status: ord.status,
          createdAt: ord.createdAt,
          updatedAt: ord.updatedAt,
        };
      });

    return { orders: filtered, counts };
  }

  public getBoothOrderEmails(): Record<string, string> {
    const map: Record<string, string> = {};
    const rowsA = this.db
      .prepare('SELECT booth_id, owner_email FROM booth_owner_accounts WHERE owner_email != ""')
      .all() as Array<{ booth_id: string; owner_email: string }>;
    for (const r of rowsA) map[String(r.booth_id)] = String(r.owner_email);
    const rowsB = this.db
      .prepare('SELECT booth_id, owner_email FROM booth_order_emails')
      .all() as Array<{ booth_id: string; owner_email: string }>;
    for (const r of rowsB) map[String(r.booth_id)] = String(r.owner_email);
    return map;
  }

  public setBoothOrderEmail(boothId: string, ownerEmail: string): void {
    const cleanBooth = boothId.trim();
    const cleanEmail = ownerEmail.trim().toLowerCase();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO booth_order_emails (booth_id, owner_email, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(booth_id) DO UPDATE SET owner_email = excluded.owner_email, updated_at = excluded.updated_at`
      )
      .run(cleanBooth, cleanEmail, now);
  }

  public setBoothOrderZaloPhone(boothId: string, ownerZaloPhone: string): void {
    const cleanBooth = boothId.trim();
    const cleanPhone = normalizeVnPhone(ownerZaloPhone);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO booth_order_zalo (booth_id, owner_zalo_phone, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(booth_id) DO UPDATE SET owner_zalo_phone = excluded.owner_zalo_phone, updated_at = excluded.updated_at`
      )
      .run(cleanBooth, cleanPhone, now);
  }

  public submitRegistrationRequest(input: {
    companyName: string;
    category: string;
    ownerEmail: string;
    contactPhone?: string;
    username: string;
    password: string;
    note?: string;
  }): {
    id: string;
    companyName: string;
    category: string;
    ownerEmail: string;
    contactPhone: string;
    username: string;
    note: string;
    status: 'pending';
    createdAt: string;
  } {
    const cleanUser = input.username.trim().toLowerCase();
    const existingPending = this.db
      .prepare("SELECT 1 FROM booth_registration_requests WHERE username = ? AND status = 'pending'")
      .get(cleanUser);
    if (existingPending) {
      throw new Error('Tên đăng nhập này đang có yêu cầu chờ duyệt.');
    }
    const id = `reg_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO booth_registration_requests (
          id, company_name, category, owner_email, contact_phone,
          username, password_plain, note, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .run(
        id,
        input.companyName.trim(),
        input.category.trim() || 'Đặc sản & Nông sản',
        input.ownerEmail.trim().toLowerCase(),
        (input.contactPhone || '').trim(),
        cleanUser,
        input.password,
        (input.note || '').trim(),
        now
      );
    return {
      id,
      companyName: input.companyName.trim(),
      category: input.category.trim() || 'Đặc sản & Nông sản',
      ownerEmail: input.ownerEmail.trim().toLowerCase(),
      contactPhone: (input.contactPhone || '').trim(),
      username: cleanUser,
      note: (input.note || '').trim(),
      status: 'pending',
      createdAt: now,
    };
  }

  public listRegistrationRequests() {
    const rows = this.db
      .prepare(
        `SELECT id, company_name, category, owner_email, contact_phone,
                username, note, status, assigned_booth_id, reviewer_note,
                created_at, reviewed_at
         FROM booth_registration_requests
         ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC
         LIMIT 200`
      )
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      companyName: String(r.company_name),
      category: String(r.category || ''),
      ownerEmail: String(r.owner_email || ''),
      contactPhone: String(r.contact_phone || ''),
      username: String(r.username),
      note: String(r.note || ''),
      status: String(r.status) as 'pending' | 'approved' | 'rejected',
      assignedBoothId: r.assigned_booth_id ? String(r.assigned_booth_id) : null,
      reviewerNote: String(r.reviewer_note || ''),
      createdAt: String(r.created_at),
      reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
    }));
  }

  public getRegistrationRequestWithPassword(id: string) {
    const r = this.db
      .prepare('SELECT * FROM booth_registration_requests WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      companyName: String(r.company_name),
      category: String(r.category || 'Đặc sản & Nông sản'),
      ownerEmail: String(r.owner_email || ''),
      contactPhone: String(r.contact_phone || ''),
      username: String(r.username),
      password: String(r.password_plain || ''),
      note: String(r.note || ''),
      status: String(r.status) as 'pending' | 'approved' | 'rejected',
    };
  }

  public markRegistrationReviewed(
    id: string,
    status: 'approved' | 'rejected',
    assignedBoothId: string | null,
    reviewerNote: string
  ): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE booth_registration_requests
         SET status = ?, assigned_booth_id = ?, reviewer_note = ?, password_plain = '', reviewed_at = ?
         WHERE id = ?`
      )
      .run(status, assignedBoothId, reviewerNote.trim(), now, id);
  }

  public listBoothOwnerAccounts(): V28BoothOwnerAccount[] {
    const rows = this.db
      .prepare(
        `SELECT
          a.*,
          COALESCE(o.total_cnt, 0) AS order_count,
          COALESCE(o.pending_cnt, 0) AS pending_count
        FROM booth_owner_accounts a
        LEFT JOIN (
          SELECT
            booth_id,
            COUNT(*) AS total_cnt,
            SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_cnt
          FROM orders
          GROUP BY booth_id
        ) o ON o.booth_id = a.booth_id
        ORDER BY a.created_at DESC`
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      boothId: String(r.booth_id),
      boothName: String(r.booth_name || ''),
      username: String(r.username),
      ownerEmail: String(r.owner_email || ''),
      status: String(r.status) as 'active' | 'disabled',
      orderCount: Number(r.order_count || 0),
      pendingCount: Number(r.pending_count || 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertBoothOwnerAccount(input: {
    boothId: string;
    boothName: string;
    username: string;
    ownerEmail: string;
    password: string;
  }): V28BoothOwnerAccount {
    const now = new Date().toISOString();
    const boothId = input.boothId.trim();
    const username = input.username.trim().toLowerCase();
    const ownerEmail = input.ownerEmail.trim().toLowerCase();
    const existing = this.db
      .prepare('SELECT id FROM booth_owner_accounts WHERE booth_id = ?')
      .get(boothId) as { id: string } | undefined;

    const { salt, hash } = hashPassword(input.password);
    if (existing) {
      this.db
        .prepare(
          `UPDATE booth_owner_accounts
           SET booth_name = ?, username = ?, owner_email = ?, password_salt = ?, password_hash = ?, status = 'active', updated_at = ?
           WHERE id = ?`
        )
        .run(input.boothName.trim(), username, ownerEmail, salt, hash, now, existing.id);
    } else {
      const id = `bo_${crypto.randomUUID()}`;
      this.db
        .prepare(
          `INSERT INTO booth_owner_accounts (
            id, booth_id, booth_name, username, owner_email, password_salt, password_hash, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        )
        .run(id, boothId, input.boothName.trim(), username, ownerEmail, salt, hash, now, now);
    }

    const found = this.listBoothOwnerAccounts().find((a) => a.boothId === boothId);
    if (!found) throw new Error('Không thể lưu tài khoản gian hàng.');
    return found;
  }

  public updateBoothOwnerAccount(
    accountId: string,
    patch: { ownerEmail?: string; status?: 'active' | 'disabled'; password?: string }
  ): V28BoothOwnerAccount | null {
    const existing = this.db
      .prepare('SELECT * FROM booth_owner_accounts WHERE id = ?')
      .get(accountId) as Record<string, unknown> | undefined;
    if (!existing) return null;

    const now = new Date().toISOString();
    const nextEmail =
      patch.ownerEmail !== undefined ? patch.ownerEmail.trim().toLowerCase() : String(existing.owner_email || '');
    const nextStatus = patch.status ?? (String(existing.status) as 'active' | 'disabled');

    if (patch.password && patch.password.length >= 6) {
      const { salt, hash } = hashPassword(patch.password);
      this.db
        .prepare(
          `UPDATE booth_owner_accounts
           SET owner_email = ?, status = ?, password_salt = ?, password_hash = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nextEmail, nextStatus, salt, hash, now, accountId);
    } else {
      this.db
        .prepare(
          `UPDATE booth_owner_accounts
           SET owner_email = ?, status = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nextEmail, nextStatus, now, accountId);
    }

    if (nextStatus === 'disabled') {
      this.db.prepare('DELETE FROM booth_owner_sessions WHERE account_id = ?').run(accountId);
    }

    return this.listBoothOwnerAccounts().find((a) => a.id === accountId) ?? null;
  }

  public loginBoothOwner(username: string, password: string): V28BoothOwnerSession | null {
    const cleanUser = username.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT * FROM booth_owner_accounts WHERE username = ?')
      .get(cleanUser) as Record<string, unknown> | undefined;
    if (!row || String(row.status) !== 'active') return null;

    const ok = verifyPassword(password, String(row.password_salt), String(row.password_hash));
    if (!ok) return null;

    const token = `bos_${crypto.randomBytes(32).toString('hex')}`;
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    this.db
      .prepare(
        `INSERT INTO booth_owner_sessions (token, account_id, booth_id, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(token, String(row.id), String(row.booth_id), expires.toISOString(), now.toISOString());

    return {
      token,
      accountId: String(row.id),
      boothId: String(row.booth_id),
      boothName: String(row.booth_name || ''),
      username: String(row.username),
      ownerEmail: String(row.owner_email || ''),
      expiresAt: expires.toISOString(),
    };
  }

  public resolveBoothOwnerSession(token: string): V28BoothOwnerSession | null {
    if (!token) return null;
    const row = this.db
      .prepare(
        `SELECT s.token, s.account_id, s.booth_id, s.expires_at,
                a.booth_name, a.username, a.owner_email, a.status
         FROM booth_owner_sessions s
         JOIN booth_owner_accounts a ON a.id = s.account_id
         WHERE s.token = ?`
      )
      .get(token) as Record<string, unknown> | undefined;
    if (!row || String(row.status) !== 'active') return null;
    if (Date.parse(String(row.expires_at)) <= Date.now()) {
      this.db.prepare('DELETE FROM booth_owner_sessions WHERE token = ?').run(token);
      return null;
    }
    return {
      token: String(row.token),
      accountId: String(row.account_id),
      boothId: String(row.booth_id),
      boothName: String(row.booth_name || ''),
      username: String(row.username),
      ownerEmail: String(row.owner_email || ''),
      expiresAt: String(row.expires_at),
    };
  }

  public logoutBoothOwner(token: string): void {
    this.db.prepare('DELETE FROM booth_owner_sessions WHERE token = ?').run(token);
  }

  public listOrdersForBooth(params: {
    boothId: string;
    status?: V28OrderStatus | 'all';
    q?: string;
  }): {
    orders: V28OrderRecord[];
    counts: Record<V28OrderStatus | 'all', number>;
  } {
    const allRows = this.db
      .prepare(
        `SELECT * FROM orders
         WHERE booth_id = ?
         ORDER BY
           CASE status
             WHEN 'cancelled' THEN 2
             WHEN 'completed' THEN 1
             ELSE 0
           END,
           created_at DESC
         LIMIT 500`
      )
      .all(params.boothId) as Record<string, unknown>[];

    const counts: Record<V28OrderStatus | 'all', number> = {
      all: 0,
      pending: 0,
      confirmed: 0,
      shipping: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const r of allRows) {
      const st = String(r.status) as V28OrderStatus;
      counts.all += 1;
      if (st in counts) counts[st] += 1;
    }

    const filterStatus = params.status && params.status !== 'all' ? params.status : null;
    const q = (params.q || '').trim().toLowerCase();
    const qDigits = normalizeVnPhone(q);

    const orders = allRows
      .map((r) => this.mapOrderRow(r))
      .filter((ord) => (!filterStatus ? true : ord.status === filterStatus))
      .filter((ord) => {
        if (!q) return true;
        return (
          ord.orderCode.toLowerCase().includes(q) ||
          ord.customerName.toLowerCase().includes(q) ||
          ord.productName.toLowerCase().includes(q) ||
          (qDigits.length >= 3 && normalizeVnPhone(ord.customerPhone).includes(qDigits))
        );
      });

    return { orders, counts };
  }

  public updateOrderStatusForBooth(
    boothId: string,
    orderId: string,
    nextStatus: V28OrderStatus
  ): V28OrderRecord | null {
    const row = this.db
      .prepare('SELECT * FROM orders WHERE id = ? AND booth_id = ?')
      .get(orderId, boothId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const currentStatus = String(row.status) as V28OrderStatus;
    if (currentStatus === nextStatus) {
      return this.mapOrderRow(row);
    }
    const allowed = ALLOWED_ORDER_TRANSITIONS[currentStatus] || [];
    if (!allowed.includes(nextStatus)) {
      const err = new Error(
        `Không thể chuyển trạng thái từ "${ORDER_STATUS_LABEL_VI[currentStatus]}" sang "${ORDER_STATUS_LABEL_VI[nextStatus]}".`
      ) as Error & { statusCode?: number };
      err.statusCode = 409;
      throw err;
    }
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND booth_id = ?')
      .run(nextStatus, now, orderId, boothId);
    const updated = this.db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(orderId) as Record<string, unknown>;
    return this.mapOrderRow(updated);
  }
}

export async function notifyBoothOwnerByEmail(
  ownerEmail: string | null,
  order: V28OrderRecord
): Promise<void> {
  if (!ownerEmail) {
    console.info(`[V28 Orders] New order ${order.orderCode} for booth ${order.boothId} (no ownerEmail configured yet).`);
    return;
  }
  const subject = `Đơn hàng mới ${order.orderCode} — ${order.productName} (×${order.quantity})`;
  const textBody = [
    `Xin chào ${order.boothName || 'Quý gian hàng'},`,
    ``,
    `Gian hàng của bạn vừa nhận được một đơn hàng mới từ Triển Lãm 3D:`,
    `• Mã đơn hàng: ${order.orderCode}`,
    `• Gian hàng: ${order.boothName || order.boothId}`,
    `• Sản phẩm: ${order.productName}`,
    `• Số lượng: ${order.quantity}`,
    `• Tổng tiền: ${order.totalPrice.toLocaleString('vi-VN')} ${order.currency}`,
    ``,
    `Thông tin người nhận:`,
    `• Họ tên: ${order.customerName}`,
    `• Số điện thoại: ${order.customerPhone}`,
    `• Địa chỉ giao hàng: ${order.shippingAddress}`,
    order.note ? `• Ghi chú: ${order.note}` : '',
    ``,
    `Vui lòng đăng nhập trang quản trị gian hàng để xác nhận và cập nhật trạng thái đơn hàng.`,
    `Trân trọng,`,
    `Ban tổ chức Triển Lãm 3D`,
  ]
    .filter((line) => line !== undefined && line !== null)
    .join('\n');

  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '').trim();
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim() || gmailUser;
  const smtpPass = process.env.SMTP_PASS?.trim() || gmailPass;

  // 1. Gmail SMTP / Generic SMTP via nodemailer (0đ, sends to ANY booth owner email!)
  if (smtpUser && smtpPass && (gmailUser || smtpHost)) {
    try {
      const transporter = smtpHost
        ? nodemailer.createTransport({
            host: smtpHost,
            port: Number(process.env.SMTP_PORT || 587),
            secure: Number(process.env.SMTP_PORT) === 465,
            auth: { user: smtpUser, pass: smtpPass },
          })
        : nodemailer.createTransport({
            service: 'gmail',
            auth: { user: gmailUser, pass: gmailPass },
          });

      const fromLabel = process.env.ORDERS_FROM_EMAIL?.trim() || `Triển Lãm 3D <${smtpUser}>`;
      const esc = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const htmlBody = `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:580px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;padding:22px;color:#0f172a;background:#ffffff">
          <h2 style="margin:0 0 8px;color:#0284c7;font-size:20px">Đơn hàng mới: ${esc(order.orderCode)}</h2>
          <p style="margin:0 0 14px;font-size:14px;color:#334155">Xin chào <strong>${esc(order.boothName || 'Quý gian hàng')}</strong>, gian hàng của bạn vừa nhận được một đơn hàng mới từ Triển Lãm 3D:</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;margin-bottom:14px">
            <p style="margin:4px 0"><strong>Sản phẩm:</strong> ${esc(order.productName)} × <strong>${order.quantity}</strong></p>
            <p style="margin:4px 0"><strong>Tổng tiền:</strong> <span style="color:#ea580c;font-weight:700">${order.totalPrice.toLocaleString('vi-VN')} ${esc(order.currency)}</span></p>
          </div>
          <p style="margin:6px 0 4px;font-weight:700;font-size:14px">Thông tin người nhận:</p>
          <p style="margin:3px 0"><strong>Họ tên:</strong> ${esc(order.customerName)}</p>
          <p style="margin:3px 0"><strong>Số điện thoại:</strong> ${esc(order.customerPhone)}</p>
          <p style="margin:3px 0"><strong>Địa chỉ giao hàng:</strong> ${esc(order.shippingAddress)}</p>
          ${order.note ? `<p style="margin:3px 0"><strong>Ghi chú:</strong> ${esc(order.note)}</p>` : ''}
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0"/>
          <p style="margin:0;font-size:12.5px;color:#64748b">Vui lòng đăng nhập trang quản trị gian hàng (<strong>/admin</strong>) để xác nhận và cập nhật trạng thái đơn hàng.<br/>Trân trọng, Ban tổ chức Triển Lãm 3D.</p>
        </div>
      `;

      await transporter.sendMail({
        from: fromLabel,
        to: ownerEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });
      console.info(`[V28 Orders] Sent SMTP email for ${order.orderCode} -> ${ownerEmail}`);
      return;
    } catch (err) {
      console.warn(`[V28 Orders] SMTP email error for ${ownerEmail}:`, (err as Error).message);
      return;
    }
  }

  // 2. Optional Resend fallback
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.ORDERS_FROM_EMAIL?.trim() || 'orders@trienlam3d.local';
  if (!resendKey) {
    console.info(
      `[V28 Orders] Email ready for ${ownerEmail} (add GMAIL_USER & GMAIL_APP_PASSWORD in BE/.env to send live):\n${subject}\n${textBody}`
    );
    return;
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [ownerEmail],
        subject,
        text: textBody,
      }),
    });
    if (!res.ok) {
      console.warn(`[V28 Orders] Failed to send email to ${ownerEmail}: HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn(`[V28 Orders] Email send error for ${ownerEmail}:`, (err as Error).message);
  }
}

/**
 * Additive Zalo OA / ZNS notification sender with automatic refresh_token renewal (never replaces email).
 * Configure ZALO_OA_ACCESS_TOKEN and ZALO_ZNS_TEMPLATE_ID in BE/.env to enable live sending.
 * Optional auto-refresh keys: ZALO_APP_ID, ZALO_SECRET_KEY, ZALO_REFRESH_TOKEN.
 */
let cachedZaloAuth: { accessToken: string; refreshToken: string; expiresAtMs: number } = {
  accessToken: '',
  refreshToken: '',
  expiresAtMs: 0,
};

async function refreshZaloAccessToken(): Promise<string | null> {
  const appId = process.env.ZALO_APP_ID?.trim();
  const secretKey = process.env.ZALO_SECRET_KEY?.trim();
  const refreshToken = cachedZaloAuth.refreshToken || process.env.ZALO_REFRESH_TOKEN?.trim() || '';
  if (!appId || !secretKey || !refreshToken) return null;

  try {
    const body = new URLSearchParams({
      app_id: appId,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    const res = await fetch('https://oauth.zaloapp.com/v4/oa/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        secret_key: secretKey,
      },
      body: body.toString(),
    });
    if (!res.ok) {
      console.warn(`[V28 Orders][Zalo] Refresh token HTTP ${res.status}`);
      return null;
    }
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: string | number;
      error?: number;
      error_description?: string;
    };
    if (!data.access_token) {
      console.warn(`[V28 Orders][Zalo] Refresh failed: ${data.error_description || data.error || 'no access_token'}`);
      return null;
    }
    const expiresSec = Math.max(300, Number(data.expires_in) || 90000);
    cachedZaloAuth = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || refreshToken,
      expiresAtMs: Date.now() + (expiresSec - 300) * 1000,
    };
    console.info('[V28 Orders][Zalo] Access token auto-refreshed successfully.');
    return cachedZaloAuth.accessToken;
  } catch (err) {
    console.warn('[V28 Orders][Zalo] Refresh error:', (err as Error).message);
    return null;
  }
}

async function resolveZaloAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedZaloAuth.accessToken && Date.now() < cachedZaloAuth.expiresAtMs) {
    return cachedZaloAuth.accessToken;
  }
  if (!forceRefresh) {
    const envToken = process.env.ZALO_OA_ACCESS_TOKEN?.trim();
    if (envToken) return envToken;
  }
  return (await refreshZaloAccessToken()) || '';
}

export async function notifyBoothOwnerByZaloZns(
  ownerZaloPhone: string | null,
  order: V28OrderRecord
): Promise<void> {
  const templateId = process.env.ZALO_ZNS_TEMPLATE_ID?.trim();
  const localPhone = normalizeVnPhone(ownerZaloPhone || '');
  if (!localPhone || localPhone.length < 9) {
    console.info(`[V28 Orders][Zalo] Skipped ${order.orderCode} (no owner Zalo phone configured).`);
    return;
  }
  let accessToken = await resolveZaloAccessToken(false);
  if (!accessToken || !templateId) {
    console.info(
      `[V28 Orders][Zalo] Ready to send ${order.orderCode} -> ${localPhone} (add ZALO_OA_ACCESS_TOKEN & ZALO_ZNS_TEMPLATE_ID in BE/.env to send live).`
    );
    return;
  }
  // Zalo ZNS API requires international format without '+': 84xxxxxxxxx
  const znsPhone = localPhone.startsWith('0') ? `84${localPhone.slice(1)}` : localPhone;
  const sendOnce = async (tok: string) => {
    const res = await fetch('https://business.openapi.zalo.me/message/template', {
      method: 'POST',
      headers: {
        access_token: tok,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        phone: znsPhone,
        template_id: templateId,
        template_data: {
          order_code: order.orderCode,
          booth_name: order.boothName || order.boothId,
          product_name: order.productName,
          quantity: String(order.quantity),
          total_price: `${order.totalPrice.toLocaleString('vi-VN')} ${order.currency}`,
          customer_phone: order.customerPhone,
        },
        tracking_id: order.orderCode,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: number; message?: string };
    return { status: res.status, ok: res.ok, json };
  };

  try {
    let attempt = await sendOnce(accessToken);
    // Error -124 = invalid/expired access token -> auto-refresh once & retry!
    if (attempt.json.error === -124) {
      const refreshed = await resolveZaloAccessToken(true);
      if (refreshed) {
        accessToken = refreshed;
        attempt = await sendOnce(accessToken);
      }
    }
    if (!attempt.ok) {
      console.warn(`[V28 Orders][Zalo] ZNS HTTP ${attempt.status} for ${order.orderCode} -> ${znsPhone}`);
      return;
    }
    if (typeof attempt.json.error === 'number' && attempt.json.error !== 0) {
      console.warn(`[V28 Orders][Zalo] ZNS error ${attempt.json.error}: ${attempt.json.message || ''}`);
      return;
    }
    console.info(`[V28 Orders][Zalo] Sent ZNS notification for ${order.orderCode} -> ${znsPhone}`);
  } catch (err) {
    console.warn(`[V28 Orders][Zalo] Send error for ${order.orderCode}:`, (err as Error).message);
  }
}
