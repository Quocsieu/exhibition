import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { npcWebAudioPlayer } from '../services/npcWebAudioPlayer';
import {
  getStoredVisitorToken,
  v28Api,
  v28RewardApi,
  v28VisitorApi,
  type V28BoothPlacementView,
  type V28ExhibitionVersionDetail,
  type V28Product,
  type V28VisitorInteractionType,
  type V28VisitorRewardStatusResponse,
} from '../services/v28Api';
import {
  DynamicExhibitionScene,
  type V28CameraMode,
  type V28PlayerState,
} from '../scene/v28/DynamicExhibitionScene';
import { CotabDigitalBoardOverlay } from '../components/v28/CotabDigitalBoardOverlay';
import { CotabAiChatWidget } from '../components/v28/CotabAiChatWidget';
import { ExpoGlobalSearchBar } from '../components/v28/ExpoGlobalSearchBar';
import { BoothProductsBottomSheet } from '../components/v28/BoothProductsBottomSheet';
import { CotabImmersiveReelsHud } from '../components/v28/CotabImmersiveReelsHud';
import { DynamicWorldHud } from '../components/v28/DynamicWorldHud';
import { useUiLocale } from '../services/uiLocaleManager';
import { buildApiUrl } from '../config/apiConfig';
import {
  buildPrototypeBoothProductList,
  preloadNextBoothPageImages,
  sliceBoothSlotsForPage,
} from '../services/v28BoothPaginationPrototype';
import { setCachedLiveTtsConfigured } from '../services/npcAudioClipGuard';
import {
  FloatingJoystickOverlay,
  type FloatingJoystickOverlayHandle,
} from '../components/v28/FloatingJoystickOverlay';
import {
  computeStreamingLodMap,
  type BoothLodTier,
} from '../scene/v28/spatialStreaming';
import {
  classifyV28Viewport,
  detectTouchCapable,
  resolveV28GraphicsProfile,
  type V28GraphicsQualityMode,
  type V28ViewportInfo,
} from '../scene/v28/v28MobileControls';
import { ParametricExpoRoof } from '../scene/v28/ParametricExpoRoof';
import { useV28SpatialRealtime } from '../hooks/useV28SpatialRealtime';
import {
  buildPiperStepPlanFromDisplayText,
  hasCachedPiperModelInBrowser,
  piperBrowserTts,
  shouldAllowPiperBackgroundPrewarm,
} from '../services/hybridTtsAdapter';
import {
  predictiveResourceGovernor,
  resolvePredictivePreSynthEnabled,
} from '../services/predictiveAudioScheduler';
import {
  resolveNpcTtsMode,
  resolveNpcTtsProvider,
  resolveSupertonicSpeed,
  resolveSupertonicVoicePreset,
} from '../services/npcTtsConfig';
import { npcHybridTtsEngine, shouldAllowHybridPreload } from '../services/npcHybridTtsEngine';
import { globalVoiceManager } from '../services/globalVoiceManager';
import { dualVoicePreloadScheduler } from '../services/predictiveAudioScheduler';
import {
  buildSupertonicStepChunks,
  supertonicTtsAdapter,
} from '../services/supertonicTtsAdapter';
import {
  buildBoothConsultationSteps,
  buildProductConsultationSteps,
  extractBoothConsultationChunks,
} from '../services/npcConsultationScript';
import { findSimilarBooths } from '../services/similarBooths';
import { applyAgriDemoShowcaseOverlay } from '../services/v28AgriDemoShowcase';
import {
  computeGuidedRoute,
  computeGuidedZoneRoute,
  type RoutePoint,
} from '../services/v28NavigationEngine';
import type { V28ZoneRecord } from '../services/v28Api';
import { useNpcConsultationSession } from '../hooks/useNpcConsultationSession';
import type { V28NpcAnimState } from '../scene/v28/DynamicBoothNpc3D';
import type { V28OnboardingGuideSignal } from '../services/v28OnboardingStateMachine';
import {
  loadFavoriteBoothIds,
  saveFavoriteBoothIds,
  toggleFavoriteBoothId,
} from '../services/v28FavoriteBooths';
import { findBoothByUrlParam, getBoothSlug } from '../utils/boothSlug';

const V28_WORLD_CACHE_KEY = 'v28_active_world_fast_v2';

