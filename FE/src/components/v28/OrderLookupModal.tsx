import React, { useState } from 'react';
import {
  lookupV28OrdersByPhone,
  type V28OrderCounts,
  type V28OrderStatus,
  type V28PublicOrderLookupItem,
} from '../../services/v28OrderApi';
import { useUiLocale } from '../../services/uiLocaleManager';
import { V28SvgIcon } from './V28SvgIcon';

export interface OrderLookupModalProps {
  onClose: () => void;
}

const EMPTY_COUNTS: V28OrderCounts = {
  all: 0,
  pending: 0,
  confirmed: 0,
  shipping: 0,
  completed: 0,
  cancelled: 0,
};

const STATUS_STYLE: Record<V28OrderStatus, { bg: string; color: string; border: string }> = {
  pending: { bg: '#fffbeb', color: '#b45309', border: '#fcd34d' },
  confirmed: { bg: '#eff6ff', color: '#1d4ed8', border: '#93c5fd' },
  shipping: { bg: '#f0f9ff', color: '#0369a1', border: '#7dd3fc' },
  completed: { bg: '#ecfdf5', color: '#047857', border: '#6ee7b7' },
  cancelled: { bg: '#fef2f2', color: '#b91c1c', border: '#fca5a5' },
};

export const OrderLookupModal: React.FC<OrderLookupModalProps> = ({ onClose }) => {
  const [locale] = useUiLocale();
  const [phone, setPhone] = useState('');
  const [orderCode, setOrderCode] = useState('');
  const [activeStatus, setActiveStatus] = useState<V28OrderStatus | 'all'>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [orders, setOrders] = useState<V28PublicOrderLookupItem[]>([]);
  const [counts, setCounts] = useState<V28OrderCounts>(EMPTY_COUNTS);

  const labels =
    locale === 'en'
      ? {
          title: 'Track My Orders',
          phonePh: 'Enter phone number (e.g. 0901234567)',
          codePh: 'Order code (optional, to unmask full address)',
          search: 'Search',
          close: 'Close',
          empty: 'No orders found for this phone number.',
          errPhone: 'Please enter a valid phone number (at least 8 digits).',
          qty: 'Qty',
          booth: 'Booth',
          statuses: {
            all: 'All',
            pending: 'Pending',
            confirmed: 'Confirmed',
            shipping: 'Shipping',
            completed: 'Completed',
            cancelled: 'Cancelled',
          },
        }
      : locale === 'zh'
        ? {
            title: '查询我的订单',
            phonePh: '请输入下单手机号（如 0901234567）',
            codePh: '订单号（选填，用于显示完整地址）',
            search: '查询',
            close: '关闭',
            empty: '未找到该手机号对应的订单。',
            errPhone: '请输入有效的手机号（至少8位数字）。',
            qty: '数量',
            booth: '展位',
            statuses: {
              all: '全部',
              pending: '待确认',
              confirmed: '已确认',
              shipping: '配送中',
              completed: '已完成',
              cancelled: '已取消',
            },
          }
        : {
            title: 'Tra cứu đơn hàng của tôi',
            phonePh: 'Nhập SĐT đã đặt (VD: 0901234567)',
            codePh: 'Mã đơn (không bắt buộc — nhập để hiện đủ địa chỉ)',
            search: 'Tra cứu',
            close: 'Đóng',
            empty: 'Chưa có đơn hàng nào khớp số điện thoại này.',
            errPhone: 'Vui lòng nhập số điện thoại hợp lệ (tối thiểu 8 chữ số).',
            qty: 'SL',
            booth: 'Gian',
            statuses: {
              all: 'Tất cả',
              pending: 'Chờ xác nhận',
              confirmed: 'Đã xác nhận',
              shipping: 'Đang giao',
              completed: 'Hoàn tất',
              cancelled: 'Đã hủy',
            },
          };

  const runSearch = async (targetStatus: V28OrderStatus | 'all') => {
    const cleanDigits = phone.replace(/\D+/g, '');
    if (cleanDigits.length < 8) {
      setError(labels.errPhone);
      return;
    }
    setError('');
    setLoading(true);
    setHasSearched(true);
    setActiveStatus(targetStatus);
    try {
      const res = await lookupV28OrdersByPhone({
        phone,
        status: targetStatus,
        orderCode,
      });
      setOrders(res.orders);
      setCounts(res.counts);
    } catch (err) {
      setError((err as Error).message || 'Không thể tra cứu đơn hàng.');
    } finally {
      setLoading(false);
    }
  };

  const statusTabs: Array<V28OrderStatus | 'all'> = [
    'all',
    'pending',
    'confirmed',
    'shipping',
    'completed',
    'cancelled',
  ];

  return (
    <div
      data-testid="v28-order-lookup-modal"
      role="dialog"
      aria-modal="true"
      aria-label={labels.title}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 82,
        pointerEvents: 'auto',
        background: 'rgba(15, 23, 42, 0.62)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          pointerEvents: 'auto',
          width: 'min(980px, 95vw)',
          maxWidth: 980,
          minHeight: 'min(620px, 86dvh)',
          maxHeight: '90dvh',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          background: '#ffffff',
          borderRadius: 18,
          padding: '24px 28px',
          color: '#0f172a',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <V28SvgIcon name="box" size={18} style={{ color: '#0284c7' }} />
            {labels.title}
          </h3>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label={labels.close}
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#0f172a',
              cursor: 'pointer',
              fontSize: 18,
              lineHeight: 1,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ×
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch('all');
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={labels.phonePh}
              style={{
                flex: 1,
                minWidth: 0,
                padding: '9px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: 13.5,
              }}
            />
            <button
              type="submit"
              disabled={loading}
              style={{
                padding: '0 16px',
                borderRadius: 10,
                border: 'none',
                background: '#0284c7',
                color: '#fff',
                fontWeight: 800,
                fontSize: 13.5,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {loading ? '...' : labels.search}
            </button>
          </div>
          <input
            type="text"
            value={orderCode}
            onChange={(e) => setOrderCode(e.target.value)}
            placeholder={labels.codePh}
            style={{
              padding: '7px 12px',
              borderRadius: 9,
              border: '1px solid #e2e8f0',
              fontSize: 12.5,
              background: '#f8fafc',
            }}
          />
          {error && <div style={{ fontSize: 12, color: '#dc2626', fontWeight: 600 }}>{error}</div>}
        </form>

        {/* Status Filter Tabs */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {statusTabs.map((st) => {
            const active = activeStatus === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  if (hasSearched) void runSearch(st);
                  else setActiveStatus(st);
                }}
                style={{
                  padding: '5px 10px',
                  borderRadius: 999,
                  border: active ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                  background: active ? '#e0f2fe' : '#f8fafc',
                  color: active ? '#0369a1' : '#334155',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {labels.statuses[st]} ({counts[st] || 0})
              </button>
            );
          })}
        </div>

        {/* Orders List */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, minHeight: 120 }}>
          {!hasSearched ? (
            <div style={{ textAlign: 'center', color: '#64748b', fontSize: 13, padding: '26px 8px' }}>
              {labels.phonePh}
            </div>
          ) : orders.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#64748b', fontSize: 13, padding: '26px 8px' }}>
              {labels.empty}
            </div>
          ) : (
            orders.map((ord) => {
              const stStyle = STATUS_STYLE[ord.status] || STATUS_STYLE.pending;
              return (
                <div
                  key={ord.id}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 12,
                    padding: 11,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    background: '#f8fafc',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 13, color: '#0f172a' }}>{ord.orderCode}</strong>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: stStyle.bg,
                        color: stStyle.color,
                        border: `1px solid ${stStyle.border}`,
                      }}
                    >
                      {labels.statuses[ord.status]}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>
                    {ord.productName} · {labels.qty}: {ord.quantity}
                  </div>
                  <div style={{ fontSize: 12, color: '#047857', fontWeight: 800 }}>
                    {ord.totalPrice > 0
                      ? `${ord.totalPrice.toLocaleString('vi-VN')} ${ord.currency}`
                      : '—'}
                    <span style={{ color: '#64748b', fontWeight: 600 }}>
                      {' '}· {labels.booth}: {ord.boothName || ord.boothId}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: '#475569' }}>
                    {ord.customerNameMasked} · {ord.customerPhoneMasked} · {ord.shippingAddressMasked}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
