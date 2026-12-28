import React, { useEffect, useState } from 'react';
import type { V28BoothPlacementView, V28Product } from '../../services/v28Api';
import { formatCurrency } from '../ProductPanel';
import { API_BASE_URL } from '../../config/apiConfig';
import { useUiLocale } from '../../services/uiLocaleManager';

export interface BoothProductsBottomSheetProps {
  booth: V28BoothPlacementView | null;
  products: V28Product[];
  isBoothFocused: boolean;
  isMobile: boolean;
  hasSelectedProduct: boolean;
  onSelectProduct: (booth: V28BoothPlacementView, product: V28Product, slotId: string) => void;
}

function resolveProductImg(raw?: string): string {
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) return raw;
  const base = API_BASE_URL.replace(/\/api$/, '');
  return raw.startsWith('/') ? `${base}${raw}` : `${base}/${raw}`;
}

export const BoothProductsBottomSheet: React.FC<BoothProductsBottomSheetProps> = ({
  booth,
  products,
  isBoothFocused,
  isMobile,
  hasSelectedProduct,
  onSelectProduct,
}) => {
  const [uiLocale] = useUiLocale();
  const [collapsed, setCollapsed] = useState(false);

  const tr = (vi: string, en: string, zh: string) =>
    uiLocale === 'en' ? en : uiLocale === 'zh' ? zh : vi;

  const isEligible = Boolean(
    isBoothFocused &&
      booth &&
      booth.boothId !== 'v28-46a2b5-b022' &&
      products.length > 0 &&
      !hasSelectedProduct
  );

  // Auto-expand whenever switching to a new booth that has products
  useEffect(() => {
    if (isEligible) {
      setCollapsed(false);
    }
  }, [booth?.boothId, isEligible]);

  // Lift the 3D booth up into the dome space on mobile while the bottom sheet is open (same as COTAB Digital Board!)
  useEffect(() => {
    const shouldLift = isMobile && isEligible && !collapsed;
    window.dispatchEvent(new CustomEvent('cotab-mobile-sheet', { detail: { open: shouldLift } }));
    return () => {
      if (shouldLift) {
        window.dispatchEvent(new CustomEvent('cotab-mobile-sheet', { detail: { open: false } }));
      }
    };
  }, [isMobile, isEligible, collapsed]);

  if (!isEligible || !booth) return null;

  const boothNum = (Number.isFinite(booth.slotIndex) ? booth.slotIndex : 0) + 1;
  const boothLabel = (booth.companyName || booth.boothName || `Gian #${boothNum}`).trim();

  const findSlotIdForProduct = (prod: V28Product, idx: number): string => {
    const matched = (booth.slots || []).find((s) => s.product?.id === prod.id);
    return matched?.slotId || `slot-${idx + 1}`;
  };

  if (collapsed) {
    return (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          left: isMobile ? '50%' : undefined,
          right: isMobile ? undefined : 18,
          transform: isMobile ? 'translateX(-50%)' : undefined,
          bottom: isMobile ? 'max(10px, env(safe-area-inset-bottom, 10px))' : 18,
          zIndex: 10015,
        }}
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label={tr('Mở danh sách sản phẩm', 'Show products', '展开产品')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: isMobile ? '8px 22px' : '10px 18px',
            borderRadius: 999,
            border: '1px solid rgba(52, 211, 153, 0.7)',
            background: 'linear-gradient(135deg, rgba(6, 78, 59, 0.94), rgba(15, 23, 42, 0.94))',
            color: '#ecfdf5',
            fontSize: isMobile ? 14 : 13,
            fontWeight: 800,
            cursor: 'pointer',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.48)',
            backdropFilter: 'blur(12px)',
          }}
        >
          {isMobile ? (
            <svg width="20" height="12" viewBox="0 0 20 12" fill="none" aria-hidden="true">
              <path d="M10 1L19 11H1L10 1Z" fill="#34d399" />
            </svg>
          ) : (
            <span>🛍️ {tr(`Xem ${products.length} sản phẩm`, `View ${products.length} Products`, `查看 ${products.length} 款产品`)} ▴</span>
          )}
        </button>
      </div>
    );
  }

  return (
    <section
      role="region"
      aria-label={tr('Sản phẩm gian hàng', 'Booth Products', '展位产品')}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: isMobile ? 0 : undefined,
        right: isMobile ? 0 : 16,
        top: isMobile ? undefined : 72,
        bottom: isMobile ? 0 : undefined,
        width: isMobile ? '100vw' : 332,
        maxHeight: isMobile ? '43dvh' : 'calc(100vh - 88px)',
        zIndex: 10015,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: isMobile ? '16px 16px 0 0' : 18,
        background: isMobile
          ? 'rgba(248, 250, 252, 0.62)'
          : 'rgba(248, 250, 252, 0.44)',
        border: '1px solid rgba(255, 255, 255, 0.68)',
        borderBottom: isMobile ? 'none' : undefined,
        boxShadow: isMobile
          ? '0 -8px 28px rgba(15, 23, 42, 0.14)'
          : '0 12px 34px rgba(15, 23, 42, 0.14)',
        backdropFilter: 'blur(14px) saturate(140%)',
        WebkitBackdropFilter: 'blur(14px) saturate(140%)',
        color: '#0f172a',
        paddingBottom: isMobile ? 'env(safe-area-inset-bottom, 6px)' : 0,
      }}
    >
      {/* Floating Compact Triangle Toggle right at the top-center notch between cards on Mobile */}
      {isMobile ? (
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label={tr('Thu gọn sản phẩm', 'Collapse products', '收起产品')}
          style={{
            position: 'absolute',
            top: -12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 38,
            height: 22,
            borderRadius: 999,
            border: '1px solid rgba(15, 23, 42, 0.14)',
            background: 'rgba(255, 255, 255, 0.88)',
            boxShadow: '0 4px 12px rgba(15, 23, 42, 0.16)',
            backdropFilter: 'blur(8px)',
            cursor: 'pointer',
          }}
        >
          <svg width="14" height="9" viewBox="0 0 18 11" fill="none" aria-hidden="true">
            <path d="M9 10L1 1H17L9 10Z" fill="#059669" />
          </svg>
        </button>
      ) : (
        /* Desktop Header */
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 14px 8px',
            borderBottom: '1px solid rgba(15, 23, 42, 0.08)',
          }}
        >
          <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                padding: '3px 8px',
                borderRadius: 999,
                background: '#fbbf24',
                color: '#0f172a',
                fontSize: 11,
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              {booth.zoneCode}-{boothNum}
            </span>
            <div
              style={{
                fontSize: 13.5,
                fontWeight: 800,
                color: '#0f172a',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              🛍️ {tr('Sản phẩm', 'Products', '产品')} ({products.length}) · {boothLabel}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            style={{
              padding: '4px 10px',
              borderRadius: 999,
              border: '1px solid rgba(15, 23, 42, 0.14)',
              background: 'rgba(255, 255, 255, 0.72)',
              color: '#334155',
              fontSize: 11.5,
              fontWeight: 700,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {tr('Thu gọn ▾', 'Hide ▾', '收起 ▾')}
          </button>
        </div>
      )}

      {/* Scrollable 2-Column Product Grid (Mobile bottom sheet + Desktop right dock — light translucent glass!) */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: isMobile ? '10px 8px 10px' : '10px 10px 12px',
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: isMobile ? 8 : 9,
          alignContent: 'start',
        }}
      >
        {products.map((prod, idx) => {
          const imgUrl = resolveProductImg(prod.images?.[0]);
          const slotId = findSlotIdForProduct(prod, idx);
          return (
            <button
              key={`${prod.id}-${idx}`}
              type="button"
              onClick={() => onSelectProduct(booth, prod, slotId)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'stretch',
                gap: isMobile ? 4 : 5,
                padding: isMobile ? 6 : 7,
                borderRadius: isMobile ? 11 : 12,
                border: '1px solid rgba(255, 255, 255, 0.78)',
                background: 'rgba(255, 255, 255, 0.68)',
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.06)',
                color: '#0f172a',
                textAlign: 'left',
                cursor: 'pointer',
                minWidth: 0,
              }}
            >
              <div
                style={{
                  width: '100%',
                  aspectRatio: isMobile ? '16 / 10' : '4 / 3',
                  borderRadius: 8,
                  overflow: 'hidden',
                  background: 'rgba(226, 232, 240, 0.6)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {imgUrl ? (
                  <img
                    src={imgUrl}
                    alt={prod.name}
                    loading="lazy"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                    }}
                  />
                ) : (
                  <span style={{ fontSize: 24 }}>📦</span>
                )}
              </div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#0f172a',
                  lineHeight: 1.3,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  minHeight: 31,
                }}
              >
                {prod.name}
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  marginTop: 'auto',
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 800, color: '#c2410c' }}>
                  {formatCurrency(prod.price)}
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    color: '#047857',
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: 'rgba(16, 185, 129, 0.16)',
                  }}
                >
                  {tr('Xem', 'View', '查看')}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
