import React, { useRef, useState } from 'react';
import {
  buildZaloChatUrl,
  getSafeV28HttpUrl,
  resolveV28ProductImageUrl,
  type V28BoothPlacementView,
  type V28Product,
} from '../../services/v28Api';
import type { NpcSessionState } from '../../hooks/useNpcConsultationSession';
import { buildBoothShareUrl } from '../../utils/boothSlug';
import { QuickOrderModal } from './QuickOrderModal';
import { V28SvgIcon } from './V28SvgIcon';
import { useUiLocale } from '../../services/uiLocaleManager';
import { useTranslatedText } from '../../services/uiAutoTranslate';

export interface MobileProductBottomSheetProps {
  booth: V28BoothPlacementView;
  product: V28Product;
  slotId: string;
  contactUrl: string | null;
  npcSessionState?: NpcSessionState;
  npcSubtitle?: string | null;
  npcIsMuted?: boolean;
  autoSpeakProduct?: boolean;
  onToggleAutoSpeakProduct?: () => void;
  onToggleMute?: () => void;
  onReplayConsultation?: () => void;
  onOpenChat?: () => void;
  onClose: () => void;
  onOpenNpc?: () => void;
}

/**
 * Mobile-native Product Details Bottom Sheet:
 * - Compact height for short content, independent scroll for long descriptions
 * - Swipe-down-to-close on drag handle or when inner scroll is at top (zero scroll conflict)
 * - 44x44px touch targets & safe-area-inset-bottom support
 * - Keeps camera focus intact behind the sheet
 */
