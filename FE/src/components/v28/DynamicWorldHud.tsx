import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  type V28BoothPlacementView,
  type V28ExhibitionVersionDetail,
  type V28Product,
  type V28VisitorRewardStatusResponse,
} from '../../services/v28Api';
import { Z_INDEX } from '../../styles/zIndex';
import type { V28CameraMode, V28PlayerState } from '../../scene/v28/DynamicExhibitionScene';
import type { V28NpcAnimState } from '../../scene/v28/DynamicBoothNpc3D';
import type { V28GraphicsQualityMode } from '../../scene/v28/v28MobileControls';
import { SimilarBoothsCard } from './SimilarBoothsCard';
import { buildBoothShareUrl } from '../../utils/boothSlug';
import { NavigationGuidanceHud } from './NavigationGuidanceHud';
import type { SimilarBoothSuggestion } from '../../services/similarBooths';
import {
  computeDirectionIndicators,
  computeZoneGuidance,
  formatZoneNavigationSubtitle,
  shouldEmitZoneTransition,
  type GuidedRouteResult,
  type RoutePoint,
} from '../../services/v28NavigationEngine';
import { MobileProductBottomSheet } from './MobileProductBottomSheet';
import { DesktopProductDetailCard } from './DesktopProductDetailCard';
import { WorldMinimapTopRight } from './WorldMinimapTopRight';
import { NearbyDiscoveryWidget } from './NearbyDiscoveryWidget';
import { ZaloCallModal } from '../ZaloCallModal';
import { V28SvgIcon, type V28IconName } from './V28SvgIcon';
import { GlobalVoiceSelector } from './GlobalVoiceSelector';
import { UiLocaleSelector } from './UiLocaleSelector';
import { OrderLookupModal } from './OrderLookupModal';
import { useUiLocale } from '../../services/uiLocaleManager';
import { resolveFavoriteBoothEntries } from '../../services/v28FavoriteBooths';

const V28NpcChatModal = lazy(() =>
  import('./V28NpcChatModal').then((m) => ({ default: m.V28NpcChatModal }))
);
const InteractiveMap2D = lazy(() =>
  import('./InteractiveMap2D').then((m) => ({ default: m.InteractiveMap2D }))
);
const RewardRedemptionModal = lazy(() =>
  import('./RewardRedemptionModal').then((m) => ({ default: m.RewardRedemptionModal }))
);
import {
  resolveControlGuideMode,
  VisualControlGuideContent,
  VisualControlGuideModal,
} from './VisualControlGuide';
import type { V28OnboardingGuideSignal } from '../../services/v28OnboardingStateMachine';

export interface DynamicWorldHudProps {
  world: V28ExhibitionVersionDetail;
  isPreviewMode: boolean;
  cameraMode: V28CameraMode;
  isMobilePortrait: boolean;
  isMobileViewport?: boolean;
  isMobileLandscape?: boolean;
  graphicsQuality?: V28GraphicsQualityMode;
  onChangeGraphicsQuality?: (mode: V28GraphicsQualityMode) => void;
  onReturnToMainAvenue?: () => void;
  onReturnToCenter?: () => void;
  playerPos: V28PlayerState;
  visitedBoothIds?: ReadonlySet<string>;
  favoriteBoothIds?: ReadonlySet<string>;
  onToggleFavoriteBooth?: (booth: V28BoothPlacementView) => void;
  journeyStatus?: 'loading' | 'ready' | 'error';
  rewardStatus?: V28VisitorRewardStatusResponse | null;
  onRewardStatusUpdated?: (next: V28VisitorRewardStatusResponse) => void;
  focusedBooth: V28BoothPlacementView | null;
  boothPagination?: {
    currentPage: number;
    totalPages: number;
    totalProducts: number;
    onChangePage: (nextPageZeroBased: number) => void;
  } | null;
  selectedProduct: { booth: V28BoothPlacementView; product: V28Product; slotId: string } | null;
  npcPanelOpen: boolean;
  npcChatOpen?: boolean;
  npcIsMuted?: boolean;
  npcSessionState?: 'IDLE' | 'LOADING' | 'SPEAKING' | 'PAUSED' | 'COMPLETED' | 'ERROR';
  npcSubtitle?: string | null;
  similarBooths?: SimilarBoothSuggestion[];
  showSimilarBooths?: boolean;
  guidedRoute?: GuidedRouteResult | null;
  activeNavWaypoints?: RoutePoint[] | null;
  navNoticeToast?: string | null;
  cameraYaw?: number;
  onStartGuideToBooth?: (booth: V28BoothPlacementView) => void;
  onCancelGuide?: () => void;
  directoryOpenNonce?: number;
  replayOnboardingNonce?: number;
  isNpcConsultActive?: boolean;
  onOnboardingSignalChange?: (signal: V28OnboardingGuideSignal) => void;
  playerName?: string;
  playerColor?: string;
  onUpdateVisitorProfile?: (name: string, color: string) => void;
  onlineCount?: number;
  overflowVisitorCount?: number;
  onChangeCameraMode: (mode: V28CameraMode) => void;
  firstPersonMode?: boolean;
  onToggleFirstPerson?: () => void;
  onTeleportToBooth: (booth: V28BoothPlacementView) => void;
  onSelectProduct: (booth: V28BoothPlacementView, product: V28Product, slotId: string) => void;
  onCloseProduct: () => void;
  onCloseFocus: () => void;
  onOpenNpcPanel: () => void;
  onCloseNpcPanel: () => void;
  onOpenNpcChat?: () => void;
  onCloseNpcChat?: () => void;
  onToggleNpcMute?: () => void;
  autoSpeakProduct?: boolean;
  onToggleAutoSpeakProduct?: () => void;
  onReplayProductConsultation?: () => void;
  onDismissSimilarBooths?: () => void;
  onNpcAnimStateChange: (state: V28NpcAnimState) => void;
  onJoystickChange: (vec: { x: number; y: number }) => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onOpenAdmin?: () => void;
}

