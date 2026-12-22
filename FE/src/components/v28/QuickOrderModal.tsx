import React, { useState } from 'react';
import type { V28BoothPlacementView, V28Product } from '../../services/v28Api';
import { useUiLocale } from '../../services/uiLocaleManager';

export interface QuickOrderModalProps {
  booth: V28BoothPlacementView;
  product: V28Product;
  onClose: () => void;
}

const ORDERS_STORAGE_KEY = 'grand-expo.quick-orders.v1';

interface SavedOrder {
  orderCode: string;
  createdAt: string;
  boothId: string;
  boothName: string;
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  note: string;
}

export const QuickOrderModal: React.FC<QuickOrderModalProps> = ({
  booth,
  product,
  onClose,
}) => {
  const [locale] = useUiLocale();
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<SavedOrder | null>(null);

  const labels =
    locale === 'en'
      ? {
          title: 'Delivery Information',
          name: 'Full name',
          namePh: 'Enter your name',
          phone: 'Phone number',
          phonePh: 'e.g. 0901234567',
          address: 'Delivery address',
          addressPh: 'Street, ward, district, city',
          qty: 'Quantity',
          note: 'Note (optional)',
          notePh: 'Preferred delivery time...',
          total: 'Total',
          submit: 'Confirm Order',
          cancel: 'Close',
          errRequired: 'Please enter your name, phone number, and delivery address.',
          successTitle: 'Order placed successfully!',
          successSub: 'Order code',
          done: 'Done',
          contactPrice: 'Contact for price',
        }
      : locale === 'zh'
        ? {
            title: '填写收货信息',
            name: '收货人姓名',
            namePh: '请输入姓名',
            phone: '联系电话',
            phonePh: '例如 0901234567',
            address: '收货地址',
            addressPh: '省市区及详细地址',
            qty: '数量',
            note: '备注（选填）',
            notePh: '期望送达时间...',
            total: '合计',
            submit: '提交订单',
            cancel: '关闭',
            errRequired: '请填写姓名、电话和收货地址。',
            successTitle: '下单成功！',
            successSub: '订单编号',
            done: '完成',
            contactPrice: '联系询价',
          }
        : {
            title: 'Thông tin đặt hàng & giao hàng',
            name: 'Họ và tên',
            namePh: 'Nhập họ tên người nhận',
            phone: 'Số điện thoại',
            phonePh: 'VD: 0901234567',
            address: 'Địa chỉ giao hàng',
            addressPh: 'Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành',
            qty: 'Số lượng',
            note: 'Ghi chú (không bắt buộc)',
            notePh: 'Khung giờ nhận hàng, yêu cầu thêm...',
            total: 'Tạm tính',
            submit: 'Xác nhận đặt hàng',
            cancel: 'Đóng',
            errRequired: 'Vui lòng nhập đầy đủ họ tên, số điện thoại và địa chỉ giao hàng.',
            successTitle: 'Đặt hàng thành công!',
            successSub: 'Mã đơn hàng',
            done: 'Hoàn tất',
            contactPrice: 'Liên hệ báo giá',
          };

  const unitPrice = Math.max(0, Number(product.price) || 0);
  const totalPrice = unitPrice * quantity;
  const currency = product.currency || 'VND';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const cleanAddr = shippingAddress.trim();
    if (!cleanName || cleanPhone.length < 8 || !cleanAddr) {
      setError(labels.errRequired);
      return;
    }
    setError('');
    const order: SavedOrder = {
      orderCode: `DH-${Date.now().toString(36).toUpperCase().slice(-6)}`,
      createdAt: new Date().toISOString(),
      boothId: booth.boothId,
      boothName: booth.boothName,
      productId: product.id,
      productName: product.name,
      unitPrice,
      quantity,
      totalPrice,
      customerName: cleanName,
      customerPhone: cleanPhone,
      shippingAddress: cleanAddr,
      note: note.trim(),
    };
    try {
      const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
      const list = raw ? (JSON.parse(raw) as SavedOrder[]) : [];
      list.unshift(order);
      window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(list.slice(0, 50)));
    } catch {
      // ignore storage quota errors
    }
    setSubmittedOrder(order);
  };

  return (
    <div
      data-testid="v28-quick-order-modal"
      role="dialog"
      aria-modal="true"
      aria-label={labels.title}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(15, 23, 42, 0.58)',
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
          width: '100%',
          maxWidth: 420,
          maxHeight: '90dvh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: 16,
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
          padding: 18,
          color: '#0f172a',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>🛒 {labels.title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={labels.cancel}
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              cursor: 'pointer',
              fontSize: 16,
              fontWeight: 700,
              color: '#334155',
            }}
          >
            ×
          </button>
        </div>

        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 10,
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <strong style={{ fontSize: 13.5, color: '#0f172a' }}>{product.name}</strong>
          <span style={{ fontSize: 12, color: '#475569' }}>{booth.companyName}</span>
          <span style={{ fontSize: 13.5, fontWeight: 800, color: '#ea580c', marginTop: 2 }}>
            {unitPrice > 0 ? `${unitPrice.toLocaleString('vi-VN')} ${currency}` : labels.contactPrice}
          </span>
        </div>

        {submittedOrder ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '8px 0' }}>
            <div
              style={{
                background: '#ecfdf5',
                border: '1px solid #6ee7b7',
                color: '#065f46',
                borderRadius: 12,
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <strong style={{ fontSize: 15 }}>✅ {labels.successTitle}</strong>
              <span style={{ fontSize: 13 }}>
                {labels.successSub}: <strong>{submittedOrder.orderCode}</strong>
              </span>
              <span style={{ fontSize: 12.5 }}>
                {submittedOrder.customerName} · {submittedOrder.customerPhone}
              </span>
              <span style={{ fontSize: 12.5 }}>{submittedOrder.shippingAddress}</span>
              <span style={{ fontSize: 12.5, fontWeight: 700, marginTop: 2 }}>
                SL: {submittedOrder.quantity} ·{' '}
                {submittedOrder.totalPrice > 0
                  ? `${submittedOrder.totalPrice.toLocaleString('vi-VN')} ${currency}`
                  : labels.contactPrice}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: 42,
                borderRadius: 10,
                border: 'none',
                background: '#0284c7',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {labels.done}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
              <span>{labels.name} *</span>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={labels.namePh}
                style={{ padding: '9px 11px', borderRadius: 9, border: '1px solid #cbd5e1', fontSize: 13.5 }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
              <span>{labels.phone} *</span>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={labels.phonePh}
                style={{ padding: '9px 11px', borderRadius: 9, border: '1px solid #cbd5e1', fontSize: 13.5 }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
              <span>{labels.address} *</span>
              <textarea
                rows={2}
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                placeholder={labels.addressPh}
                style={{ padding: '9px 11px', borderRadius: 9, border: '1px solid #cbd5e1', fontSize: 13.5, resize: 'vertical' }}
              />
            </label>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 700 }}>
                <span>{labels.qty}</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                  style={{ width: 64, padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5, textAlign: 'center' }}
                />
              </label>
              <span style={{ fontSize: 13.5, fontWeight: 800, color: '#ea580c' }}>
                {labels.total}: {totalPrice > 0 ? `${totalPrice.toLocaleString('vi-VN')} ${currency}` : labels.contactPrice}
              </span>
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
              <span>{labels.note}</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={labels.notePh}
                style={{ padding: '9px 11px', borderRadius: 9, border: '1px solid #cbd5e1', fontSize: 13.5 }}
              />
            </label>

            {error && (
              <div style={{ fontSize: 12.5, color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '7px 10px' }}>
                {error}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  flex: 0.7,
                  minHeight: 42,
                  borderRadius: 10,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  fontWeight: 700,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                {labels.cancel}
              </button>
              <button
                type="submit"
                data-testid="v28-quick-order-submit"
                style={{
                  flex: 1.3,
                  minHeight: 42,
                  borderRadius: 10,
                  border: 'none',
                  background: 'linear-gradient(135deg, #f97316, #ea580c)',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                {labels.submit}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
