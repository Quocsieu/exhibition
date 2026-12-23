import type { Request, Response, Router, NextFunction } from 'express';
import { z } from 'zod';
import { requireAdminAuth, requireAuthenticatedUser } from '../middleware/adminAuth.js';
import {
  DEFAULT_EXHIBITOR_MAX_PRODUCTS,
  type V28CatalogDatabase,
} from '../database/v28Database.js';
import {
  V28_ORDER_STATUSES,
  V28OrderService,
  notifyBoothOwnerByEmail,
  notifyBoothOwnerByZaloZns,
  type V28BoothOwnerSession,
  type V28OrderStatus,
} from '../services/v28/orderService.js';

const CreateOrderSchema = z.object({
  boothId: z.string().min(1).max(120),
  boothName: z.string().max(240).optional().default(''),
  productId: z.string().min(1).max(120),
  productName: z.string().min(1).max(300),
  unitPrice: z.number().finite().min(0).max(1_000_000_000),
  currency: z.string().max(16).optional().default('VND'),
  quantity: z.number().int().min(1).max(999),
  customerName: z.string().max(160).optional().default(''),
  customerPhone: z.string().min(8).max(30),
  shippingAddress: z.string().max(500).optional().default(''),
  note: z.string().max(500).optional().default(''),
});

const UpsertBoothOwnerSchema = z.object({
  boothId: z.string().min(1).max(120),
  boothName: z.string().max(240).optional().default(''),
  username: z.string().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/),
  ownerEmail: z.string().email().max(200),
  password: z.string().min(6).max(120),
});

const UpdateBoothOwnerSchema = z.object({
  ownerEmail: z.string().email().max(200).optional(),
  status: z.enum(['active', 'disabled']).optional(),
  password: z.string().min(6).max(120).optional(),
});

const UpdateOrderStatusSchema = z.object({
  status: z.enum(V28_ORDER_STATUSES as unknown as [V28OrderStatus, ...V28OrderStatus[]]),
});

const BoothOwnerLoginSchema = z.object({
  username: z.string().min(1).max(80),
  password: z.string().min(1).max(120),
});

