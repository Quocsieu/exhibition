import React, { useEffect, useState } from 'react';
import {
  fetchExhibitorOrders,
  updateExhibitorOrderStatus,
  type V28OrderCounts,
  type V28OrderRecord,
  type V28OrderStatus,
} from '../../services/v28OrderApi';
import { V28SvgIcon } from '../v28/V28SvgIcon';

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

export interface ExhibitorOrdersPanelProps {
  authToken: string;
}

export const ExhibitorOrdersPanel: React.FC<ExhibitorOrdersPanelProps> = ({ authToken }) => {
  const [boothId, setBoothId] = useState('');
  const [orders, setOrders] = useState<V28OrderRecord[]>([]);
  const [counts, setCounts] = useState<V28OrderCounts>(EMPTY_COUNTS);
  const [statusFilter, setStatusFilter] = useState<V28OrderStatus | 'all'>('all');
  const [searchQ, setSearchQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pendingChange, setPendingChange] = useState<{
    order: V28OrderRecord;
    nextStatus: V28OrderStatus;
  } | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const load = async (status: V28OrderStatus | 'all', q: string) => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchExhibitorOrders(authToken, { status, q });
      setBoothId(data.boothId);
      setOrders(data.orders);
      setCounts(data.counts);
    } catch (err) {
      setError((err as Error).message || 'Không tải được danh sách đơn hàng.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load('all', '');
  }, [authToken]);

  const confirmStatusChange = async () => {
    if (!pendingChange) return;
    setUpdatingStatus(true);
    try {
      await updateExhibitorOrderStatus(authToken, pendingChange.order.id, pendingChange.nextStatus);
      setNotice(`Đã chuyển đơn ${pendingChange.order.orderCode} sang "${STATUS_META[pendingChange.nextStatus].label}".`);
      setPendingChange(null);
      window.setTimeout(() => setNotice(''), 2600);
      await load(statusFilter, searchQ);
    } catch (err) {
      setError((err as Error).message || 'Không cập nhật được trạng thái.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const exportCsv = () => {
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
    a.download = `don-hang-${boothId || 'gian-hang'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: Array<V28OrderStatus | 'all'> = ['all', 'pending', 'confirmed', 'shipping', 'completed', 'cancelled'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div
        style={{
          background: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: 14,
          padding: '14px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: 16, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <V28SvgIcon name="box" size={18} style={{ color: '#0284c7' }} />
            Đơn hàng gian hàng {boothId ? `(${boothId})` : ''}
          </h3>
          <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
            Chỉ hiển thị đơn hàng khách đặt thuộc đúng gian hàng này.
          </div>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          style={{
            padding: '7px 12px',
            borderRadius: 8,
            border: '1px solid #0284c7',
            background: '#f0f9ff',
            color: '#0369a1',
            fontWeight: 700,
            fontSize: 12.5,
            cursor: 'pointer',
          }}
        >
          Xuất CSV
        </button>
      </div>

      {notice && (
        <div style={{ background: '#ecfdf5', color: '#047857', border: '1px solid #6ee7b7', borderRadius: 10, padding: '8px 12px', fontSize: 13, fontWeight: 700 }}>
          {notice}
        </div>
      )}
      {error && (
        <div style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: 10, padding: '8px 12px', fontSize: 13, fontWeight: 600 }}>
          {error}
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
                  void load(st, searchQ);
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
            void load(statusFilter, searchQ);
          }}
          style={{ display: 'flex', gap: 6 }}
        >
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Tìm mã đơn, SĐT, tên khách..."
            style={{ padding: '7px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, minWidth: 200 }}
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
        {loading ? (
          <div style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Đang tải đơn hàng...</div>
        ) : orders.length === 0 ? (
          <div style={{ padding: 36, textAlign: 'center', background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0', color: '#64748b' }}>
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