function resolveInitialTargetBooth(booths: V28BoothPlacementView[]): V28BoothPlacementView | null {
  if (!booths.length) return null;
  if (typeof window !== 'undefined') {
    try {
      const qs = new URLSearchParams(window.location.search);
      const hashMatch = (window.location.hash || '').match(/^#b=([^&]+)/);
      const rawParam = (qs.get('booth') || (hashMatch ? decodeURIComponent(hashMatch[1]) : '') || '').trim();
      if (rawParam) {
        const matched = findBoothByUrlParam(booths, rawParam);
        if (matched) return matched;
      }
    } catch {
      // ignore
    }
  }
  return booths.find((b) => b.boothId === 'v28-46a2b5-b022') || booths[0] || null;
}

function readCachedFastWorld(): V28ExhibitionVersionDetail | null {
  if (typeof window === 'undefined') return null;
  try {
    const qs = new URLSearchParams(window.location.search);
    if (qs.get('previewVersionId')) return null;
    const raw = window.localStorage.getItem(V28_WORLD_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; world?: V28ExhibitionVersionDetail };
    if (!parsed?.world?.booths?.length) return null;
    if (parsed.savedAt && Date.now() - parsed.savedAt > 86_400_000) return null;
    return parsed.world;
  } catch {
    return null;
  }
}

const foreignProductBlobCache = new Map<string, Blob>();
const foreignProductFetchInFlight = new Map<string, Promise<Blob | null>>();

function fetchAndPredecodeForeignProduct(
  boothId: string,
  productId: string,
  lang: 'en' | 'zh'
): Promise<Blob | null> {
  const key = `fprod:${boothId}:${productId}:${lang}`;
  const cached = foreignProductBlobCache.get(key);
  if (cached) return Promise.resolve(cached);
  const existing = foreignProductFetchInFlight.get(key);
  if (existing) return existing;

  const task = (async () => {
    try {
      const url = `/api/cotab-ai-chat/foreign-product-audio?boothId=${encodeURIComponent(boothId)}&productId=${encodeURIComponent(productId)}&lang=${encodeURIComponent(lang)}`;
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      if (!blob || blob.size < 512) return null;
      foreignProductBlobCache.set(key, blob);
      if (npcWebAudioPlayer.isSupported() && !npcWebAudioPlayer.hasDecoded(key)) {
        void npcWebAudioPlayer.predecodeBlob(key, blob, 1).catch(() => {});
      }
      return blob;
    } catch {
      return null;
    } finally {
      foreignProductFetchInFlight.delete(key);
    }
  })();
  foreignProductFetchInFlight.set(key, task);
  return task;
}

export interface DynamicExhibitionPageProps {
  onOpenAdmin: () => void;
}

const ZERO_JOYSTICK_VECTOR = { x: 0, y: 0 };

export const DynamicExhibitionPage: React.FC<DynamicExhibitionPageProps> = ({ onOpenAdmin }) => {
  const cachedInitWorldRef = useRef<V28ExhibitionVersionDetail | null | undefined>(undefined);
  if (cachedInitWorldRef.current === undefined) {
    cachedInitWorldRef.current = readCachedFastWorld();
  }
  const initialCachedWorld = cachedInitWorldRef.current;
  const initialCachedBooth = initialCachedWorld ? resolveInitialTargetBooth(initialCachedWorld.booths) : null;

  const [world, setWorld] = useState<V28ExhibitionVersionDetail | null>(initialCachedWorld);
  const [loading, setLoading] = useState<boolean>(!initialCachedWorld);
  const [error, setError] = useState<string>('');
  const [initialBoothReady, setInitialBoothReady] = useState<boolean>(false);
  useEffect(() => {
    if (initialBoothReady) return;
    const onReady = () => setInitialBoothReady(true);
    window.addEventListener('v28-focused-booth-ready', onReady);
    // Safety cap so curtain can never stay up if user is in explore/overview or slow network
    const fallbackTimer = window.setTimeout(() => setInitialBoothReady(true), 3600);
    return () => {
      window.removeEventListener('v28-focused-booth-ready', onReady);
      window.clearTimeout(fallbackTimer);
    };
  }, [initialBoothReady]);
  const [cameraMode, setCameraMode] = useState<V28CameraMode>(initialCachedBooth ? 'focus' : 'explore');
  const [firstPersonMode, setFirstPersonMode] = useState<boolean>(false);
  const [cotabImmersiveMode, setCotabImmersiveMode] = useState<boolean>(false);
  const previousExteriorModeRef = useRef<'overview' | 'explore'>('explore');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === 'v' || e.key === 'V') {
        setFirstPersonMode((prev) => {
          const next = !prev;
          if (next) setCameraMode('explore');
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const [focusedBooth, setFocusedBooth] = useState<V28BoothPlacementView | null>(initialCachedBooth);
  const [boothPageIndex, setBoothPageIndex] = useState<number>(0);
  const [guidedTargetBooth, setGuidedTargetBooth] = useState<V28BoothPlacementView | null>(null);
  const [guidedTargetZone, setGuidedTargetZone] = useState<V28ZoneRecord | null>(null);
  const [autoWalkRequest, setAutoWalkRequest] = useState<{
    nonce: number;
    waypoints: RoutePoint[];
  } | null>(null);
  const [navNoticeToast, setNavNoticeToast] = useState<string | null>(null);
  const navNoticeTimerRef = useRef<number | null>(null);
  const [cameraYaw, setCameraYaw] = useState<number>(Math.PI);
  const lastYawUpdateRef = useRef<number>(Math.PI);
  const [npcChatOpen, setNpcChatOpen] = useState<boolean>(false);
  const [chatAnimState, setChatAnimState] = useState<V28NpcAnimState>('idle');
  const [similarDismissed, setSimilarDismissed] = useState<boolean>(false);
  const [directoryOpenNonce, setDirectoryOpenNonce] = useState<number>(0);
  const [onboardingGuideSignal, setOnboardingGuideSignal] = useState<V28OnboardingGuideSignal | null>(null);
  const [replayOnboardingNonce, setReplayOnboardingNonce] = useState<number>(0);

  // Phase 1.1–1.4: Headless Web Audio API NPC consultation state machine (no blocking UI panel)
  const npcSession = useNpcConsultationSession();
  const effectiveNpcAnimState: V28NpcAnimState = npcChatOpen ? chatAnimState : npcSession.animState;
  const isNpcConsultActive =
    npcSession.sessionState === 'SPEAKING' ||
    npcSession.sessionState === 'LOADING' ||
    npcChatOpen;

  const similarBooths = useMemo(
    () => findSimilarBooths(focusedBooth, world?.booths || [], 3),
    [focusedBooth, world?.booths]
  );

  useEffect(() => {
    setBoothPageIndex(0);
  }, [focusedBooth?.boothId, cameraMode]);

  const focusedBoothProducts = useMemo(() => {
    if (!focusedBooth || cameraMode !== 'focus') return [];
    return buildPrototypeBoothProductList(focusedBooth, world);
  }, [focusedBooth, cameraMode, world]);

  const boothPaginationState = useMemo(() => {
    if (!focusedBooth || cameraMode !== 'focus') return null;
    return sliceBoothSlotsForPage(focusedBooth, focusedBoothProducts, boothPageIndex);
  }, [focusedBooth, cameraMode, focusedBoothProducts, boothPageIndex]);

  useEffect(() => {
    if (!boothPaginationState || boothPaginationState.totalPages <= 1) return;
    preloadNextBoothPageImages(focusedBoothProducts, boothPageIndex);
  }, [boothPaginationState, focusedBoothProducts, boothPageIndex]);

  const handleChangeBoothPage = useCallback(
    (nextZeroBased: number) => {
      npcSession.stopSession();
      setSelectedProduct(null);
      setBoothPageIndex(nextZeroBased);
    },
    [npcSession]
  );

  const handleCameraYawChange = useCallback((nextYaw: number) => {
    if (Math.abs(nextYaw - lastYawUpdateRef.current) >= 0.04) {
      lastYawUpdateRef.current = nextYaw;
      setCameraYaw(nextYaw);
    }
  }, []);

  const showNavNotice = useCallback((msg: string) => {
    setNavNoticeToast(msg);
    if (navNoticeTimerRef.current) window.clearTimeout(navNoticeTimerRef.current);
    navNoticeTimerRef.current = window.setTimeout(() => {
      setNavNoticeToast(null);
      navNoticeTimerRef.current = null;
    }, 3200);
  }, []);

  const [favoriteBoothIds, setFavoriteBoothIds] = useState<string[]>(() => loadFavoriteBoothIds());
  const favoriteBoothIdSet = useMemo(() => new Set(favoriteBoothIds), [favoriteBoothIds]);

  const handleToggleFavoriteBooth = useCallback(
    (booth: V28BoothPlacementView) => {
      const boothNumber = Math.max(1, (Number.isFinite(booth.slotIndex) ? Math.floor(booth.slotIndex) : 0) + 1);
      const label = (booth.companyName || booth.boothName || `Gian #${boothNumber}`).trim();
      setFavoriteBoothIds((prev) => {
        const { nextIds, isFavorite } = toggleFavoriteBoothId(prev, booth.boothId);
        saveFavoriteBoothIds(nextIds);
        showNavNotice(
          isFavorite
            ? `♥ Đã ghim Gian #${boothNumber} (${label}) vào danh sách yêu thích`
            : `Đã bỏ ghim Gian #${boothNumber} (${label}) khỏi danh sách yêu thích`
        );
        return nextIds;
      });
    },
    [showNavNotice]
  );

  useEffect(() => {
    return () => {
      if (navNoticeTimerRef.current) window.clearTimeout(navNoticeTimerRef.current);
    };
  }, []);

  const sendTeleportRef = useRef<((x: number, z: number, rotationY: number) => void) | null>(null);

  // Phase 1: Instant Teleport for BOTH "Chỉ đường" buttons and 3D Booth/Zone navigation labels
  const teleportExploreToPoint = useCallback(
    (x: number, z: number, rotationY: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      npcSession.stopSession();
      setFocusedBooth(null);
      setSelectedProduct(null);
      setNpcChatOpen(false);
      setChatAnimState('idle');
      setPlayerTarget(null);
      setAutoWalkRequest(null);
      setGuidedTargetBooth(null);
      setGuidedTargetZone(null);
      setCameraMode('explore');
      previousExteriorModeRef.current = 'explore';
      setTeleportState((prev) => ({
        nonce: prev.nonce + 1,
        pos: { x, z, rotationY },
      }));
      setPlayerPos({ x, z, rotationY });
      sendTeleportRef.current?.(x, z, rotationY);
    },
    [npcSession]
  );

  const warmedImageUrlsRef = useRef<Set<string>>(new Set());
  const warmBoothProductImages = useCallback((booth: V28BoothPlacementView) => {
    if (typeof Image === 'undefined') return;
    for (const slot of booth.slots || []) {
      const url = slot.product?.images?.[0]?.trim();
      if (!url || warmedImageUrlsRef.current.has(url)) continue;
      if (warmedImageUrlsRef.current.size > 120) warmedImageUrlsRef.current.clear();
      warmedImageUrlsRef.current.add(url);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.src = url;
    }
  }, []);

  const handleStartGuideToBooth = useCallback(
    (booth: V28BoothPlacementView) => {
      warmBoothProductImages(booth);
      const tx = booth.approachPoint?.x ?? booth.positionX;
      const tz = booth.approachPoint?.z ?? booth.positionZ;
      const lookRot = Math.atan2(booth.positionX - tx, booth.positionZ - tz);
      teleportExploreToPoint(tx, tz, lookRot);
    },
    [teleportExploreToPoint, warmBoothProductImages]
  );

  // Reset similar-booths dismissal when switching booths or starting a new consultation
  useEffect(() => {
    setSimilarDismissed(false);
  }, [focusedBooth?.boothId, npcSession.sessionState]);

  // Exact V27.5 Visitor Profile identity (sessionStorage: expo_visitor_name & expo_visitor_color)
  const [playerName, setPlayerName] = useState<string>(() => {
    const saved = sessionStorage.getItem('expo_visitor_name');
    if (saved) return saved;
    const generated = `Khách #${Math.floor(100 + Math.random() * 900)}`;
    sessionStorage.setItem('expo_visitor_name', generated);
    return generated;
  });
  const [playerColor, setPlayerColor] = useState<string>(() => {
    const saved = sessionStorage.getItem('expo_visitor_color');
    if (saved && /^#[0-9a-fA-F]{6}$/.test(saved)) return saved;
    const palette = [
      '#0ea5e9',
      '#10b981',
      '#f59e0b',
      '#8b5cf6',
      '#ec4899',
      '#ef4444',
      '#14b8a6',
      '#6366f1',
      '#f97316',
      '#84cc16',
      '#06b6d4',
      '#d946ef',
      '#3b82f6',
      '#eab308',
      '#f43f5e',
      '#22c55e',
    ];
    const picked = palette[Math.floor(Math.random() * palette.length)] || '#0ea5e9';
    sessionStorage.setItem('expo_visitor_color', picked);
    return picked;
  });
  const [selectedProduct, setSelectedProduct] = useState<{
    booth: V28BoothPlacementView;
    product: V28Product;
    slotId: string;
  } | null>(null);
  const [playerTarget, setPlayerTarget] = useState<{ x: number; z: number } | null>(null);
  const [teleportState, setTeleportState] = useState<{
    nonce: number;
    pos: { x: number; z: number; rotationY: number; alignCamera?: boolean } | null;
  }>({ nonce: 0, pos: null });
  const [playerPos, setPlayerPos] = useState<V28PlayerState>({ x: 0, z: 20, rotationY: Math.PI });

  // Phase 1: Clickable 3D Booth Label -> Instant Teleport directly to booth approachPoint (explore mode, no auto-NPC)
  const handleAutoWalkToBooth = useCallback(
    (booth: V28BoothPlacementView) => {
      const tx = booth.approachPoint?.x ?? booth.positionX;
      const tz = booth.approachPoint?.z ?? booth.positionZ;
      if (!Number.isFinite(tx) || !Number.isFinite(tz)) {
        showNavNotice(`Không xác định được vị trí tới ${booth.boothName}.`);
        return;
      }
      const lookRot = Math.atan2(booth.positionX - tx, booth.positionZ - tz);
      teleportExploreToPoint(tx, tz, lookRot);
    },
    [teleportExploreToPoint, showNavNotice]
  );

  // Phase 1: Clickable 3D Zone Label -> Instant Teleport directly to valid zone entrance (explore mode)
  const handleAutoWalkToZone = useCallback(
    (zoneId: string) => {
      if (!world) return;
      const zone = world.zones.find((z) => z.id === zoneId);
      if (!zone) return;
      const route = computeGuidedZoneRoute(world, playerPos, zone);
      const dest = route.destinationPoint;
      if (!Number.isFinite(dest.x) || !Number.isFinite(dest.z)) {
        showNavNotice(`Không xác định được lối vào Khu ${zone.code}.`);
        return;
      }
      const zcx = zone.bounds ? (zone.bounds.minX + zone.bounds.maxX) / 2 : dest.x;
      const zcz = zone.bounds ? (zone.bounds.minZ + zone.bounds.maxZ) / 2 : dest.z;
      const lookRot = Math.hypot(zcx - dest.x, zcz - dest.z) > 0.2 ? Math.atan2(zcx - dest.x, zcz - dest.z) : Math.PI;
      teleportExploreToPoint(dest.x, dest.z, lookRot);
    },
    [world, playerPos, teleportExploreToPoint, showNavNotice]
  );

  const handleClearAutoWalkAndGuide = useCallback(() => {
    setAutoWalkRequest(null);
    setGuidedTargetBooth(null);
    setGuidedTargetZone(null);
  }, []);

  // Phase 2.3 & H3: Collision-free 3D guided route along world.walkwayGraph (Booth or Zone)
  const guidedRoute = useMemo(() => {
    if (!world || !guidedTargetBooth) return null;
    return computeGuidedRoute(world, playerPos, guidedTargetBooth);
  }, [world, guidedTargetBooth, playerPos]);

  const guidedZoneRoute = useMemo(() => {
    if (!world || !guidedTargetZone) return null;
    return computeGuidedZoneRoute(world, playerPos, guidedTargetZone);
  }, [world, guidedTargetZone, playerPos]);

  const activeNavWaypoints = useMemo<RoutePoint[] | null>(() => {
    if (guidedRoute && guidedRoute.waypoints.length >= 2) return guidedRoute.waypoints;
    if (guidedZoneRoute && guidedZoneRoute.waypoints.length >= 2) return guidedZoneRoute.waypoints;
    if (autoWalkRequest && autoWalkRequest.waypoints.length >= 2) return autoWalkRequest.waypoints;
    return null;
  }, [guidedRoute, guidedZoneRoute, autoWalkRequest]);

  // Auto-complete manual guided route when visitor walks manually within 4.0m of target booth approachPoint
  useEffect(() => {
    if (!guidedTargetBooth || autoWalkRequest) return;
    const tx = guidedTargetBooth.approachPoint?.x ?? guidedTargetBooth.positionX;
    const tz = guidedTargetBooth.approachPoint?.z ?? guidedTargetBooth.positionZ;
    if (Math.hypot(playerPos.x - tx, playerPos.z - tz) <= 4.0) {
      setGuidedTargetBooth(null);
    }
  }, [guidedTargetBooth, autoWalkRequest, playerPos.x, playerPos.z]);
  const joystickVecRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const floatingJoystickRef = useRef<FloatingJoystickOverlayHandle | null>(null);
  const [zoomRequest, setZoomRequest] = useState<{ delta: number; nonce: number }>({ delta: 0, nonce: 0 });
  const [viewport, setViewport] = useState<V28ViewportInfo>(() =>
    classifyV28Viewport(window.innerWidth, window.innerHeight, detectTouchCapable())
  );
  const isMobilePortrait = viewport.isMobilePortrait;
  const isMobileViewport = viewport.isMobileViewport;
  const [graphicsQuality, setGraphicsQuality] = useState<V28GraphicsQualityMode>(() => {
    const saved = localStorage.getItem('v28_graphics_quality');
    if (saved === 'performance' || saved === 'quality' || saved === 'auto') return saved;
    return 'auto';
  });
  const [boothLodMap, setBoothLodMap] = useState<Record<string, BoothLodTier>>({});
  const lodMapRef = useRef<Record<string, BoothLodTier>>({});

  // Phase 4: Server-Verified Visitor Journey Tracking (never fakes visited; server DB is source of truth)
  const [visitedBoothIds, setVisitedBoothIds] = useState<Set<string>>(() => new Set());
  const [journeyStatus, setJourneyStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [rewardStatus, setRewardStatus] = useState<V28VisitorRewardStatusResponse | null>(null);
  const visitedBoothIdsRef = useRef<Set<string>>(new Set());
  const inFlightVisitBoothsRef = useRef<Set<string>>(new Set());
  const journeyChannelRef = useRef<BroadcastChannel | null>(null);
  const activeEngagementRef = useRef<{
    boothId: string;
    versionId: string;
    token: string;
    startedAt: number;
    minDwellFocusMs: number;
    minDwellInteractMs: number;
  } | null>(null);
  const [engagementReadyNonce, setEngagementReadyNonce] = useState<number>(0);

  const handleChangeGraphicsQuality = useCallback((mode: V28GraphicsQualityMode) => {
    setGraphicsQuality(mode);
    try {
      localStorage.setItem('v28_graphics_quality', mode);
    } catch {
      // ignore storage error
    }
  }, []);

  // Recompute 3-Ring Spatial Streaming LOD map with staggered mount queue on movement/camera/focus change
  const lastLodAnchorRef = useRef<{ x: number; z: number; mode: string; boothId: string | null } | null>(null);
  useEffect(() => {
    if (!world) return;
    const profile = resolveV28GraphicsProfile(graphicsQuality, isMobileViewport);
    const thresholds = profile.streamingThresholds;
    const anchorX = focusedBooth ? focusedBooth.positionX : playerPos.x;
    const anchorZ = focusedBooth ? focusedBooth.positionZ : playerPos.z;
    const focusId = focusedBooth?.boothId ?? null;
    const prevAnchor = lastLodAnchorRef.current;
    if (
      prevAnchor &&
      prevAnchor.mode === cameraMode &&
      prevAnchor.boothId === focusId &&
      Math.hypot(anchorX - prevAnchor.x, anchorZ - prevAnchor.z) < 2.5
    ) {
      return;
    }
    lastLodAnchorRef.current = { x: anchorX, z: anchorZ, mode: cameraMode, boothId: focusId };

    const tickStreaming = (): boolean => {
      const prev = lodMapRef.current;
      const next = computeStreamingLodMap({
        booths: world.booths,
        anchorX,
        anchorZ,
        cameraMode,
        focusedBoothId: focusId,
        prevLodMap: prev,
        thresholds,
        maxPromotionsPerTick: 1,
      });
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      let changed = prevKeys.length !== nextKeys.length;
      if (!changed) {
        for (const k of nextKeys) {
          if (prev[k] !== next[k]) {
            changed = true;
            break;
          }
        }
      }
      if (changed) {
        lodMapRef.current = next;
        setBoothLodMap(next);
      }
      return changed;
    };

    const didChange = tickStreaming();
    if (!didChange) return;
    // Follow-up tick to drain staggered mount queue smoothly without frame spikes
    const timer = window.setTimeout(tickStreaming, cameraMode === 'focus' ? 350 : 220);
    return () => window.clearTimeout(timer);
  }, [world, playerPos.x, playerPos.z, cameraMode, focusedBooth, isMobileViewport, graphicsQuality]);

  const previewVersionId = new URLSearchParams(window.location.search).get('previewVersionId');

  useEffect(() => {
    const onResize = () => {
      setViewport(classifyV28Viewport(window.innerWidth, window.innerHeight, detectTouchCapable()));
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const hasLoadedWorldRef = useRef<boolean>(false);

  const loadActiveWorld = useCallback(async (bypassCache = false) => {
    // V28-AUDIT-024: Only show full-page loader on initial load so live reload NEVER unmounts WebGL <Canvas>!
    if (!hasLoadedWorldRef.current && !cachedInitWorldRef.current) {
      setLoading(true);
    }
    setError('');
    try {
      let rawLoaded: V28ExhibitionVersionDetail | null = null;
      if (!previewVersionId && !bypassCache) {
        try {
          const fastResp = await fetch('/api/cotab-ai-chat/world-fast', { headers: { Accept: 'application/json' } });
          if (fastResp.ok) {
            const fastJson = (await fastResp.json()) as { world?: V28ExhibitionVersionDetail };
            if (fastJson?.world?.booths?.length) {
              rawLoaded = fastJson.world;
            }
          }
        } catch {
          // fallback to Render API below
        }
      }
      if (!rawLoaded) {
        const res = await v28Api.getActiveWorld(previewVersionId, bypassCache);
        rawLoaded = res.world;
      }
      const demoAgriRequested =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('demoAgri') === '1';
      const overlaid = demoAgriRequested
        ? applyAgriDemoShowcaseOverlay(rawLoaded).world
        : rawLoaded;
      // Only show booths that have an assigned company in the 3D exhibition world
      const baseLoaded = previewVersionId
        ? overlaid
        : {
            ...overlaid,
            booths: overlaid.booths.filter((b) => Boolean(b.companyId && b.companyId.trim())),
          };
      const loaded = {
        ...baseLoaded,
        booths: baseLoaded.booths.map((b) =>
          b.boothId === 'v28-46a2b5-b022'
            ? {
                ...b,
                boothName: 'CLB Doanh nghiệp Nông nghiệp Nhiệt đới (COTAB)',
                companyName: 'CLB Doanh nghiệp Nông nghiệp Nhiệt đới (COTAB)',
                companyId: 'company-cotab',
                category: 'Nông nghiệp',
                color: '#15803d',
                contactUrl: 'https://cotabvn.com/',
                tagline: 'Kết nối – Hợp tác – Phát triển bền vững',
                description:
                  'Câu lạc bộ Doanh nghiệp Nông nghiệp Nhiệt đới (COTAB) – Kết nối giao thương, xúc tiến thương mại B2B, chuỗi giá trị trái cây nhiệt đới & xuất khẩu bền vững (https://cotabvn.com/).',
              }
            : b
        ).sort((a, b) => {
          const aCotab = a.boothId === 'v28-46a2b5-b022' ? 1 : 0;
          const bCotab = b.boothId === 'v28-46a2b5-b022' ? 1 : 0;
          if (aCotab !== bCotab) return bCotab - aCotab;
          const aHasProd = (a.slots || []).some((sl) => Boolean(sl.product)) ? 1 : 0;
          const bHasProd = (b.slots || []).some((sl) => Boolean(sl.product)) ? 1 : 0;
          if (aHasProd !== bHasProd) return bHasProd - aHasProd;
          const siA = Number.isFinite(a.slotIndex) ? a.slotIndex : 0;
          const siB = Number.isFinite(b.slotIndex) ? b.slotIndex : 0;
          return siA - siB;
        }),
        spawnPoint: {
          x: -6.5,
          z: 62.0,
          rotationY: -0.45,
        },
      };
      if (!previewVersionId && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            V28_WORLD_CACHE_KEY,
            JSON.stringify({ savedAt: Date.now(), world: loaded })
          );
        } catch {
          // ignore storage quota errors
        }
      }
      const isInitial = !hasLoadedWorldRef.current;
      hasLoadedWorldRef.current = true;
      setWorld(loaded);
      if (isInitial) {
        const targetBooth = resolveInitialTargetBooth(loaded.booths);
        if (targetBooth) {
          const lookRot = Math.atan2(
            targetBooth.positionX - targetBooth.approachPoint.x,
            targetBooth.positionZ - targetBooth.approachPoint.z
          );
          setPlayerPos({
            x: targetBooth.approachPoint.x,
            z: targetBooth.approachPoint.z,
            rotationY: lookRot,
          });
          setFocusedBooth((prev) => prev || targetBooth);
          setCameraMode((prev) => (prev === 'overview' ? prev : 'focus'));
        } else {
          setPlayerPos({
            x: loaded.spawnPoint.x,
            z: loaded.spawnPoint.z,
            rotationY: loaded.spawnPoint.rotationY,
          });
        }
      } else {
        // Reconcile focused booth & product against refreshed layout
        setFocusedBooth((prev) => {
          if (!prev) return null;
          const next = loaded.booths.find((b) => b.boothId === prev.boothId) || null;
          if (!next) {
            npcSession.stopSession();
            setNpcChatOpen(false);
            setChatAnimState('idle');
            setCameraMode((cm) => (cm === 'focus' ? 'explore' : cm));
          }
          return next;
        });
        setSelectedProduct((prev) => {
          if (!prev) return null;
          const nextBooth = loaded.booths.find((b) => b.boothId === prev.booth.boothId);
          const nextSlot = nextBooth?.slots.find((s) => s.slotId === prev.slotId);
          return nextBooth && nextSlot?.product
            ? { booth: nextBooth, product: nextSlot.product, slotId: prev.slotId }
            : null;
        });
      }
    } catch (e) {
      setError((e as Error).message || 'Không thể tải dữ liệu triển lãm V28.');
    } finally {
      setLoading(false);
    }
  }, [previewVersionId]);

  useEffect(() => {
    loadActiveWorld();
  }, [loadActiveWorld]);

  // Global first-gesture AudioContext unlock for mobile browsers & Zalo WebView
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const unlockOnce = () => {
      npcWebAudioPlayer.unlockFromUserGesture();
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('click', unlockOnce);
    };
    window.addEventListener('touchstart', unlockOnce, { passive: true });
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('click', unlockOnce, { passive: true });
    return () => {
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('click', unlockOnce);
    };
  }, []);

  // Auto-sync booth liveConfig (Facebook / TikTok / AI Live / Backdrop) in 3D world without full page reload
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const syncLiveBoothConfigs = async () => {
      if (cancelled || inFlight || !hasLoadedWorldRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      inFlight = true;
      try {
        const { world: fresh } = await v28Api.getActiveWorld(previewVersionId, true);
        if (cancelled || !fresh?.booths) return;
        const freshMap = new Map(fresh.booths.map((b) => [b.boothId, b.liveConfig]));
        setWorld((prev) => {
          if (!prev) return prev;
          let changed = false;
          const nextEnvTheme = fresh.environmentTheme || 'indoor_hall';
          if ((prev.environmentTheme || 'indoor_hall') !== nextEnvTheme) {
            changed = true;
          }
          const nextBooths = prev.booths.map((b) => {
            const nextCfg = freshMap.get(b.boothId);
            if (JSON.stringify(b.liveConfig ?? null) !== JSON.stringify(nextCfg ?? null)) {
              changed = true;
              return { ...b, liveConfig: nextCfg };
            }
            return b;
          });
          return changed ? { ...prev, environmentTheme: nextEnvTheme, booths: nextBooths } : prev;
        });
        setFocusedBooth((prev) => {
          if (!prev) return prev;
          const nextCfg = freshMap.get(prev.boothId);
          if (JSON.stringify(prev.liveConfig ?? null) !== JSON.stringify(nextCfg ?? null)) {
            return { ...prev, liveConfig: nextCfg };
          }
          return prev;
        });
      } catch {
        // ignore transient background sync error
      } finally {
        inFlight = false;
      }
    };

    const onVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void syncLiveBoothConfigs();
      }
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('v28_live_config_sync');
      bc.onmessage = () => {
        void syncLiveBoothConfigs();
      };
    }
    const timer = window.setInterval(() => {
      void syncLiveBoothConfigs();
    }, 5_000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      bc?.close();
      window.clearInterval(timer);
    };
  }, [previewVersionId]);

  // Controlled cache-only Piper WASM prewarm AFTER World 3D has loaded:
  // ONLY warms the worker if the model is ALREADY cached in CacheStorage (0 network bytes for non-NPC visitors!)
  useEffect(() => {
    if (loading || !world) return;
    if (!shouldAllowPiperBackgroundPrewarm().allowed) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void v28Api
        .getAiStatus()
        .then((st) => {
          const liveTts = Boolean((st as { liveTtsConfigured?: boolean }).liveTtsConfigured);
          setCachedLiveTtsConfigured(liveTts);
          if (cancelled || liveTts) return;
          void piperBrowserTts.prewarmInBackground({ cacheOnly: true });
        })
        .catch(() => {
          if (!cancelled) {
            void piperBrowserTts.prewarmInBackground({ cacheOnly: true });
          }
        });
    }, 4000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loading, world]);

  // P1 Smart Preloading (ONLY active when NPC_TTS_MODE === 'hybrid'; 0 bytes in 'legacy' mode):
  // 1) After World 3D finishes loading, warm manifest (~5 KB) + 2 tiny shared opening clips (~167 KB, 0 MB ONNX)
  //    so even an immediate click without waiting for Focus preload starts speech right away.
  useEffect(() => {
    if (loading || !world) return;
    if (resolveNpcTtsMode() !== 'hybrid') return;
    if (!shouldAllowHybridPreload().allowed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void npcHybridTtsEngine.warmManifest().then((ok) => {
        if (!ok || controller.signal.aborted) return;
        void npcHybridTtsEngine.preloadChunks(
          [
            'Xin chào quý khách đến.',
            'Xin chào quý khách đến với gian hàng CELLPHONES.',
          ],
          { signal: controller.signal, maxConcurrency: 2, maxChunks: 2 }
        );
      });
    }, 1200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [loading, world]);

  // Phase 1.7.3: Deferred background prewarm of Piper Worker + ONNX session after 3D exhibition is ready
  useEffect(() => {
    if (loading || !world) return;
    if (!shouldAllowHybridPreload().allowed) return;
    const timer = window.setTimeout(() => {
      void npcHybridTtsEngine.warmManifest().catch(() => false);
      void import('../services/hybridTtsAdapter')
        .then(({ piperBrowserTts, shouldAllowPiperBackgroundPrewarm }) => {
          if (shouldAllowPiperBackgroundPrewarm().allowed) {
            void piperBrowserTts.prewarmInBackground().catch(() => false);
          }
        })
        .catch(() => { });
    }, 3500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [loading, world]);

  // Phase 6.1: Non-blocking post-world-ready Dual Voice warm-up (max 2 clips: welcome + nearest booth welcome).
  // Reuses existing single AudioContext & DualVoicePreloadScheduler, gated by PredictiveResourceGovernor,
  // so IndexedDB open + first browser MP3 decode happen off the critical click path without blocking 3D init.
  useEffect(() => {
    if (loading || !world) return;
    if (!globalVoiceManager.isDualVoiceStrictMode()) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      if (!predictiveResourceGovernor.canRunBackgroundJob().allowed) return;

      const voice = globalVoiceManager.getSelectedVoice();
      void Promise.all([
        import('../services/npcAudioFirstService'),
        import('../services/npcWebAudioPlayer'),
      ])
        .then(async ([{ npcAudioFirstService }, { npcWebAudioPlayer }]) => {
          if (controller.signal.aborted || !predictiveResourceGovernor.canRunBackgroundJob().allowed) {
            return;
          }
          const welcomeResolved = await npcAudioFirstService.tryResolvePreexistingEntityAudio({
            entityType: 'welcome',
            entityId: 'welcome',
            logicalVoiceId: voice,
            signal: controller.signal,
          });
          if (welcomeResolved && !controller.signal.aborted && npcWebAudioPlayer.isSupported()) {
            await npcWebAudioPlayer.predecodeBlob(welcomeResolved.cacheKey, welcomeResolved.blob, 2);
          }

          if (controller.signal.aborted || !world.booths || world.booths.length === 0) return;
          const startX = 0;
          const startZ = 0;
          let nearest: V28BoothPlacementView | null = null;
          let minDist = Infinity;
          for (const b of world.booths) {
            const d = Math.hypot(b.positionX - startX, b.positionZ - startZ);
            if (d < minDist) {
              minDist = d;
              nearest = b;
            }
          }
          if (nearest) {
            dualVoicePreloadScheduler.enqueue({
              id: `p3:world-ready:${nearest.boothId}:${voice}`,
              boothId: nearest.boothId,
              logicalVoiceId: voice,
              priority: 3,
              slotKeys: ['welcome'],
              predecode: true,
            });
          }
        })
        .catch(() => { });
    }, 1200);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [loading, world]);

  // Phase 6.1: Read-only audio lifecycle telemetry hook for hardware QA & soak verification
  // Eagerly preload COTAB flagship GLB in parallel with world API so mobile never sees a 3-4s pop-in
  useEffect(() => {
    void import('../scene/v28/v28BoothAssets')
      .then(({ loadV28CustomBoothGlb }) => loadV28CustomBoothGlb('/models/booths/cotab_flagship_booth.glb'))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let disposed = false;
    void Promise.all([
      import('../services/npcWebAudioPlayer'),
      import('../services/npcAudioFirstService'),
      import('../services/persistentAudioCache'),
    ]).then(([{ npcWebAudioPlayer }, { npcAudioFirstService }, { persistentAudioCache }]) => {
      if (disposed) return;
      (window as unknown as Record<string, unknown>).__V28_AUDIO_DEBUG__ = {
        getSnapshot: () => ({
          voice: globalVoiceManager.getSnapshot(),
          player: npcWebAudioPlayer.getDebugState(),
          playerMemory: npcWebAudioPlayer.getMemoryStats(),
          audioService: npcAudioFirstService.getMetrics(),
          preloadScheduler: dualVoicePreloadScheduler.getStats(),
          idbCache: persistentAudioCache.getStats(),
        }),
        services: {
          globalVoiceManager,
          npcWebAudioPlayer,
          npcAudioFirstService,
          dualVoicePreloadScheduler,
          persistentAudioCache,
        },
      };
    });
    return () => {
      disposed = true;
    };
  }, []);

  // 2) When visitor focuses a booth, selectively preload that booth's opening consultation audio (cancellable on booth switch, 0 auto-play):
  //    - Supertonic 3 active: pre-synthesizes the opening Greeting chunks so clicking "Nghe tư vấn" / NPC starts with 0ms wait!
  //    - Hybrid mode: preloads manifest-verified WAV chunks.
  useEffect(() => {
    if (!focusedBooth || cameraMode !== 'focus') return;
    if (globalVoiceManager.isDualVoiceStrictMode()) {
      const voice = globalVoiceManager.getSelectedVoice();
      dualVoicePreloadScheduler.enqueue({
        id: `p1:${focusedBooth.boothId}:${voice}`,
        boothId: focusedBooth.boothId,
        logicalVoiceId: voice,
        priority: 1,
        slotKeys: ['welcome', 'company_intro'],
        predecode: true,
      });
      // P2: Preload at most 1 nearest adjacent booth welcome greeting
      if (world?.booths && world.booths.length > 1) {
        let nearest: V28BoothPlacementView | null = null;
        let minDist = Infinity;
        for (const b of world.booths) {
          if (b.boothId === focusedBooth.boothId) continue;
          const d = Math.hypot(b.positionX - focusedBooth.positionX, b.positionZ - focusedBooth.positionZ);
          if (d < minDist) {
            minDist = d;
            nearest = b;
          }
        }
        if (nearest) {
          dualVoicePreloadScheduler.enqueue({
            id: `p2:${nearest.boothId}:${voice}`,
            boothId: nearest.boothId,
            logicalVoiceId: voice,
            priority: 2,
            slotKeys: ['welcome'],
            predecode: true,
          });
        }
      }
      return () => {
        dualVoicePreloadScheduler.cancelAll();
      };
    }
    if (!shouldAllowHybridPreload().allowed) return;

    const controller = new AbortController();
    const runPredictiveProductOpeningPreSynth = async (triggerSource: string, attempt = 0) => {
      if (!resolvePredictivePreSynthEnabled() || controller.signal.aborted) return;
      // Task 1 Safety Policy: Single-threaded WASM (non-crossOriginIsolated) cannot preempt an active
      // 4-7s ONNX inference, which can block foreground clicks up to ~4.6s. Skip speculative booth_focus
      // synthesis unless explicitly opted in via ?predictiveTts=on.
      const explicitlyOptedIn =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('predictiveTts')?.toLowerCase() === 'on';
      const isSingleThreadWasm = typeof window !== 'undefined' && !window.crossOriginIsolated;
      const isCompactViewport = typeof window !== 'undefined' && window.innerWidth < 768;
      if (!explicitlyOptedIn && (isSingleThreadWasm || isCompactViewport)) {
        return;
      }
      const modelReadyOrCached =
        piperBrowserTts.isModelReady() || (await hasCachedPiperModelInBrowser());
      if (!modelReadyOrCached || controller.signal.aborted) return;
      const gov = predictiveResourceGovernor.canRunBackgroundJob();
      if (!gov.allowed) {
        if (
          attempt < 3 &&
          (gov.reason === 'user_moving' ||
            gov.reason === 'frame_spike_cooldown' ||
            gov.reason === 'foreground_active')
        ) {
          window.setTimeout(() => {
            if (!controller.signal.aborted) {
              void runPredictiveProductOpeningPreSynth(triggerSource, attempt + 1);
            }
          }, 1500);
        }
        return;
      }
      const maxProducts = 1;

      const productFirstChunks: string[] = [];
      for (const sl of focusedBooth.slots) {
        if (!sl.product || productFirstChunks.length >= maxProducts) continue;
        const pSteps = buildProductConsultationSteps(focusedBooth, sl.product, sl.slotId);
        const firstText = pSteps[0]?.fallbackText;
        if (!firstText) continue;
        const plan = buildPiperStepPlanFromDisplayText(firstText);
        const openingChunk = plan.chunks[0];
        if (!openingChunk) continue;
        if (await npcHybridTtsEngine.hasPregenEntry(openingChunk)) continue;
        productFirstChunks.push(openingChunk);
      }

      if (productFirstChunks.length > 0 && !controller.signal.aborted) {
        void piperBrowserTts.preSynthesizeChunks({
          chunks: productFirstChunks,
          priority: 2,
          triggerSource,
          signal: controller.signal,
          maxChunks: maxProducts,
        });
      }
    };

    if (resolveNpcTtsProvider() === 'supertonic' && !supertonicTtsAdapter.isCircuitOpen()) {
      const steps = buildBoothConsultationSteps(focusedBooth);
      const openingSteps = steps.slice(0, 2); // Greeting + Product #1 opening
      const voicePreset = resolveSupertonicVoicePreset();
      const speed = resolveSupertonicSpeed();
      const openingChunks = openingSteps
        .flatMap((st) => buildSupertonicStepChunks(st.naturalSpeechText || st.fallbackText))
        .slice(0, 3);
      void (async () => {
        const stReady = await supertonicTtsAdapter.ensureServerReady(controller.signal);
        if (!stReady || controller.signal.aborted) {
          if (resolveNpcTtsMode() === 'hybrid' && !controller.signal.aborted) {
            const chunks = extractBoothConsultationChunks(focusedBooth);
            void npcHybridTtsEngine.preloadChunks(chunks, {
              signal: controller.signal,
              maxConcurrency: 2,
              maxChunks: 40,
            });
          }
          await runPredictiveProductOpeningPreSynth('booth_focus');
          return;
        }
        for (const ch of openingChunks) {
          if (controller.signal.aborted || supertonicTtsAdapter.isCircuitOpen()) break;
          await supertonicTtsAdapter
            .trySynthesizeChunk(ch, {
              voicePreset,
              speed,
              signal: controller.signal,
            })
            .catch(() => null);
        }
      })();
    } else if (resolveNpcTtsMode() === 'hybrid') {
      const chunks = extractBoothConsultationChunks(focusedBooth);
      void npcHybridTtsEngine.preloadChunks(chunks, {
        signal: controller.signal,
        maxConcurrency: 2,
        maxChunks: 40,
      });
      void runPredictiveProductOpeningPreSynth('booth_focus');
    } else {
      void runPredictiveProductOpeningPreSynth('booth_focus');
    }

    return () => {
      controller.abort();
    };
  }, [focusedBooth, cameraMode, world]);

  // Phase 4: Hydrate server-verified visitor journey on world load & sync across browser tabs
  useEffect(() => {
    if (!world?.versionId) return;
    let cancelled = false;
    setJourneyStatus('loading');

    const loadJourney = async () => {
      try {
        const journey = await v28VisitorApi.getJourney(world.versionId);
        if (cancelled) return;
        const nextSet = new Set(journey.visitedBoothIds);
        visitedBoothIdsRef.current = nextSet;
        setVisitedBoothIds(nextSet);
        setJourneyStatus('ready');
        try {
          const rw = await v28RewardApi.getVisitorRewardStatus(world.versionId);
          if (!cancelled) setRewardStatus(rw);
        } catch {
          // ignore non-blocking reward status error
        }
      } catch {
        if (!cancelled) {
          setJourneyStatus('error');
        }
      }
    };

    void loadJourney();

    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('v28-visitor-journey');
      journeyChannelRef.current = ch;
      ch.onmessage = (ev) => {
        const msg = ev.data as { versionId?: string; visitedBoothIds?: string[] } | null;
        if (!msg || msg.versionId !== world.versionId || !Array.isArray(msg.visitedBoothIds)) return;
        const merged = new Set(msg.visitedBoothIds);
        visitedBoothIdsRef.current = merged;
        setVisitedBoothIds(merged);
        setJourneyStatus('ready');
      };
    } catch {
      // BroadcastChannel not supported
    }

    return () => {
      cancelled = true;
      journeyChannelRef.current = null;
      try {
        ch?.close();
      } catch {
        // ignore
      }
    };
  }, [world?.versionId]);

  const submitVerifiedVisit = useCallback(
    async (
      booth: V28BoothPlacementView,
      interactionType: V28VisitorInteractionType,
      engagementToken: string
    ) => {
      if (!world?.versionId) return;
      if (visitedBoothIdsRef.current.has(booth.boothId)) return;
      if (inFlightVisitBoothsRef.current.has(booth.boothId)) return;
      if (!engagementToken) return;

      const ap = booth.approachPoint;
      if (!ap || !Number.isFinite(ap.x) || !Number.isFinite(ap.z)) return;
      // Client-side pre-filter (server enforces authoritative Socket.IO proximity & dwell independently)
      const dist = Math.hypot(playerPos.x - ap.x, playerPos.z - ap.z);
      if (dist > 12.0) return;

      inFlightVisitBoothsRef.current.add(booth.boothId);
      try {
        const res = await v28VisitorApi.recordVisit({
          versionId: world.versionId,
          boothId: booth.boothId,
          interactionType,
          engagementToken,
        });
        const nextSet = new Set(res.visitedBoothIds);
        visitedBoothIdsRef.current = nextSet;
        setVisitedBoothIds(nextSet);
        setJourneyStatus('ready');
        void v28RewardApi
          .getVisitorRewardStatus(world.versionId)
          .then((rw) => setRewardStatus(rw))
          .catch(() => undefined);
        try {
          journeyChannelRef.current?.postMessage({
            versionId: world.versionId,
            visitedBoothIds: res.visitedBoothIds,
          });
        } catch {
          // ignore
        }
      } catch {
        // Server rejected (e.g. out of range, dwell too short, cooldown/rate-limited, offline): NEVER increment client count!
      } finally {
        inFlightVisitBoothsRef.current.delete(booth.boothId);
      }
    },
    [world?.versionId, playerPos.x, playerPos.z]
  );

  const activeVersionIdRef = useRef<string | null>(null);
  activeVersionIdRef.current = world?.versionId ?? null;

  const refreshRewardStatusOnly = useCallback(async () => {
    const vid = activeVersionIdRef.current;
    if (!vid) return;
    try {
      const rw = await v28RewardApi.getVisitorRewardStatus(vid);
      setRewardStatus(rw);
    } catch {
      // ignore non-blocking reward status refresh error
    }
  }, []);

  // Listen for instant cross-tab V28 Admin sync (Publish / Slot Update / Empty Booth Removal / Reward Policy)
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('v28-expo-sync');
      ch.onmessage = (ev) => {
        const msg = ev.data as { reason?: string } | null;
        if (msg?.reason === 'reward_policy_updated') {
          void refreshRewardStatusOnly();
          return;
        }
        void loadActiveWorld(true);
        void refreshRewardStatusOnly();
      };
    } catch {
      // BroadcastChannel not supported
    }
    return () => {
      try {
        ch?.close();
      } catch {
        // ignore
      }
    };
  }, [loadActiveWorld, refreshRewardStatusOnly]);

  const { remoteAvatars, onlineCount, overflowCount, sendMove, sendTeleport, sendProfile, bindVisitorToken } =
    useV28SpatialRealtime({
      versionId: world?.versionId ?? null,
      isMobilePortrait,
      onLayoutChanged: () => {
        void loadActiveWorld(true);
        void refreshRewardStatusOnly();
      },
      onAssignedColor: (assignedColor) => {
        setPlayerColor(assignedColor);
        sessionStorage.setItem('expo_visitor_color', assignedColor);
      },
      onAssignedSpawn: (assignedPos) => {
        if (!world) return;
        const distFromSpawn = Math.hypot(
          assignedPos.x - world.spawnPoint.x,
          assignedPos.z - world.spawnPoint.z
        );
        if (distFromSpawn < 0.05) return;
        setPlayerPos({
          x: assignedPos.x,
          z: assignedPos.z,
          rotationY: assignedPos.rotationY,
        });
        setTeleportState((prev) => ({
          nonce: prev.nonce + 1,
          pos: {
            x: assignedPos.x,
            z: assignedPos.z,
            rotationY: assignedPos.rotationY,
            alignCamera: true,
          },
        }));
      },
    });
  sendTeleportRef.current = sendTeleport;

  // Phase 4 Security Hardening: Bind authenticated visitorToken to `/v28-dynamic` socket once journey session is ready
  useEffect(() => {
    if (journeyStatus !== 'ready') return;
    const token = getStoredVisitorToken();
    if (token) {
      bindVisitorToken(token);
    }
  }, [journeyStatus, bindVisitorToken]);

  // Step 1 of Server-Verified Visit Proof: Start server-timed engagement when focusing an unvisited booth
  useEffect(() => {
    if (!world?.versionId || cameraMode !== 'focus' || !focusedBooth) {
      activeEngagementRef.current = null;
      return;
    }
    if (previewVersionId || visitedBoothIdsRef.current.has(focusedBooth.boothId)) {
      activeEngagementRef.current = null;
      return;
    }

    let cancelled = false;
    const targetVersionId = world.versionId;
    const targetBoothId = focusedBooth.boothId;

    const beginEngagement = async () => {
      const tok = getStoredVisitorToken();
      if (tok) bindVisitorToken(tok);
      // Small grace delay so in-flight v28:teleport / v28:move reaches server before /engage proximity check
      await new Promise((r) => window.setTimeout(r, 150));
      if (cancelled) return;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const eng = await v28VisitorApi.startVisitEngagement({
            versionId: targetVersionId,
            boothId: targetBoothId,
          });
          if (cancelled) return;
          activeEngagementRef.current = {
            boothId: targetBoothId,
            versionId: targetVersionId,
            token: eng.engagementToken,
            startedAt: Date.now(),
            minDwellFocusMs: eng.minDwellFocusMs,
            minDwellInteractMs: eng.minDwellInteractMs,
          };
          setEngagementReadyNonce((n) => n + 1);
          return;
        } catch {
          if (cancelled || attempt === 1) return;
          await new Promise((r) => window.setTimeout(r, 300));
        }
      }
    };

    void beginEngagement();
    return () => {
      cancelled = true;
      if (activeEngagementRef.current?.boothId === targetBoothId) {
        activeEngagementRef.current = null;
      }
    };
  }, [world?.versionId, cameraMode, focusedBooth?.boothId, bindVisitorToken]);

  // Step 2 of Server-Verified Visit Proof: Complete visit ONLY after server-verified engagement + dwell time
  useEffect(() => {
    if (!world || cameraMode !== 'focus' || !focusedBooth) return;
    if (visitedBoothIdsRef.current.has(focusedBooth.boothId)) return;

    const eng = activeEngagementRef.current;
    if (!eng || eng.boothId !== focusedBooth.boothId || eng.versionId !== world.versionId) {
      return;
    }

    const elapsed = Date.now() - eng.startedAt;
    if (selectedProduct && selectedProduct.booth.boothId === focusedBooth.boothId) {
      const waitMs = Math.max(0, eng.minDwellInteractMs + 60 - elapsed);
      const timer = window.setTimeout(() => {
        void submitVerifiedVisit(focusedBooth, 'product_inspect', eng.token);
      }, waitMs);
      return () => window.clearTimeout(timer);
    }
    if (isNpcConsultActive) {
      const waitMs = Math.max(0, eng.minDwellInteractMs + 60 - elapsed);
      const timer = window.setTimeout(() => {
        void submitVerifiedVisit(focusedBooth, 'npc_consult', eng.token);
      }, waitMs);
      return () => window.clearTimeout(timer);
    }

    const waitMs = Math.max(0, eng.minDwellFocusMs + 100 - elapsed);
    const dwellTimer = window.setTimeout(() => {
      void submitVerifiedVisit(focusedBooth, 'booth_focus', eng.token);
    }, waitMs);
    return () => window.clearTimeout(dwellTimer);
  }, [
    world,
    cameraMode,
    focusedBooth,
    selectedProduct,
    isNpcConsultActive,
    engagementReadyNonce,
    submitVerifiedVisit,
  ]);

  const handleUpdateVisitorProfile = useCallback(
    (nextName: string, nextColor: string) => {
      const cleaned = nextName.trim().slice(0, 32);
      if (!cleaned) return;
      setPlayerName(cleaned);
      setPlayerColor(nextColor);
      sessionStorage.setItem('expo_visitor_name', cleaned);
      sessionStorage.setItem('expo_visitor_color', nextColor);
      sessionStorage.setItem('expo_visitor_color_custom', '1');
      sendProfile(cleaned, nextColor);
    },
    [sendProfile]
  );

  const moveAvatarToBoothIfFar = useCallback(
    (booth: V28BoothPlacementView) => {
      const tx = booth.approachPoint?.x ?? booth.positionX;
      const tz = booth.approachPoint?.z ?? booth.positionZ;
      if (!Number.isFinite(tx) || !Number.isFinite(tz)) return;
      const dist = Math.hypot(playerPos.x - tx, playerPos.z - tz);
      if (dist <= 2.2) return;
      const lookRot = Math.atan2(booth.positionX - tx, booth.positionZ - tz);
      setAutoWalkRequest(null);
      setGuidedTargetBooth(null);
      setGuidedTargetZone(null);
      setPlayerTarget(null);
      setTeleportState((prev) => ({
        nonce: prev.nonce + 1,
        pos: { x: tx, z: tz, rotationY: lookRot, alignCamera: true },
      }));
      setPlayerPos({ x: tx, z: tz, rotationY: lookRot });
      sendTeleport(tx, tz, lookRot);
    },
    [playerPos.x, playerPos.z, sendTeleport]
  );

  const handleTeleportToBooth = useCallback((booth: V28BoothPlacementView) => {
    if (cameraMode === 'overview' || cameraMode === 'explore') {
      previousExteriorModeRef.current = cameraMode;
    }
    if (npcSession.activeBoothId && npcSession.activeBoothId !== booth.boothId) {
      npcSession.stopSession();
    }
    const lookRot = Math.atan2(
      booth.positionX - booth.approachPoint.x,
      booth.positionZ - booth.approachPoint.z
    );
    setAutoWalkRequest(null);
    setGuidedTargetBooth(null);
    setGuidedTargetZone(null);
    setPlayerTarget(null);
    setTeleportState((prev) => ({
      nonce: prev.nonce + 1,
      pos: { x: booth.approachPoint.x, z: booth.approachPoint.z, rotationY: lookRot, alignCamera: true },
    }));
    setPlayerPos({ x: booth.approachPoint.x, z: booth.approachPoint.z, rotationY: lookRot });
    sendTeleport(booth.approachPoint.x, booth.approachPoint.z, lookRot);
    setFocusedBooth(booth);
    setSelectedProduct(null);
    setNpcChatOpen(false);
    setCameraMode('focus');
  }, [cameraMode, sendTeleport, npcSession]);

  const restoredLiveCheckpointRef = useRef(false);
  useEffect(() => {
    if (!world || restoredLiveCheckpointRef.current) return;
    let returnBoothId = '';
    try {
      returnBoothId = sessionStorage.getItem('v28_live_return_booth') || '';
    } catch {
      returnBoothId = '';
    }
    if (!returnBoothId) return;
    restoredLiveCheckpointRef.current = true;
    try {
      sessionStorage.removeItem('v28_live_return_booth');
    } catch {
      // ignore storage failure
    }
    const targetBooth = world.booths.find((b) => b.boothId === returnBoothId);
    if (targetBooth) {
      handleTeleportToBooth(targetBooth);
    }
  }, [world, handleTeleportToBooth]);

  const [uiLocale] = useUiLocale();
  const [foreignLiveSpeaking, setForeignLiveSpeaking] = useState(false);
  const [foreignLiveSubtitle, setForeignLiveSubtitle] = useState<string | null>(null);
  const [foreignLiveHighlighted, setForeignLiveHighlighted] = useState<{
    boothId: string;
    slotId: string;
    productId: string;
    productName: string;
  } | null>(null);
  const foreignLiveAudioRef = useRef<HTMLAudioElement | null>(null);
  const foreignWebAudioAbortRef = useRef<AbortController | null>(null);
  const foreignAudioSeqRef = useRef(0);
  const foreignAdvanceTimerRef = useRef<number | null>(null);
  const lastForeignStartRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const prevUiLocaleRef = useRef(uiLocale);

  const stopForeignAudio = useCallback(() => {
    foreignAudioSeqRef.current += 1;
    if (foreignAdvanceTimerRef.current !== null) {
      window.clearTimeout(foreignAdvanceTimerRef.current);
      foreignAdvanceTimerRef.current = null;
    }
    const hadForeignWebAudio = Boolean(foreignWebAudioAbortRef.current);
    if (foreignWebAudioAbortRef.current) {
      try {
        foreignWebAudioAbortRef.current.abort();
      } catch {
        // ignore
      }
      foreignWebAudioAbortRef.current = null;
    }
    if (hadForeignWebAudio) {
      npcWebAudioPlayer.stop();
    }
    setForeignLiveSpeaking(false);
    setForeignLiveHighlighted(null);
    setForeignLiveSubtitle(null);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speechSynthesis cancel error
      }
    }
    if (foreignLiveAudioRef.current) {
      try {
        npcWebAudioPlayer.detachExternalAudioElement(foreignLiveAudioRef.current);
        foreignLiveAudioRef.current.pause();
        foreignLiveAudioRef.current.currentTime = 0;
        foreignLiveAudioRef.current.src = '';
      } catch {
        // ignore
      }
      foreignLiveAudioRef.current = null;
    }
  }, []);

  // Keep foreign audio volume synced with the Mute button in real time
  useEffect(() => {
    if (foreignLiveAudioRef.current) {
      foreignLiveAudioRef.current.volume = npcSession.isMuted ? 0 : 1;
    }
  }, [npcSession.isMuted]);

  // Bulletproof Mobile / Zalo WebView Back-button navigation using in-memory stack + History API
  const visitedBoothStackRef = useRef<string[]>([]);
  const lastPushedBoothIdRef = useRef<string>('');
  const boothsListRef = useRef<V28BoothPlacementView[]>([]);
  boothsListRef.current = world?.booths || [];
  const selectedProductRef = useRef(selectedProduct);
  selectedProductRef.current = selectedProduct;

  const isHandlingBackNavRef = useRef<boolean>(false);
  const [canGoBackBooth, setCanGoBackBooth] = useState<boolean>(false);

  const pushBoothHistorySync = useCallback((booth: V28BoothPlacementView) => {
    const boothId = booth?.boothId;
    if (typeof window === 'undefined' || !boothId || isHandlingBackNavRef.current) return;
    if (lastPushedBoothIdRef.current === boothId) return;
    const stack = visitedBoothStackRef.current;
    const slug = getBoothSlug(booth);
    const nextUrl = `/?booth=${encodeURIComponent(slug)}#b=${encodeURIComponent(slug)}`;
    if (stack.length === 0) {
      stack.push(boothId);
      lastPushedBoothIdRef.current = boothId;
      setCanGoBackBooth(false);
      try {
        window.history.replaceState({ v28BoothId: boothId }, '', nextUrl);
      } catch {
        // ignore
      }
      return;
    }
    stack.push(boothId);
    if (stack.length > 40) stack.shift();
    lastPushedBoothIdRef.current = boothId;
    setCanGoBackBooth(stack.length > 1);
    // Change BOTH ?booth= query AND #b= hash synchronously inside user gesture so Android WebView canGoBack() = true
    try {
      window.history.pushState({ v28BoothId: boothId }, '', nextUrl);
    } catch {
      window.location.hash = `#b=${encodeURIComponent(slug)}`;
    }
  }, []);

  const handleFocusBooth = useCallback((booth: V28BoothPlacementView) => {
    npcWebAudioPlayer.unlockFromUserGesture();
    npcWebAudioPlayer.resumePlayback();
    pushBoothHistorySync(booth);
    warmBoothProductImages(booth);
    if (booth.boothId === 'v28-46a2b5-b022' && npcWebAudioPlayer.isSupported()) {
      for (const lang of ['en', 'zh'] as const) {
        const url = `/mc/cotab/cotab-welcome-${lang}.mp3`;
        const cacheKey = `cotab-static:${url}`;
        if (!npcWebAudioPlayer.hasDecoded(cacheKey)) {
          void fetch(url)
            .then((r) => (r.ok ? r.blob() : null))
            .then((blob) => (blob ? npcWebAudioPlayer.predecodeBlob(cacheKey, blob, 1) : null))
            .catch(() => {});
        }
      }
    }
    if (cameraMode === 'overview' || cameraMode === 'explore') {
      previousExteriorModeRef.current = cameraMode;
    }
    if (npcSession.activeBoothId && npcSession.activeBoothId !== booth.boothId) {
      npcSession.stopSession();
    }
    moveAvatarToBoothIfFar(booth);
    setFocusedBooth(booth);
    setSelectedProduct(null);
    setNpcChatOpen(false);
    setCameraMode('focus');
    // Auto-start 24/7 AI MC live broadcast when visitor enters/focuses a booth
    // Strictly respect selected web language (VI -> Vietnamese Gemini, EN/ZH -> handled by Edge TTS effect)
    if (uiLocale === 'vi') {
      stopForeignAudio();
      if (
        npcSession.activeBoothId !== booth.boothId ||
        npcSession.sessionState === 'IDLE' ||
        npcSession.sessionState === 'COMPLETED'
      ) {
        npcSession.handleNpcClick(booth);
      }
    } else {
      npcSession.stopPlaybackOnly();
    }
  }, [cameraMode, npcSession, moveAvatarToBoothIfFar, warmBoothProductImages, uiLocale, stopForeignAudio, pushBoothHistorySync]);

  const handleGoBackBooth = useCallback(() => {
    if (selectedProductRef.current) {
      setSelectedProduct(null);
      return;
    }
    const stack = visitedBoothStackRef.current;
    if (stack.length <= 1) {
      setCanGoBackBooth(false);
      return;
    }
    stack.pop();
    const prevId = stack[stack.length - 1];
    setCanGoBackBooth(stack.length > 1);
    const found = boothsListRef.current.find((b) => b.boothId === prevId);
    if (!found) return;
    isHandlingBackNavRef.current = true;
    lastPushedBoothIdRef.current = found.boothId;
    handleFocusBooth(found);
    try {
      const prevSlug = getBoothSlug(found);
      window.history.replaceState(
        { v28BoothId: found.boothId },
        '',
        `/?booth=${encodeURIComponent(prevSlug)}#b=${encodeURIComponent(prevSlug)}`
      );
    } catch {
      // ignore
    }
    isHandlingBackNavRef.current = false;
    const num = (Number.isFinite(found.slotIndex) ? found.slotIndex : 0) + 1;
    const label = found.companyName || found.boothName || `Gian #${num}`;
    setMobileSwipeToast(`← ${found.zoneCode}-${num} · ${label}`);
    if (mobileSwipeToastTimerRef.current !== null) {
      window.clearTimeout(mobileSwipeToastTimerRef.current);
    }
    mobileSwipeToastTimerRef.current = window.setTimeout(() => {
      setMobileSwipeToast(null);
      mobileSwipeToastTimerRef.current = null;
    }, 1600);
  }, [handleFocusBooth]);

  // Sequential booth tour order: COTAB (#1) -> booths with products -> remaining booths
  const orderedBooths = useMemo(() => {
    const list = [...(world?.booths || [])];
    list.sort((a, b) => {
      const aCotab = a.boothId === 'v28-46a2b5-b022' ? 1 : 0;
      const bCotab = b.boothId === 'v28-46a2b5-b022' ? 1 : 0;
      if (aCotab !== bCotab) return bCotab - aCotab;
      const aHasProd = (a.slots || []).some((sl) => Boolean(sl.product)) ? 1 : 0;
      const bHasProd = (b.slots || []).some((sl) => Boolean(sl.product)) ? 1 : 0;
      if (aHasProd !== bHasProd) return bHasProd - aHasProd;
      const siA = Number.isFinite(a.slotIndex) ? a.slotIndex : 0;
      const siB = Number.isFinite(b.slotIndex) ? b.slotIndex : 0;
      if (siA !== siB) return siA - siB;
      return (a.zoneCode || '').localeCompare(b.zoneCode || '');
    });
    return list;
  }, [world?.booths]);

  const [mobileSwipeToast, setMobileSwipeToast] = useState<string | null>(null);
  const mobileSwipeToastTimerRef = useRef<number | null>(null);
  const [showMobileSwipeHint, setShowMobileSwipeHint] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth <= 900 || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  });
  const lastMobileSwipeTsRef = useRef<number>(0);

  useEffect(() => {
    if (!showMobileSwipeHint || cameraMode !== 'focus' || !focusedBooth) return;
    const t = window.setTimeout(() => setShowMobileSwipeHint(false), 5500);
    return () => window.clearTimeout(t);
  }, [showMobileSwipeHint, cameraMode, focusedBooth]);

  const lastViewedBoothRef = useRef<V28BoothPlacementView | null>(null);
  if (focusedBooth) {
    lastViewedBoothRef.current = focusedBooth;
  }
  const returnToMainAvenueRef = useRef<(() => void) | null>(null);

  // Clicking the visitor avatar re-centers straight in front of the last viewed booth
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onRecenter = () => {
      const target = focusedBooth || lastViewedBoothRef.current || orderedBooths[0];
      if (!target) return;
      const lookRot = Math.atan2(
        target.positionX - target.approachPoint.x,
        target.positionZ - target.approachPoint.z
      );
      setTeleportState((prev) => ({
        nonce: prev.nonce + 1,
        pos: { x: target.approachPoint.x, z: target.approachPoint.z, rotationY: lookRot, alignCamera: true },
      }));
      setPlayerPos({ x: target.approachPoint.x, z: target.approachPoint.z, rotationY: lookRot });
      handleFocusBooth(target);
    };
    window.addEventListener('v28-recenter-last-booth', onRecenter);
    return () => window.removeEventListener('v28-recenter-last-booth', onRecenter);
  }, [focusedBooth, orderedBooths, handleFocusBooth]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isTouchDevice =
      window.innerWidth <= 900 || 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
    if (!isTouchDevice || orderedBooths.length < 2) {
      return;
    }
    if (cameraMode !== 'focus' && cameraMode !== 'explore') {
      return;
    }

    let touchState: { startX: number; startY: number; startTime: number; cancelled: boolean } | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        touchState = null;
        return;
      }
      // Do not hijack swipes while any modal / chat / bottom sheet / menu is open
      if (selectedProduct || npcChatOpen || document.querySelector('[role="dialog"], [role="menu"]')) {
        touchState = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, a, input, textarea, select, [role="dialog"], [role="menu"], [role="search"], [role="listbox"], [role="region"]')) {
        touchState = null;
        return;
      }
      const t = e.touches[0];
      touchState = {
        startX: t.clientX,
        startY: t.clientY,
        startTime: performance.now(),
        cancelled: false,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!touchState) return;
      if (e.touches.length > 1) {
        touchState.cancelled = true;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchState || touchState.cancelled) {
        touchState = null;
        return;
      }
      const st = touchState;
      touchState = null;
      const t = e.changedTouches?.[0];
      if (!t) return;

      const dx = t.clientX - st.startX;
      const dy = t.clientY - st.startY;
      const dt = performance.now() - st.startTime;
      const now = performance.now();

      // A) Horizontal swipes (avoid 28px screen edge so Android/iOS system edge-back is never hijacked)
      const isAwayFromEdge = st.startX >= 28 && st.startX <= window.innerWidth - 28;
      if (isAwayFromEdge && Math.abs(dx) >= 72 && Math.abs(dx) >= Math.abs(dy) * 1.55) {
        if (now - lastMobileSwipeTsRef.current < 380) return;

        // Swipe LEFT while viewing a booth -> exit to Main Avenue (skip during COTAB immersive drag-to-look)
        if (cameraMode === 'focus' && focusedBooth && !(cotabImmersiveMode && focusedBooth.boothId === 'v28-46a2b5-b022') && dx < 0 && dt <= 550) {
          lastMobileSwipeTsRef.current = now;
          lastViewedBoothRef.current = focusedBooth;
          setShowMobileSwipeHint(false);
          returnToMainAvenueRef.current?.();
          return;
        }

        // Quick Swipe RIGHT while on Main Avenue -> jump back to the last viewed booth
        if (cameraMode === 'explore' && dx > 0 && dt <= 450) {
          const targetBooth = lastViewedBoothRef.current || orderedBooths[0];
          if (targetBooth) {
            lastMobileSwipeTsRef.current = now;
            setShowMobileSwipeHint(false);
            handleFocusBooth(targetBooth);
          }
          return;
        }
      }

      // B) Vertical swipes in Focus mode: Swipe UP -> next booth, Swipe DOWN -> previous booth
      if (cameraMode !== 'focus' || !focusedBooth) return;
      if (Math.abs(dy) < 56 || Math.abs(dy) < Math.abs(dx) * 1.45 || dt > 900) {
        return;
      }
      if (now - lastMobileSwipeTsRef.current < 360) return;
      lastMobileSwipeTsRef.current = now;

      const curIdx = orderedBooths.findIndex((b) => b.boothId === focusedBooth.boothId);
      const baseIdx = curIdx >= 0 ? curIdx : 0;
      const step = dy < 0 ? 1 : -1;
      const nextIdx = (baseIdx + step + orderedBooths.length) % orderedBooths.length;
      const nextBooth = orderedBooths[nextIdx];
      if (!nextBooth) return;

      setShowMobileSwipeHint(false);
      handleFocusBooth(nextBooth);
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [cameraMode, focusedBooth, orderedBooths, selectedProduct, npcChatOpen, handleFocusBooth]);

  // Desktop mouse wheel / trackpad vertical scroll in Focus mode -> cycle booths sequentially (same as mobile swipe)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (cameraMode !== 'focus' || !focusedBooth || orderedBooths.length < 2) return;

    let wheelAccum = 0;
    let wheelResetTimer: number | null = null;

    const onWheel = (e: WheelEvent) => {
      if (selectedProduct || npcChatOpen || document.querySelector('[role="dialog"], [role="menu"]')) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, a, input, textarea, select, [role="dialog"], [role="menu"], [role="search"], [role="listbox"], [role="region"]')) {
        return;
      }
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX) * 1.2) return;

      wheelAccum += e.deltaY;
      if (wheelResetTimer !== null) window.clearTimeout(wheelResetTimer);
      wheelResetTimer = window.setTimeout(() => {
        wheelAccum = 0;
      }, 220);

      if (Math.abs(wheelAccum) < 28) return;
      const now = performance.now();
      if (now - lastMobileSwipeTsRef.current < 420) {
        wheelAccum = 0;
        return;
      }
      lastMobileSwipeTsRef.current = now;
      const step = wheelAccum > 0 ? 1 : -1;
      wheelAccum = 0;

      const curIdx = orderedBooths.findIndex((b) => b.boothId === focusedBooth.boothId);
      const baseIdx = curIdx >= 0 ? curIdx : 0;
      const nextIdx = (baseIdx + step + orderedBooths.length) % orderedBooths.length;
      const nextBooth = orderedBooths[nextIdx];
      if (!nextBooth) return;

      handleFocusBooth(nextBooth);
      const num = (Number.isFinite(nextBooth.slotIndex) ? nextBooth.slotIndex : nextIdx) + 1;
      const arrow = step > 0 ? '↓' : '↑';
      const label = nextBooth.companyName || nextBooth.boothName || `Gian #${num}`;
      setMobileSwipeToast(`${arrow} ${nextBooth.zoneCode}-${num} · ${label}`);
      if (mobileSwipeToastTimerRef.current !== null) {
        window.clearTimeout(mobileSwipeToastTimerRef.current);
      }
      mobileSwipeToastTimerRef.current = window.setTimeout(() => {
        setMobileSwipeToast(null);
        mobileSwipeToastTimerRef.current = null;
      }, 1800);
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel);
      if (wheelResetTimer !== null) window.clearTimeout(wheelResetTimer);
    };
  }, [cameraMode, focusedBooth, orderedBooths, selectedProduct, npcChatOpen, handleFocusBooth]);

  // Seed initial booth into stack once on first focus
  useEffect(() => {
    if (cameraMode === 'focus' && focusedBooth?.boothId && visitedBoothStackRef.current.length === 0) {
      pushBoothHistorySync(focusedBooth);
    }
  }, [cameraMode, focusedBooth, pushBoothHistorySync]);

  // Listen to BOTH hashchange and popstate (Zalo WebView + Android Chrome + iOS Safari)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let lastHandledTs = 0;

    const handleBackNavigation = () => {
      if (isHandlingBackNavRef.current) return;
      const now = performance.now();
      if (now - lastHandledTs < 120) return;

      const hash = window.location.hash || '';
      const hasProductInHash = hash.includes('&p=');
      const bMatch = hash.match(/^#b=([^&]+)/);
      const hashBoothParam = bMatch ? decodeURIComponent(bMatch[1]) : null;
      const hashBoothId = hashBoothParam
        ? (findBoothByUrlParam(boothsListRef.current, hashBoothParam)?.boothId ?? hashBoothParam)
        : null;

      // 1. If product modal is open and hash no longer has &p=, close product modal cleanly
      if (selectedProductRef.current && !hasProductInHash) {
        lastHandledTs = now;
        setSelectedProduct(null);
        return;
      }

      // 2. Determine previous booth from hash (primary) or in-memory stack (fallback)
      let targetBoothId = hashBoothId;
      const stack = visitedBoothStackRef.current;
      if (targetBoothId && targetBoothId === lastPushedBoothIdRef.current) {
        return;
      }
      if (!targetBoothId && stack.length > 1) {
        stack.pop();
        targetBoothId = stack[stack.length - 1] || null;
      } else if (targetBoothId && stack.length > 1 && stack[stack.length - 2] === targetBoothId) {
        stack.pop();
      }

      if (!targetBoothId) return;
      const found = boothsListRef.current.find((b) => b.boothId === targetBoothId);
      if (!found) return;

      lastHandledTs = now;
      isHandlingBackNavRef.current = true;
      lastPushedBoothIdRef.current = found.boothId;
      handleFocusBooth(found);
      isHandlingBackNavRef.current = false;
      setCanGoBackBooth(visitedBoothStackRef.current.length > 1);

      const num = (Number.isFinite(found.slotIndex) ? found.slotIndex : 0) + 1;
      const label = found.companyName || found.boothName || `Gian #${num}`;
      setMobileSwipeToast(`← ${found.zoneCode}-${num} · ${label}`);
      if (mobileSwipeToastTimerRef.current !== null) {
        window.clearTimeout(mobileSwipeToastTimerRef.current);
      }
      mobileSwipeToastTimerRef.current = window.setTimeout(() => {
        setMobileSwipeToast(null);
        mobileSwipeToastTimerRef.current = null;
      }, 1600);
    };

    window.addEventListener('hashchange', handleBackNavigation);
    window.addEventListener('popstate', handleBackNavigation);
    return () => {
      window.removeEventListener('hashchange', handleBackNavigation);
      window.removeEventListener('popstate', handleBackNavigation);
    };
  }, [handleFocusBooth]);

  const playForeignAudioUrl = useCallback(
    (
      rawAudioUrl: string,
      seq: number,
      options?: {
        highlight?: { boothId: string; slotId: string; productId: string; productName: string } | null;
        subtitle?: string | null;
        onEnded?: () => void;
      }
    ) => {
      if (seq !== foreignAudioSeqRef.current) return;
      // Guarantee Vietnamese NPC playback is fully silenced before playing EN/ZH
      npcSession.stopPlaybackOnly();
      if (foreignLiveAudioRef.current) {
        try {
          foreignLiveAudioRef.current.pause();
          foreignLiveAudioRef.current.src = '';
        } catch {
          // ignore
        }
        foreignLiveAudioRef.current = null;
      }
      const resolvedUrl =
        rawAudioUrl.startsWith('http://') || rawAudioUrl.startsWith('https://')
          ? rawAudioUrl
          : buildApiUrl(rawAudioUrl);
      const audio = new Audio();
      audio.preload = 'auto';
      audio.src = resolvedUrl;
      audio.volume = npcSession.isMuted ? 0 : 1;
      let endedHandled = false;
      const fireEndedOnce = () => {
        if (endedHandled || seq !== foreignAudioSeqRef.current) return;
        endedHandled = true;
        if (options?.onEnded) {
          options.onEnded();
        } else {
          setForeignLiveSpeaking(false);
        }
      };
      setForeignLiveHighlighted(options?.highlight ?? null);
      if (options?.subtitle !== undefined) {
        setForeignLiveSubtitle(options.subtitle?.trim() || null);
      }
      audio.onplaying = () => {
        if (seq === foreignAudioSeqRef.current) setForeignLiveSpeaking(true);
      };
      audio.onwaiting = () => {
        if (seq === foreignAudioSeqRef.current) setForeignLiveSpeaking(false);
      };
      audio.onended = fireEndedOnce;
      audio.onpause = () => {
        if (seq === foreignAudioSeqRef.current && !audio.ended) setForeignLiveSpeaking(false);
      };
      audio.onerror = fireEndedOnce;
      foreignLiveAudioRef.current = audio;
      void audio.play().catch(() => {
        if (seq === foreignAudioSeqRef.current) setForeignLiveSpeaking(false);
      });
    },
    [npcSession]
  );

  const speakForeignBrowserFallback = useCallback(
    (
      text: string,
      targetLang: 'en' | 'zh',
      seq: number,
      onComplete: () => void
    ) => {
      const cleanText = text.trim();
      const finishAfterMs = (ms: number) => {
        foreignAdvanceTimerRef.current = window.setTimeout(() => {
          if (seq !== foreignAudioSeqRef.current) return;
          onComplete();
        }, ms);
      };

      if (
        !cleanText ||
        npcSession.isMuted ||
        typeof window === 'undefined' ||
        !('speechSynthesis' in window) ||
        typeof SpeechSynthesisUtterance === 'undefined'
      ) {
        finishAfterMs(Math.min(8000, Math.max(2500, cleanText.length * 60)));
        return;
      }

      try {
        const synth = window.speechSynthesis;
        const voices = synth.getVoices?.() || [];
        const langPrefix = targetLang === 'zh' ? 'zh' : 'en';
        const matchedVoice = voices.find((v) =>
          (v.lang || '').toLowerCase().replace('_', '-').startsWith(langPrefix)
        );
        if (!matchedVoice) {
          finishAfterMs(Math.min(8000, Math.max(2500, cleanText.length * 60)));
          return;
        }
        synth.cancel();
        const utter = new SpeechSynthesisUtterance(cleanText);
        utter.voice = matchedVoice;
        utter.lang = matchedVoice.lang || (targetLang === 'zh' ? 'zh-CN' : 'en-US');
        let settled = false;
        const settle = () => {
          if (settled || seq !== foreignAudioSeqRef.current) return;
          settled = true;
          onComplete();
        };
        utter.onend = settle;
        utter.onerror = settle;
        synth.speak(utter);
        foreignAdvanceTimerRef.current = window.setTimeout(
          settle,
          Math.min(16000, Math.max(4000, cleanText.length * 90))
        );
      } catch {
        finishAfterMs(Math.min(8000, Math.max(2500, cleanText.length * 60)));
      }
    },
    [npcSession.isMuted]
  );

  // Full sequential EN/ZH booth broadcast: plays intro + every product in order, looping cleanly
  const startForeignBoothSequence = useCallback(
    (booth: V28BoothPlacementView, targetLang: 'en' | 'zh') => {
      const startKey = `booth:${booth.boothId}:${targetLang}`;
      const now = Date.now();
      if (lastForeignStartRef.current.key === startKey && now - lastForeignStartRef.current.at < 900) {
        return;
      }
      lastForeignStartRef.current = { key: startKey, at: now };
      npcSession.stopPlaybackOnly();
      stopForeignAudio();
      const mySeq = foreignAudioSeqRef.current;

      const findSlotHighlight = (productId: string | null, fallbackName: string) => {
        if (!productId) return null;
        const slot = (booth.slots || []).find((s) => s.product?.id === productId);
        if (!slot?.product) return null;
        return {
          boothId: booth.boothId,
          slotId: slot.slotId,
          productId: slot.product.id,
          productName: slot.product.name || fallbackName,
        };
      };

      // Instant Web Audio playback for COTAB flagship booth (#22) using pre-generated static EN/ZH MP3s
      if (booth.boothId === 'v28-46a2b5-b022') {
        npcWebAudioPlayer.unlockFromUserGesture();
        const abortCtrl = new AbortController();
        foreignWebAudioAbortRef.current = abortCtrl;
        const cotabFiles = [
          `/mc/cotab/cotab-welcome-${targetLang}.mp3`,
          `/mc/cotab/cotab-company_intro-${targetLang}.mp3`,
          `/mc/cotab/cotab-closing-${targetLang}.mp3`,
        ];
        void (async () => {
          try {
            const fetchAndDecode = async (url: string) => {
              const cacheKey = `cotab-static:${url}`;
              if (npcWebAudioPlayer.hasDecoded(cacheKey)) {
                return { cacheKey, blob: new Blob([], { type: 'audio/mpeg' }) };
              }
              const r = await fetch(url, { signal: abortCtrl.signal });
              if (!r.ok) return null;
              const blob = await r.blob();
              if (npcWebAudioPlayer.isSupported()) {
                await npcWebAudioPlayer.predecodeBlob(cacheKey, blob, 0);
              }
              return { cacheKey, blob };
            };

            let idx = 0;
            while (!abortCtrl.signal.aborted && mySeq === foreignAudioSeqRef.current) {
              const url = cotabFiles[idx % cotabFiles.length];
              const nextUrl = cotabFiles[(idx + 1) % cotabFiles.length];
              const entry = await fetchAndDecode(url);
              if (!entry || abortCtrl.signal.aborted || mySeq !== foreignAudioSeqRef.current) break;

              // Pre-decode the next clip in background so transitions have 0ms gap
              void fetchAndDecode(nextUrl).catch(() => {});

              await npcWebAudioPlayer.playBlob(entry.cacheKey, entry.blob, {
                signal: abortCtrl.signal,
                muted: npcSession.isMuted,
                startOffsetSec: 0,
                onStartPlayback: () => {
                  if (mySeq === foreignAudioSeqRef.current) {
                    setForeignLiveSpeaking(true);
                  }
                },
              });
              if (abortCtrl.signal.aborted || mySeq !== foreignAudioSeqRef.current) break;
              setForeignLiveSpeaking(false);
              idx += 1;
              await new Promise<void>((resolve) => {
                const t = window.setTimeout(resolve, 450);
                abortCtrl.signal.addEventListener('abort', () => {
                  window.clearTimeout(t);
                  resolve();
                }, { once: true });
              });
            }
          } catch {
            // aborted or network error
          } finally {
            if (mySeq === foreignAudioSeqRef.current) {
              setForeignLiveSpeaking(false);
            }
          }
        })();
        return;
      }

      void (async () => {
        try {
          const res = await fetch(
            buildApiUrl(
              `/api/v28/booths/${encodeURIComponent(booth.boothId)}/ai-live/loop?lang=${encodeURIComponent(targetLang)}`
            )
          );
          if (!res.ok || mySeq !== foreignAudioSeqRef.current) return;
          const data = (await res.json()) as {
            items?: Array<{
              productId: string | null;
              productName?: string;
              scriptText?: string;
              audioUrl?: string | null;
            }>;
          };
          const items = (data.items || []).filter((it) =>
            Boolean(it.productId || it.audioUrl || it.scriptText)
          );
          if (items.length === 0 || mySeq !== foreignAudioSeqRef.current) return;

          const playIndex = async (index: number) => {
            if (mySeq !== foreignAudioSeqRef.current) return;
            const wrapped = index % items.length;
            const item = items[wrapped];
            let rawAudioUrl = item.audioUrl || null;
            let scriptText = (item.scriptText || '').trim();
            if (!rawAudioUrl && item.productId) {
              const itemRes = await fetch(
                buildApiUrl(
                  `/api/v28/booths/${encodeURIComponent(booth.boothId)}/ai-live/item?productId=${encodeURIComponent(item.productId)}&lang=${encodeURIComponent(targetLang)}`
                )
              );
              if (itemRes.ok && mySeq === foreignAudioSeqRef.current) {
                const itemJson = (await itemRes.json()) as {
                  audioUrl?: string | null;
                  scriptText?: string;
                };
                rawAudioUrl = itemJson.audioUrl || null;
                if (itemJson.scriptText?.trim()) {
                  scriptText = itemJson.scriptText.trim();
                }
              }
            }
            if (mySeq !== foreignAudioSeqRef.current) return;
            const highlight = findSlotHighlight(item.productId, item.productName || '');
            const subtitleText = scriptText || item.productName || null;
            setForeignLiveHighlighted(highlight);
            setForeignLiveSubtitle(subtitleText);

            if (!rawAudioUrl) {
              setForeignLiveSpeaking(Boolean(subtitleText));
              speakForeignBrowserFallback(subtitleText || '', targetLang, mySeq, () => {
                if (mySeq !== foreignAudioSeqRef.current) return;
                setForeignLiveSpeaking(false);
                foreignAdvanceTimerRef.current = window.setTimeout(() => {
                  void playIndex(wrapped + 1);
                }, 400);
              });
              return;
            }
            playForeignAudioUrl(rawAudioUrl, mySeq, {
              highlight,
              subtitle: subtitleText,
              onEnded: () => {
                if (mySeq !== foreignAudioSeqRef.current) return;
                foreignAdvanceTimerRef.current = window.setTimeout(() => {
                  void playIndex(wrapped + 1);
                }, 400);
              },
            });
          };

          void playIndex(0);
        } catch {
          // ignore network/autoplay failures
        }
      })();
    },
    [npcSession, stopForeignAudio, playForeignAudioUrl, speakForeignBrowserFallback]
  );

  // Background preload & pre-decode EN/ZH audio for all products in the currently viewed booth
  useEffect(() => {
    if (cameraMode !== 'focus' || !focusedBooth || focusedBooth.boothId === 'v28-46a2b5-b022') return;
    if (uiLocale !== 'en' && uiLocale !== 'zh') return;
    if (!focusedBoothProducts.length) return;
    const lang = uiLocale;
    const boothId = focusedBooth.boothId;
    const targets = focusedBoothProducts.slice(0, 6);
    targets.forEach((prod) => {
      void fetchAndPredecodeForeignProduct(boothId, prod.id, lang);
    });
  }, [cameraMode, focusedBooth, focusedBoothProducts, uiLocale]);

  // Single-product EN/ZH consultation: instant (<20ms) pre-decoded Web Audio playback via Vietnam fast cache
  const playForeignProduct = useCallback(
    (
      booth: V28BoothPlacementView,
      product: V28Product,
      slotId: string,
      targetLang: 'en' | 'zh',
      options?: { forceReplay?: boolean }
    ) => {
      const startKey = `prod:${booth.boothId}:${product.id}:${targetLang}`;
      const now = Date.now();
      if (
        !options?.forceReplay &&
        lastForeignStartRef.current.key === startKey &&
        now - lastForeignStartRef.current.at < 900
      ) {
        return;
      }
      lastForeignStartRef.current = { key: startKey, at: now };
      npcWebAudioPlayer.unlockFromUserGesture();
      npcSession.stopPlaybackOnly();
      stopForeignAudio();
      const mySeq = foreignAudioSeqRef.current;
      const highlight = {
        boothId: booth.boothId,
        slotId,
        productId: product.id,
        productName: product.name,
      };
      setForeignLiveHighlighted(highlight);
      const cacheKey = `fprod:${booth.boothId}:${product.id}:${targetLang}`;
      const abortCtrl = new AbortController();
      foreignWebAudioAbortRef.current = abortCtrl;
      void (async () => {
        try {
          const blob = await fetchAndPredecodeForeignProduct(booth.boothId, product.id, targetLang);
          if (mySeq !== foreignAudioSeqRef.current || abortCtrl.signal.aborted) return;
          if (blob && npcWebAudioPlayer.isSupported()) {
            setForeignLiveSpeaking(true);
            await npcWebAudioPlayer.playBlob(cacheKey, blob, {
              signal: abortCtrl.signal,
              muted: npcSession.isMuted,
              delayStartSec: 0,
              onStartPlayback: () => {
                if (mySeq === foreignAudioSeqRef.current) {
                  setForeignLiveSpeaking(true);
                }
              },
            });
            if (mySeq === foreignAudioSeqRef.current) {
              setForeignLiveSpeaking(false);
              setForeignLiveHighlighted(null);
            }
            return;
          }
          // Fallback to direct Render endpoint if proxy cache unavailable
          const res = await fetch(
            buildApiUrl(
              `/api/v28/booths/${encodeURIComponent(booth.boothId)}/ai-live/item?productId=${encodeURIComponent(product.id)}&lang=${encodeURIComponent(targetLang)}`
            )
          );
          if (!res.ok || mySeq !== foreignAudioSeqRef.current) return;
          const data = (await res.json()) as { audioUrl?: string | null; scriptText?: string };
          if (mySeq !== foreignAudioSeqRef.current) return;
          const subtitleText = (data.scriptText || '').trim() || product.name || null;
          setForeignLiveSubtitle(subtitleText);
          if (!data.audioUrl) {
            setForeignLiveSpeaking(Boolean(subtitleText));
            speakForeignBrowserFallback(subtitleText || '', targetLang, mySeq, () => {
              if (mySeq === foreignAudioSeqRef.current) {
                setForeignLiveSpeaking(false);
              }
            });
            return;
          }
          playForeignAudioUrl(data.audioUrl, mySeq, { highlight, subtitle: subtitleText });
        } catch {
          if (mySeq === foreignAudioSeqRef.current) {
            setForeignLiveSpeaking(false);
          }
        }
      })();
    },
    [npcSession, stopForeignAudio, playForeignAudioUrl, speakForeignBrowserFallback]
  );

  const [autoSpeakProduct, setAutoSpeakProduct] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('v28_auto_speak_product') !== '0';
    } catch {
      return true;
    }
  });

  const handleToggleAutoSpeakProduct = useCallback(() => {
    setAutoSpeakProduct((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('v28_auto_speak_product', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      if (!next) {
        stopForeignAudio();
        npcSession.stopPlaybackOnly();
      } else if (selectedProduct) {
        void import('../services/npcWebAudioPlayer').then(({ npcWebAudioPlayer }) => {
          npcWebAudioPlayer.unlockFromUserGesture();
        });
        if (uiLocale === 'en' || uiLocale === 'zh') {
          playForeignProduct(
            selectedProduct.booth,
            selectedProduct.product,
            selectedProduct.slotId,
            uiLocale
          );
        } else {
          stopForeignAudio();
          npcSession.startProductConsultation(
            selectedProduct.booth,
            selectedProduct.product,
            selectedProduct.slotId,
            { forceReplay: true }
          );
        }
      }
      return next;
    });
  }, [npcSession, selectedProduct, uiLocale, stopForeignAudio, playForeignProduct]);

  const handleSelectProduct = useCallback(
    (booth: V28BoothPlacementView, product: V28Product, slotId: string) => {
      npcWebAudioPlayer.unlockFromUserGesture();
      npcWebAudioPlayer.resumePlayback();
      if (typeof window !== 'undefined') {
        const prodSlug = getBoothSlug(booth);
        const prodHash = `#b=${encodeURIComponent(prodSlug)}&p=${encodeURIComponent(product.id)}`;
        if (window.location.hash !== prodHash) {
          window.location.hash = prodHash;
        }
      }
      if (cameraMode === 'overview' || cameraMode === 'explore') {
        previousExteriorModeRef.current = cameraMode;
      }
      moveAvatarToBoothIfFar(booth);
      setFocusedBooth(booth);
      setSelectedProduct({ booth, product, slotId });
      setNpcChatOpen(false);
      setChatAnimState('idle');
      setCameraMode('focus');
      if (!autoSpeakProduct) {
        stopForeignAudio();
        npcSession.stopPlaybackOnly();
        return;
      }
      if (uiLocale === 'en' || uiLocale === 'zh') {
        playForeignProduct(booth, product, slotId, uiLocale);
      } else {
        stopForeignAudio();
        npcSession.startProductConsultation(booth, product, slotId);
      }
    },
    [cameraMode, npcSession, moveAvatarToBoothIfFar, uiLocale, stopForeignAudio, playForeignProduct, autoSpeakProduct]
  );

  // Sync 3D booth AI Live voice when user switches VI / EN / 中文 (identical flow across all languages)
  useEffect(() => {
    const prevLocale = prevUiLocaleRef.current;
    prevUiLocaleRef.current = uiLocale;

    if (cameraMode !== 'focus' || !focusedBooth) {
      stopForeignAudio();
      return;
    }

    if (selectedProduct && !autoSpeakProduct) {
      stopForeignAudio();
      return;
    }

    if (uiLocale === 'vi') {
      stopForeignAudio();
      if (prevLocale !== 'vi') {
        if (selectedProduct) {
          npcSession.startProductConsultation(
            selectedProduct.booth,
            selectedProduct.product,
            selectedProduct.slotId
          );
        } else {
          npcSession.handleNpcClick(focusedBooth);
        }
      }
      return;
    }

    if (selectedProduct) {
      playForeignProduct(selectedProduct.booth, selectedProduct.product, selectedProduct.slotId, uiLocale);
    } else {
      startForeignBoothSequence(focusedBooth, uiLocale);
    }

    return () => {
      stopForeignAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uiLocale, cameraMode, focusedBooth?.boothId]);

  const handleCloseProduct = useCallback(() => {
    if (npcSession.consultationMode === 'product') {
      npcSession.stopPlaybackOnly();
    }
    setSelectedProduct(null);
  }, [npcSession]);

  // Deep-link support: /?booth=<boothId>&product=<productId> jumps directly into the booth & opens the product card
  const deepLinkAppliedRef = useRef(false);
  useEffect(() => {
    if (deepLinkAppliedRef.current || !world || !Array.isArray(world.booths) || world.booths.length === 0) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const paramBooth = params.get('booth')?.trim();
    const paramProduct = params.get('product')?.trim();
    if (!paramBooth && !paramProduct) {
      deepLinkAppliedRef.current = true;
      return;
    }
    const targetBooth = paramBooth
      ? findBoothByUrlParam(world.booths, paramBooth)
      : world.booths.find((b) => (b.slots || []).some((s) => s.product?.id === paramProduct));
    if (!targetBooth) {
      deepLinkAppliedRef.current = true;
      return;
    }
    deepLinkAppliedRef.current = true;
    warmBoothProductImages(targetBooth);
    moveAvatarToBoothIfFar(targetBooth);
    setFocusedBooth(targetBooth);
    setNpcChatOpen(false);
    setCameraMode('focus');
    if (paramProduct) {
      const matchedSlot = (targetBooth.slots || []).find((s) => s.product?.id === paramProduct);
      if (matchedSlot?.product) {
        setSelectedProduct({
          booth: targetBooth,
          product: matchedSlot.product,
          slotId: matchedSlot.slotId,
        });
      }
    }
  }, [world, warmBoothProductImages, moveAvatarToBoothIfFar]);

  const handleExitBoothFocus = useCallback((forceExplore = false) => {
    npcSession.stopSession();
    setFocusedBooth(null);
    setSelectedProduct(null);
    setNpcChatOpen(false);
    setChatAnimState('idle');
    setCameraMode(forceExplore ? 'explore' : previousExteriorModeRef.current);
  }, [npcSession]);

  useEffect(() => {
    if (!import.meta.env.DEV || typeof window === 'undefined') return;
    (window as unknown as { __V28_DEV_QA__?: unknown }).__V28_DEV_QA__ = {
      getWorld: () => world,
      getFocusedBooth: () => focusedBooth,
      getNpcSession: () => npcSession,
      teleportToBooth: handleTeleportToBooth,
      selectProduct: handleSelectProduct,
      closeProduct: handleCloseProduct,
      exitBooth: handleExitBoothFocus,
    };
  });

  // Single unified Escape & WASD keyboard handler (Modal-first priority matching V27.5 BoothPanel)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      if (e.key === 'Escape') {
        if (npcChatOpen) {
          e.preventDefault();
          setNpcChatOpen(false);
          setChatAnimState('idle');
          return;
        }
        if (selectedProduct) {
          e.preventDefault();
          handleCloseProduct();
          return;
        }
        if (cameraMode === 'focus' || focusedBooth) {
          e.preventDefault();
          handleExitBoothFocus(false);
          return;
        }
      }
      if (
        !isTyping &&
        cameraMode === 'focus' &&
        (e.code === 'KeyW' ||
          e.code === 'KeyA' ||
          e.code === 'KeyS' ||
          e.code === 'KeyD' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight')
      ) {
        handleExitBoothFocus(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cameraMode, focusedBooth, selectedProduct, npcChatOpen, handleCloseProduct, handleExitBoothFocus]);

  const handleReturnToMainAvenue = useCallback(() => {
    if (!world) return;
    npcSession.stopSession();
    setFocusedBooth(null);
    setSelectedProduct(null);
    setNpcChatOpen(false);
    setChatAnimState('idle');
    setAutoWalkRequest(null);
    setGuidedTargetBooth(null);
    setGuidedTargetZone(null);
    setPlayerTarget(null);
    setCameraMode('explore');
    previousExteriorModeRef.current = 'explore';

    const ave = world.centralAvenueBounds;
    const centerX = ave ? (ave.minX + ave.maxX) / 2 : world.spawnPoint.x;
    const minSafeZ = ave ? ave.minZ + 1.5 : world.spawnPoint.z;
    const maxSafeZ = ave ? Math.min(ave.maxZ - 2.5, world.spawnPoint.z) : world.spawnPoint.z;
    const targetZ =
      minSafeZ <= maxSafeZ
        ? Math.max(minSafeZ, Math.min(maxSafeZ, playerPos.z))
        : world.spawnPoint.z;
    const targetRotY = world.spawnPoint.rotationY;

    setTeleportState((prev) => ({
      nonce: prev.nonce + 1,
      pos: {
        x: centerX,
        z: targetZ,
        rotationY: targetRotY,
        alignCamera: true,
      },
    }));
    sendTeleport(centerX, targetZ, targetRotY);
  }, [world, playerPos.z, sendTeleport, npcSession]);

  useEffect(() => {
    const onToggleMute = () => npcSession.toggleMute();
    window.addEventListener('v28-toggle-npc-mute', onToggleMute);
    return () => window.removeEventListener('v28-toggle-npc-mute', onToggleMute);
  }, [npcSession]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('v28-npc-mute-state', { detail: { muted: npcSession.isMuted } }));
  }, [npcSession.isMuted]);

  useEffect(() => {
    const onMainAvenue = () => handleReturnToMainAvenue();
    window.addEventListener('v28-return-main-avenue', onMainAvenue);
    return () => window.removeEventListener('v28-return-main-avenue', onMainAvenue);
  }, [handleReturnToMainAvenue]);

  returnToMainAvenueRef.current = handleReturnToMainAvenue;

  const handleReturnToCenter = useCallback(() => {
    if (!world) return;
    npcSession.stopSession();
    setFocusedBooth(null);
    setSelectedProduct(null);
    setNpcChatOpen(false);
    setChatAnimState('idle');
    setAutoWalkRequest(null);
    setGuidedTargetBooth(null);
    setGuidedTargetZone(null);
    setPlayerTarget(null);
    setCameraMode('explore');
    previousExteriorModeRef.current = 'explore';
    setTeleportState((prev) => ({
      nonce: prev.nonce + 1,
      pos: {
        x: world.spawnPoint.x,
        z: world.spawnPoint.z,
        rotationY: world.spawnPoint.rotationY,
        alignCamera: true,
      },
    }));
    sendTeleport(world.spawnPoint.x, world.spawnPoint.z, world.spawnPoint.rotationY);
  }, [world, sendTeleport, npcSession]);

  const handleFloorClick = useCallback((x: number, z: number) => {
    if (cameraMode === 'focus') {
      if (isMobileViewport && focusedBooth?.boothId === 'v28-46a2b5-b022') {
        if (!cotabImmersiveMode) {
          setCotabImmersiveMode(true);
        }
        return;
      }
      handleExitBoothFocus(true);
      return;
    }
    npcSession.stopSession();
    setAutoWalkRequest(null);
    setGuidedTargetBooth(null);
    setGuidedTargetZone(null);
    setPlayerTarget({ x, z });
    setFocusedBooth(null);
    setSelectedProduct(null);
    setNpcChatOpen(false);
    setChatAnimState('idle');
  }, [cameraMode, cotabImmersiveMode, focusedBooth, handleExitBoothFocus, isMobileViewport, npcSession]);

  const handlePlayerMove = useCallback(
    (pos: V28PlayerState) => {
      setPlayerPos(pos);
      sendMove(pos.x, pos.z, pos.rotationY);
    },
    [sendMove]
  );

  const lastNpcClickRef = useRef<{ boothId: string; ts: number }>({ boothId: '', ts: 0 });

  const handleClickNpc = useCallback(
    (booth: V28BoothPlacementView) => {
      if (cameraMode === 'overview' || cameraMode === 'explore') {
        previousExteriorModeRef.current = cameraMode;
      }
      moveAvatarToBoothIfFar(booth);
      setFocusedBooth(booth);
      setSelectedProduct(null);
      setNpcChatOpen(false);
      setCameraMode('focus');

      const now = performance.now();
      const isDoubleClick =
        lastNpcClickRef.current.boothId === booth.boothId &&
        now - lastNpcClickRef.current.ts < 380;
      lastNpcClickRef.current = isDoubleClick
        ? { boothId: '', ts: 0 }
        : { boothId: booth.boothId, ts: now };

      const isForeignActive = foreignLiveSpeaking && focusedBooth?.boothId === booth.boothId;
      const isViActive =
        npcSession.activeBoothId === booth.boothId &&
        (npcSession.sessionState === 'SPEAKING' || npcSession.sessionState === 'LOADING');
      const isAudioPaused = npcWebAudioPlayer.isPausedByUser();

      if (isDoubleClick) {
        // Double-click -> restart MC presentation from the very beginning
        npcWebAudioPlayer.resumePlayback();
        if (uiLocale === 'en' || uiLocale === 'zh') {
          stopForeignAudio();
          startForeignBoothSequence(booth, uiLocale);
        } else {
          stopForeignAudio();
          npcSession.stopSession();
          npcSession.handleNpcClick(booth);
        }
        return;
      }

      if (uiLocale === 'en' || uiLocale === 'zh') {
        if (isForeignActive) {
          if (isAudioPaused) {
            npcWebAudioPlayer.resumePlayback();
          } else if (!npcWebAudioPlayer.suspendPlayback()) {
            stopForeignAudio();
          }
        } else {
          npcWebAudioPlayer.resumePlayback();
          startForeignBoothSequence(booth, uiLocale);
        }
      } else {
        if (foreignLiveSpeaking) {
          stopForeignAudio();
        }
        if (isViActive) {
          if (isAudioPaused) {
            npcWebAudioPlayer.resumePlayback();
          } else if (!npcWebAudioPlayer.suspendPlayback()) {
            npcSession.stopPlaybackOnly();
          }
        } else {
          npcWebAudioPlayer.resumePlayback();
          npcSession.handleNpcClick(booth);
        }
      }
    },
    [cameraMode, focusedBooth, foreignLiveSpeaking, moveAvatarToBoothIfFar, npcSession, uiLocale, stopForeignAudio, startForeignBoothSequence]
  );

  // Continuous 24/7 loop while visitor remains focused on a booth (VI only; EN/ZH handled by Edge TTS effect)
  useEffect(() => {
    if (uiLocale !== 'vi') return;
    if (cameraMode !== 'focus' || !focusedBooth || npcChatOpen) return;
    if (npcSession.activeBoothId !== focusedBooth.boothId) return;
    if (npcSession.sessionState !== 'COMPLETED') return;
    const timer = window.setTimeout(() => {
      npcSession.handleNpcClick(focusedBooth);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [cameraMode, focusedBooth, npcChatOpen, npcSession, uiLocale]);

  const handleOpenDirectoryMap = useCallback(() => {
    setDirectoryOpenNonce((n) => n + 1);
  }, []);

  const handleClickWelcomeGuide = useCallback(() => {
    setReplayOnboardingNonce((n) => n + 1);
  }, []);

  const handleFloatingJoystickVisual = useCallback(
    (visual: { visible: boolean; originX: number; originY: number; knobX: number; knobY: number; magnitude: number }) => {
      floatingJoystickRef.current?.update(visual);
    },
    []
  );

  const roofBoundsRef = world?.roofBounds;
  const envThemeRef = world?.environmentTheme || 'indoor_hall';
  const renderExpoRoof = useCallback(
    ({ cameraMode: cm, isMobilePortrait: mp }: { cameraMode: V28CameraMode; isMobilePortrait: boolean }) =>
      roofBoundsRef && envThemeRef === 'indoor_hall'
        ? (
            <ParametricExpoRoof
              roofBounds={roofBoundsRef}
              cameraMode={cm}
              isMobilePortrait={mp}
              focusedBooth={focusedBooth}
            />
          )
        : null,
    [roofBoundsRef, envThemeRef, focusedBooth]
  );

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          width: '100vw',
          height: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(160deg, var(--v28-youth-blue-deep, #003d82) 0%, #0f172a 100%)',
          color: '#f8fafc',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.01em' }}>
          Đang tải Triển Lãm 3D...
        </div>
        <div style={{ fontSize: 13, color: '#bae6fd' }}>
          Đang chuẩn bị không gian triển lãm 3D 100 gian hàng
        </div>
      </div>
    );
  }

  if (error || !world) {
    return (
      <div
        style={{
          width: '100vw',
          height: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0f172a',
          color: '#fecaca',
          fontFamily: 'system-ui, sans-serif',
          padding: 20,
        }}
      >
        <div>⚠️ {error || 'Không có dữ liệu triển lãm V28.'}</div>
        <button
          type="button"
          onClick={() => { void loadActiveWorld(true); }}
          style={{ padding: '10px 18px', borderRadius: 10, border: 'none', background: '#0ea5e9', color: '#fff', cursor: 'pointer' }}
        >
          Thử lại
        </button>
      </div>
    );
  }

  const disableBackdropBlur =
    resolveV28GraphicsProfile(graphicsQuality, isMobileViewport).resolvedTier !== 'quality';

  return (
    <div
      className={disableBackdropBlur ? 'v28-no-backdrop-blur' : undefined}
      style={{ width: '100vw', height: '100dvh', position: 'relative', overflow: 'hidden', background: '#dbeafe' }}
    >
      <DynamicExhibitionScene
        world={world}
        cameraMode={cameraMode}
        firstPersonMode={firstPersonMode}
        immersivePortraitMode={Boolean(
          cotabImmersiveMode &&
            isMobileViewport &&
            cameraMode === 'focus' &&
            focusedBooth?.boothId === 'v28-46a2b5-b022'
        )}
        focusedBooth={focusedBooth}
        paginatedBooth={boothPaginationState?.pageBooth ?? null}
        playerTarget={playerTarget}
        autoWalkRequest={autoWalkRequest}
        activeTargetBoothId={guidedTargetBooth?.boothId ?? null}
        activeTargetZoneId={guidedTargetZone?.id ?? null}
        teleportNonce={teleportState.nonce}
        teleportPos={teleportState.pos}
        joystickVector={ZERO_JOYSTICK_VECTOR}
        joystickVectorRef={joystickVecRef}
        zoomRequest={zoomRequest}
        isMobilePortrait={isMobilePortrait}
        isMobileViewport={isMobileViewport}
        graphicsQuality={graphicsQuality}
        boothLodMap={boothLodMap}
        remoteAvatars={remoteAvatars}
        npcAnimState={effectiveNpcAnimState}
        isNpcSpeaking={
          npcSession.sessionState === 'SPEAKING' ||
          npcSession.sessionState === 'LOADING' ||
          foreignLiveSpeaking
        }
        npcSessionState={foreignLiveSpeaking ? 'SPEAKING' : npcSession.sessionState}
        activeNpcBoothId={
          foreignLiveSpeaking && focusedBooth ? focusedBooth.boothId : npcSession.activeBoothId
        }
        activeLipSyncVideoUrl={foreignLiveSpeaking ? null : npcSession.activeLipSyncVideoUrl}
        highlightedProduct={
          foreignLiveSpeaking && foreignLiveHighlighted
            ? foreignLiveHighlighted
            : foreignLiveSpeaking && selectedProduct
              ? {
                  boothId: selectedProduct.booth.boothId,
                  slotId: selectedProduct.slotId,
                  productId: selectedProduct.product.id,
                  productName: selectedProduct.product.name,
                }
              : npcSession.highlightedProduct
        }
        guidedRoute={guidedRoute}
        activeNavWaypoints={activeNavWaypoints}
        onCameraYawChange={handleCameraYawChange}
        playerName={playerName}
        playerColor={playerColor}
        onPlayerMove={handlePlayerMove}
        onFloorClick={handleFloorClick}
        onClickBoothIndicator={handleAutoWalkToBooth}
        onClickZoneIndicator={handleAutoWalkToZone}
        onAutoWalkComplete={handleClearAutoWalkAndGuide}
        onAutoWalkCancel={handleClearAutoWalkAndGuide}
        onFocusBooth={handleFocusBooth}
        onSelectProduct={handleSelectProduct}
        visitedBoothIds={visitedBoothIds}
        favoriteBoothIds={favoriteBoothIdSet}
        onToggleFavoriteBooth={handleToggleFavoriteBooth}
        onClickNpc={handleClickNpc}
        onOpenDirectoryMap={handleOpenDirectoryMap}
        onboardingGuideSignal={onboardingGuideSignal}
        onClickWelcomeGuide={handleClickWelcomeGuide}
        onFloatingJoystickVisual={handleFloatingJoystickVisual}
        renderRoof={renderExpoRoof}
      />

      <FloatingJoystickOverlay ref={floatingJoystickRef} />

      <DynamicWorldHud
        world={world}
        isPreviewMode={Boolean(previewVersionId)}
        cameraMode={cameraMode}
        isMobilePortrait={isMobilePortrait}
        isMobileViewport={isMobileViewport}
        isMobileLandscape={viewport.isMobileLandscape}
        graphicsQuality={graphicsQuality}
        onChangeGraphicsQuality={handleChangeGraphicsQuality}
        onReturnToMainAvenue={handleReturnToMainAvenue}
        onReturnToCenter={handleReturnToCenter}
        playerPos={playerPos}
        visitedBoothIds={visitedBoothIds}
        favoriteBoothIds={favoriteBoothIdSet}
        onToggleFavoriteBooth={handleToggleFavoriteBooth}
        journeyStatus={journeyStatus}
        rewardStatus={rewardStatus}
        onRewardStatusUpdated={setRewardStatus}
        focusedBooth={focusedBooth}
        boothPagination={
          boothPaginationState
            ? {
                currentPage: boothPaginationState.currentPage,
                totalPages: boothPaginationState.totalPages,
                totalProducts: boothPaginationState.totalProducts,
                onChangePage: handleChangeBoothPage,
              }
            : null
        }
        selectedProduct={selectedProduct}
        npcPanelOpen={false}
        npcChatOpen={npcChatOpen}
        npcIsMuted={npcSession.isMuted}
        npcSessionState={
          uiLocale === 'vi'
            ? npcSession.sessionState
            : foreignLiveSpeaking
              ? 'SPEAKING'
              : 'IDLE'
        }
        npcSubtitle={uiLocale === 'vi' ? npcSession.currentSubtitle : foreignLiveSubtitle}
        similarBooths={similarBooths}
        showSimilarBooths={
          cameraMode === 'focus' &&
          Boolean(focusedBooth) &&
          npcSession.consultationMode === 'booth' &&
          npcSession.sessionState === 'COMPLETED' &&
          npcSession.activeBoothId === focusedBooth?.boothId &&
          !similarDismissed
        }
        guidedRoute={guidedRoute}
        activeNavWaypoints={activeNavWaypoints}
        navNoticeToast={navNoticeToast}
        cameraYaw={cameraYaw}
        onStartGuideToBooth={handleStartGuideToBooth}
        onCancelGuide={handleClearAutoWalkAndGuide}
        directoryOpenNonce={directoryOpenNonce}
        replayOnboardingNonce={replayOnboardingNonce}
        isNpcConsultActive={isNpcConsultActive}
        onOnboardingSignalChange={setOnboardingGuideSignal}
        playerName={playerName}
        playerColor={playerColor}
        onUpdateVisitorProfile={handleUpdateVisitorProfile}
        onlineCount={onlineCount}
        overflowVisitorCount={overflowCount}
        firstPersonMode={firstPersonMode}
        onToggleFirstPerson={() => {
          setFirstPersonMode((prev) => {
            const next = !prev;
            if (next) setCameraMode('explore');
            return next;
          });
        }}
        onChangeCameraMode={(mode) => {
          if (mode === 'overview' || mode === 'explore') {
            previousExteriorModeRef.current = mode;
          }
          setCameraMode(mode);
          if (mode !== 'focus') {
            npcSession.stopSession();
            setFocusedBooth(null);
            setSelectedProduct(null);
            setNpcChatOpen(false);
            setChatAnimState('idle');
          }
        }}
        onTeleportToBooth={handleTeleportToBooth}
        onSelectProduct={handleSelectProduct}
        onCloseProduct={handleCloseProduct}
        onCloseFocus={() => handleExitBoothFocus(false)}
        onOpenNpcPanel={() => {
          if (focusedBooth) {
            setSelectedProduct(null);
            if (uiLocale === 'en' || uiLocale === 'zh') {
              startForeignBoothSequence(focusedBooth, uiLocale);
            } else {
              npcSession.handleNpcClick(focusedBooth);
            }
          }
        }}
        onCloseNpcPanel={() => {
          stopForeignAudio();
          npcSession.stopSession();
        }}
        onOpenNpcChat={() => {
          npcSession.pauseSession();
          stopForeignAudio();
          setNpcChatOpen(true);
        }}
        onCloseNpcChat={() => {
          setNpcChatOpen(false);
          setChatAnimState('idle');
        }}
        onToggleNpcMute={npcSession.toggleMute}
        autoSpeakProduct={autoSpeakProduct}
        onToggleAutoSpeakProduct={handleToggleAutoSpeakProduct}
        onReplayProductConsultation={() => {
          if (selectedProduct) {
            if (uiLocale === 'en' || uiLocale === 'zh') {
              playForeignProduct(
                selectedProduct.booth,
                selectedProduct.product,
                selectedProduct.slotId,
                uiLocale,
                { forceReplay: true }
              );
            } else {
              npcSession.startProductConsultation(
                selectedProduct.booth,
                selectedProduct.product,
                selectedProduct.slotId,
                { forceReplay: true }
              );
            }
          }
        }}
        onDismissSimilarBooths={() => setSimilarDismissed(true)}
        onNpcAnimStateChange={setChatAnimState}
        onJoystickChange={(vec) => {
          if ((Math.abs(vec.x) > 0.08 || Math.abs(vec.y) > 0.08) && cameraMode === 'focus') {
            handleExitBoothFocus(true);
          }
          joystickVecRef.current.x = vec.x;
          joystickVecRef.current.y = vec.y;
        }}
        onZoomIn={() => setZoomRequest((z) => ({ delta: -0.15, nonce: z.nonce + 1 }))}
        onZoomOut={() => setZoomRequest((z) => ({ delta: 0.15, nonce: z.nonce + 1 }))}
        onOpenAdmin={onOpenAdmin}
      />
          <CotabDigitalBoardOverlay isBoothFocused={cameraMode === 'focus' && focusedBooth?.boothId === 'v28-46a2b5-b022'} />

      {/* Smooth branded reveal curtain: hides half-loaded empty floor until the 3D booth is 100% rendered */}
      <div
        aria-hidden={initialBoothReady}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 10060,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          background:
            'radial-gradient(circle at 50% 35%, rgba(16, 185, 129, 0.22), transparent 55%), linear-gradient(160deg, #041510 0%, #072219 55%, #04101c 100%)',
          color: '#ecfdf5',
          opacity: initialBoothReady ? 0 : 1,
          pointerEvents: initialBoothReady ? 'none' : 'auto',
          transition: 'opacity 0.28s ease-out',
        }}
      >
        <div
          style={{
            width: 46,
            height: 46,
            borderRadius: '50%',
            border: '3px solid rgba(52, 211, 153, 0.25)',
            borderTopColor: '#34d399',
            animation: 'spin 0.8s linear infinite',
          }}
        />
        <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: 0.3, textAlign: 'center', padding: '0 20px' }}>
          {focusedBooth?.companyName || focusedBooth?.boothName || 'Triển Lãm Số 3D'}
        </div>
        <div style={{ fontSize: 12.5, color: '#a7f3d0', opacity: 0.9 }}>
          {uiLocale === 'en'
            ? 'Opening 3D Booth...'
            : uiLocale === 'zh'
              ? '正在打开 3D 展位...'
              : 'Đang mở gian hàng 3D...'}
        </div>
      </div>
      <ExpoGlobalSearchBar
        booths={orderedBooths}
        focusedBooth={focusedBooth}
        cameraMode={cameraMode}
        isMobile={isMobileViewport}
        canGoBack={canGoBackBooth || Boolean(selectedProduct)}
        onGoBack={handleGoBackBooth}
        onSelectBooth={handleFocusBooth}
        onSelectProduct={handleSelectProduct}
      />
      <BoothProductsBottomSheet
        booth={focusedBooth}
        products={focusedBoothProducts}
        isBoothFocused={cameraMode === 'focus'}
        isMobile={isMobileViewport}
        hasSelectedProduct={Boolean(selectedProduct)}
        onSelectProduct={handleSelectProduct}
      />
      <CotabImmersiveReelsHud
        isCotabMobileFocus={Boolean(
          isMobileViewport && cameraMode === 'focus' && focusedBooth?.boothId === 'v28-46a2b5-b022'
        )}
        immersiveMode={cotabImmersiveMode}
        isFavorite={Boolean(focusedBooth && favoriteBoothIdSet.has(focusedBooth.boothId))}
        onToggleImmersive={() => setCotabImmersiveMode((v) => !v)}
        onToggleFavorite={() => {
          if (focusedBooth) handleToggleFavoriteBooth(focusedBooth);
        }}
        onOpenAiChat={() => setNpcChatOpen(true)}
        onClickMc={() => {
          if (focusedBooth) handleClickNpc(focusedBooth);
        }}
      />
      <CotabAiChatWidget
        isBoothFocused={cameraMode === 'focus' && focusedBooth?.boothId === 'v28-46a2b5-b022'}
        hideDock={Boolean(cotabImmersiveMode && isMobileViewport)}
        onEnterImmersive={() => setCotabImmersiveMode(true)}
        externalOpen={npcChatOpen && focusedBooth?.boothId === 'v28-46a2b5-b022'}
        onExternalClose={() => setNpcChatOpen(false)}
        zoneDBooths={(world?.booths || [])
          .filter((b) => b.zoneCode === 'D')
          .sort((a, b) => a.slotIndex - b.slotIndex)
          .map((b) => ({
            boothId: b.boothId,
            boothName: b.boothName,
            zoneCode: b.zoneCode,
            slotIndex: b.slotIndex,
            category: b.category,
          }))}
        similarBooths={(world?.booths || [])
          .filter((b) => b.boothId !== 'v28-46a2b5-b022' && (b.category === 'Nông nghiệp' || b.zoneCode === 'D' || b.zoneCode === 'F'))
          .slice(0, 6)
          .map((b) => ({
            boothId: b.boothId,
            boothName: b.boothName,
            zoneCode: b.zoneCode,
            slotIndex: b.slotIndex,
            category: b.category,
          }))}
        onReturnToMainAvenue={handleReturnToMainAvenue}
        onCloseFocus={() => { setCameraMode('explore'); setFocusedBooth(null); setSelectedProduct(null); }}
        onSelectBoothById={(targetId) => {
          const found = (world?.booths || []).find((b) => b.boothId === targetId);
          if (found) handleFocusBooth(found);
        }}
      />
    </div>
  );
};