function getSafeWebsiteUrl(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const DynamicWorldHud: React.FC<DynamicWorldHudProps> = ({
  world,
  isPreviewMode,
  cameraMode,
  isMobilePortrait,
  isMobileViewport = false,
  isMobileLandscape = false,
  graphicsQuality = 'auto',
  onChangeGraphicsQuality,
  onReturnToMainAvenue,
  onReturnToCenter,
  playerPos,
  visitedBoothIds,
  favoriteBoothIds,
  onToggleFavoriteBooth,
  journeyStatus = 'ready',
  rewardStatus = null,
  onRewardStatusUpdated,
  focusedBooth,
  boothPagination = null,
  selectedProduct,
  npcPanelOpen: _npcPanelOpen,
  npcChatOpen = false,
  npcIsMuted = false,
  npcSessionState = 'IDLE',
  npcSubtitle = null,
  similarBooths = [],
  showSimilarBooths = false,
  guidedRoute = null,
  activeNavWaypoints = null,
  navNoticeToast = null,
  cameraYaw = Math.PI,
  onStartGuideToBooth,
  onCancelGuide,
  directoryOpenNonce = 0,
  replayOnboardingNonce = 0,
  isNpcConsultActive = false,
  onOnboardingSignalChange,
  playerName = 'Khách V28',
  playerColor = '#0ea5e9',
  onUpdateVisitorProfile,
  onlineCount = 1,
  overflowVisitorCount = 0,
  onChangeCameraMode,
  firstPersonMode = false,
  onToggleFirstPerson,
  onTeleportToBooth,
  onSelectProduct,
  onCloseProduct,
  onCloseFocus,
  onOpenNpcPanel,
  onCloseNpcPanel: _onCloseNpcPanel,
  onOpenNpcChat,
  onCloseNpcChat,
  onToggleNpcMute,
  autoSpeakProduct = true,
  onToggleAutoSpeakProduct,
  onReplayProductConsultation,
  onDismissSimilarBooths,
  onNpcAnimStateChange,
  onZoomIn,
  onZoomOut,
}) => {
  const isMobileUi = isMobileViewport || isMobilePortrait || isMobileLandscape;
  const [uiLocale, t] = useUiLocale();
  const [directoryOpen, setDirectoryOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState<boolean>(false);
  const [favoritesListOpen, setFavoritesListOpen] = useState<boolean>(false);
  const [rewardModalOpen, setRewardModalOpen] = useState<boolean>(false);
  const [controlsGuideOpen, setControlsGuideOpen] = useState<boolean>(false);
  const [desktopGuideModalOpen, setDesktopGuideModalOpen] = useState<boolean>(false);
  const [orderLookupOpen, setOrderLookupOpen] = useState<boolean>(false);
  const [boothShareFeedback, setBoothShareFeedback] = useState<'idle' | 'copied' | 'error'>('idle');
  const orderLookupLabel =
    uiLocale === 'en' ? 'Track Orders' : uiLocale === 'zh' ? '查询订单' : 'Tra cứu đơn hàng';
  const boothShareLabel =
    boothShareFeedback === 'copied'
      ? uiLocale === 'en'
        ? 'Copied'
        : uiLocale === 'zh'
          ? '已复制'
          : 'Đã chép'
      : boothShareFeedback === 'error'
        ? uiLocale === 'en'
          ? 'Failed'
          : uiLocale === 'zh'
            ? '失败'
            : 'Lỗi'
        : uiLocale === 'en'
          ? 'Share'
          : uiLocale === 'zh'
            ? '分享'
            : 'Chia sẻ';

  const handleShareFocusedBooth = async () => {
    if (!focusedBooth) return;
    const shareUrl = buildBoothShareUrl(focusedBooth, { absolute: true });
    const shareTitle = focusedBooth.companyName || focusedBooth.boothName || 'Triển Lãm 3D';
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: shareTitle, url: shareUrl });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setBoothShareFeedback('copied');
        window.setTimeout(() => setBoothShareFeedback('idle'), 2000);
        return;
      }
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setBoothShareFeedback('copied');
      window.setTimeout(() => setBoothShareFeedback('idle'), 2000);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setBoothShareFeedback('error');
      window.setTimeout(() => setBoothShareFeedback('idle'), 2000);
    }
  };
  const defaultControlGuideMode = resolveControlGuideMode({ isMobileUi, isMobileLandscape });
  const isBoothFocusActive = cameraMode === 'focus' && Boolean(focusedBooth);
  const isFocusedVisited = Boolean(focusedBooth && visitedBoothIds?.has(focusedBooth.boothId));
  const isFocusedFavorite = Boolean(focusedBooth && favoriteBoothIds?.has(focusedBooth.boothId));
  const favoriteEntries = useMemo(
    () => resolveFavoriteBoothEntries(world.booths, favoriteBoothIds ?? new Set<string>()),
    [world.booths, favoriteBoothIds]
  );

  useEffect(() => {
    if (!isBoothFocusActive) {
      setFavoritesListOpen(false);
    }
  }, [isBoothFocusActive]);
  const [showFirstVisitHint, setShowFirstVisitHint] = useState<boolean>(() => {
    try {
      return !localStorage.getItem('v28_mobile_touch_hint_seen');
    } catch {
      return false;
    }
  });

  // Phase 2.3 & 2.4: Live camera-relative directional arrows & real-data zone guidance
  const activeRouteIndicator = useMemo(() => {
    if (!guidedRoute) return null;
    return computeDirectionIndicators(playerPos, cameraYaw, [guidedRoute.targetBooth], 1)[0] || null;
  }, [guidedRoute, playerPos, cameraYaw]);

  const suggestedNavIndicators = useMemo(() => {
    if (guidedRoute) return [];
    // Prioritize populated booths closest to visitor (up to 3)
    const populated = world.booths.filter((b) => b.assignedSlotCount > 0);
    const pool = populated.length > 0 ? populated : world.booths.slice(0, 6);
    const sorted = [...pool].sort((a, b) => {
      const da = Math.hypot((a.approachPoint?.x ?? a.positionX) - playerPos.x, (a.approachPoint?.z ?? a.positionZ) - playerPos.z);
      const db = Math.hypot((b.approachPoint?.x ?? b.positionX) - playerPos.x, (b.approachPoint?.z ?? b.positionZ) - playerPos.z);
      return da - db;
    });
    return computeDirectionIndicators(playerPos, cameraYaw, sorted, 3);
  }, [guidedRoute, world.booths, playerPos, cameraYaw]);

  const zoneGuidance = useMemo(
    () => computeZoneGuidance(world.zones, playerPos, cameraYaw),
    [world.zones, playerPos, cameraYaw]
  );

  const [zoneToastText, setZoneToastText] = useState<string | null>(null);
  const prevZoneIdRef = useRef<string | null>(null);
  const zoneCooldownMapRef = useRef<Map<string, number>>(new Map());

  const [envWelcomeVisible, setEnvWelcomeVisible] = useState<boolean>(false);
  const [envWelcomeFading, setEnvWelcomeFading] = useState<boolean>(false);
  const activeEnvTheme = world.environmentTheme || 'indoor_hall';
  const envWelcomeMeta = useMemo(() => {
    const map: Record<
      string,
      { icon: V28IconName; vi: string; en: string; zh: string; subVi: string; subEn: string; subZh: string }
    > = {
      indoor_hall: {
        icon: 'env-indoor',
        vi: 'Không gian Triển lãm Trong nhà',
        en: 'Indoor Exhibition Hall',
        zh: '室内数字展览馆',
        subVi: 'Chào mừng bạn khám phá các gian hàng 3D',
        subEn: 'Welcome to explore our 3D booths',
        subZh: '欢迎探索 3D 数字展位',
      },
      nguyen_hue_street: {
        icon: 'env-street',
        vi: 'Phố đi bộ Nguyễn Huệ',
        en: 'Nguyen Hue Walking Street',
        zh: '阮惠步行街',
        subVi: 'Không gian đô thị buổi sáng đầy năng động',
        subEn: 'Vibrant morning urban exhibition space',
        subZh: '充满活力的都市晨间展区',
      },
      nha_trang_beach: {
        icon: 'env-beach',
        vi: 'Quảng trường Biển Nha Trang',
        en: 'Nha Trang Beach Square',
        zh: '芽庄海滨广场',
        subVi: 'Nắng sáng, biển xanh & hàng dừa nhiệt đới',
        subEn: 'Sunny beach promenade & tropical palms',
        subZh: '阳光海滩与热带椰林展区',
      },
      countryside_village: {
        icon: 'env-village',
        vi: 'Khuôn viên Làng quê Việt Nam',
        en: 'Vietnamese Countryside Village',
        zh: '越南乡村文化展区',
        subVi: 'Sân gạch đỏ, cổng làng & nông sản truyền thống',
        subEn: 'Traditional village yard & local specialties',
        subZh: '红砖庭院与传统特色农产品',
      },
      hoi_an_old_town: {
        icon: 'env-hoian',
        vi: 'Phố cổ Hội An',
        en: 'Hoi An Ancient Town',
        zh: '会安古镇',
        subVi: 'Nhà tường vàng, đèn lồng & không gian di sản',
        subEn: 'Heritage lanterns & yellow-wall architecture',
        subZh: '灯笼古街与文化遗产氛围',
      },
      da_lat_highland: {
        icon: 'env-dalat',
        vi: 'Đồi thông Đà Lạt',
        en: 'Da Lat Pine Highlands',
        zh: '大叻松林高地',
        subVi: 'Cao nguyên trong lành giữa rừng thông & hoa',
        subEn: 'Fresh highland breeze, pines & blossoms',
        subZh: '清新高原松林与花海展区',
      },
      mekong_floating_market: {
        icon: 'env-mekong',
        vi: 'Miền Tây Sông Nước',
        en: 'Mekong Delta Floating Market',
        zh: '湄公河水上市场',
        subVi: 'Bến sông miền Tây & đặc sản nông sản vùng miền',
        subEn: 'Riverside market & regional specialties',
        subZh: '水乡码头与特色农产好物',
      },
    };
    const item = map[activeEnvTheme] || map.indoor_hall;
    return {
      icon: item.icon,
      title: uiLocale === 'en' ? item.en : uiLocale === 'zh' ? item.zh : item.vi,
      subtitle: uiLocale === 'en' ? item.subEn : uiLocale === 'zh' ? item.subZh : item.subVi,
    };
  }, [activeEnvTheme, uiLocale]);

  useEffect(() => {
    setEnvWelcomeVisible(true);
    setEnvWelcomeFading(false);
    const fadeTimer = window.setTimeout(() => setEnvWelcomeFading(true), 2900);
    const hideTimer = window.setTimeout(() => setEnvWelcomeVisible(false), 3550);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [activeEnvTheme]);

  useEffect(() => {
    const nextZone = zoneGuidance.currentZone;
    const nextId = nextZone?.id ?? null;
    if (shouldEmitZoneTransition(prevZoneIdRef.current, nextId, zoneCooldownMapRef.current, Date.now(), 8000) && nextZone) {
      const sub = formatZoneNavigationSubtitle(nextZone);
      setZoneToastText(
        uiLocale === 'en'
          ? `Zone ${nextZone.code} — ${sub}`
          : uiLocale === 'zh'
            ? `展区 ${nextZone.code} — ${sub}`
            : `Khu ${nextZone.code} — ${sub}`
      );
      const t = window.setTimeout(() => setZoneToastText(null), 3200);
      prevZoneIdRef.current = nextId;
      return () => window.clearTimeout(t);
    }
    prevZoneIdRef.current = nextId;
  }, [zoneGuidance.currentZone]);

  useEffect(() => {
    if (!isMobileUi || !showFirstVisitHint) return;
    const dismiss = () => {
      setShowFirstVisitHint(false);
      try {
        localStorage.setItem('v28_mobile_touch_hint_seen', '1');
      } catch {
        // ignore storage error
      }
    };
    const timer = window.setTimeout(dismiss, 5500);
    window.addEventListener('pointerdown', dismiss, { once: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', dismiss);
    };
  }, [isMobileUi, showFirstVisitHint]);

  useEffect(() => {
    if (directoryOpenNonce > 0) {
      setDirectoryOpen(true);
      setMobileMenuOpen(false);
    }
  }, [directoryOpenNonce]);
  const [editingProfile, setEditingProfile] = useState<boolean>(false);
  const [draftName, setDraftName] = useState<string>(playerName);
  const [draftColor, setDraftColor] = useState<string>(playerColor);

  const focusedWebsiteUrl = getSafeWebsiteUrl(focusedBooth?.contactUrl);
  const focusedZaloPhone =
    focusedBooth?.liveConfig?.zaloPhone || focusedBooth?.contactPhone || '';
  const [zaloModalOpen, setZaloModalOpen] = useState(false);

  useEffect(() => {
    setZaloModalOpen(false);
  }, [focusedBooth?.boothId, cameraMode]);
  const focusedTotalSlots = Math.max(1, focusedBooth?.slots?.length || 6);
  const rawFocusedCategory =
    (focusedBooth?.zoneCategoryTag && focusedBooth.zoneCategoryTag !== 'Chưa phân bổ'
      ? focusedBooth.zoneCategoryTag
      : focusedBooth?.category) || 'Triển lãm V28';
  const hudZonePrefix = uiLocale === 'en' ? 'Zone' : uiLocale === 'zh' ? '展区' : 'Khu';
  const hudProductUnit = uiLocale === 'en' ? 'items' : uiLocale === 'zh' ? '件商品' : 'SP';
  const hudVisitedLabel = uiLocale === 'en' ? 'Visited' : uiLocale === 'zh' ? '已访问' : 'Đã xem';
  const hudQualityLabels =
    uiLocale === 'en'
      ? { title: '3D Graphics Quality', auto: 'Auto', performance: 'Smooth', quality: 'High' }
      : uiLocale === 'zh'
        ? { title: '3D画质设置', auto: '自动', performance: '流畅', quality: '高清' }
        : { title: 'Chất lượng đồ họa 3D', auto: 'Tự động', performance: 'Mượt', quality: 'Đẹp' };
  const CATEGORY_I18N: Record<string, { en: string; zh: string }> = {
    'Sản phẩm xanh': { en: 'Green Products', zh: '绿色产品' },
    'Công nghệ & Điện tử': { en: 'Tech & Electronics', zh: '科技与电子' },
    'Nông nghiệp': { en: 'Agriculture', zh: '农业' },
    'Thực phẩm & Đồ uống': { en: 'Food & Beverage', zh: '食品与饮料' },
    'Thủ công mỹ nghệ': { en: 'Handicrafts', zh: '手工艺品' },
    'Du lịch': { en: 'Tourism', zh: '旅游' },
    'Thương mại điện tử': { en: 'E-Commerce', zh: '电子商务' },
    'Khu chung': { en: 'General Zone', zh: '综合区' },
    'Triển lãm V28': { en: '3D Expo', zh: '3D展览' },
  };
  const focusedCategoryLabel =
    uiLocale === 'vi'
      ? rawFocusedCategory
      : CATEGORY_I18N[rawFocusedCategory]?.[uiLocale] ?? rawFocusedCategory;

  // Close collapsible menus when entering booth focus or selecting a product
  useEffect(() => {
    if (isBoothFocusActive || selectedProduct) {
      setMobileMenuOpen(false);
      setDesktopMoreOpen(false);
    }
  }, [isBoothFocusActive, selectedProduct]);

  return (
    <div
      className="v28-world-hud"
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 20,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: isMobileUi
          ? 'max(8px, env(safe-area-inset-top, 8px)) max(10px, env(safe-area-inset-right, 10px)) max(10px, env(safe-area-inset-bottom, 10px)) max(10px, env(safe-area-inset-left, 10px))'
          : '14px 18px',
        boxSizing: 'border-box',
        overflow: 'hidden',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      {/* =====================================================================
       * MODE A: BOOTH FOCUS TOOLBAR (Synchronized with V27.5 Hình 1)
       * [← Quay lại khu triển lãm Esc] [Danh mục] [Doanh nghiệp] [Website ↗] [Nghe tư vấn viên giới thiệu]
       * ===================================================================== */}
      {isBoothFocusActive && focusedBooth && !isMobileUi && focusedBooth.boothId === '__HIDE_DESKTOP_BAR__' ? (
        isMobileUi ? (
          /* Mobile-First Compact Booth Focus Bar — single slim row, never covers booth signage or products! */
          <div
            role="toolbar"
            aria-label="Thanh điều khiển gian hàng đang xem"
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              background: 'rgba(15, 23, 42, 0.88)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              borderRadius: 12,
              padding: '6px',
              border: '1px solid rgba(148, 163, 184, 0.28)',
              boxShadow: '0 6px 20px rgba(15, 23, 42, 0.28)',
            }}
          >
            {/* Row 1: Back + Full Booth Meta + Favorite */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', minWidth: 0 }}>
              <button
                type="button"
                onClick={onCloseFocus}
                aria-label="Quay lại khu triển lãm"
                style={{
                  minWidth: 44,
                  minHeight: 36,
                  padding: '0 10px',
                  borderRadius: 9,
                  border: 'none',
                  background: '#f59e0b',
                  color: '#0f172a',
                  fontWeight: 800,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                }}
              >
                ← {t.backToExpo}
              </button>

              {/* Phase 6.2: Compact non-duplicate context pill (full business name is prominently shown on 3D booth signage) */}
              <div style={{ minWidth: 0, flex: 1, overflow: 'hidden', padding: '0 4px', display: 'flex', alignItems: 'center', gap: 6 }}>
                <div
                  data-testid="v28-focus-compact-meta-mobile"
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#e2e8f0',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    minWidth: 0,
                  }}
                >
                  #{Math.max(1, (focusedBooth.slotIndex ?? 0) + 1)} · {hudZonePrefix} {focusedBooth.zoneCode} · {focusedBooth.assignedSlotCount}/{focusedTotalSlots} {hudProductUnit}
                </div>
                {isFocusedVisited && (
                  <span
                    data-testid="v28-focus-visited-badge-mobile"
                    title="Bạn đã xem qua gian hàng này"
                    aria-label="Đã xem qua gian hàng này"
                    style={{
                      flexShrink: 0,
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#10b981',
                      border: '1.5px solid rgba(167, 243, 208, 0.85)',
                      color: '#ffffff',
                      boxShadow: '0 1px 4px rgba(16, 185, 129, 0.45)',
                    }}
                  >
                    <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <path d="M2.5 6.2L5 8.7L9.5 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                )}
              </div>

              {onToggleFavoriteBooth && (
                <button
                  type="button"
                  data-testid="v28-focus-favorite-btn-mobile"
                  aria-expanded={favoritesListOpen}
                  onClick={() => setFavoritesListOpen((prev) => !prev)}
                  aria-label={`Danh sách gian hàng yêu thích (${favoriteEntries.length})`}
                  title={`Xem danh sách gian hàng yêu thích (${favoriteEntries.length})`}
                  style={{
                    minWidth: 38,
                    minHeight: 36,
                    padding: '0 9px',
                    borderRadius: 9,
                    border: favoritesListOpen || favoriteEntries.length > 0
                      ? '1px solid rgba(251, 113, 133, 0.75)'
                      : '1px solid rgba(148, 163, 184, 0.35)',
                    background: favoritesListOpen
                      ? 'rgba(225, 29, 72, 0.92)'
                      : favoriteEntries.length > 0
                        ? 'rgba(225, 29, 72, 0.32)'
                        : 'rgba(255, 255, 255, 0.1)',
                    color: '#fff',
                    cursor: 'pointer',
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  <V28SvgIcon name={favoriteEntries.length > 0 ? 'heart-filled' : 'heart'} size={15} />
                  {favoriteEntries.length > 0 && <span>{favoriteEntries.length}</span>}
                </button>
              )}
            </div>

            {/* Row 2: Evenly Distributed Booth Actions (Mute · Chat · Zalo Call · Web) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%' }}>
              {onToggleNpcMute && (
                <button
                  type="button"
                  data-testid="v28-focus-mute-btn"
                  onClick={onToggleNpcMute}
                  aria-label={npcIsMuted ? 'Bật âm thanh tư vấn' : 'Tắt âm thanh tư vấn'}
                  title={npcIsMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
                  style={{
                    minWidth: 38,
                    minHeight: 36,
                    padding: '0 8px',
                    borderRadius: 9,
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: npcIsMuted ? 'rgba(239, 68, 68, 0.25)' : 'rgba(255, 255, 255, 0.1)',
                    color: '#fff',
                    fontSize: 15,
                    cursor: 'pointer',
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <V28SvgIcon name={npcIsMuted ? 'audio-off' : 'audio-on'} size={16} />
                </button>
              )}

              {onOpenNpcChat && (
                <button
                  type="button"
                  data-testid="v28-focus-chat-btn"
                  onClick={onOpenNpcChat}
                  aria-label="Mở khung chat với nhân viên tư vấn"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 36,
                    padding: '0 8px',
                    borderRadius: 9,
                    border: '1px solid rgba(56, 189, 248, 0.5)',
                    background: 'rgba(14, 165, 233, 0.22)',
                    color: '#e0f2fe',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                >
                  <V28SvgIcon name="chat" size={14} />
                  Chat
                </button>
              )}

              <button
                type="button"
                data-testid="v28-focus-share-btn"
                onClick={() => void handleShareFocusedBooth()}
                aria-label={boothShareLabel}
                title={boothShareLabel}
                style={{
                  minWidth: 38,
                  minHeight: 36,
                  padding: '0 8px',
                  borderRadius: 9,
                  border:
                    boothShareFeedback === 'copied'
                      ? '1px solid #34d399'
                      : '1px solid rgba(148, 163, 184, 0.35)',
                  background:
                    boothShareFeedback === 'copied'
                      ? 'rgba(16, 185, 129, 0.25)'
                      : 'rgba(255, 255, 255, 0.1)',
                  color: boothShareFeedback === 'copied' ? '#6ee7b7' : '#fff',
                  cursor: 'pointer',
                  flexShrink: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {boothShareFeedback === 'copied' ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                data-testid="v28-focus-zalo-btn"
                onClick={() => setZaloModalOpen(true)}
                aria-label="Gọi Zalo cửa hàng"
                style={{
                  flex: 1.25,
                  minWidth: 0,
                  minHeight: 36,
                  padding: '0 8px',
                  borderRadius: 9,
                  border: 'none',
                  background: '#0068ff',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 12,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                }}
              >
                <V28SvgIcon name="phone" size={14} /> Zalo Call
              </button>

              {focusedWebsiteUrl && (
                <a
                  href={focusedWebsiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Mở website doanh nghiệp"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 36,
                    padding: '0 8px',
                    borderRadius: 9,
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: 'rgba(255, 255, 255, 0.1)',
                    color: '#fff',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <V28SvgIcon name="globe" size={13} />
                  {t.web} ↗
                </a>
              )}
            </div>

            {/* Row 3: Web Language Switcher (VI / EN / 中文) */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%' }}>
              <UiLocaleSelector compact darkSurface />
            </div>
          </div>
        ) : (
          /* Desktop Compact Single-Row Booth Focus Bar (duplicate NPC button removed — entry point is on 3D NPC) */
          <div
            className="shop-showcase-corner-hud"
            role="toolbar"
            aria-label="Thanh điều khiển gian hàng đang xem"
            style={{
              position: 'static',
              pointerEvents: 'auto',
              alignSelf: 'flex-start',
              maxWidth: '100%',
              flexWrap: 'nowrap',
              gap: 6,
              padding: '4px 6px',
            }}
          >
            <button
              type="button"
              className="shop-showcase-back-btn"
              onClick={onCloseFocus}
              title="Thoát gian hàng và quay lại khu triển lãm (Phím Esc)"
              aria-label="Quay lại khu triển lãm"
              style={{ padding: '6px 12px', fontSize: 13, minHeight: 34, minWidth: 168, justifyContent: 'center' }}
            >
              ← {t.backToExpo} <kbd>Esc</kbd>
            </button>

            {/* Phase 6.2: Compact non-duplicate badge (business name lives cleanly on the 3D Booth Signage Board) */}
            <div
              className="shop-showcase-booth-banner"
              data-testid="v28-focus-compact-meta"
              title={`${focusedBooth.companyName || focusedBooth.boothName} · ${focusedCategoryLabel} · ${focusedBooth.assignedSlotCount}/${focusedTotalSlots} sản phẩm`}
              style={{ minWidth: 410, maxWidth: 460, padding: '4px 10px', minHeight: 34, flexWrap: 'nowrap' }}
            >
              <span
                className="expo-dialog__badge"
                style={{ backgroundColor: focusedBooth.color || '#0ea5e9', flexShrink: 0, fontSize: 11, padding: '2px 7px' }}
              >
                #{Math.max(1, (focusedBooth.slotIndex ?? 0) + 1)} · {hudZonePrefix} {focusedBooth.zoneCode}
              </span>
              <span
                className="shop-showcase-booth-banner__sub"
                style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}
              >
                {focusedCategoryLabel} · {focusedBooth.assignedSlotCount}/{focusedTotalSlots} {hudProductUnit}
              </span>
              <span
                style={{
                  flexShrink: 0,
                  width: 20,
                  height: 20,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {isFocusedVisited && (
                  <span
                    data-testid="v28-focus-visited-badge"
                    title="Bạn đã xem qua gian hàng này"
                    aria-label="Đã xem qua gian hàng này"
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#10b981',
                      border: '1.5px solid rgba(167, 243, 208, 0.85)',
                      color: '#ffffff',
                      boxShadow: '0 1px 4px rgba(16, 185, 129, 0.45)',
                    }}
                  >
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <path d="M2.5 6.2L5 8.7L9.5 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                )}
              </span>
            </div>

            <div
              data-testid="v28-focus-action-cluster"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 5px',
                borderRadius: 10,
                background: 'rgba(255, 255, 255, 0.92)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(15, 23, 42, 0.12)',
                boxShadow: '0 4px 14px rgba(15, 23, 42, 0.10)',
                flexShrink: 0,
              }}
            >
              {onToggleFavoriteBooth && (
                <button
                  type="button"
                  data-testid="v28-focus-favorite-btn"
                  aria-expanded={favoritesListOpen}
                  onClick={() => setFavoritesListOpen((prev) => !prev)}
                  className="btn btn--outline btn--sm"
                  aria-label={`Danh sách gian hàng yêu thích (${favoriteEntries.length})`}
                  title={`Xem danh sách gian hàng yêu thích (${favoriteEntries.length})`}
                  style={{
                    minHeight: 28,
                    minWidth: 100,
                    padding: '3px 8px',
                    fontSize: 12,
                    borderRadius: 7,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    whiteSpace: 'nowrap',
                    borderColor: favoritesListOpen || favoriteEntries.length > 0 ? '#e11d48' : 'rgba(148, 163, 184, 0.45)',
                    background: favoritesListOpen
                      ? '#e11d48'
                      : favoriteEntries.length > 0
                        ? '#fff1f2'
                        : 'transparent',
                    color: favoritesListOpen
                      ? '#ffffff'
                      : favoriteEntries.length > 0
                        ? '#be123c'
                        : '#334155',
                  }}
                >
                  <V28SvgIcon name={favoriteEntries.length > 0 || favoritesListOpen ? 'heart-filled' : 'heart'} size={13} />
                  <span>
                    {t.favorite}{favoriteEntries.length > 0 ? ` (${favoriteEntries.length})` : ''}
                  </span>
                </button>
              )}

              <UiLocaleSelector compact darkSurface={false} />

              {onToggleNpcMute && (
                <button
                  type="button"
                  data-testid="v28-focus-mute-btn"
                  onClick={onToggleNpcMute}
                  className="btn btn--outline btn--sm"
                  aria-label={npcIsMuted ? 'Bật âm thanh tư vấn' : 'Tắt âm thanh tư vấn'}
                  title={npcIsMuted ? 'Bật âm thanh tư vấn' : 'Tắt âm thanh tư vấn'}
                  style={{
                    minHeight: 28,
                    minWidth: 30,
                    padding: '3px 6px',
                    fontSize: 13,
                    borderRadius: 7,
                    borderColor: 'rgba(148, 163, 184, 0.45)',
                    background: 'transparent',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <V28SvgIcon name={npcIsMuted ? 'audio-off' : 'audio-on'} size={14} />
                </button>
              )}

              {onOpenNpcChat && (
                <button
                  type="button"
                  data-testid="v28-focus-chat-btn"
                  onClick={onOpenNpcChat}
                  className="btn btn--outline btn--sm"
                  aria-label="Mở khung chat với nhân viên tư vấn"
                  style={{
                    minHeight: 28,
                    padding: '3px 8px',
                    fontSize: 12,
                    borderRadius: 7,
                    borderColor: 'rgba(148, 163, 184, 0.45)',
                    background: 'transparent',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <V28SvgIcon name="chat" size={13} />
                  Chat
                </button>
              )}

              <button
              type="button"
              data-testid="v28-focus-zalo-btn"
              onClick={() => setZaloModalOpen(true)}
              aria-label="Gọi Zalo cửa hàng"
              style={{
                minWidth: 44,
                minHeight: 40,
                padding: '0 10px',
                borderRadius: 9,
                border: 'none',
                background: '#0068ff',
                color: '#fff',
                fontWeight: 800,
                fontSize: 12.5,
                cursor: 'pointer',
                flexShrink: 0,
                whiteSpace: 'nowrap',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              <V28SvgIcon name="phone" size={14} /> Zalo Call
            </button>

            {focusedWebsiteUrl && (
                <a
                  href={focusedWebsiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--outline btn--sm"
                  title="Mở website bán hàng"
                  style={{
                    minHeight: 28,
                    padding: '3px 8px',
                    fontSize: 12,
                    borderRadius: 7,
                    borderColor: 'rgba(148, 163, 184, 0.45)',
                    background: 'transparent',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <V28SvgIcon name="globe" size={13} />
                  <span>Web</span>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                    <path d="M7 17L17 7" />
                    <path d="M8 7h9v9" />
                  </svg>
                </a>
              )}
            </div>
          </div>
        )
      ) : (
        /* ===================================================================
         * H1: COMPACT TOP-RIGHT CORNER CLUSTER (Horizontal Top Header removed)
         * Keeps full access to Map/Minimap + ⋯ Menu (Progress, Rewards, Profile,
         * Return to Center, Controls Guide, Replay Onboarding, Graphics, Online)
         * =================================================================== */
        <div
          data-testid="v28-top-right-hud-cluster"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: isMobileUi ? 'max(10px, env(safe-area-inset-top, 10px))' : 14,
            right: isMobileUi ? 'max(10px, env(safe-area-inset-right, 10px))' : 14,
            maxWidth: isMobileUi ? 'calc(100vw - 20px)' : undefined,
            zIndex: 28,
            pointerEvents: 'none',
            display: isBoothFocusActive && (!isMobileUi || focusedBooth?.boothId === 'v28-46a2b5-b022') ? 'none' : 'flex',
            flexWrap: isMobileUi ? 'wrap' : 'nowrap',
            justifyContent: 'flex-end',
            alignItems: 'flex-start',
            gap: isMobileUi ? 6 : 8,
          }}
        >
          {isPreviewMode && (
            <span
              data-testid="v28-draft-preview-badge"
              style={{
                pointerEvents: 'auto',
                background: 'rgba(2, 132, 199, 0.94)',
                color: '#fff',
                padding: isMobileUi ? '4px 7px' : '5px 9px',
                borderRadius: 8,
                fontSize: 10.5,
                fontWeight: 800,
                letterSpacing: '0.02em',
                boxShadow: '0 6px 16px rgba(15, 23, 42, 0.25)',
                whiteSpace: 'nowrap',
              }}
            >
              DRAFT PREVIEW
            </span>
          )}

          {/* Global Dual Voice Selector (desktop top bar; tucked into ☰ menu on mobile) */}
          {!isMobileUi && (
            <div style={{ pointerEvents: 'auto' }}>
              <GlobalVoiceSelector
                compact
                darkSurface
                npcSessionState={npcSessionState}
                onRetryAudio={onOpenNpcPanel}
              />
            </div>
          )}

          {/* First-Person / Third-Person View Toggle (desktop top bar; tucked into ☰ menu on mobile) */}
          {!isMobileUi && onToggleFirstPerson && (
            <button
              type="button"
              data-testid="v28-fpv-toggle-btn"
              onClick={onToggleFirstPerson}
              title={firstPersonMode ? 'Chuyển về góc nhìn thứ 3 (phím V)' : 'Chuyển sang góc nhìn thứ nhất (phím V)'}
              style={{
                pointerEvents: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                height: isMobileUi ? 40 : 38,
                minWidth: isMobileUi ? undefined : 132,
                padding: '0 12px',
                borderRadius: 12,
                border: firstPersonMode ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.35)',
                background: firstPersonMode ? 'rgba(14,165,233,0.92)' : 'rgba(15,23,42,0.78)',
                color: '#f8fafc',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                boxShadow: '0 6px 18px rgba(15,23,42,0.22)',
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>{firstPersonMode ? t.firstPersonView : t.thirdPersonView}</span>
            </button>
          )}

          {/* Direct 1-tap Return to Main Avenue button (no need to open 3-bar menu) */}
          {!isMobileUi && (onReturnToMainAvenue || onReturnToCenter) && (
            <button
              type="button"
              data-testid="v28-direct-main-avenue-btn"
              onClick={() => {
                setDesktopMoreOpen(false);
                setMobileMenuOpen(false);
                if (onReturnToMainAvenue) {
                  onReturnToMainAvenue();
                } else {
                  onReturnToCenter?.();
                }
              }}
              title={t.mainAvenue}
              style={{
                pointerEvents: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                height: isMobileUi ? 40 : 38,
                minWidth: isMobileUi ? undefined : 122,
                padding: isMobileUi ? '0 10px' : '0 12px',
                borderRadius: 12,
                border: '1px solid rgba(56, 189, 248, 0.48)',
                background: 'rgba(15, 23, 42, 0.86)',
                color: '#e0f2fe',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                boxShadow: '0 6px 18px rgba(15,23,42,0.22)',
              }}
            >
              <V28SvgIcon name="walk" size={14} />
              <span>{t.mainAvenue}</span>
            </button>
          )}

          {/* Web UI Language Switcher (VI / EN / 中文) — auto-syncs with AI Live MC */}
          <div style={{ pointerEvents: 'auto' }}>
            <UiLocaleSelector compact darkSurface />
          </div>

          {/* Compact ⋯ Secondary Controls Menu Button */}
          <div style={{ position: 'relative', pointerEvents: 'auto' }}>
            <button
              type="button"
              data-testid="v28-hud-more-btn"
              aria-expanded={isMobileUi ? mobileMenuOpen : desktopMoreOpen}
              aria-label="Mở menu tùy chọn triển lãm"
              title="Tùy chọn & thông tin triển lãm"
              onClick={() => {
                setDirectoryOpen(false);
                if (isMobileUi) {
                  setMobileMenuOpen((v) => !v);
                } else {
                  setDesktopMoreOpen((v) => !v);
                }
              }}
              style={{
                position: 'relative',
                zIndex: 41,
                minWidth: isMobileUi ? 40 : 38,
                minHeight: isMobileUi ? 40 : 38,
                padding: '0 10px',
                borderRadius: 11,
                border:
                  (isMobileUi ? mobileMenuOpen : desktopMoreOpen)
                    ? '1.5px solid #38bdf8'
                    : '1px solid rgba(148, 163, 184, 0.34)',
                background:
                  (isMobileUi ? mobileMenuOpen : desktopMoreOpen)
                    ? 'rgba(2, 132, 199, 0.92)'
                    : 'rgba(15, 23, 42, 0.84)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                color: '#f8fafc',
                fontSize: 16,
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 22px rgba(15, 23, 42, 0.28)',
              }}
            >
              <V28SvgIcon name={(isMobileUi ? mobileMenuOpen : desktopMoreOpen) ? 'close' : 'menu'} size={17} />
              {rewardStatus?.eligibleToSubmit && (
                <span
                  aria-label="Đủ điều kiện nhận quà"
                  style={{
                    position: 'absolute',
                    top: -3,
                    right: -3,
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: '#10b981',
                    border: '2px solid #0f172a',
                  }}
                />
              )}
            </button>

            {!isMobileUi && desktopMoreOpen && (
              <>
                <div
                  aria-hidden="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDesktopMoreOpen(false);
                  }}
                  style={{
                    position: 'fixed',
                    inset: 0,
                    zIndex: 1,
                    pointerEvents: 'auto',
                    background: 'transparent',
                  }}
                />
                <div
                  data-testid="v28-hud-more-menu"
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    width: 288,
                  background: 'rgba(15, 23, 42, 0.96)',
                  backdropFilter: 'blur(14px)',
                  borderRadius: 14,
                  border: '1px solid rgba(148, 163, 184, 0.28)',
                  boxShadow: '0 16px 38px rgba(15, 23, 42, 0.42)',
                  padding: 12,
                  color: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                  zIndex: 40,
                }}
              >
                {/* Exhibition Name, Visit Progress & Online Count */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    paddingBottom: 8,
                    borderBottom: '1px solid rgba(148,163,184,0.18)',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#f8fafc', lineHeight: 1.25 }}>
                    {world.exhibitionName && world.exhibitionName !== 'Grand Expo World V28' ? world.exhibitionName : 'Triển Lãm 3D'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: '#cbd5e1' }}>
                    <strong
                      data-testid="v28-visit-progress"
                      style={{ color: journeyStatus === 'error' ? '#fca5a5' : '#38bdf8' }}
                    >
                      Đã tham quan:{' '}
                      {journeyStatus === 'loading'
                        ? '...'
                        : `${Math.min(world.booths.length, visitedBoothIds?.size ?? 0)}/${world.booths.length}`}{' '}
                      gian
                    </strong>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span className="status-dot status-dot--online" />
                      {onlineCount} online
                      {overflowVisitorCount > 0 && ` (+${overflowVisitorCount})`}
                    </span>
                  </div>
                </div>

                {/* Reward Progress & Redemption */}
                <button
                  type="button"
                  data-testid="v28-reward-trigger"
                  className="btn btn--secondary btn--sm"
                  onClick={() => {
                    setDesktopMoreOpen(false);
                    setDirectoryOpen(false);
                    setRewardModalOpen(true);
                  }}
                  style={{
                    width: '100%',
                    justifyContent: 'flex-start',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    ...(rewardStatus?.eligibleToSubmit
                      ? { background: '#10b981', borderColor: '#34d399', color: '#ffffff' }
                      : {}),
                  }}
                >
                  <V28SvgIcon name="gift" size={14} />
                  {rewardStatus?.redemption
                    ? rewardStatus.redemption.status === 'PENDING'
                      ? 'Quà tặng: Chờ duyệt'
                      : rewardStatus.redemption.status === 'APPROVED'
                        ? 'Quà tặng: Đã duyệt'
                        : rewardStatus.redemption.status === 'FULFILLED'
                          ? 'Quà tặng: Đã trao'
                          : 'Quà tặng: Bị từ chối'
                    : rewardStatus?.eligibleToSubmit
                      ? 'Đăng ký nhận quà ngay!'
                      : rewardStatus
                        ? `Quà tham quan (${Math.min(rewardStatus.recordedUniqueBooths, rewardStatus.requiredUniqueBooths)}/${rewardStatus.requiredUniqueBooths})`
                        : 'Quà tham quan (...)'}
                </button>

                {/* Visitor Profile Inline Editor */}
                {editingProfile ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onUpdateVisitorProfile?.(draftName, draftColor);
                      setEditingProfile(false);
                    }}
                    style={{ display: 'flex', gap: 6, alignItems: 'center' }}
                  >
                    <input
                      name="visitorName"
                      aria-label="Tên hiển thị của bạn"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      maxLength={32}
                      autoFocus
                      style={{
                        flex: 1,
                        minWidth: 0,
                        minHeight: 34,
                        padding: '4px 8px',
                        borderRadius: 8,
                        border: '1px solid #38bdf8',
                        background: '#0f172a',
                        color: '#fff',
                        fontSize: 12.5,
                      }}
                    />
                    <input
                      type="color"
                      aria-label="Màu nhân vật"
                      value={draftColor}
                      onChange={(e) => setDraftColor(e.target.value)}
                      style={{ width: 28, height: 32, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                    <button type="submit" className="btn btn--primary btn--sm">
                      Lưu
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    style={{ width: '100%', justifyContent: 'flex-start' }}
                    onClick={() => {
                      setDraftName(playerName);
                      setDraftColor(playerColor);
                      setEditingProfile(true);
                    }}
                  >
                    <span className="avatar-dot" style={{ backgroundColor: playerColor }} />
                    <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {t.profile}: {playerName}
                    </span>
                    <V28SvgIcon name="edit" size={13} style={{ opacity: 0.8 }} />
                  </button>
                )}

                {/* Return to Central Main Avenue */}
                {onReturnToMainAvenue && (
                  <button
                    type="button"
                    data-testid="v28-desktop-return-main-avenue-btn"
                    className="btn btn--secondary btn--sm"
                    style={{ width: '100%', justifyContent: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 7 }}
                    onClick={() => {
                      setDesktopMoreOpen(false);
                      onReturnToMainAvenue();
                    }}
                  >
                    <V28SvgIcon name="walk" size={14} />
                    {t.returnMainAvenue}
                  </button>
                )}

                {/* Order Lookup */}
                <button
                  type="button"
                  data-testid="v28-desktop-order-lookup-btn"
                  className="btn btn--secondary btn--sm"
                  style={{ width: '100%', justifyContent: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 7 }}
                  onClick={() => {
                    setDesktopMoreOpen(false);
                    setOrderLookupOpen(true);
                  }}
                >
                  <V28SvgIcon name="box" size={14} />
                  {orderLookupLabel}
                </button>

                {/* Return to Center */}
                {onReturnToCenter && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    style={{ width: '100%', justifyContent: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 7 }}
                    onClick={() => {
                      setDesktopMoreOpen(false);
                      onReturnToCenter();
                    }}
                  >
                    <V28SvgIcon name="compass" size={14} />
                    {t.returnCenterHall}
                  </button>
                )}

                {/* Visual Control Guide Trigger (Desktop) */}
                <button
                  type="button"
                  data-testid="v28-desktop-control-guide-btn"
                  className="btn btn--secondary btn--sm"
                  style={{ width: '100%', justifyContent: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 7 }}
                  onClick={() => {
                    setDesktopMoreOpen(false);
                    setDesktopGuideModalOpen(true);
                  }}
                >
                  <V28SvgIcon name="gamepad" size={14} />
                  {t.controlGuide}
                </button>

                {onChangeGraphicsQuality && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, paddingTop: 4, borderTop: '1px solid rgba(148,163,184,0.18)' }}>
                    <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <V28SvgIcon name="bolt" size={12} style={{ color: '#fbbf24' }} />
                      {t.graphics3d}
                    </span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
                      {([
                        ['auto', hudQualityLabels.auto],
                        ['performance', hudQualityLabels.performance],
                        ['quality', hudQualityLabels.quality],
                      ] as const).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onChangeGraphicsQuality(mode)}
                          style={{
                            padding: '5px 4px',
                            borderRadius: 7,
                            border: graphicsQuality === mode ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.25)',
                            background: graphicsQuality === mode ? 'rgba(14,165,233,0.28)' : 'rgba(255,255,255,0.06)',
                            color: '#f8fafc',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              </>
            )}
          </div>

          {/* H2: Interactive 2D SVG Minimap at Top-Right on desktop/landscape, tucked Bottom-Left on portrait phones */}
          {!isMobilePortrait && (
            <WorldMinimapTopRight
              world={world}
              playerPos={playerPos}
              visitedBoothIds={visitedBoothIds}
              guidedRoute={
                activeNavWaypoints && activeNavWaypoints.length >= 2
                  ? { waypoints: activeNavWaypoints }
                  : guidedRoute
              }
              isMobileUi={isMobileUi}
              highlight={false}
              onOpenFullMap={() => {
                setDesktopMoreOpen(false);
                setMobileMenuOpen(false);
                setDirectoryOpen((v) => !v);
              }}
            />
          )}
        </div>
      )}

      {/* Portrait Mobile Minimap moved into top-right ☰ menu for a clean mobile viewport */}

      {/* COLLAPSIBLE MOBILE MENU DRAWER (Anchored top-right under ⋯ button) */}
      {isMobileUi && mobileMenuOpen && (
        <nav
          data-testid="v28-mobile-more-menu"
          aria-label="Menu di động triển lãm"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: 'max(58px, calc(env(safe-area-inset-top, 10px) + 48px))',
            right: 'max(10px, env(safe-area-inset-right, 10px))',
            zIndex: 34,
            pointerEvents: 'auto',
            width: isMobileLandscape ? 'min(340px, 64vw)' : 'min(320px, calc(100vw - 20px))',
            maxHeight: isMobileLandscape ? '76dvh' : '72dvh',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            overscrollBehavior: 'contain',
            background: 'rgba(15, 23, 42, 0.96)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            borderRadius: 16,
            border: '1px solid rgba(148, 163, 184, 0.28)',
            boxShadow: '0 16px 40px rgba(15, 23, 42, 0.45)',
            padding: 12,
            color: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {/* Booth Focus Quick Actions (when viewing a booth on mobile) */}
          {isBoothFocusActive && focusedBooth && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                paddingBottom: 8,
                borderBottom: '1px solid rgba(148, 163, 184, 0.22)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onCloseFocus();
                }}
                style={{
                  gridColumn: '1 / -1',
                  minHeight: 40,
                  padding: '6px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(251, 191, 36, 0.6)',
                  background: 'rgba(245, 158, 11, 0.92)',
                  color: '#0f172a',
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                ← {uiLocale === 'en' ? 'Back' : uiLocale === 'zh' ? '返回' : 'Quay lại'}
              </button>
              {onToggleNpcMute && (
                <button
                  type="button"
                  onClick={() => onToggleNpcMute()}
                  style={{
                    minHeight: 38,
                    padding: '6px 8px',
                    borderRadius: 10,
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    background: npcIsMuted ? 'rgba(239, 68, 68, 0.25)' : 'rgba(255, 255, 255, 0.08)',
                    color: '#f8fafc',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  {npcIsMuted ? '🔇 Bật tiếng' : '🔊 Tắt tiếng'}
                </button>
              )}
              {onOpenNpcChat && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenNpcChat();
                  }}
                  style={{
                    minHeight: 38,
                    padding: '6px 8px',
                    borderRadius: 10,
                    border: '1px solid rgba(56, 189, 248, 0.38)',
                    background: 'rgba(14, 165, 233, 0.18)',
                    color: '#e0f2fe',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  💬 Chat
                </button>
              )}
              {getSafeWebsiteUrl(focusedBooth.contactUrl) && (
                <a
                  href={getSafeWebsiteUrl(focusedBooth.contactUrl)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    gridColumn: '1 / -1',
                    minHeight: 38,
                    padding: '6px 10px',
                    borderRadius: 10,
                    border: '1px solid rgba(52, 211, 153, 0.4)',
                    background: 'rgba(16, 185, 129, 0.18)',
                    color: '#a7f3d0',
                    fontWeight: 700,
                    fontSize: 12,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  🌐 Website ↗
                </a>
              )}
            </div>
          )}

          {/* Exhibition Summary, Visit Progress & Online Visitors */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              paddingBottom: 8,
              borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
            }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff' }}>
              {world.exhibitionName && world.exhibitionName !== 'Grand Expo World V28' ? world.exhibitionName : 'Triển Lãm 3D'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: '#cbd5e1' }}>
              <span data-testid="v28-visit-progress-mobile" style={{ color: '#38bdf8', fontWeight: 700 }}>
                {t.visited}:{' '}
                {journeyStatus === 'loading'
                  ? '...'
                  : `${Math.min(world.booths.length, visitedBoothIds?.size ?? 0)}/${world.booths.length}`}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span className="status-dot status-dot--online" />
                {onlineCount} {t.online}
                {overflowVisitorCount > 0 && ` (+${overflowVisitorCount})`}
              </span>
            </div>
          </div>

          {/* Reward Progress & Redemption (Mobile) */}
          <button
            type="button"
            data-testid="v28-reward-trigger-mobile"
            onClick={() => {
              setMobileMenuOpen(false);
              setDirectoryOpen(false);
              setRewardModalOpen(true);
            }}
            style={{
              minHeight: 42,
              padding: '8px 10px',
              borderRadius: 10,
              border: rewardStatus?.eligibleToSubmit
                ? '1px solid #34d399'
                : '1px solid rgba(148, 163, 184, 0.3)',
              background: rewardStatus?.eligibleToSubmit
                ? 'rgba(16, 185, 129, 0.28)'
                : 'rgba(255, 255, 255, 0.08)',
              color: '#f8fafc',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'flex-start',
              gap: 8,
            }}
          >
            <V28SvgIcon name="gift" size={16} />
            {rewardStatus?.eligibleToSubmit
              ? 'Đăng ký nhận quà ngay!'
              : rewardStatus
                ? `Quà tham quan (${Math.min(rewardStatus.recordedUniqueBooths, rewardStatus.requiredUniqueBooths)}/${rewardStatus.requiredUniqueBooths})`
                : 'Quà tham quan'}
          </button>
          {/* Voice & Camera View controls moved inside mobile ☰ menu for a clean 3D viewport */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <GlobalVoiceSelector
              compact
              darkSurface
              npcSessionState={npcSessionState}
              onRetryAudio={onOpenNpcPanel}
            />
            {onToggleFirstPerson && (
              <button
                type="button"
                onClick={() => {
                  onToggleFirstPerson();
                  setMobileMenuOpen(false);
                }}
                style={{
                  minHeight: 40,
                  padding: '6px 10px',
                  borderRadius: 10,
                  border: firstPersonMode ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
                  background: firstPersonMode ? 'rgba(14, 165, 233, 0.28)' : 'rgba(255, 255, 255, 0.08)',
                  color: '#f8fafc',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                👁 {firstPersonMode ? t.firstPersonView : t.thirdPersonView}
              </button>
            )}
          </div>

          {/* Zoom + / - controls moved inside mobile ☰ menu for a clean 3D viewport */}
          {(onZoomIn || onZoomOut) && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                onClick={() => onZoomIn?.()}
                style={{
                  minHeight: 40,
                  padding: '6px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#f8fafc',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                🔍+ Phóng to
              </button>
              <button
                type="button"
                onClick={() => onZoomOut?.()}
                style={{
                  minHeight: 40,
                  padding: '6px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#f8fafc',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                🔍− Thu nhỏ
              </button>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setDirectoryOpen(true);
              }}
              style={{
                minHeight: 44,
                padding: '8px 10px',
                borderRadius: 10,
                border: '1px solid rgba(56, 189, 248, 0.35)',
                background: 'rgba(14, 165, 233, 0.16)',
                color: '#e0f2fe',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <V28SvgIcon name="map" size={15} />
              Danh sách gian ({world.booths.length})
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onReturnToCenter?.();
              }}
              style={{
                minHeight: 44,
                padding: '8px 10px',
                borderRadius: 10,
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(255, 255, 255, 0.08)',
                color: '#f8fafc',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <V28SvgIcon name="compass" size={15} />
              Về trung tâm
            </button>

            <button
              type="button"
              data-testid="v28-mobile-order-lookup-btn"
              onClick={() => {
                setMobileMenuOpen(false);
                setOrderLookupOpen(true);
              }}
              style={{
                gridColumn: '1 / -1',
                minHeight: 42,
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid rgba(251, 191, 36, 0.45)',
                background: 'rgba(245, 158, 11, 0.18)',
                color: '#fef3c7',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <V28SvgIcon name="box" size={15} />
              {orderLookupLabel}
            </button>

            {onReturnToMainAvenue && (
              <button
                type="button"
                data-testid="v28-mobile-return-main-avenue-btn"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onReturnToMainAvenue();
                }}
                style={{
                  gridColumn: '1 / -1',
                  minHeight: 44,
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: 'rgba(14, 165, 233, 0.2)',
                  color: '#e0f2fe',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <V28SvgIcon name="walk" size={15} />
                Trở về đường chính
              </button>
            )}
          </div>

          {/* Adaptive Graphics Quality Selector (AUTO / PERFORMANCE / QUALITY) */}
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.06)',
              borderRadius: 12,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <V28SvgIcon name="bolt" size={13} style={{ color: '#fbbf24' }} />
              {hudQualityLabels.title}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
              {(
                [
                  { id: 'auto', label: hudQualityLabels.auto },
                  { id: 'performance', label: hudQualityLabels.performance },
                  { id: 'quality', label: hudQualityLabels.quality },
                ] as const
              ).map((opt) => {
                const active = graphicsQuality === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeGraphicsQuality?.(opt.id)}
                    style={{
                      minHeight: 40,
                      borderRadius: 9,
                      border: active ? '1.5px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.25)',
                      background: active ? '#0284c7' : 'rgba(15, 23, 42, 0.5)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: 12.5,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Controls Guide Toggle */}
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.06)',
              borderRadius: 12,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <button
              type="button"
              onClick={() => setControlsGuideOpen((v) => !v)}
              style={{
                minHeight: 36,
                background: 'transparent',
                border: 'none',
                color: '#f8fafc',
                fontWeight: 700,
                fontSize: 13,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <V28SvgIcon name="gamepad" size={15} style={{ color: '#38bdf8' }} />
                Hướng dẫn điều khiển
              </span>
              <span>{controlsGuideOpen ? '▲' : '▼'}</span>
            </button>
            {controlsGuideOpen && (
              <VisualControlGuideContent defaultMode={defaultControlGuideMode} compact />
            )}
          </div>

          {/* Visitor Profile */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            {editingProfile ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onUpdateVisitorProfile?.(draftName, draftColor);
                  setEditingProfile(false);
                }}
                style={{ display: 'flex', gap: 6, alignItems: 'center', width: '100%' }}
              >
                <input
                  name="visitorName"
                  aria-label="Tên hiển thị của bạn"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  maxLength={32}
                  style={{
                    flex: 1,
                    minHeight: 40,
                    padding: '6px 10px',
                    borderRadius: 9,
                    border: '1px solid #38bdf8',
                    background: '#1e293b',
                    color: '#fff',
                    fontSize: 13,
                  }}
                />
                <input
                  type="color"
                  aria-label="Màu nhân vật"
                  value={draftColor}
                  onChange={(e) => setDraftColor(e.target.value)}
                  style={{ width: 36, height: 40, border: 'none', background: 'transparent' }}
                />
                <button
                  type="submit"
                  style={{
                    minHeight: 40,
                    padding: '0 12px',
                    borderRadius: 9,
                    border: 'none',
                    background: '#0284c7',
                    color: '#fff',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Lưu
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(playerName);
                    setDraftColor(playerColor);
                    setEditingProfile(true);
                  }}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(148, 163, 184, 0.28)',
                    background: 'rgba(255, 255, 255, 0.08)',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                  }}
                >
                  <span className="avatar-dot" style={{ backgroundColor: playerColor }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {playerName}
                  </span>
                  <V28SvgIcon name="edit" size={13} style={{ opacity: 0.85 }} />
                </button>
              </>
            )}
          </div>
        </nav>
      )}

      {/* PHASE 2.3 & 2.4: INTELLIGENT 3D NAVIGATION COMPASS, DIRECTIONAL ARROWS & ZONE SIGNPOST */}
      <NavigationGuidanceHud
        isMobileUi={isMobileUi}
        suppressed={
          isBoothFocusActive ||
          directoryOpen ||
          mobileMenuOpen ||
          rewardModalOpen ||
          desktopGuideModalOpen ||
          npcChatOpen ||
          Boolean(selectedProduct)
        }
        guidedRoute={guidedRoute}
        activeRouteIndicator={activeRouteIndicator}
        suggestedIndicators={suggestedNavIndicators}
        zoneGuidance={zoneGuidance}
        zoneToastText={navNoticeToast || zoneToastText}
        onSelectGuideBooth={(b) => onStartGuideToBooth?.(b)}
        onTeleportToBooth={onTeleportToBooth}
        onCancelGuide={() => onCancelGuide?.()}
      />

      {/* Persistent compact Environment Identity Badge (always visible while exploring) */}
      {!isMobileUi && !isBoothFocusActive && !selectedProduct && (
        <div
          data-testid="v28-env-persistent-badge"
          style={{
            position: 'fixed',
            top: isMobileUi ? 'max(106px, calc(env(safe-area-inset-top, 10px) + 96px))' : 14,
            left: isMobileUi ? 'max(10px, env(safe-area-inset-left, 10px))' : 16,
            pointerEvents: 'none',
            zIndex: Z_INDEX.ENV_BADGE,
            display: 'inline-flex',
            alignItems: 'center',
            gap: isMobileUi ? 5 : 8,
            height: isMobileUi ? 30 : 38,
            padding: isMobileUi ? '0 9px' : '0 13px',
            borderRadius: 12,
            background: 'rgba(15, 23, 42, 0.78)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(56, 189, 248, 0.36)',
            boxShadow: '0 6px 18px rgba(15, 23, 42, 0.24)',
            color: '#f8fafc',
            maxWidth: isMobileUi ? 'calc(100vw - 20px)' : '300px',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', color: '#38bdf8' }} aria-hidden="true">
            <V28SvgIcon name={envWelcomeMeta.icon} size={isMobileUi ? 15 : 16} />
          </span>
          <span
            style={{
              fontSize: isMobileUi ? 11.5 : 12.5,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {envWelcomeMeta.title}
          </span>
        </div>
      )}

      {/* Compact 3.5s auto-fading Environment Welcome Banner on entry or theme switch */}
      {envWelcomeVisible && !isBoothFocusActive && !selectedProduct && (
        <div
          data-testid="v28-env-welcome-banner"
          style={{
            position: 'fixed',
            top: isMobileUi ? 68 : 74,
            left: '50%',
            transform: envWelcomeFading ? 'translate(-50%, -8px)' : 'translate(-50%, 0)',
            opacity: envWelcomeFading ? 0 : 1,
            transition: 'opacity 550ms ease, transform 550ms ease',
            pointerEvents: 'none',
            zIndex: 38,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: isMobileUi ? '7px 14px' : '9px 18px',
            borderRadius: 999,
            background: 'rgba(15, 23, 42, 0.86)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(56, 189, 248, 0.42)',
            boxShadow: '0 10px 28px rgba(2, 6, 23, 0.4)',
            color: '#f8fafc',
            maxWidth: '90vw',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', color: '#38bdf8' }} aria-hidden="true">
            <V28SvgIcon name={envWelcomeMeta.icon} size={isMobileUi ? 18 : 20} />
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
            <span
              style={{
                fontSize: isMobileUi ? 12.5 : 13.5,
                fontWeight: 800,
                letterSpacing: '0.01em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {envWelcomeMeta.title}
            </span>
            <span
              style={{
                fontSize: isMobileUi ? 10.5 : 11.5,
                color: '#cbd5e1',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {envWelcomeMeta.subtitle}
            </span>
          </div>
        </div>
      )}

      {/* PHASE 3 & PHASE 8 + H1: COMPACT BOTTOM-LEFT NEARBY BOOTH DISCOVERY (Collapsed by default on Desktop & Mobile) */}
      <NearbyDiscoveryWidget
        world={world}
        playerPos={playerPos}
        visitedBoothIds={visitedBoothIds}
        isMobileUi={isMobileUi}
        isMobileLandscape={isMobileLandscape}
        suppressed={
          isBoothFocusActive ||
          directoryOpen ||
          mobileMenuOpen ||
          rewardModalOpen ||
          desktopGuideModalOpen ||
          npcChatOpen ||
          Boolean(selectedProduct)
        }
        onNavigateToBooth={onTeleportToBooth}
        onGuideToBooth={onStartGuideToBooth}
        onSelectProduct={onSelectProduct}
      />

      {/* PHASE 5: VISITOR REWARD REDEMPTION MODAL (Opened ONLY on explicit user click; never auto-pops) */}
      {rewardModalOpen && !isBoothFocusActive && (
        <Suspense fallback={null}>
          <RewardRedemptionModal
            versionId={world.versionId}
            rewardStatus={rewardStatus}
            loading={journeyStatus === 'loading'}
            isMobileUi={isMobileUi}
            isMobileLandscape={isMobileLandscape}
            onStatusUpdated={(next) => onRewardStatusUpdated?.(next)}
            onClose={() => setRewardModalOpen(false)}
          />
        </Suspense>
      )}

      {/* DIRECTORY & 2D INTERACTIVE MAP DRAWER (Hidden while focused on a booth) */}
      {directoryOpen && !isBoothFocusActive && (
        <Suspense fallback={null}>
          <InteractiveMap2D
            world={world}
            playerPos={playerPos}
            focusedBooth={focusedBooth}
            visitedBoothIds={visitedBoothIds}
            favoriteBoothIds={favoriteBoothIds}
            guidedRoute={guidedRoute}
            suggestedBoothIds={new Set(suggestedNavIndicators.map((i) => i.boothId))}
            isMobileUi={isMobileUi}
            isMobileLandscape={isMobileLandscape}
            onNavigateToBooth={onTeleportToBooth}
            onToggleFavoriteBooth={onToggleFavoriteBooth}
            onGuideToBooth={(b) => {
              setDirectoryOpen(false);
              onStartGuideToBooth?.(b);
            }}
            onClose={() => setDirectoryOpen(false)}
          />
        </Suspense>
      )}

      {/* Subtle First-Visit Touch Control Hint (auto-hides after 5.5s or first touch; clear of Top-Right Minimap) */}
      {isMobileUi && showFirstVisitHint && !isBoothFocusActive && !mobileMenuOpen && !directoryOpen && (
        <div
          role="status"
          aria-live="polite"
          style={{
            pointerEvents: 'none',
            position: 'fixed',
            top: isMobileLandscape ? 10 : undefined,
            bottom: isMobileLandscape ? undefined : 76,
            left: isMobileLandscape ? 12 : '50%',
            transform: isMobileLandscape ? 'none' : 'translateX(-50%)',
            zIndex: 20,
            background: 'rgba(15, 23, 42, 0.78)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            color: '#f8fafc',
            fontSize: 11.5,
            fontWeight: 600,
            padding: '6px 12px',
            borderRadius: 999,
            border: '1px solid rgba(148, 163, 184, 0.28)',
            boxShadow: '0 6px 20px rgba(15, 23, 42, 0.25)',
            textAlign: 'center',
            maxWidth: isMobileLandscape ? 'calc(100vw - 210px)' : 'calc(100vw - 24px)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          <V28SvgIcon name="joystick" size={14} style={{ color: '#34d399' }} />
          <span>{isMobileLandscape ? 'Kéo nửa trái di chuyển' : 'Kéo nửa dưới di chuyển'}</span>
          <span aria-hidden="true">·</span>
          <V28SvgIcon name="camera" size={14} style={{ color: '#38bdf8' }} />
          <span>{isMobileLandscape ? 'Vuốt nửa phải xoay góc nhìn' : 'Vuốt nửa trên xoay góc nhìn'}</span>
        </div>
      )}

      {/* BOTTOM AREA: Mode B Camera/Booth Dock + Focus Panels (marginTop: auto keeps dock anchored at bottom after Top Header removal) */}
      <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
        {/* Mode B: Compact Zoom + / - Controls (Phase 2: Overview button removed for cleaner World HUD) */}
        {!isBoothFocusActive && !mobileMenuOpen && !directoryOpen && !isMobileUi && (
          isMobileUi ? (
            <aside
              data-testid="v28-zoom-dock-mobile"
              aria-label="Điều khiển thu phóng góc nhìn"
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                pointerEvents: 'auto',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: 'rgba(15, 23, 42, 0.82)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                borderRadius: 14,
                padding: 5,
                border: '1px solid rgba(148, 163, 184, 0.25)',
                boxShadow: '0 8px 24px rgba(15, 23, 42, 0.28)',
              }}
            >
              <button
                type="button"
                onClick={() => onZoomIn?.()}
                aria-label="Phóng to góc nhìn"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  background: 'rgba(255, 255, 255, 0.1)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 16,
                  cursor: 'pointer',
                }}
              >
                ＋
              </button>
              <button
                type="button"
                onClick={() => onZoomOut?.()}
                aria-label="Thu nhỏ góc nhìn"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  background: 'rgba(255, 255, 255, 0.1)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 16,
                  cursor: 'pointer',
                }}
              >
                －
              </button>
            </aside>
          ) : (
            <aside
              className="expo-hud-dock"
              data-testid="v28-zoom-dock-desktop"
              aria-label="Điều khiển thu phóng góc nhìn"
              style={{
                position: 'static',
                pointerEvents: 'auto',
                maxWidth: '100%',
              }}
            >
              <div className="camera-mode-bar" role="group" aria-label="Thu phóng góc nhìn Camera">
                <div className="zoom-controls">
                  <button
                    type="button"
                    className="zoom-btn"
                    onClick={() => onZoomIn?.()}
                    title="Phóng to góc nhìn"
                    aria-label="Phóng to góc nhìn"
                  >
                    ＋
                  </button>
                  <button
                    type="button"
                    className="zoom-btn"
                    onClick={() => onZoomOut?.()}
                    title="Thu nhỏ góc nhìn"
                    aria-label="Thu nhỏ góc nhìn"
                  >
                    －
                  </button>
                </div>
              </div>
            </aside>
          )
        )}

        {/* Booth Product Pagination Bar (shown ONLY in Focus Mode when booth has > 6 products) */}
        {cameraMode === 'focus' && focusedBooth && boothPagination && boothPagination.totalPages > 1 && (
          <nav
            data-testid="v28-booth-pagination-bar"
            aria-label="Phân trang sản phẩm gian hàng"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: '50%',
              transform: 'translateX(-50%)',
              bottom: isMobileUi ? 'max(14px, env(safe-area-inset-bottom, 14px))' : 18,
              zIndex: 27,
              pointerEvents: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: isMobileUi ? 6 : 8,
              padding: isMobileUi ? '5px 8px' : '6px 10px',
              borderRadius: 999,
              background: 'rgba(15, 23, 42, 0.86)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(148, 163, 184, 0.32)',
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.28)',
              color: '#f8fafc',
              whiteSpace: 'nowrap',
            }}
          >
            <button
              type="button"
              data-testid="v28-booth-page-prev"
              aria-label="Trang trước"
              title="Trang trước"
              disabled={boothPagination.currentPage <= 1}
              onClick={() => boothPagination.onChangePage(Math.max(0, boothPagination.currentPage - 2))}
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: boothPagination.currentPage <= 1 ? 'rgba(30, 41, 59, 0.45)' : 'rgba(30, 41, 59, 0.9)',
                color: '#f8fafc',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: boothPagination.currentPage <= 1 ? 'not-allowed' : 'pointer',
                opacity: boothPagination.currentPage <= 1 ? 0.38 : 1,
                transition: 'transform 120ms ease, background 120ms ease',
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>

            <span
              data-testid="v28-booth-page-indicator"
              style={{
                fontSize: isMobileUi ? 12 : 12.5,
                fontWeight: 700,
                letterSpacing: '0.01em',
                padding: '0 4px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>
                {t.pageLabel} {boothPagination.currentPage}/{boothPagination.totalPages}
              </span>
              <span style={{ opacity: 0.45 }} aria-hidden="true">|</span>
              <span style={{ color: '#93c5fd', fontWeight: 600 }}>
                {boothPagination.totalProducts} SP
              </span>
            </span>

            <button
              type="button"
              data-testid="v28-booth-page-next"
              aria-label="Trang tiếp"
              title="Trang tiếp"
              disabled={boothPagination.currentPage >= boothPagination.totalPages}
              onClick={() => boothPagination.onChangePage(Math.min(boothPagination.totalPages - 1, boothPagination.currentPage))}
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background:
                  boothPagination.currentPage >= boothPagination.totalPages
                    ? 'rgba(30, 41, 59, 0.45)'
                    : 'rgba(30, 41, 59, 0.9)',
                color: '#f8fafc',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: boothPagination.currentPage >= boothPagination.totalPages ? 'not-allowed' : 'pointer',
                opacity: boothPagination.currentPage >= boothPagination.totalPages ? 0.38 : 1,
                transition: 'transform 120ms ease, background 120ms ease',
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </nav>
        )}

        {/* User-initiated NPC Chat Modal (fitted cleanly into right-side box between favorite heart above and 3D NPC below) */}
        {npcChatOpen && focusedBooth ? (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: isMobileUi ? 'max(56px, calc(env(safe-area-inset-top, 8px) + 50px))' : '28vh',
              right: isMobileUi ? 'max(10px, env(safe-area-inset-right, 10px))' : 12,
              left: isMobileUi ? 'max(10px, env(safe-area-inset-left, 10px))' : 'auto',
              zIndex: 45,
              pointerEvents: 'auto',
              width: isMobileUi ? 'auto' : 'clamp(250px, 20vw, 340px)',
              height: isMobileUi ? 'auto' : '37vh',
              minHeight: isMobileUi ? undefined : 200,
            }}
          >
            <Suspense fallback={null}>
              <V28NpcChatModal
                booth={focusedBooth}
                product={
                  selectedProduct && selectedProduct.booth.boothId === focusedBooth.boothId
                    ? selectedProduct.product
                    : null
                }
                isMobileUi={isMobileUi}
                onAnimStateChange={onNpcAnimStateChange}
                onClose={() => onCloseNpcChat?.()}
              />
            </Suspense>
          </div>
        ) : selectedProduct ? (
          isMobileUi ? (
            <MobileProductBottomSheet
              booth={selectedProduct.booth}
              product={selectedProduct.product}
              slotId={selectedProduct.slotId}
              contactUrl={getSafeWebsiteUrl(selectedProduct.booth.contactUrl)}
              npcSessionState={npcSessionState}
              npcSubtitle={npcSubtitle}
              npcIsMuted={npcIsMuted}
              onToggleMute={onToggleNpcMute}
              autoSpeakProduct={autoSpeakProduct}
              onToggleAutoSpeakProduct={onToggleAutoSpeakProduct}
              onReplayConsultation={onReplayProductConsultation}
              onOpenChat={onOpenNpcChat}
              onClose={onCloseProduct}
              onOpenNpc={onOpenNpcPanel}
            />
          ) : null
        ) : showSimilarBooths && similarBooths.length > 0 ? (
          <SimilarBoothsCard
            suggestions={similarBooths}
            isMobileUi={isMobileUi}
            onNavigateToBooth={(b) => {
              onDismissSimilarBooths?.();
              onTeleportToBooth(b);
            }}
            onGuideToBooth={
              onStartGuideToBooth
                ? (b) => {
                  onDismissSimilarBooths?.();
                  onStartGuideToBooth(b);
                }
                : undefined
            }
            onDismiss={() => onDismissSimilarBooths?.()}
          />
        ) : null}
      </div>

      {/* Focus-Mode Favorites List Popover (opened from top-bar "Yêu thích" button) */}
      {isBoothFocusActive && focusedBooth && favoritesListOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setFavoritesListOpen(false)}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 39,
              background: 'transparent',
              pointerEvents: 'auto',
            }}
          />
          <aside
            role="dialog"
            aria-label="Danh sách gian hàng yêu thích"
            data-testid="v28-focus-favorites-popover"
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: isMobileUi ? 62 : 58,
              left: isMobileUi ? 10 : 16,
              width: isMobileUi ? 'calc(100vw - 20px)' : 360,
              maxWidth: 'calc(100vw - 20px)',
              maxHeight: '65vh',
              zIndex: 40,
              pointerEvents: 'auto',
              display: 'flex',
              flexDirection: 'column',
              background: 'rgba(255, 255, 255, 0.98)',
              backdropFilter: 'blur(14px)',
              borderRadius: 16,
              border: '1px solid #fecdd3',
              boxShadow: '0 16px 40px rgba(15, 23, 42, 0.28)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '12px 14px',
                background: 'linear-gradient(135deg, #fff1f2 0%, #ffffff 100%)',
                borderBottom: '1px solid #ffe4e6',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 800, fontSize: 14, color: '#be123c' }}>
                <V28SvgIcon name="heart-filled" size={16} />
                <span>Gian hàng yêu thích ({favoriteEntries.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setFavoritesListOpen(false)}
                aria-label="Đóng danh sách yêu thích"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  border: '1px solid #fecdd3',
                  background: '#ffffff',
                  color: '#475569',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <V28SvgIcon name="close" size={14} />
              </button>
            </div>

            {/* Quick toggle for the currently focused booth */}
            {onToggleFavoriteBooth && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '9px 14px',
                  background: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  fontSize: 12,
                }}
              >
                <div style={{ minWidth: 0, color: '#334155', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  Gian hiện tại: <strong>#{focusedBooth.slotIndex + 1}</strong>
                </div>
                <button
                  type="button"
                  data-testid="v28-focus-favorite-toggle-current"
                  onClick={() => onToggleFavoriteBooth(focusedBooth)}
                  style={{
                    flexShrink: 0,
                    padding: '5px 10px',
                    borderRadius: 999,
                    border: isFocusedFavorite ? '1px solid #fda4af' : '1px solid #e11d48',
                    background: isFocusedFavorite ? '#fff1f2' : '#e11d48',
                    color: isFocusedFavorite ? '#be123c' : '#ffffff',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <V28SvgIcon name={isFocusedFavorite ? 'heart-filled' : 'heart'} size={12} />
                  <span>{isFocusedFavorite ? 'Bỏ ghim gian này' : 'Lưu gian này'}</span>
                </button>
              </div>
            )}

            {/* Scrollable Favorites List */}
            <div style={{ overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {favoriteEntries.length === 0 ? (
                <div
                  style={{
                    padding: '20px 12px',
                    textAlign: 'center',
                    color: '#64748b',
                    fontSize: 12.5,
                    lineHeight: 1.5,
                  }}
                >
                  Chưa có gian hàng yêu thích nào. Nhấn biểu tượng trái tim trên biển hiệu gian hàng hoặc nút <strong>Lưu gian này</strong> ở trên để ghim nhanh.
                </div>
              ) : (
                favoriteEntries.map(({ booth, boothNumber }) => {
                  const isCurrent = booth.boothId === focusedBooth.boothId;
                  const isVisited = Boolean(visitedBoothIds?.has(booth.boothId));
                  return (
                    <div
                      key={booth.boothId}
                      data-testid={`v28-focus-favorite-item-${boothNumber}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '9px 10px',
                        borderRadius: 12,
                        border: isCurrent ? '1px solid #38bdf8' : '1px solid #e2e8f0',
                        background: isCurrent ? '#f0f9ff' : '#ffffff',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 800,
                              padding: '1px 7px',
                              borderRadius: 999,
                              background: '#0284c7',
                              color: '#ffffff',
                            }}
                          >
                            #{boothNumber}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: '#475569',
                            }}
                          >
                            {hudZonePrefix} {booth.zoneCode}
                          </span>
                          <span style={{ fontSize: 11, color: '#64748b' }}>
                            · {booth.assignedSlotCount}/6 {hudProductUnit}
                          </span>
                          {isVisited && (
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                color: '#047857',
                                background: '#ecfdf5',
                                border: '1px solid #a7f3d0',
                                borderRadius: 999,
                                padding: '0 6px',
                              }}
                            >
                              {hudVisitedLabel}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            marginTop: 3,
                            fontSize: 13,
                            fontWeight: 700,
                            color: '#0f172a',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={booth.companyName || booth.boothName}
                        >
                          {booth.companyName || booth.boothName}
                        </div>
                      </div>

                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                        {isCurrent ? (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: '#0369a1',
                              background: '#e0f2fe',
                              padding: '4px 8px',
                              borderRadius: 8,
                            }}
                          >
                            Đang xem
                          </span>
                        ) : (
                          <button
                            type="button"
                            data-testid={`v28-focus-favorite-go-${boothNumber}`}
                            onClick={() => {
                              setFavoritesListOpen(false);
                              onTeleportToBooth(booth);
                            }}
                            style={{
                              padding: '5px 10px',
                              borderRadius: 8,
                              border: 'none',
                              background: '#0284c7',
                              color: '#ffffff',
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Đi tới
                          </button>
                        )}
                        {onToggleFavoriteBooth && (
                          <button
                            type="button"
                            data-testid={`v28-focus-favorite-remove-${boothNumber}`}
                            onClick={() => onToggleFavoriteBooth(booth)}
                            aria-label={`Bỏ ghim Gian #${boothNumber}`}
                            title="Bỏ ghim khỏi yêu thích"
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 8,
                              border: '1px solid #fecdd3',
                              background: '#fff1f2',
                              color: '#e11d48',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <V28SvgIcon name="close" size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </>
      )}

      {/* Desktop Top-Right Product Detail Card (Image + Price + Description + Compact NPC Subtitle) */}
      {!isMobileUi && selectedProduct && !npcChatOpen && (
        <DesktopProductDetailCard
          key={selectedProduct.product.id}
          booth={selectedProduct.booth}
          product={selectedProduct.product}
          slotId={selectedProduct.slotId}
          npcSessionState={npcSessionState}
          npcSubtitle={npcSubtitle}
          npcIsMuted={npcIsMuted}
          onToggleMute={onToggleNpcMute}
          autoSpeakProduct={autoSpeakProduct}
          onToggleAutoSpeakProduct={onToggleAutoSpeakProduct}
          onReplayConsultation={onReplayProductConsultation}
          onOpenChat={onOpenNpcChat}
          onClose={onCloseProduct}
        />
      )}

      {/* Phase 1 Visual Control Guide Modal (Desktop & accessible from HUD menu) */}
      <VisualControlGuideModal
        open={desktopGuideModalOpen}
        defaultMode={defaultControlGuideMode}
        onClose={() => setDesktopGuideModalOpen(false)}
      />

      {orderLookupOpen && (
        <OrderLookupModal onClose={() => setOrderLookupOpen(false)} />
      )}

      {focusedBooth && (
        <ZaloCallModal
          open={zaloModalOpen}
          shopName={focusedBooth.companyName || focusedBooth.boothName}
          rawPhoneOrUrl={focusedZaloPhone}
          onClose={() => setZaloModalOpen(false)}
        />
      )}
    </div>
  );
};
