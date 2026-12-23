import React, { useState } from 'react';
import { buildZaloChatUrl, type V28BoothPlacementView, type V28Product } from '../../services/v28Api';
import { createV28Order, type V28OrderRecord } from '../../services/v28OrderApi';
import { useUiLocale } from '../../services/uiLocaleManager';

export interface QuickOrderModalProps {
  booth: V28BoothPlacementView;
  product: V28Product;
  onClose: () => void;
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
  const [submitting, setSubmitting] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [submittedOrder, setSubmittedOrder] = useState<V28OrderRecord | null>(null);

  const labels =
    locale === 'en'
      ? {
          title: 'Delivery Information',
          name: 'Full name (optional)',
          namePh: 'Enter your name',
          phone: 'Phone / Zalo number',
          phonePh: 'e.g. 0901234567 (Zalo preferred)',
          address: 'Delivery address (optional)',
          addressPh: 'Street, ward, district, city',
          qty: 'Quantity',
          note: 'Note (optional)',
          notePh: 'Preferred delivery time...',
          total: 'Total',
          submit: 'Confirm Order',
          cancel: 'Close',
          errRequired: 'Please enter a valid phone / Zalo number (at least 8 digits).',
          successTitle: 'Order placed successfully!',
          successSub: 'Order code',
          done: 'Done',
          contactPrice: 'Contact for price',
        }
      : locale === 'zh'
        ? {
            title: '填写收货信息',
            name: '收货人姓名（选填）',
            namePh: '请输入姓名',
            phone: '手机号 / Zalo',
            phonePh: '例如 0901234567（优先 Zalo）',
            address: '收货地址（选填）',
            addressPh: '省市区及详细地址',
            qty: '数量',
            note: '备注（选填）',
            notePh: '期望送达时间...',
            total: '合计',
            submit: '提交订单',
            cancel: '关闭',
            errRequired: '请输入有效的手机号 / Zalo（至少 8 位数字）。',
            successTitle: '下单成功！',
            successSub: '订单编号',
            done: '完成',
            contactPrice: '联系询价',
          }
        : {
            title: 'Thông tin đặt hàng & liên hệ',
            name: 'Họ và tên (không bắt buộc)',
            namePh: 'Nhập họ tên người nhận',
            phone: 'Số điện thoại / Zalo',
            phonePh: 'VD: 0901234567 (ưu tiên số có Zalo)',
            address: 'Địa chỉ giao hàng (không bắt buộc)',
            addressPh: 'Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành',
            qty: 'Số lượng',
            note: 'Ghi chú (không bắt buộc)',
            notePh: 'Khung giờ nhận hàng, yêu cầu thêm...',
            total: 'Tạm tính',
            submit: 'Xác nhận đặt hàng',
            cancel: 'Đóng',
            errRequired: 'Vui lòng nhập số điện thoại / Zalo hợp lệ (tối thiểu 8 chữ số).',
            successTitle: 'Đặt hàng thành công!',
            successSub: 'Mã đơn hàng',
            done: 'Hoàn tất',
            contactPrice: 'Liên hệ báo giá',
          };

  const unitPrice = Math.max(0, Number(product.price) || 0);
  const totalPrice = unitPrice * quantity;
  const currency = product.currency || 'VND';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const cleanAddr = shippingAddress.trim();
    if (cleanPhone.replace(/\D+/g, '').length < 8) {
      setError(labels.errRequired);
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const { order } = await createV28Order({
        boothId: booth.boothId,
        boothName: booth.companyName || booth.boothName,
        productId: product.id,
        productName: product.name,
        unitPrice,
        currency,
        quantity,
        customerName: cleanName,
        customerPhone: cleanPhone,
        shippingAddress: cleanAddr,
        note: note.trim(),
      });
      setSubmittedOrder(order);
    } catch (err) {
      setError((err as Error).message || 'Không thể gửi đơn hàng. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const zaloUrl = buildZaloChatUrl(booth.contactPhone);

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
          pointerEvents: 'auto',
          width: '100%',
          maxWidth: 400,
          maxHeight: '90dvh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: 18,
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.24)',
          border: '1px solid #e2e8f0',
          padding: '18px 20px',
          color: '#0f172a',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800, letterSpacing: '-0.01em' }}>
            {labels.title}
          </h3>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label={labels.cancel}
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              cursor: 'pointer',
              fontSize: 17,
              lineHeight: 1,
              fontWeight: 600,
              color: '#475569',
            }}
          >
            ×
          </button>
        </div>

        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 12,
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
            <strong
              style={{
                fontSize: 13.5,
                color: '#0f172a',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {product.name}
            </strong>
            <span style={{ fontSize: 11.5, color: '#64748b' }}>{booth.companyName}</span>
          </div>
          <span style={{ fontSize: 13.5, fontWeight: 800, color: '#ea580c', whiteSpace: 'nowrap', flexShrink: 0 }}>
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
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(submittedOrder.orderCode).catch(() => {});
                    setCopiedCode(true);
                    window.setTimeout(() => setCopiedCode(false), 1800);
                  }}
                  style={{
                    marginLeft: 8,
                    padding: '2px 8px',
                    borderRadius: 6,
                    border: '1px solid #10b981',
                    background: '#ffffff',
                    color: '#047857',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {copiedCode ? '✓' : 'Copy'}
                </button>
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
            {zaloUrl && (
              <a
                href={zaloUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  minHeight: 40,
                  borderRadius: 10,
                  border: 'none',
                  background: '#0068ff',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: 13.5,
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                💬 Zalo ({submittedOrder.orderCode})
              </a>
            )}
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
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 700 }}>
              <span>{labels.phone} <span style={{ color: '#dc2626' }}>*</span></span>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={labels.phonePh}
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1.5px solid #bae6fd',
                  fontSize: 14,
                  background: '#f8fcff',
                  outline: 'none',
                }}
              />
            </label>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, color: '#334155' }}>
                <span>{labels.qty}</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                  style={{ width: 60, padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5, textAlign: 'center' }}
                />
              </label>
              <span style={{ fontSize: 13.5, fontWeight: 800, color: '#ea580c' }}>
                {labels.total}: {totalPrice > 0 ? `${totalPrice.toLocaleString('vi-VN')} ${currency}` : labels.contactPrice}
              </span>
            </div>

            <details
              style={{
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
                padding: '8px 11px',
              }}
            >
              <summary style={{ cursor: 'pointer', fontSize: 12.5, fontWeight: 600, color: '#475569' }}>
                {locale === 'en'
                  ? '+ Add name, address & note (optional)'
                  : locale === 'zh'
                    ? '+ 填写姓名、地址与备注（选填）'
                    : '+ Thêm tên, địa chỉ & ghi chú (tùy chọn)'}
              </summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 10 }}>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={labels.namePh}
                  style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, background: '#fff' }}
                />
                <textarea
                  rows={2}
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder={labels.addressPh}
                  style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, resize: 'vertical', background: '#fff' }}
                />
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={labels.notePh}
                  style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, background: '#fff' }}
                />
              </div>
            </details>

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
                disabled={submitting}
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
                  cursor: submitting ? 'wait' : 'pointer',
                  opacity: submitting ? 0.7 : 1,
                }}
              >
                {submitting ? '...' : labels.submit}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
