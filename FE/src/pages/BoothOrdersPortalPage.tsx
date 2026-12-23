import React, { useEffect, useState } from 'react';
import {
  fetchBoothOwnerMe,
  fetchBoothOwnerOrders,
  getSavedBoothOwnerToken,
  loginBoothOwner,
  logoutBoothOwner,
  updateBoothOwnerOrderStatus,
  type V28BoothOwnerSession,
  type V28OrderCounts,
  type V28OrderRecord,
  type V28OrderStatus,
} from '../services/v28OrderApi';
import { V28SvgIcon } from '../components/v28/V28SvgIcon';

const STATUS_META: Record<V28OrderStatus, { label: string; bg: string; color: string; accent: string }> = {
  pending: { label: 'Chờ xác nhận', bg: '#fffbeb', color: '#b45309', accent: '#f59e0b' },
  confirmed: { label: 'Đã xác nhận', bg: '#eff6ff', color: '#1d4ed8', accent: '#3b82f6' },
  shipping: { label: 'Đang giao', bg: '#f0f9ff', color: '#0369a1', accent: '#0ea5e9' },
  completed: { label: 'Hoàn tất', bg: '#ecfdf5', color: '#047857', accent: '#10b981' },
  cancelled: { label: 'Đã hủy', bg: '#fef2f2', color: '#b91c1c', accent: '#f87171' },
};

const ALLOWED_NEXT_STATUS: Record<V28OrderStatus, V28OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipping', 'cancelled'],
  shipping: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const EMPTY_COUNTS: V28OrderCounts = {
  all: 0,
  pending: 0,
  confirmed: 0,
  shipping: 0,
  completed: 0,
  cancelled: 0,
};

