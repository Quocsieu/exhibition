import React, { useEffect, useMemo, useState } from 'react';
import {
  buildZaloChatUrl,
  getSafeV28HttpUrl,
  resolveV28ProductImageUrl,
  type V28BoothPlacementView,
  type V28Product,
} from '../../services/v28Api';
import { V28SvgIcon } from './V28SvgIcon';
import { buildBoothShareUrl } from '../../utils/boothSlug';
import { QuickOrderModal } from './QuickOrderModal';
import { useUiLocale } from '../../services/uiLocaleManager';
import { useTranslatedText } from '../../services/uiAutoTranslate';

import type { NpcSessionState } from '../../types/v28Contracts';
import { Z_INDEX } from '../../styles/zIndex';

export interface DesktopProductDetailCardProps {
  booth: V28BoothPlacementView;
  product: V28Product;
  slotId: string;
  npcSessionState?: NpcSessionState;
  npcSubtitle?: string | null;
  npcIsMuted?: boolean;
  autoSpeakProduct?: boolean;
  onToggleAutoSpeakProduct?: () => void;
  onToggleMute?: () => void;
  onReplayConsultation?: () => void;
  onOpenChat?: () => void;
  onClose: () => void;
}

export const DesktopProductDetailCard: React.FC<DesktopProductDetailCardProps> = ({
  booth,
  product,
  slotId,
  npcSessionState = 'IDLE',
  npcSubtitle = null,
  npcIsMuted = false,
  autoSpeakProduct = true,
  onToggleAutoSpeakProduct,
  onToggleMute,
  onReplayConsultation,
  onOpenChat,
  onClose,
}) => {
  const candidateImages = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const raw of product.images || []) {
      const resolved = resolveV28ProductImageUrl(raw);
      if (resolved && !seen.has(resolved)) {
        seen.add(resolved);
        list.push(resolved);
      }
    }
    return list;
  }, [product.images]);

  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const [selectedUrl, setSelectedUrl] = useState<string | null>(null);

  useEffect(() => {
    setFailedUrls([]);
    setSelectedUrl(null);
  }, [product.id, candidateImages]);

  const validImages = useMemo(
    () => candidateImages.filter((url) => !failedUrls.includes(url)),
    [candidateImages, failedUrls]
  );

  const activeImageUrl = useMemo(() => {
    if (selectedUrl && validImages.includes(selectedUrl)) {
      return selectedUrl;
    }
    return validImages[0] ?? null;
  }, [selectedUrl, validImages]);

  const handleImageError = (failedUrl: string) => {
    setFailedUrls((prev) => (prev.includes(failedUrl) ? prev : [...prev, failedUrl]));
  };

  const [uiLocale, t] = useUiLocale();
  const [shareFeedback, setShareFeedback] = useState<'idle' | 'copied' | 'error'>('idle');
  const [orderModalOpen, setOrderModalOpen] = useState(false);

  const translatedProductName = useTranslatedText(product.name, uiLocale);
  const translatedCompanyName = useTranslatedText(booth.companyName, uiLocale);
  const rawDescription = (product.description || '').trim();
  const translatedDescription = useTranslatedText(rawDescription, uiLocale);

  const formattedPrice =
    product.price > 0
      ? `${product.price.toLocaleString('vi-VN')} ${product.currency || 'VND'}`
      : t.contactForPrice;

  const descriptionText =
    translatedDescription || t.defaultProductDesc;

  const salesWebsiteUrl = useMemo(
    () => getSafeV28HttpUrl(booth.contactUrl || product.contactUrl || product.sourceUrl),
    [booth.contactUrl, product.contactUrl, product.sourceUrl]
  );

  const productShareUrl = useMemo(
    () =>
      getSafeV28HttpUrl(product.sourceUrl || product.contactUrl || booth.contactUrl) ||
      (typeof window !== 'undefined'
        ? buildBoothShareUrl(booth, { productId: product.id, absolute: true })
        : ''),
    [booth.boothId, booth.contactUrl, product.contactUrl, product.id, product.sourceUrl]
  );

  const handleShareProduct = async () => {
    const urlToShare = productShareUrl || window.location.href;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: product.name, url: urlToShare });
        setShareFeedback('copied');
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(urlToShare);
        setShareFeedback('copied');
      } else {
        setShareFeedback('error');
      }
    } catch {
      // User cancelled share sheet or clipboard blocked
      try {
        await navigator.clipboard.writeText(urlToShare);
        setShareFeedback('copied');
      } catch {
        setShareFeedback('error');
      }
    }
    window.setTimeout(() => setShareFeedback('idle'), 2000);
  };

  const zaloChatUrl = useMemo(
    () => buildZaloChatUrl(booth.contactPhone),
    [booth.contactPhone]
  );

  return (
    <>
      {!orderModalOpen && (
        <div
          aria-hidden="true"
          onPointerDown={(e) => {
            e.stopPropagation();
            onClose();
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: Z_INDEX.PRODUCT_CARD_BACKDROP,
            pointerEvents: 'auto',
            background: 'transparent',
          }}
        />
      )}
    <aside
      data-testid="v28-desktop-product-card"
      role="dialog"
      aria-label={`Chi tiết sản phẩm: ${product.name}`}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: 76,
        right: 16,
        zIndex: Z_INDEX.PRODUCT_CARD,
        pointerEvents: 'auto',
        width: 'clamp(330px, 27vw, 396px)',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: 'calc(100vh - 92px)',
        display: 'flex',
        flexDirection: 'column',
        background: 'rgba(255, 255, 255, 0.98)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderRadius: 20,
        boxShadow: '0 22px 54px rgba(15, 23, 42, 0.22), 0 4px 14px rgba(15, 23, 42, 0.08)',
        border: '1px solid rgba(226, 232, 240, 0.95)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12,
          padding: '16px 18px 12px',
          borderBottom: '1px solid #f1f5f9',
          flexShrink: 0,
          background: 'linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)',
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: '#0369a1',
                background: '#e0f2fe',
                padding: '2px 9px',
                borderRadius: 999,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {translatedCompanyName}
            </span>
          </div>
          <h4
            style={{
              margin: '7px 0 0',
              fontSize: 16.5,
              fontWeight: 800,
              color: '#0f172a',
              lineHeight: 1.32,
              letterSpacing: '-0.01em',
            }}
          >
            {translatedProductName}
          </h4>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {onToggleAutoSpeakProduct && (
            <button
              type="button"
              data-testid="v28-product-auto-speak-toggle"
              aria-pressed={autoSpeakProduct}
              onClick={onToggleAutoSpeakProduct}
              title={
                uiLocale === 'en'
                  ? autoSpeakProduct
                    ? 'AI voice on (click to read silently)'
                    : 'Silent read mode (click to hear AI)'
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
                minWidth: 36,
                minHeight: 36,
                borderRadius: 10,
                border: autoSpeakProduct ? '1px solid #7dd3fc' : '1px solid #cbd5e1',
                background: autoSpeakProduct ? '#e0f2fe' : '#f1f5f9',
                color: autoSpeakProduct ? '#0369a1' : '#64748b',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <V28SvgIcon name={autoSpeakProduct ? 'audio-on' : 'audio-off'} size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết sản phẩm"
            style={{
              minWidth: 36,
              minHeight: 36,
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#0f172a',
              cursor: 'pointer',
              flexShrink: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <V28SvgIcon name="close" size={16} />
          </button>
        </div>
      </div>

      {/* Scrollable Body: Image + Price + Description */}
      <div
        style={{
          padding: 14,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* Product Image */}
        <div
          data-testid="v28-desktop-product-image-wrap"
          style={{
            width: '100%',
            height: 218,
            borderRadius: 14,
            overflow: 'hidden',
            padding: 12,
            boxSizing: 'border-box',
            background: 'radial-gradient(circle at 50% 42%, #ffffff 0%, #f1f5f9 100%)',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {activeImageUrl ? (
            <img
              key={activeImageUrl}
              src={activeImageUrl}
              alt={product.name}
              crossOrigin="anonymous"
              onError={() => handleImageError(activeImageUrl)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
                filter: 'drop-shadow(0 10px 16px rgba(15, 23, 42, 0.14))',
              }}
            />
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                color: '#94a3b8',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <V28SvgIcon name="box" size={24} />
              <span>Chưa có hình ảnh sản phẩm</span>
            </div>
          )}
        </div>

        {/* Optional Thumbnail Strip when product has multiple valid images */}
        {validImages.length > 1 && (
          <div
            style={{
              display: 'flex',
              gap: 6,
              overflowX: 'auto',
              paddingBottom: 2,
              flexShrink: 0,
            }}
          >
            {validImages.slice(0, 6).map((imgUrl, idx) => {
              const isSelected = imgUrl === activeImageUrl;
              return (
                <button
                  key={imgUrl}
                  type="button"
                  onClick={() => setSelectedUrl(imgUrl)}
                  aria-label={`Xem hình ${idx + 1} của ${product.name}`}
                  style={{
                    width: 48,
                    height: 48,
                    padding: 0,
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: isSelected ? '2px solid #0284c7' : '1px solid #cbd5e1',
                    background: '#f8fafc',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={imgUrl}
                    alt={`${product.name} - ${idx + 1}`}
                    crossOrigin="anonymous"
                    onError={() => handleImageError(imgUrl)}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                </button>
              );
            })}
          </div>
        )}

        {/* Price & SKU */}
        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 17, fontWeight: 800, color: '#047857' }}>{formattedPrice}</span>
          {product.sku && (
            <span
              style={{
                fontSize: 11.5,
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

        {/* Description */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#64748b',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            {uiLocale === 'en' ? 'Product description' : uiLocale === 'zh' ? '产品描述' : 'Mô tả sản phẩm'}
          </div>
          <p
            data-testid="v28-desktop-product-description"
            style={{
              margin: 0,
              fontSize: 13.5,
              color: '#334155',
              lineHeight: 1.55,
              whiteSpace: 'pre-line',
            }}
          >
            {descriptionText}
          </p>
        </div>

        {/* Admin Sales Website Access Bar */}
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
                minHeight: 30,
                padding: '4px 10px',
                borderRadius: 8,
                border: '1px solid #7dd3fc',
                background: '#ffffff',
                color: '#0369a1',
                fontSize: 11.5,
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
            <span style={{ fontSize: 11, color: '#64748b', flexShrink: 0 }}>
              {t.noWebsite}
            </span>
          )}
        </div>
      </div>

      {/* Action Footer: Balanced 2-row layout (zero wrapped labels) */}
      <div
        style={{
          padding: '12px 16px 14px',
          borderTop: '1px solid #f1f5f9',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          flexShrink: 0,
          background: '#ffffff',
        }}
      >
        <button
          type="button"
          data-testid="v28-product-buy-now"
          onClick={() => setOrderModalOpen(true)}
          style={{
            width: '100%',
            minHeight: 44,
            borderRadius: 12,
            border: 'none',
            background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: 14.5,
            letterSpacing: '0.01em',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            boxShadow: '0 6px 16px rgba(234, 88, 12, 0.30)',
          }}
        >
          🛒 {t.buyNow}
        </button>

        <div style={{ display: 'flex', gap: 7 }}>
          {onOpenChat && (
            <button
              type="button"
              data-testid="v28-product-open-chat"
              onClick={onOpenChat}
              style={{
                flex: 1,
                minHeight: 38,
                padding: '0 10px',
                borderRadius: 10,
                border: '1px solid #0284c7',
                background: '#f0f9ff',
                color: '#0369a1',
                fontWeight: 700,
                fontSize: 12.5,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              💬 {t.chatAi}
            </button>
          )}
          {zaloChatUrl ? (
            <a
              href={zaloChatUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="v28-product-zalo-chat"
              aria-label={`Chat Zalo với ${booth.companyName} (${booth.contactPhone})`}
              style={{
                flex: 1,
                minHeight: 38,
                padding: '0 10px',
                borderRadius: 10,
                border: '1px solid #0068ff',
                background: '#0068ff',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 12.5,
                whiteSpace: 'nowrap',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              💬 {t.chatZalo}
            </a>
          ) : (
            <button
              type="button"
              data-testid="v28-product-zalo-chat"
              aria-disabled="true"
              onClick={(e) => e.preventDefault()}
              title="Doanh nghiệp chưa cập nhật số điện thoại Zalo"
              style={{
                flex: 1,
                minHeight: 38,
                padding: '0 10px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                background: '#f1f5f9',
                color: '#64748b',
                fontWeight: 700,
                fontSize: 12,
                whiteSpace: 'nowrap',
                cursor: 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              💬 {t.chatZalo}
            </button>
          )}
          <button
            type="button"
            data-testid="v28-product-share"
            onClick={() => void handleShareProduct()}
            title={productShareUrl || window.location.href}
            style={{
              minHeight: 38,
              minWidth: 90,
              padding: '0 12px',
              borderRadius: 10,
              border: shareFeedback === 'copied' ? '1px solid #16a34a' : '1px solid #cbd5e1',
              background: shareFeedback === 'copied' ? '#dcfce7' : '#f8fafc',
              color: shareFeedback === 'copied' ? '#166534' : '#334155',
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {shareFeedback === 'copied' ? `✓ ${t.shared}` : shareFeedback === 'error' ? t.shareFailed : `🔗 ${t.share}`}
          </button>
        </div>
      </div>
      {orderModalOpen && (
        <QuickOrderModal booth={booth} product={product} onClose={() => setOrderModalOpen(false)} />
      )}
    </aside>
    </>
  );
};