function extractBearerToken(req: Request): string {
  const header = String(req.headers.authorization || '').trim();
  if (header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

function getParam(val: string | string[] | undefined): string {
  return Array.isArray(val) ? val[0] || '' : val || '';
}

export function registerV28OrderRoutes(
  router: Router,
  orderService: V28OrderService,
  v28Db?: V28CatalogDatabase
): void {
  const requireBoothOwner = (req: Request, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    const session = orderService.resolveBoothOwnerSession(token);
    if (!session) {
      res.status(401).json({ error: 'Vui lòng đăng nhập tài khoản gian hàng.' });
      return;
    }
    (req as Request & { boothOwner?: V28BoothOwnerSession }).boothOwner = session;
    next();
  };

  // --- PUBLIC: Customer places an order (no login required) ---
  router.post('/orders', (req: Request, res: Response) => {
    const parsed = CreateOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Thông tin đặt hàng chưa hợp lệ.', details: parsed.error.flatten() });
      return;
    }
    try {
      const { order, ownerEmail, ownerZaloPhone } = orderService.createOrder(parsed.data);
      void notifyBoothOwnerByEmail(ownerEmail, order);
      void notifyBoothOwnerByZaloZns(ownerZaloPhone, order);
      res.status(201).json({
        order,
        emailNotified: Boolean(ownerEmail),
        zaloConfigured: Boolean(process.env.ZALO_OA_ACCESS_TOKEN && process.env.ZALO_ZNS_TEMPLATE_ID),
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Không thể tạo đơn hàng.' });
    }
  });

  // --- PUBLIC: Customer looks up ALL orders by phone number + optional status filter ---
  router.get('/orders/lookup', (req: Request, res: Response) => {
    const phone = String(req.query.phone || '').trim();
    const rawStatus = String(req.query.status || 'all').trim();
    const orderCode = String(req.query.orderCode || '').trim();
    const status =
      rawStatus === 'all' || (V28_ORDER_STATUSES as readonly string[]).includes(rawStatus)
        ? (rawStatus as V28OrderStatus | 'all')
        : 'all';
    const result = orderService.lookupOrdersByPhone({ phone, status, orderCode });
    res.json(result);
  });

  // --- PUBLIC: Prospective booth owner submits self-registration request ---
  router.post('/booth-registrations', (req: Request, res: Response) => {
    const schema = z.object({
      companyName: z.string().min(2).max(160),
      category: z.string().max(120).optional().default('Đặc sản & Nông sản'),
      ownerEmail: z.string().email().max(200),
      contactPhone: z.string().max(30).optional().default(''),
      username: z.string().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/),
      password: z.string().min(6).max(120),
      note: z.string().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Vui lòng điền đầy đủ thông tin (tên đăng nhập ≥ 3 ký tự không dấu, mật khẩu ≥ 6 ký tự, email đúng định dạng).',
      });
      return;
    }
    try {
      const request = orderService.submitRegistrationRequest(parsed.data);
      res.status(201).json({ request });
    } catch (err) {
      res.status(409).json({ error: (err as Error).message || 'Không thể gửi đăng ký.' });
    }
  });

  // --- SUPER ADMIN (BTC): View & Approve / Reject registration requests ---
  router.get('/admin/booth-registrations', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({ requests: orderService.listRegistrationRequests() });
  });

  router.post('/admin/booth-registrations/:id/review', requireAdminAuth, (req: Request, res: Response) => {
    const schema = z.object({
      decision: z.enum(['approved', 'rejected']),
      boothId: z.string().max(120).nullable().optional(),
      reviewerNote: z.string().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dữ liệu duyệt chưa hợp lệ.' });
      return;
    }
    const regId = getParam(req.params.id);
    const reqRow = orderService.getRegistrationRequestWithPassword(regId);
    if (!reqRow) {
      res.status(404).json({ error: 'Không tìm thấy yêu cầu đăng ký.' });
      return;
    }
    if (reqRow.status !== 'pending') {
      res.status(409).json({ error: 'Yêu cầu này đã được xử lý trước đó.' });
      return;
    }
    const assignedBoothId = parsed.data.boothId?.trim() || null;
    if (parsed.data.decision === 'rejected') {
      orderService.markRegistrationReviewed(regId, 'rejected', null, parsed.data.reviewerNote);
      res.json({ ok: true, status: 'rejected' });
      return;
    }
    if (!v28Db) {
      res.status(500).json({ error: 'Catalog DB chưa sẵn sàng.' });
      return;
    }
    try {
      const createdCompany = v28Db.createCompany({
        name: reqRow.companyName,
        category: reqRow.category || 'Đặc sản & Nông sản',
      });
      v28Db.setCompanyMaxProducts(createdCompany.id, DEFAULT_EXHIBITOR_MAX_PRODUCTS);
      v28Db.createCompanyAccount({
        username: reqRow.username,
        password: reqRow.password,
        companyId: createdCompany.id,
        boothId: assignedBoothId,
      });
      if (assignedBoothId && reqRow.ownerEmail) {
        orderService.setBoothOrderEmail(assignedBoothId, reqRow.ownerEmail);
      }
      if (assignedBoothId && reqRow.contactPhone) {
        orderService.setBoothOrderZaloPhone(assignedBoothId, reqRow.contactPhone);
      }
      orderService.markRegistrationReviewed(regId, 'approved', assignedBoothId, parsed.data.reviewerNote);
      res.json({ ok: true, status: 'approved', companyId: createdCompany.id, boothId: assignedBoothId });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'Không thể duyệt yêu cầu đăng ký.' });
    }
  });

  // --- SUPER ADMIN (BTC): Order notification email per booth (merged into Doanh nghiệp & Duyệt gian) ---
  router.get('/admin/booth-order-emails', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({ emails: orderService.getBoothOrderEmails() });
  });

  router.put('/admin/booth-order-emails', requireAdminAuth, (req: Request, res: Response) => {
    const schema = z.object({
      boothId: z.string().min(1).max(120),
      ownerEmail: z.string().email().max(200).or(z.literal('')),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Email nhận đơn chưa hợp lệ.' });
      return;
    }
    orderService.setBoothOrderEmail(parsed.data.boothId, parsed.data.ownerEmail);
    res.json({ ok: true, boothId: parsed.data.boothId, ownerEmail: parsed.data.ownerEmail });
  });

  // --- SUPER ADMIN (BTC): Manage booth owner accounts & owner emails ---
  router.get('/admin/booth-owners', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({ accounts: orderService.listBoothOwnerAccounts() });
  });

  router.post('/admin/booth-owners', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = UpsertBoothOwnerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Thông tin tài khoản chưa hợp lệ (username ≥ 3 ký tự, mật khẩu ≥ 6 ký tự, email đúng định dạng).' });
      return;
    }
    try {
      const account = orderService.upsertBoothOwnerAccount(parsed.data);
      res.status(201).json({ account });
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'Tên đăng nhập đã được dùng cho gian hàng khác.' });
        return;
      }
      res.status(400).json({ error: msg || 'Không thể cấp tài khoản.' });
    }
  });

  router.patch('/admin/booth-owners/:id', requireAdminAuth, (req: Request, res: Response) => {
    const parsed = UpdateBoothOwnerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dữ liệu cập nhật chưa hợp lệ.' });
      return;
    }
    const updated = orderService.updateBoothOwnerAccount(getParam(req.params.id), parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản gian hàng.' });
      return;
    }
    res.json({ account: updated });
  });

  // --- BOOTH OWNER (Shop Admin): Isolated login & own-booth orders ONLY ---
  router.post('/booth-owner/login', (req: Request, res: Response) => {
    const parsed = BoothOwnerLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
      return;
    }
    const session = orderService.loginBoothOwner(parsed.data.username, parsed.data.password);
    if (!session) {
      res.status(401).json({ error: 'Sai tên đăng nhập, mật khẩu hoặc tài khoản đã bị khóa.' });
      return;
    }
    res.json({ session });
  });

  router.post('/booth-owner/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) orderService.logoutBoothOwner(token);
    res.json({ ok: true });
  });

  router.get('/booth-owner/me', requireBoothOwner, (req: Request, res: Response) => {
    const session = (req as Request & { boothOwner: V28BoothOwnerSession }).boothOwner;
    res.json({ session });
  });

  router.get('/booth-owner/orders', requireBoothOwner, (req: Request, res: Response) => {
    const session = (req as Request & { boothOwner: V28BoothOwnerSession }).boothOwner;
    const rawStatus = String(req.query.status || 'all').trim();
    const q = String(req.query.q || '').trim();
    const status =
      rawStatus === 'all' || (V28_ORDER_STATUSES as readonly string[]).includes(rawStatus)
        ? (rawStatus as V28OrderStatus | 'all')
        : 'all';
    const result = orderService.listOrdersForBooth({ boothId: session.boothId, status, q });
    res.json({ boothId: session.boothId, boothName: session.boothName, ...result });
  });

  router.patch('/booth-owner/orders/:id/status', requireBoothOwner, (req: Request, res: Response) => {
    const session = (req as Request & { boothOwner: V28BoothOwnerSession }).boothOwner;
    const parsed = UpdateOrderStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Trạng thái đơn hàng không hợp lệ.' });
      return;
    }
    try {
      const updated = orderService.updateOrderStatusForBooth(
        session.boothId,
        getParam(req.params.id),
        parsed.data.status
      );
      if (!updated) {
        res.status(404).json({ error: 'Không tìm thấy đơn hàng thuộc gian hàng của bạn.' });
        return;
      }
      res.json({ order: updated });
    } catch (err) {
      res.status((err as { statusCode?: number }).statusCode || 409).json({
        error: (err as Error).message || 'Không thể chuyển trạng thái đơn hàng.',
      });
    }
  });

  // --- EXISTING EXHIBITOR PORTAL (/admin when logged in as exhibitor) ---
  router.get('/exhibitor/orders', requireAuthenticatedUser, (req: Request, res: Response) => {
    const boothId = String(res.locals.boothId || '').trim();
    if (!boothId) {
      res.status(400).json({ error: 'Tài khoản này chưa được gắn gian hàng.' });
      return;
    }
    const rawStatus = String(req.query.status || 'all').trim();
    const q = String(req.query.q || '').trim();
    const status =
      rawStatus === 'all' || (V28_ORDER_STATUSES as readonly string[]).includes(rawStatus)
        ? (rawStatus as V28OrderStatus | 'all')
        : 'all';
    const result = orderService.listOrdersForBooth({ boothId, status, q });
    res.json({ boothId, ...result });
  });

  router.patch('/exhibitor/orders/:id/status', requireAuthenticatedUser, (req: Request, res: Response) => {
    const boothId = String(res.locals.boothId || '').trim();
    if (!boothId) {
      res.status(400).json({ error: 'Tài khoản này chưa được gắn gian hàng.' });
      return;
    }
    const parsed = UpdateOrderStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Trạng thái đơn hàng không hợp lệ.' });
      return;
    }
    try {
      const updated = orderService.updateOrderStatusForBooth(
        boothId,
        getParam(req.params.id),
        parsed.data.status
      );
      if (!updated) {
        res.status(404).json({ error: 'Không tìm thấy đơn hàng thuộc gian hàng của bạn.' });
        return;
      }
      res.json({ order: updated });
    } catch (err) {
      res.status((err as { statusCode?: number }).statusCode || 409).json({
        error: (err as Error).message || 'Không thể chuyển trạng thái đơn hàng.',
      });
    }
  });
}
