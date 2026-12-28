import React, { useState } from 'react';
import { useUiLocale } from '../../services/uiLocaleManager';

export interface CotabImmersiveReelsHudProps {
  isCotabMobileFocus: boolean;
  immersiveMode: boolean;
  isFavorite: boolean;
  onToggleImmersive: () => void;
  onToggleFavorite: () => void;
  onOpenAiChat: () => void;
  onClickMc: () => void;
}

export const CotabImmersiveReelsHud: React.FC<CotabImmersiveReelsHudProps> = ({
  isCotabMobileFocus,
  immersiveMode,
  isFavorite,
  onToggleImmersive,
  onToggleFavorite,
  onOpenAiChat,
  onClickMc,
}) => {
  const [uiLocale] = useUiLocale();
  const [sharedOk, setSharedOk] = useState(false);

  const tr = (vi: string, en: string, zh: string) =>
    uiLocale === 'en' ? en : uiLocale === 'zh' ? zh : vi;

  if (!isCotabMobileFocus) return null;

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?booth=v28-46a2b5-b022`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: 'COTAB · Triển Lãm 3D', url: shareUrl });
        setSharedOk(true);
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setSharedOk(true);
      }
    } catch {
      // user cancelled share
    }
    window.setTimeout(() => setSharedOk(false), 1800);
  };

  // Standard (Overview) mode: "👁️ Xem thực tế" is rendered on top of the right-side vertical dock in CotabAiChatWidget
  if (!immersiveMode) {
    return null;
  }

  // Full-Screen Portrait Reels Mode on Mobile COTAB:
  // Sleek translucent right icon rail + bottom-left Reels caption + 1-tap switch back to "Toàn cảnh"
  const railBtnStyle: React.CSSProperties = {
    width: 44,
    height: 44,
    borderRadius: '50%',
    border: '1px solid rgba(255, 255, 255, 0.28)',
    background: 'rgba(10, 18, 34, 0.56)',
    color: '#ffffff',
    fontSize: 19,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    backdropFilter: 'blur(10px)',
    boxShadow: '0 6px 18px rgba(0, 0, 0, 0.32)',
    textDecoration: 'none',
  };

  const railLabelStyle: React.CSSProperties = {
    fontSize: 10,
    fontWeight: 700,
    color: '#ffffff',
    textShadow: '0 1px 4px rgba(0, 0, 0, 0.85)',
    lineHeight: 1.1,
    textAlign: 'center',
  };

  return (
    <>
      {/* Right-Edge Reels / TikTok Style Vertical Icon Rail */}
      <div
        role="toolbar"
        aria-label="COTAB Reels Actions"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          right: 10,
          bottom: 'max(22px, env(safe-area-inset-bottom, 22px))',
          zIndex: 10020,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 11,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <button
            type="button"
            onClick={onToggleImmersive}
            style={{
              ...railBtnStyle,
              border: '1px solid rgba(56, 189, 248, 0.75)',
              background: 'rgba(14, 116, 144, 0.78)',
            }}
            aria-label={tr('Toàn cảnh', 'Overview', '全景')}
          >
            🧍
          </button>
          <span style={railLabelStyle}>{tr('Toàn cảnh', 'Overview', '全景')}</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <button
            type="button"
            onClick={onClickMc}
            style={railBtnStyle}
            aria-label={tr('Nghe MC', 'MC Voice', '听讲解')}
          >
            🎙️
          </button>
          <span style={railLabelStyle}>{tr('MC nói', 'Voice', '讲解')}</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent('cotab-panel-open', {
                  detail: { panelId: 'brand_leadership_panel' },
                })
              );
            }}
            style={railBtnStyle}
            aria-label={tr('Bảng tin', 'Info', '信息')}
          >
            📋
          </button>
          <span style={railLabelStyle}>{tr('Bảng tin', 'Info', '信息')}</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <button
            type="button"
            onClick={onToggleFavorite}
            style={{
              ...railBtnStyle,
              color: isFavorite ? '#fb7185' : '#ffffff',
            }}
            aria-label={tr('Yêu thích', 'Like', '收藏')}
          >
            {isFavorite ? '♥' : '♡'}
          </button>
          <span style={railLabelStyle}>{tr('Thích', 'Like', '收藏')}</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <button
            type="button"
            onClick={onOpenAiChat}
            style={{
              ...railBtnStyle,
              border: '1px solid rgba(52, 211, 153, 0.8)',
              background: 'rgba(6, 95, 70, 0.82)',
            }}
            aria-label="AI Chat 24/7"
          >
            💬
          </button>
          <span style={railLabelStyle}>AI Chat</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <a
            href="https://zalo.me/0917879944"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              ...railBtnStyle,
              background: 'rgba(0, 104, 255, 0.82)',
              border: '1px solid rgba(96, 165, 250, 0.75)',
            }}
            aria-label="Zalo"
          >
            📞
          </a>
          <span style={railLabelStyle}>Zalo</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <a
            href="https://cotabvn.com/"
            target="_blank"
            rel="noopener noreferrer"
            style={railBtnStyle}
            aria-label="Website"
          >
            🌐
          </a>
          <span style={railLabelStyle}>Web</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <button
            type="button"
            onClick={handleShare}
            style={railBtnStyle}
            aria-label={tr('Chia sẻ', 'Share', '分享')}
          >
            {sharedOk ? '✓' : '🔗'}
          </button>
          <span style={railLabelStyle}>{sharedOk ? tr('Đã copy', 'Copied', '已复制') : tr('Chia sẻ', 'Share', '分享')}</span>
        </div>
      </div>

      {/* Bottom-Left Reels Caption Overlay (like TikTok / Facebook Reels) */}
      <div
        style={{
          position: 'fixed',
          left: 12,
          right: 74,
          bottom: 'max(18px, env(safe-area-inset-bottom, 18px))',
          zIndex: 10018,
          pointerEvents: 'none',
          color: '#ffffff',
          textShadow: '0 2px 8px rgba(0, 0, 0, 0.85)',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span
            style={{
              padding: '2px 8px',
              borderRadius: 999,
              background: '#fbbf24',
              color: '#0f172a',
              fontSize: 11,
              fontWeight: 900,
              textShadow: 'none',
            }}
          >
            D-22
          </span>
          <span style={{ fontSize: 15, fontWeight: 900, letterSpacing: 0.2 }}>
            COTAB · {tr('Xem thực tế 3D', 'Real 3D View', '3D 实景视角')}
          </span>
        </div>
        <div style={{ fontSize: 12.5, fontWeight: 600, opacity: 0.95 }}>
          {tr(
            'CLB Doanh nghiệp Nông nghiệp Nhiệt đới (cotabvn.com)',
            'Tropical Agriculture Business Club (cotabvn.com)',
            '越南热带农业企业俱乐部 (cotabvn.com)'
          )}
        </div>
        <div style={{ fontSize: 11, color: '#a7f3d0', fontWeight: 700 }}>
          {tr(
            '↔ Kéo ngang để nhìn quanh gian hàng · ↕ Vuốt đổi gian',
            '↔ Drag left/right to look around · ↕ Swipe for booths',
            '↔ 左右拖动环顾展位 · ↕ 上下滑动切换展位'
          )}
        </div>
      </div>
    </>
  );
};
