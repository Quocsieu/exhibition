import React, { useEffect, useState } from 'react';
import { useUiLocale } from '../services/uiLocaleManager';

export function normalizeZaloCallInfo(rawInput: string): {
  raw: string;
  phoneDisplay: string;
  zaloUrl: string;
  telUrl: string;
} | null {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;

  if (/^https?:\/\/(www\.)?zalo\.me\//i.test(trimmed)) {
    const slug = trimmed.replace(/^https?:\/\/(www\.)?zalo\.me\//i, '').split(/[/?#]/)[0] || '';
    const digits = slug.replace(/\D/g, '');
    return {
      raw: trimmed,
      phoneDisplay: digits || slug || trimmed,
      zaloUrl: trimmed,
      telUrl: digits ? `tel:${digits}` : '',
    };
  }

  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('84') && digits.length >= 10) {
    digits = `0${digits.slice(2)}`;
  }
  return {
    raw: trimmed,
    phoneDisplay: digits,
    zaloUrl: `https://zalo.me/${digits}`,
    telUrl: `tel:${digits}`,
  };
}

export const ZaloCallModal: React.FC<{
  open: boolean;
  shopName: string;
  rawPhoneOrUrl: string;
  onClose: () => void;
}> = ({ open, shopName, rawPhoneOrUrl, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [uiLocale] = useUiLocale();
  const zt =
    uiLocale === 'en'
      ? {
          title: 'Call Store via Zalo',
          close: 'Close',
          label: 'Zalo / Hotline',
          copy: '📋 Copy Number',
          copied: '✓ Copied',
          openZalo: '📞 Open Zalo to Call ↗',
          directCall: '📱 Call via Phone',
          noPhone: 'This booth has not added a Zalo / Hotline number yet. You can leave a comment or ask in the chat box!',
        }
      : uiLocale === 'zh'
        ? {
            title: '通过 Zalo 联系商家',
            close: '关闭',
            label: 'Zalo / 热线电话',
            copy: '📋 复制号码',
            copied: '✓ 已复制',
            openZalo: '📞 打开 Zalo 立即通话 ↗',
            directCall: '📱 直接拨打电话',
            noPhone: '该展位暂未填写 Zalo / 热线电话。您可以在评论区或聊天框直接提问！',
          }
        : {
            title: 'Gọi Zalo cửa hàng',
            close: 'Đóng',
            label: 'Số Zalo / Hotline',
            copy: '📋 Copy SĐT',
            copied: '✓ Đã copy',
            openZalo: '📞 Mở Zalo để gọi ngay ↗',
            directCall: '📱 Gọi trực tiếp qua điện thoại',
            noPhone: 'Gian hàng chưa cập nhật số Zalo / Hotline liên hệ. Bạn có thể để lại bình luận hoặc hỏi trực tiếp trên khung chat nhé!',
          };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const info = normalizeZaloCallInfo(rawPhoneOrUrl);

  const handleCopy = async () => {
    if (!info?.phoneDisplay) return;
    try {
      await navigator.clipboard.writeText(info.phoneDisplay);
      setCopied(true);
      globalThis.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Zalo Call - ${shopName}`}
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        pointerEvents: 'auto',
        background: 'rgba(2, 6, 23, 0.72)',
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
          maxWidth: 400,
          background: '#0f172a',
          color: '#f8fafc',
          borderRadius: 16,
          border: '1px solid #1e293b',
          padding: 20,
          boxShadow: '0 20px 50px rgba(0,0,0,0.55)',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: 10,
                background: '#0068ff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 900,
                fontSize: 14,
              }}
            >
              Z
            </span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>{zt.title}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>{shopName}</div>
            </div>
          </div>
          <button
            type="button"
            aria-label={zt.close}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            style={{
              border: 'none',
              background: '#1e293b',
              color: '#cbd5e1',
              borderRadius: 8,
              minWidth: 32,
              minHeight: 32,
              padding: '4px 10px',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            ✕
          </button>
        </div>

        {info ? (
          <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: '#1e293b',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{zt.label}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#38bdf8' }}>{info.phoneDisplay}</div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy()}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid #334155',
                  background: '#0f172a',
                  color: copied ? '#34d399' : '#f8fafc',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                {copied ? zt.copied : zt.copy}
              </button>
            </div>

            <a
              href={info.zaloUrl}
              target="_blank"
              rel="noreferrer"
              style={{
                display: 'block',
                textAlign: 'center',
                padding: '11px 16px',
                borderRadius: 10,
                background: '#0068ff',
                color: '#fff',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: 14,
              }}
            >
              {zt.openZalo}
            </a>

            {info.telUrl && (
              <a
                href={info.telUrl}
                style={{
                  display: 'block',
                  textAlign: 'center',
                  padding: '9px 14px',
                  borderRadius: 10,
                  background: '#1e293b',
                  color: '#e2e8f0',
                  textDecoration: 'none',
                  fontWeight: 700,
                  fontSize: 13,
                }}
              >
                {zt.directCall}
              </a>
            )}
          </div>
        ) : (
          <div
            style={{
              marginTop: 16,
              padding: 14,
              borderRadius: 10,
              background: '#1e293b',
              color: '#cbd5e1',
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            {zt.noPhone}
          </div>
        )}
      </div>
    </div>
  );
};