function exportOrdersCsv(boothName: string, orders: V28OrderRecord[]) {
  const header = ['Ma don', 'San pham', 'SL', 'Don gia', 'Tong tien', 'Khach hang', 'SDT', 'Dia chi', 'Ghi chu', 'Trang thai', 'Ngay dat'];
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = orders.map((o) =>
    [
      o.orderCode,
      o.productName,
      o.quantity,
      o.unitPrice,
      o.totalPrice,
      o.customerName,
      o.customerPhone,
      o.shippingAddress,
      o.note,
      STATUS_META[o.status]?.label || o.status,
      new Date(o.createdAt).toLocaleString('vi-VN'),
    ]
      .map(esc)
      .join(',')
  );
  const blob = new Blob([`\uFEFF${header.join(',')}\n${rows.join('\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `don-hang-${boothName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'gian-hang'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export const BoothOrdersPortalPage: React.FC = () => {
  const [session, setSession] = useState<V28BoothOwnerSession | null>(null);
  const [booting, setBooting] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [orders, setOrders] = useState<V28OrderRecord[]>([]);
  const [counts, setCounts] = useState<V28OrderCounts>(EMPTY_COUNTS);
  const [statusFilter, setStatusFilter] = useState<V28OrderStatus | 'all'>('all');
  const [searchQ, setSearchQ] = useState('');
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [toast, setToast] = useState('');
  const [pendingChange, setPendingChange] = useState<{
    order: V28OrderRecord;
    nextStatus: V28OrderStatus;
  } | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadOrders = async (tok: string, status: V28OrderStatus | 'all', q: string) => {
    setLoadingOrders(true);
    try {
      const data = await fetchBoothOwnerOrders(tok, { status, q });
      setOrders(data.orders);
      setCounts(data.counts);
    } catch (err) {
      setToast((err as Error).message || 'Không tải được danh sách đơn.');
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    const saved = getSavedBoothOwnerToken();
    if (!saved) {
      setBooting(false);
      return;
    }
    fetchBoothOwnerMe(saved)
      .then((s) => {
        setSession(s);
        return loadOrders(s.token, 'all', '');
      })
      .catch(() => {
        void logoutBoothOwner(saved);
      })
      .finally(() => setBooting(false));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setLoggingIn(true);
    try {
      const s = await loginBoothOwner(username, password);
      setSession(s);
      await loadOrders(s.token, 'all', '');
    } catch (err) {
      setAuthError((err as Error).message || 'Đăng nhập thất bại.');
    } finally {
      setLoggingIn(false);
    }
  };

  const confirmStatusChange = async () => {
    if (!session || !pendingChange) return;
    setUpdatingStatus(true);
    try {
      await updateBoothOwnerOrderStatus(session.token, pendingChange.order.id, pendingChange.nextStatus);
      setToast(`Đã chuyển đơn ${pendingChange.order.orderCode} sang "${STATUS_META[pendingChange.nextStatus].label}".`);
      setPendingChange(null);
      window.setTimeout(() => setToast(''), 2600);
      await loadOrders(session.token, statusFilter, searchQ);
    } catch (err) {
      setToast((err as Error).message || 'Cập nhật thất bại.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (booting) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', fontFamily: 'system-ui, sans-serif' }}>
        Đang kiểm tra đăng nhập gian hàng...
      </div>
    );
  }

  if (!session) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          background: 'linear-gradient(160deg, #003d82 0%, #0f172a 100%)',
          padding: 16,
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <form
          onSubmit={handleLogin}
          style={{
            width: '100%',
            maxWidth: 380,
            background: '#ffffff',
            borderRadius: 16,
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
          }}
        >
          <h1 style={{ margin: 0, fontSize: 20, color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <V28SvgIcon name="building" size={20} style={{ color: '#0284c7' }} />
            Quản lý đơn hàng gian hàng
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: '#475569' }}>
            Đăng nhập bằng tài khoản do Ban tổ chức (Admin tổng) cấp riêng cho gian hàng của bạn.
          </p>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Tên đăng nhập"
            required
            style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: 14 }}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mật khẩu"
            required
            style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: 14 }}
          />
          {authError && <div style={{ color: '#dc2626', fontSize: 12.5, fontWeight: 600 }}>{authError}</div>}
          <button
            type="submit"
            disabled={loggingIn}
            style={{
              minHeight: 42,
              borderRadius: 10,
              border: 'none',
              background: '#0284c7',
              color: '#fff',
              fontSize: 14,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {loggingIn ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
          <a href="/" style={{ textAlign: 'center', fontSize: 12.5, color: '#0369a1', textDecoration: 'none' }}>
            ← Quay lại triển lãm 3D
          </a>
        </form>
      </div>
    );
  }

  const tabs: Array<V28OrderStatus | 'all'> = ['all', 'pending', 'confirmed', 'shipping', 'completed', 'cancelled'];

  return (
    <div style={{ minHeight: '100dvh', background: '#f1f5f9', fontFamily: 'system-ui, sans-serif', color: '#0f172a' }}>
      <header
        style={{
          background: '#0f172a',
          color: '#fff',
          padding: '14px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div>
          <strong style={{ fontSize: 16, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <V28SvgIcon name="building" size={18} style={{ color: '#38bdf8' }} />
            {session.boothName || session.boothId}
          </strong>
          <div style={{ fontSize: 12, color: '#94a3b8' }}>
            Tài khoản: {session.username} · Email nhận đơn: {session.ownerEmail || 'chưa cấu hình'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => exportOrdersCsv(session.boothName || session.boothId, orders)}
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid #38bdf8',
              background: 'transparent',
              color: '#38bdf8',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Xuất CSV
          </button>
          <button
            type="button"
            onClick={async () => {
              await logoutBoothOwner(session.token);
              setSession(null);
            }}
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid #475569',
              background: '#1e293b',
              color: '#e2e8f0',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Đăng xuất
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1120, margin: '0 auto', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {toast && (
          <div style={{ background: '#ecfdf5', color: '#047857', border: '1px solid #6ee7b7', borderRadius: 10, padding: '8px 12px', fontSize: 13, fontWeight: 700 }}>
            {toast}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {tabs.map((st) => {
              const active = statusFilter === st;
              const label = st === 'all' ? 'Tất cả' : STATUS_META[st].label;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st);
                    void loadOrders(session.token, st, searchQ);
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    border: active ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                    background: active ? '#e0f2fe' : '#fff',
                    color: active ? '#0369a1' : '#334155',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {label} ({counts[st] || 0})
                </button>
              );
            })}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadOrders(session.token, statusFilter, searchQ);
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Tìm mã đơn, SĐT, tên khách..."
              style={{ padding: '7px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, minWidth: 210 }}
            />
            <button
              type="submit"
              style={{ padding: '0 14px', borderRadius: 8, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
            >
              Tìm
            </button>
          </form>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {loadingOrders ? (
            <div style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Đang tải đơn hàng...</div>
          ) : orders.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', background: '#fff', borderRadius: 14, color: '#64748b' }}>
              Chưa có đơn hàng nào cho gian hàng này.
            </div>
          ) : (
            orders.map((ord) => {
              const meta = STATUS_META[ord.status] || STATUS_META.pending;
              const isCancelled = ord.status === 'cancelled';
              return (
                <div
                  key={ord.id}
                  style={{
                    background: isCancelled ? '#fcfcfd' : '#fff',
                    border: '1px solid #e2e8f0',
                    borderLeft: `4px solid ${meta.accent}`,
                    borderRadius: 14,
                    padding: '14px 16px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 12,
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    opacity: isCancelled ? 0.82 : 1,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 240, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 14 }}>{ord.orderCode}</strong>
                      <span style={{ fontSize: 11.5, fontWeight: 800, padding: '2px 9px', borderRadius: 999, background: meta.bg, color: meta.color, border: `1px solid ${meta.accent}44` }}>
                        {meta.label}
                      </span>
                      <span style={{ fontSize: 11.5, color: '#64748b' }}>
                        {new Date(ord.createdAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>
                      {ord.productName} × {ord.quantity}{' '}
                      <span style={{ color: '#ea580c' }}>
                        ({ord.totalPrice.toLocaleString('vi-VN')} {ord.currency})
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: '#334155', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {ord.customerName?.trim() && (
                        <>
                          <V28SvgIcon name="user" size={14} style={{ color: '#475569' }} />
                          <strong>{ord.customerName.trim()}</strong>
                          <span style={{ color: '#94a3b8' }}>·</span>
                        </>
                      )}
                      <V28SvgIcon name="phone" size={13} style={{ color: '#0284c7' }} />
                      <span style={{ color: '#0369a1', fontWeight: 700 }}>{ord.customerPhone}</span>
                    </div>
                    {ord.shippingAddress?.trim() && (
                      <div style={{ fontSize: 12.5, color: '#475569', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <V28SvgIcon name="pin" size={13} style={{ color: '#e11d48' }} />
                        <span>{ord.shippingAddress.trim()}</span>
                      </div>
                    )}
                    {ord.note && (
                      <div style={{ fontSize: 12, color: '#64748b', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <V28SvgIcon name="edit" size={13} style={{ color: '#d97706' }} />
                        <span>{ord.note}</span>
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 165 }}>
                    <label style={{ fontSize: 11.5, fontWeight: 700, color: '#475569' }}>
                      {ALLOWED_NEXT_STATUS[ord.status].length === 0 ? 'Trạng thái (đã khóa)' : 'Cập nhật trạng thái'}
                    </label>
                    <select
                      value={ord.status}
                      disabled={ALLOWED_NEXT_STATUS[ord.status].length === 0}
                      onChange={(e) => {
                        const next = e.target.value as V28OrderStatus;
                        if (next !== ord.status) {
                          setPendingChange({ order: ord, nextStatus: next });
                        }
                      }}
                      style={{
                        padding: '7px 10px',
                        borderRadius: 8,
                        border: '1px solid #cbd5e1',
                        fontSize: 13,
                        fontWeight: 700,
                        background: ALLOWED_NEXT_STATUS[ord.status].length === 0 ? '#f1f5f9' : '#fff',
                        color: ALLOWED_NEXT_STATUS[ord.status].length === 0 ? '#64748b' : '#0f172a',
                        cursor: ALLOWED_NEXT_STATUS[ord.status].length === 0 ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {(['pending', 'confirmed', 'shipping', 'completed', 'cancelled'] as const).map((st) => {
                        const isCurrent = st === ord.status;
                        const isAllowed = ALLOWED_NEXT_STATUS[ord.status].includes(st);
                        return (
                          <option key={st} value={st} disabled={!isCurrent && !isAllowed}>
                            {STATUS_META[st].label}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>

      {pendingChange && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !updatingStatus && setPendingChange(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 90,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(440px, 94vw)',
              background: '#ffffff',
              borderRadius: 16,
              padding: 20,
              boxShadow: '0 24px 56px rgba(15, 23, 42, 0.3)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              color: '#0f172a',
            }}
          >
            <h4 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
              Xác nhận đổi trạng thái đơn hàng
            </h4>
            <div style={{ fontSize: 13.5, color: '#334155', lineHeight: 1.5 }}>
              Đơn <strong>{pendingChange.order.orderCode}</strong> ({pendingChange.order.customerName}) sẽ chuyển từ{' '}
              <strong>{STATUS_META[pendingChange.order.status].label}</strong> sang{' '}
              <strong style={{ color: STATUS_META[pendingChange.nextStatus].color }}>
                {STATUS_META[pendingChange.nextStatus].label}
              </strong>.
            </div>
            {(pendingChange.nextStatus === 'completed' || pendingChange.nextStatus === 'cancelled') && (
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: '#b45309',
                    background: '#fffbeb',
                    border: '1px solid #fcd34d',
                    borderRadius: 10,
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <V28SvgIcon name="warning" size={16} style={{ color: '#b45309', flexShrink: 0 }} />
                  <span>Sau khi xác nhận, trạng thái đơn sẽ bị khóa vĩnh viễn và không thể đổi lại.</span>
                </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setPendingChange(null)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 9,
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#334155',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void confirmStatusChange()}
                style={{
                  padding: '8px 16px',
                  borderRadius: 9,
                  border: 'none',
                  background: pendingChange.nextStatus === 'cancelled' ? '#dc2626' : '#0284c7',
                  color: '#ffffff',
                  fontWeight: 800,
                  cursor: updatingStatus ? 'wait' : 'pointer',
                }}
              >
                {updatingStatus ? 'Đang lưu...' : 'Xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
