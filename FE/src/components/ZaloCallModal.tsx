import React, { useEffect, useState } from 'react';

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
              <div style={{ fontSize: 15, fontWeight: 800 }}>Gọi Zalo cửa hàng</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>{shopName}</div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng"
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
                <div style={{ fontSize: 11, color: '#94a3b8' }}>Số Zalo / Hotline</div>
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
                {copied ? '✓ Đã copy' : '📋 Copy SĐT'}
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
              📞 Mở Zalo để gọi ngay ↗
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
                📱 Gọi trực tiếp qua điện thoại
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
            Gian hàng chưa cập nhật số Zalo / Hotline liên hệ. Bạn có thể để lại bình luận hoặc hỏi trực tiếp trên khung chat nhé!
          </div>
        )}
      </div>
    </div>
  );
};
