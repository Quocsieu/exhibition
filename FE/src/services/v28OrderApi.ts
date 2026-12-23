const API_BASE = '/api/v28';

export type V28OrderStatus = 'pending' | 'confirmed' | 'shipping' | 'completed' | 'cancelled';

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

export type V28OrderCounts = Record<V28OrderStatus | 'all', number>;

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export async function createV28Order(payload: {
  boothId: string;
  boothName: string;
  productId: string;
  productName: string;
  unitPrice: number;
  currency: string;
  quantity: number;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  note: string;
}): Promise<{ order: V28OrderRecord; emailNotified: boolean }> {
  const res = await fetch(`${API_BASE}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function lookupV28OrdersByPhone(params: {
  phone: string;
  status?: V28OrderStatus | 'all';
  orderCode?: string;
}): Promise<{ orders: V28PublicOrderLookupItem[]; counts: V28OrderCounts }> {
  const qs = new URLSearchParams();
  qs.set('phone', params.phone.trim());
  if (params.status && params.status !== 'all') qs.set('status', params.status);
  if (params.orderCode?.trim()) qs.set('orderCode', params.orderCode.trim());
  const res = await fetch(`${API_BASE}/orders/lookup?${qs.toString()}`);
  return parseJsonOrThrow(res);
}

// --- Self-service Booth Registration & Super Admin Approve/Reject ---
export interface V28BoothRegistrationRequest {
  id: string;
  companyName: string;
  category: string;
  ownerEmail: string;
  contactPhone: string;
  username: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  assignedBoothId: string | null;
  reviewerNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export async function submitBoothRegistration(payload: {
  companyName: string;
  category: string;
  ownerEmail: string;
  contactPhone: string;
  username: string;
  password: string;
  note: string;
}): Promise<V28BoothRegistrationRequest> {
  const res = await fetch(`${API_BASE}/booth-registrations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ request: V28BoothRegistrationRequest }>(res);
  return data.request;
}

export async function fetchBoothRegistrations(
  adminHeaders: Record<string, string>
): Promise<V28BoothRegistrationRequest[]> {
  const res = await fetch(`${API_BASE}/admin/booth-registrations`, { headers: adminHeaders });
  const data = await parseJsonOrThrow<{ requests: V28BoothRegistrationRequest[] }>(res);
  return data.requests || [];
}

export async function reviewBoothRegistration(
  adminHeaders: Record<string, string>,
  id: string,
  payload: { decision: 'approved' | 'rejected'; boothId?: string | null; reviewerNote?: string }
): Promise<void> {
  const res = await fetch(`${API_BASE}/admin/booth-registrations/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...adminHeaders },
    body: JSON.stringify(payload),
  });
  await parseJsonOrThrow(res);
}

// --- Super Admin (BTC): order notification email per booth (merged into Doanh nghiệp & Duyệt gian) ---
export async function fetchBoothOrderEmails(
  adminHeaders: Record<string, string>
): Promise<Record<string, string>> {
  const res = await fetch(`${API_BASE}/admin/booth-order-emails`, { headers: adminHeaders });
  const data = await parseJsonOrThrow<{ emails: Record<string, string> }>(res);
  return data.emails || {};
}

export async function saveBoothOrderEmail(
  adminHeaders: Record<string, string>,
  boothId: string,
  ownerEmail: string
): Promise<void> {
  const res = await fetch(`${API_BASE}/admin/booth-order-emails`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...adminHeaders },
    body: JSON.stringify({ boothId, ownerEmail }),
  });
  await parseJsonOrThrow(res);
}

// --- Super Admin (BTC) booth-owner account management ---
export async function listBoothOwnerAccounts(
  adminHeaders: Record<string, string>
): Promise<V28BoothOwnerAccount[]> {
  const res = await fetch(`${API_BASE}/admin/booth-owners`, {
    headers: adminHeaders,
  });
  const data = await parseJsonOrThrow<{ accounts: V28BoothOwnerAccount[] }>(res);
  return data.accounts || [];
}

export async function upsertBoothOwnerAccount(
  adminHeaders: Record<string, string>,
  payload: {
    boothId: string;
    boothName: string;
    username: string;
    ownerEmail: string;
    password: string;
  }
): Promise<V28BoothOwnerAccount> {
  const res = await fetch(`${API_BASE}/admin/booth-owners`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...adminHeaders },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ account: V28BoothOwnerAccount }>(res);
  return data.account;
}

export async function updateBoothOwnerAccount(
  adminHeaders: Record<string, string>,
  accountId: string,
  patch: { ownerEmail?: string; status?: 'active' | 'disabled'; password?: string }
): Promise<V28BoothOwnerAccount> {
  const res = await fetch(`${API_BASE}/admin/booth-owners/${encodeURIComponent(accountId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...adminHeaders },
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ account: V28BoothOwnerAccount }>(res);
  return data.account;
}

// --- Booth Owner (Shop Admin) session & own-booth orders ---
const BOOTH_OWNER_TOKEN_KEY = 'grand-expo.booth-owner.token.v1';

export function getSavedBoothOwnerToken(): string {
  try {
    return window.localStorage.getItem(BOOTH_OWNER_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function saveBoothOwnerToken(token: string): void {
  try {
    if (token) window.localStorage.setItem(BOOTH_OWNER_TOKEN_KEY, token);
    else window.localStorage.removeItem(BOOTH_OWNER_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export async function loginBoothOwner(
  username: string,
  password: string
): Promise<V28BoothOwnerSession> {
  const res = await fetch(`${API_BASE}/booth-owner/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await parseJsonOrThrow<{ session: V28BoothOwnerSession }>(res);
  saveBoothOwnerToken(data.session.token);
  return data.session;
}

export async function logoutBoothOwner(token: string): Promise<void> {
  if (token) {
    await fetch(`${API_BASE}/booth-owner/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
  saveBoothOwnerToken('');
}

export async function fetchBoothOwnerMe(token: string): Promise<V28BoothOwnerSession> {
  const res = await fetch(`${API_BASE}/booth-owner/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonOrThrow<{ session: V28BoothOwnerSession }>(res);
  return data.session;
}

export async function fetchBoothOwnerOrders(
  token: string,
  params?: { status?: V28OrderStatus | 'all'; q?: string }
): Promise<{
  boothId: string;
  boothName: string;
  orders: V28OrderRecord[];
  counts: V28OrderCounts;
}> {
  const qs = new URLSearchParams();
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  const res = await fetch(`${API_BASE}/booth-owner/orders?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res);
}

export async function updateBoothOwnerOrderStatus(
  token: string,
  orderId: string,
  status: V28OrderStatus
): Promise<V28OrderRecord> {
  const res = await fetch(`${API_BASE}/booth-owner/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  const data = await parseJsonOrThrow<{ order: V28OrderRecord }>(res);
  return data.order;
}

// --- Existing Exhibitor Portal (/admin logged in as exhibitor) ---
export async function fetchExhibitorOrders(
  adminToken: string,
  params?: { status?: V28OrderStatus | 'all'; q?: string }
): Promise<{
  boothId: string;
  orders: V28OrderRecord[];
  counts: V28OrderCounts;
}> {
  const qs = new URLSearchParams();
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  const res = await fetch(`${API_BASE}/exhibitor/orders?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  return parseJsonOrThrow(res);
}

export async function updateExhibitorOrderStatus(
  adminToken: string,
  orderId: string,
  status: V28OrderStatus
): Promise<V28OrderRecord> {
  const res = await fetch(`${API_BASE}/exhibitor/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status }),
  });
  const data = await parseJsonOrThrow<{ order: V28OrderRecord }>(res);
  return data.order;
}