export const MobileProductBottomSheet: React.FC<MobileProductBottomSheetProps> = ({
  booth,
  product,
  slotId,
  contactUrl,
  npcSessionState = 'IDLE',
  npcSubtitle = null,
  npcIsMuted = false,
  autoSpeakProduct = true,
  onToggleAutoSpeakProduct,
  onToggleMute,
  onReplayConsultation,
  onOpenChat,
  onClose,
  onOpenNpc,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const swipeStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const [uiLocale, t] = useUiLocale();
  const [shareFeedback, setShareFeedback] = useState<'idle' | 'copied' | 'error'>('idle');
  const [chatMenuOpen, setChatMenuOpen] = useState<boolean>(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const translatedProductName = useTranslatedText(product.name, uiLocale);
  const translatedCompanyName = useTranslatedText(booth.companyName, uiLocale);
  const translatedDescription = useTranslatedText((product.description || '').trim(), uiLocale);

  const handleSwipeStart = (e: React.PointerEvent<HTMLElement>, forceHandle = false) => {
    const scrollTop = scrollRef.current?.scrollTop ?? 0;
    if (!forceHandle && scrollTop > 2) {
      swipeStartYRef.current = null;
      return;
    }
    swipeStartYRef.current = e.clientY;
  };

  const handleSwipeMove = (e: React.PointerEvent<HTMLElement>) => {
    if (swipeStartYRef.current === null) return;
    const dy = e.clientY - swipeStartYRef.current;
    if (dy > 0) {
      setDragOffsetY(Math.min(dy, 220));
    } else {
      setDragOffsetY(0);
    }
  };

  const handleSwipeEnd = () => {
    if (swipeStartYRef.current === null) return;
    swipeStartYRef.current = null;
    if (dragOffsetY >= 72) {
      setDragOffsetY(0);
      onClose();
    } else {
      setDragOffsetY(0);
    }
  };

  const formattedPrice =
    product.price > 0
      ? `${product.price.toLocaleString('vi-VN')} ${product.currency || 'VND'}`
      : 'Liên hệ báo giá';

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-label={`Chi tiết sản phẩm ${product.name}`}
      className="v28-mobile-product-sheet"
      onPointerDown={(e) => {
        e.stopPropagation();
        handleSwipeStart(e, false);
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        handleSwipeMove(e);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        handleSwipeEnd();
      }}
      onPointerCancel={handleSwipeEnd}
      style={{
        pointerEvents: 'auto',
        width: '100%',
        maxHeight: '72dvh',
        background: 'rgba(255, 255, 255, 0.98)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderRadius: '20px 20px 0 0',
        boxShadow: '0 -12px 36px rgba(15, 23, 42, 0.28)',
        borderTop: '1px solid rgba(203, 213, 225, 0.9)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : 'translateY(0)',
        transition: dragOffsetY > 0 ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
        paddingBottom: 'max(12px, env(safe-area-inset-bottom, 12px))',
      }}
    >
      {/* Swipe Handle Bar */}
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          handleSwipeStart(e, true);
        }}
        style={{
          padding: '10px 16px 4px',
          display: 'flex',
          justifyContent: 'center',
          cursor: 'grab',
          touchAction: 'none',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: 40,
            height: 4,
            borderRadius: 999,
            background: '#cbd5e1',
          }}
        />
      </div>

      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
          padding: '4px 16px 10px',
          borderBottom: '1px solid #f1f5f9',
          flexShrink: 0,
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              color: '#0284c7',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {booth.companyName || booth.boothName} · {slotId.toUpperCase()}
          </div>
          <h4
            style={{
              margin: '2px 0 0',
              fontSize: 16.5,
              lineHeight: 1.25,
              color: '#0f172a',
              fontWeight: 800,
            }}
          >
            {translatedProductName}
          </h4>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {onToggleAutoSpeakProduct && (
            <button
              type="button"
              data-testid="v28-mobile-product-auto-speak-toggle"
              aria-pressed={autoSpeakProduct}
              onClick={onToggleAutoSpeakProduct}
              title={
                uiLocale === 'en'
                  ? autoSpeakProduct
                    ? 'AI voice on (tap to read silently)'
                    : 'Silent read mode (tap to hear AI)'
                  : uiLocale === 'zh'
                    ? autoSpeakProduct
                      ? '已开启AI语音（点击静音阅读）'
                      : '静音阅读中（点击收听AI）'
                    : autoSpeakProduct
                      ? 'Đang tự đọc SP (bấm để chỉ đọc chữ)'
                      : 'Đang tắt tự đọc SP (bấm để nghe AI)'
              }
              aria-label={
                uiLocale === 'en'
                  ? autoSpeakProduct
                    ? 'Mute AI product narration'
                    : 'Enable AI product narration'
                  : uiLocale === 'zh'
                    ? autoSpeakProduct
                      ? '关闭AI商品讲解'
                      : '开启AI商品讲解'
                    : autoSpeakProduct
                      ? 'Tắt tự động đọc sản phẩm'
                      : 'Bật tự động đọc sản phẩm'
              }
              style={{
                minWidth: 44,
                minHeight: 44,
                borderRadius: 12,
                border: autoSpeakProduct ? '1px solid #7dd3fc' : '1px solid #cbd5e1',
                background: autoSpeakProduct ? '#e0f2fe' : '#f1f5f9',
                color: autoSpeakProduct ? '#0369a1' : '#64748b',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <V28SvgIcon name={autoSpeakProduct ? 'audio-on' : 'audio-off'} size={18} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thông tin sản phẩm"
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 12,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#0f172a',
              fontSize: 17,
              fontWeight: 700,
              cursor: 'pointer',
              flexShrink: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Independent Scrollable Body */}
      <div
        ref={scrollRef}
        style={{
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          overscrollBehavior: 'contain',
          padding: '12px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          flex: 1,
          minHeight: 0,
        }}
      >
        {product.images?.[0] && (
          <div
            style={{
              width: '100%',
              borderRadius: 12,
              overflow: 'hidden',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              flexShrink: 0,
            }}
          >
            <img
              src={resolveV28ProductImageUrl(product.images[0])}
              alt={product.name}
              onError={(e) => {
                (e.currentTarget.parentElement as HTMLElement).style.display = 'none';
              }}
              style={{
                width: '100%',
                maxHeight: 190,
                objectFit: 'contain',
                display: 'block',
                margin: '0 auto',
              }}
            />
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 18, fontWeight: 800, color: '#047857' }}>{formattedPrice}</span>
          {product.sku && (
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: '#64748b',
                background: '#f1f5f9',
                padding: '2px 8px',
                borderRadius: 6,
              }}
            >
              SKU: {product.sku}
            </span>
          )}
        </div>

        <p style={{ margin: 0, fontSize: 14, color: '#334155', lineHeight: 1.55 }}>
          {translatedDescription || t.defaultProductDesc}
        </p>

        {/* Admin Sales Website Access Bar */}
        {(() => {
          const salesWebsiteUrl = getSafeV28HttpUrl(
            booth.contactUrl || contactUrl || product.contactUrl || product.sourceUrl
          );
          return (
            <div
              data-testid="v28-product-sales-website-bar"
              style={{
                borderRadius: 12,
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                padding: '9px 11px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: '#0369a1' }}>
                  🌐 {t.salesWebsite}
                </span>
                <span
                  style={{
                    fontSize: 11.5,
                    color: '#334155',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {translatedCompanyName}
                </span>
              </div>
              {salesWebsiteUrl ? (
                <a
                  href={salesWebsiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="v28-product-sales-website-link"
                  aria-label={`Truy cập trang web bán hàng của ${booth.companyName}`}
                  style={{
                    minHeight: 34,
                    padding: '4px 12px',
                    borderRadius: 8,
                    border: '1px solid #7dd3fc',
                    background: '#ffffff',
                    color: '#0369a1',
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {t.visitWeb}
                </a>
              ) : (
                <span style={{ fontSize: 11.5, color: '#64748b', flexShrink: 0 }}>
                  {t.noWebsite}
                </span>
              )}
            </div>
          );
        })()}
      </div>

      {/* Thumb-friendly Action Footer: Buy Now + Share + AI Chat + Zalo Business Chat */}
      <div
        style={{
          padding: '10px 16px 4px',
          borderTop: '1px solid #f1f5f9',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          flexShrink: 0,
        }}
      >
        {(() => {
          const shareUrl =
            getSafeV28HttpUrl(product.sourceUrl || product.contactUrl || contactUrl || booth.contactUrl) ||
            (typeof window !== 'undefined'
              ? buildBoothShareUrl(booth, { productId: product.id, absolute: true })
              : '');
          return (
            <>
              <button
                type="button"
                data-testid="v28-product-buy-now"
                onClick={() => {
                  setChatMenuOpen(false);
                  setOrderModalOpen(true);
                }}
                style={{
                  flex: 1,
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 12,
                  border: 'none',
                  background: 'linear-gradient(135deg, #f97316, #ea580c)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 14.5,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                🛒 {t.buyNow}
              </button>
              <button
                type="button"
                data-testid="v28-product-share"
                onClick={async () => {
                  try {
                    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                      await navigator.share({ title: product.name, url: shareUrl });
                      setShareFeedback('copied');
                    } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                      await navigator.clipboard.writeText(shareUrl);
                      setShareFeedback('copied');
                    } else {
                      setShareFeedback('error');
                    }
                  } catch {
                    try {
                      await navigator.clipboard.writeText(shareUrl);
                      setShareFeedback('copied');
                    } catch {
                      setShareFeedback('error');
                    }
                  }
                  window.setTimeout(() => setShareFeedback('idle'), 2000);
                }}
                title={t.share}
                aria-label={t.share}
                style={{
                  width: 46,
                  minHeight: 44,
                  padding: 0,
                  borderRadius: 12,
                  border: shareFeedback === 'copied' ? '1px solid #16a34a' : '1px solid #cbd5e1',
                  background: shareFeedback === 'copied' ? '#dcfce7' : '#ffffff',
                  color: shareFeedback === 'copied' ? '#166534' : '#0f172a',
                  fontWeight: 800,
                  fontSize: 18,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {shareFeedback === 'copied' ? '✓' : '🔗'}
              </button>
            </>
          );
        })()}
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <button
            type="button"
            data-testid="v28-product-chat-menu-toggle"
            aria-label="Chat"
            title="Chat"
            onClick={() => setChatMenuOpen((v) => !v)}
            style={{
              width: 48,
              minHeight: 44,
              padding: 0,
              borderRadius: 12,
              border: 'none',
              background: 'linear-gradient(135deg, #0284c7, #0068ff)',
              color: '#ffffff',
              fontSize: 20,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(2, 132, 199, 0.35)',
            }}
          >
            💬
          </button>

          {chatMenuOpen && (
            <div
              role="menu"
              style={{
                position: 'absolute',
                right: 0,
                bottom: 'calc(100% + 8px)',
                minWidth: 168,
                padding: 8,
                borderRadius: 14,
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                boxShadow: '0 14px 36px rgba(15, 23, 42, 0.28)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                zIndex: 40,
              }}
            >
              <button
                type="button"
                data-testid="v28-product-open-chat"
                onClick={() => {
                  setChatMenuOpen(false);
                  if (onOpenChat) {
                    onOpenChat();
                  } else {
                    onClose();
                    onOpenNpc?.();
                  }
                }}
                style={{
                  minHeight: 40,
                  padding: '0 12px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#0284c7',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: 13.5,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>🤖</span>
                <span>{t.chatAi}</span>
              </button>

              {(() => {
                const zaloChatUrl = buildZaloChatUrl(booth.contactPhone);
                return zaloChatUrl ? (
                  <a
                    href={zaloChatUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="v28-product-zalo-chat"
                    aria-label={`Chat Zalo với ${booth.companyName} (${booth.contactPhone})`}
                    onClick={() => setChatMenuOpen(false)}
                    style={{
                      minHeight: 40,
                      padding: '0 12px',
                      borderRadius: 10,
                      border: '1px solid #0068ff',
                      background: '#0068ff',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: 13.5,
                      whiteSpace: 'nowrap',
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span>💬</span>
                    <span>{t.chatZalo}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    data-testid="v28-product-zalo-chat"
                    aria-disabled="true"
                    onClick={(e) => e.preventDefault()}
                    title="Doanh nghiệp chưa cập nhật số điện thoại Zalo"
                    style={{
                      minHeight: 40,
                      padding: '0 12px',
                      borderRadius: 10,
                      border: '1px solid #cbd5e1',
                      background: '#f1f5f9',
                      color: '#64748b',
                      fontWeight: 700,
                      fontSize: 13.5,
                      whiteSpace: 'nowrap',
                      cursor: 'not-allowed',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span>💬</span>
                    <span>{t.chatZalo}</span>
                  </button>
                );
              })()}
            </div>
          )}
        </div>
      </div>
      {orderModalOpen && (
        <QuickOrderModal booth={booth} product={product} onClose={() => setOrderModalOpen(false)} />
      )}
    </section>
  );
};
