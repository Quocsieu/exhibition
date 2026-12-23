import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import Hls from 'hls.js';
import { API_BASE_URL } from '../config/apiConfig';
import { globalVoiceManager } from '../services/globalVoiceManager';
import {
  getUiLocale,
  resolveAiLiveLanguageForLocale,
  useUiLocale,
} from '../services/uiLocaleManager';
import { SalesAssistantNpc } from '../scene/SalesAssistantNpc';
import { computeNpcPlacement } from '../services/npcPresentationService';
import type { Booth } from '../types/expo';
import { ZaloCallModal } from '../components/ZaloCallModal';
import { UiLocaleSelector } from '../components/v28/UiLocaleSelector';
import {
  AiLiveLanguage,
  V28AiLiveLoopItem,
  V28BoothLiveComment,
  V28BoothLiveRoomData,
  V28Product,
  v28Api,
} from '../services/v28Api';

const AI_LIVE_LANG_OPTIONS: Array<{ code: AiLiveLanguage; label: string; speechLang: string }> = [
  { code: 'vi-south', label: '🇻🇳 Tiếng Việt (Nam)', speechLang: 'vi-VN' },
  { code: 'vi-north', label: '🇻🇳 Tiếng Việt (Bắc)', speechLang: 'vi-VN' },
  { code: 'en', label: '🇺🇸 English', speechLang: 'en-US' },
  { code: 'zh', label: '🇨🇳 中文', speechLang: 'zh-CN' },
  { code: 'ko', label: '🇰🇷 한국어', speechLang: 'ko-KR' },
  { code: 'th', label: '🇹🇭 ภาษาไทย', speechLang: 'th-TH' },
];

interface BoothLiveRoomPageProps {
  boothId: string;
  onBackToExpo: () => void;
}

function resolveAssetUrl(raw: string): string {
  if (!raw) return '';
  if (raw.includes('portrait-3d0baa65-4.jpg')) return '/mc/mc-female-portrait.jpg';
  if (raw.includes('vid-15f57211-a.mp4') || raw.includes('vid-4f73d6c3-1.mp4')) return '/mc/mc-female-talking.mp4';
  if (raw.startsWith('/mc/')) return raw;
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
    return raw;
  }
  const base = API_BASE_URL.replace(/\/api$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

function formatPriceVnd(price: number | null | undefined, currency?: string): string {
  if (price === null || price === undefined || Number.isNaN(price)) return 'Liên hệ';
  if ((currency || 'VND').toUpperCase() === 'VND') {
    return `${price.toLocaleString('vi-VN')} đ`;
  }
  return `${price.toLocaleString('en-US')} ${currency}`;
}

/**
 * Computes a deterministic 24/7 wall-clock broadcast index so visitors entering
 * at any time join the live stream in progress rather than restarting at item #0.
 */
function computeLiveBroadcastSlot(
  boothId: string,
  itemCount: number,
  slotSeconds = 18,
  nowMs = Date.now()
): number {
  if (itemCount <= 1) return 0;
  let hash = 0;
  for (let i = 0; i < boothId.length; i += 1) {
    hash = (hash * 31 + boothId.charCodeAt(i)) >>> 0;
  }
  const totalSeconds = Math.floor(nowMs / 1000) + (hash % 3600);
  return Math.floor(totalSeconds / Math.max(1, slotSeconds)) % itemCount;
}

function HlsVideoPlayer({
  src,
  poster,
  onAspectDetected,
}: {
  src: string;
  poster?: string;
  onAspectDetected?: (ratio: '16:9' | '9:16') => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || !src) return;

    if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {});
      });
      return () => {
        hls.destroy();
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      video.play().catch(() => {});
    }
    return undefined;
  }, [src]);

  return (
    <video
      ref={ref}
      controls
      autoPlay
      muted
      playsInline
      poster={poster}
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        if (v.videoWidth > 0 && v.videoHeight > 0 && onAspectDetected) {
          onAspectDetected(v.videoHeight > v.videoWidth ? '9:16' : '16:9');
        }
      }}
      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
    />
  );
}

const LIVE_MC_VOICE_OPEN_THRESHOLD = 0.038;
const LIVE_MC_VOICE_CLOSE_THRESHOLD = 0.022;
const LIVE_MC_SILENCE_HOLD_SEC = 0.11;
const LIVE_MC_NO_ANALYSER_FALLBACK_SEC = 0.02;
const LIVE_MC_VI_AUDIO_START_DELAY_MS = 1000;
const LIVE_MC_MOUTH_LEAD_IN_SEC = 0.36;
const LIVE_MC_TALK_RATE_MIN = 0.92;
const LIVE_MC_TALK_RATE_MAX = 1.22;
const LIVE_MC_TALK_RATE_FALLBACK = 1.08;

let liveAnalyserCtx: AudioContext | null = null;
let liveAnalyserNode: AnalyserNode | null = null;
let liveAnalyserBuf: Uint8Array<ArrayBuffer> | null = null;
let liveAnalyserAudioEl: HTMLAudioElement | null = null;

function attachLiveAudioAnalyser(audio: HTMLAudioElement): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext || w.webkitAudioContext;
  if (!Ctor) return;
  try {
    if (!liveAnalyserCtx || liveAnalyserCtx.state === 'closed') {
      liveAnalyserCtx = new Ctor();
    }
    if (liveAnalyserCtx.state === 'suspended') {
      void liveAnalyserCtx.resume().catch(() => {});
    }
    if (!liveAnalyserNode) {
      liveAnalyserNode = liveAnalyserCtx.createAnalyser();
      liveAnalyserNode.fftSize = 256;
      liveAnalyserNode.smoothingTimeConstant = 0.65;
      liveAnalyserNode.connect(liveAnalyserCtx.destination);
      liveAnalyserBuf = new Uint8Array(new ArrayBuffer(liveAnalyserNode.frequencyBinCount));
    }
    const source = liveAnalyserCtx.createMediaElementSource(audio);
    source.connect(liveAnalyserNode);
    liveAnalyserAudioEl = audio;
  } catch {
    liveAnalyserAudioEl = null;
  }
}

function readLiveAudioAmplitude(): { active: boolean; amplitude: number } {
  const audio = liveAnalyserAudioEl;
  if (!audio || audio.paused || audio.ended || audio.muted || !liveAnalyserNode || !liveAnalyserBuf) {
    return { active: false, amplitude: 0 };
  }
  try {
    liveAnalyserNode.getByteTimeDomainData(liveAnalyserBuf);
    let sumSq = 0;
    const len = liveAnalyserBuf.length;
    for (let i = 0; i < len; i += 1) {
      const norm = (liveAnalyserBuf[i] - 128) / 128;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / len);
    return { active: true, amplitude: Math.min(1, rms * 3.8) };
  } catch {
    return { active: false, amplitude: 0 };
  }
}

function HumanAvatarStage({
  idleUrl,
  talkingUrl,
  posterUrl,
  presetGender = 'female',
  isTalking,
  fitContain = false,
}: {
  idleUrl: string;
  talkingUrl: string;
  posterUrl?: string;
  presetGender?: 'female' | 'male' | 'custom';
  isTalking: boolean;
  fitContain?: boolean;
}) {
  const talkingVideoRef = useRef<HTMLVideoElement | null>(null);
  const [mouthActive, setMouthActive] = useState(false);
  const hasDistinctIdle = Boolean(idleUrl && idleUrl !== talkingUrl);
  const resolvedIdle = hasDistinctIdle ? resolveAssetUrl(idleUrl) : '';
  const resolvedTalking = resolveAssetUrl(talkingUrl || idleUrl);
  const resolvedPoster = posterUrl ? resolveAssetUrl(posterUrl) : undefined;
  const hasVisualMedia = Boolean(resolvedIdle || resolvedTalking || resolvedPoster);

  useEffect(() => {
    const vid = talkingVideoRef.current;
    if (!vid) return;
    const seekToMouthLeadIn = () => {
      try {
        if (Number.isFinite(vid.duration) && vid.duration > LIVE_MC_MOUTH_LEAD_IN_SEC + 0.5) {
          vid.currentTime = LIVE_MC_MOUTH_LEAD_IN_SEC;
        } else {
          vid.currentTime = 0;
        }
      } catch {
        // ignore seek error before metadata loads
      }
    };
    if (!isTalking) {
      setMouthActive(false);
      vid.pause();
      seekToMouthLeadIn();
      return;
    }

    if (vid.currentTime < LIVE_MC_MOUTH_LEAD_IN_SEC) {
      seekToMouthLeadIn();
    }

    let rafId = 0;
    let lastTs = performance.now();
    let smoothedAmp = 0;
    let voiceActive = false;
    let silenceTimer = 0;
    let noAnalyserTimer = 0;
    let lastRenderedActive = false;

    const tick = (now: number) => {
      const delta = Math.min(Math.max((now - lastTs) / 1000, 0.001), 0.1);
      lastTs = now;
      const sample = readLiveAudioAmplitude();

      if (sample.active) {
        noAnalyserTimer = 0;
        const smoothRate = sample.amplitude > smoothedAmp ? 38 : 14;
        const alpha = Math.min(1, delta * smoothRate);
        smoothedAmp = smoothedAmp + (sample.amplitude - smoothedAmp) * alpha;

        if (smoothedAmp >= LIVE_MC_VOICE_OPEN_THRESHOLD) {
          silenceTimer = 0;
          voiceActive = true;
        } else if (smoothedAmp <= LIVE_MC_VOICE_CLOSE_THRESHOLD) {
          silenceTimer += delta;
          if (silenceTimer >= LIVE_MC_SILENCE_HOLD_SEC) {
            voiceActive = false;
          }
        }

        if (voiceActive) {
          const targetRate = Math.max(
            LIVE_MC_TALK_RATE_MIN,
            Math.min(
              LIVE_MC_TALK_RATE_MAX,
              LIVE_MC_TALK_RATE_MIN + Math.min(1, smoothedAmp * 1.25) * (LIVE_MC_TALK_RATE_MAX - LIVE_MC_TALK_RATE_MIN)
            )
          );
          if (Math.abs(vid.playbackRate - targetRate) > 0.03) {
            vid.playbackRate = targetRate;
          }
          if (vid.paused) {
            if (vid.currentTime < LIVE_MC_MOUTH_LEAD_IN_SEC) {
              seekToMouthLeadIn();
            }
            vid.play().catch(() => {});
          }
        } else if (!vid.paused) {
          vid.pause();
        }
      } else {
        noAnalyserTimer += delta;
        if (noAnalyserTimer >= LIVE_MC_NO_ANALYSER_FALLBACK_SEC) {
          voiceActive = true;
          if (Math.abs(vid.playbackRate - LIVE_MC_TALK_RATE_FALLBACK) > 0.03) {
            vid.playbackRate = LIVE_MC_TALK_RATE_FALLBACK;
          }
          if (vid.paused) {
            if (vid.currentTime < LIVE_MC_MOUTH_LEAD_IN_SEC) {
              seekToMouthLeadIn();
            }
            vid.play().catch(() => {});
          }
        } else {
          voiceActive = false;
          if (!vid.paused) {
            vid.pause();
          }
        }
      }

      if (voiceActive !== lastRenderedActive) {
        lastRenderedActive = voiceActive;
        setMouthActive(voiceActive);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      vid.pause();
    };
  }, [isTalking, resolvedTalking]);

  if (!hasVisualMedia) {
    const genderLabel = presetGender === 'male' ? 'MC AI Nam' : 'MC AI Nữ';
    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: 'radial-gradient(circle at 50% 30%, rgba(16,185,129,0.22), #020617 75%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 12,
          textAlign: 'center',
          gap: 8,
        }}
      >
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            border: isTalking ? '2.5px solid #10b981' : '2px dashed rgba(148,163,184,0.55)',
            background: 'rgba(15, 23, 42, 0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 32,
          }}
        >
          {presetGender === 'male' ? '🧑' : '👩'}
        </div>
        <div style={{ fontSize: 12, fontWeight: 800, color: '#e2e8f0' }}>{genderLabel}</div>
        <div style={{ fontSize: 10.5, color: '#94a3b8', lineHeight: 1.35 }}>
          Đang chờ ảnh / clip mẫu
        </div>
      </div>
    );
  }

  const showTalkingLayer = isTalking && mouthActive;

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: '#020617' }}>
      {/* Idle layer: distinct idle clip if set, otherwise crisp portrait image (never lip-syncs while silent) */}
      {resolvedIdle ? (
        <video
          src={resolvedIdle}
          poster={resolvedPoster}
          autoPlay
          muted
          loop
          playsInline
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: fitContain ? 'contain' : 'cover',
            objectPosition: 'center 15%',
            opacity: showTalkingLayer ? 0 : 1,
            transition: 'opacity 55ms ease',
          }}
        />
      ) : resolvedPoster ? (
        <img
          src={resolvedPoster}
          alt="MC Avatar"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: fitContain ? 'contain' : 'cover',
            objectPosition: 'center 15%',
            opacity: showTalkingLayer ? 0 : 1,
            transition: 'opacity 55ms ease',
          }}
        />
      ) : null}

      {/* Talking layer: plays ONLY while voice amplitude is active, pauses immediately on silence */}
      {resolvedTalking && (
        <video
          ref={talkingVideoRef}
          src={resolvedTalking}
          poster={resolvedPoster}
          muted
          loop
          playsInline
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: fitContain ? 'contain' : 'cover',
            objectPosition: 'center 15%',
            opacity: showTalkingLayer || (!resolvedIdle && !resolvedPoster) ? 1 : 0,
            transition: 'opacity 55ms ease',
          }}
        />
      )}
    </div>
  );
}

function LiveNpcCameraAim() {
  const { camera } = useThree();
  useEffect(() => {
    camera.lookAt(0, 0.86, 0);
  }, [camera]);
  return null;
}

export const BoothLiveRoomPage: React.FC<BoothLiveRoomPageProps> = ({ boothId, onBackToExpo }) => {
  const [data, setData] = useState<V28BoothLiveRoomData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'comments' | 'products'>('comments');
  const [selectedProduct, setSelectedProduct] = useState<V28Product | null>(null);

  const [comments, setComments] = useState<V28BoothLiveComment[]>([]);
  const [viewerCount, setViewerCount] = useState<number>(1);
  const viewerIdRef = useRef<string>(
    `v-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`
  );
  const [authorName, setAuthorName] = useState('');
  const [commentText, setCommentText] = useState('');
  const [posting, setPosting] = useState(false);
  const [isNarrowMobile, setIsNarrowMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 : false
  );
  useEffect(() => {
    const onResize = () => setIsNarrowMobile(window.innerWidth < 900);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Phase 4: AI Live 24/24 Multilingual MC (auto-synced with web UI locale VI/EN/ZH)
  const [uiLocale] = useUiLocale();
  const liveT = useMemo(() => {
    if (uiLocale === 'en') {
      return {
        backToExpo: '3D Exhibition',
        liveNow: '● LIVE NOW',
        scheduled: 'UPCOMING',
        room247: '24/7 LIVE ROOM',
        watching: 'watching',
        tiktokStudio: 'TikTok Live',
        tiktokOffline: 'TikTok channel is currently offline',
        tiktokNotConfigured: 'TikTok link has not been set up yet.',
        waitingTiktok: 'This channel is not live yet. You can check back later or open TikTok directly below.',
        openExternalHint: 'Tap below to watch directly on the original platform if embedded playback is unavailable.',
        stageReady: 'This booth is ready to go live.',
        openOn: 'Open on',
        boothLabel: 'Booth',
        productsCount: 'products',
        autoAspect: 'Auto',
        frame169: '16:9 View',
        frame916: 'Vertical 9:16',
        openOriginalLive: 'Open Live Link',
        commentsTab: 'Comments',
        productsTab: 'Products',
        noComments: 'No comments yet. Ask the booth anything!',
        yourName: 'Your name...',
        writeComment: 'Write a comment or ask about a product...',
        send: 'Send',
        askAi: 'Ask AI MC',
        defaultDesc: 'Genuine product displayed at this booth.',
        turnOnAiMc: 'Start AI MC 24/7',
        mcSpeaking: 'AI MC IS PRESENTING',
        liveStageTitle: 'BOOTH LIVESTREAM',
        aiMutedBtn: 'Muted (Tap to unmute)',
        aiSpeakingBtn: 'Audio On 24/7',
      };
    }
    if (uiLocale === 'zh') {
      return {
        backToExpo: '3D 展馆',
        liveNow: '● 正在直播',
        scheduled: '即将开播',
        room247: '24小时直播间',
        watching: '人正在观看',
        tiktokStudio: 'TikTok 直播',
        tiktokOffline: 'TikTok 频道目前暂未开播',
        tiktokNotConfigured: '暂未设置 TikTok 直播链接。',
        waitingTiktok: '该频道当前尚未开播，您可以稍后再来或点击下方直接前往 TikTok 观看。',
        openExternalHint: '如无法在此直接播放，请点击下方按钮前往原平台观看。',
        stageReady: '展位已准备好随时开播。',
        openOn: '前往',
        boothLabel: '展位',
        productsCount: '件展示商品',
        autoAspect: '自动',
        frame169: '横屏 16:9',
        frame916: '竖屏 9:16',
        openOriginalLive: '打开原直播链接',
        commentsTab: '评论',
        productsTab: '商品',
        noComments: '暂无评论，快来向展位提问吧！',
        yourName: '您的昵称...',
        writeComment: '输入评论或咨询商品...',
        send: '发送',
        askAi: '咨询 AI 主播',
        defaultDesc: '本展位正品展示商品。',
        turnOnAiMc: '开启 AI 主播 24/7',
        mcSpeaking: 'AI 主播正在介绍',
        liveStageTitle: '展位直播间',
        aiMutedBtn: '已静音（点击开启）',
        aiSpeakingBtn: '24小时语音播报中',
      };
    }
    return {
      backToExpo: 'Triển lãm 3D',
      liveNow: '● ĐANG LIVE',
      scheduled: 'SẮP PHÁT SÓNG',
      room247: 'PHÒNG LIVE 24/7',
      watching: 'đang xem',
      tiktokStudio: 'TikTok Live',
      tiktokOffline: 'Kênh TikTok hiện chưa phát trực tiếp',
      tiktokNotConfigured: 'Gian hàng chưa thêm link kênh TikTok.',
      waitingTiktok: 'Kênh hiện chưa phát trực tiếp. Bạn có thể quay lại sau hoặc bấm nút bên dưới để mở trực tiếp trên TikTok.',
      openExternalHint: 'Bấm nút bên dưới để mở xem trực tiếp trên nền tảng gốc nếu video không tự phát.',
      stageReady: 'Gian hàng đã sẵn sàng phát sóng trực tiếp.',
      openOn: 'Mở trên',
      boothLabel: 'Gian hàng',
      productsCount: 'sản phẩm trưng bày',
      autoAspect: 'Tự động',
      frame169: 'Khung 16:9',
      frame916: 'Khung Dọc 9:16',
      openOriginalLive: 'Mở link Live gốc',
      commentsTab: 'Bình luận',
      productsTab: 'Sản phẩm',
      noComments: 'Chưa có bình luận nào. Hãy đặt câu hỏi cho gian hàng!',
      yourName: 'Tên của bạn...',
      writeComment: 'Viết bình luận hoặc hỏi sản phẩm...',
      send: 'Gửi',
      askAi: 'Hỏi AI MC',
      defaultDesc: 'Sản phẩm chính hãng trưng bày tại gian hàng.',
      turnOnAiMc: 'Bật AI MC 24/7',
      mcSpeaking: 'MC AI ĐANG GIỚI THIỆU',
      liveStageTitle: 'PHÒNG LIVESTREAM GIAN HÀNG',
      aiMutedBtn: 'Đang tắt tiếng (Bấm bật)',
      aiSpeakingBtn: 'Đang phát tiếng 24/7',
    };
  }, [uiLocale]);
  const [aiLang, setAiLang] = useState<AiLiveLanguage>(() =>
    resolveAiLiveLanguageForLocale(getUiLocale(), globalVoiceManager.getSelectedVoice())
  );
  useEffect(() => {
    const synced = resolveAiLiveLanguageForLocale(uiLocale, globalVoiceManager.getSelectedVoice());
    setAiLang((prev) => (prev === synced ? prev : synced));
  }, [uiLocale]);
  const [aiLoopActive, setAiLoopActive] = useState(false);
  const [aiLoopItems, setAiLoopItems] = useState<V28AiLiveLoopItem[]>([]);
  const aiLoopItemsRef = useRef<V28AiLiveLoopItem[]>([]);
  aiLoopItemsRef.current = aiLoopItems;
  const aiLoopLangRef = useRef<AiLiveLanguage>(aiLang);
  const loopCacheRef = useRef<Map<string, V28AiLiveLoopItem[]>>(new Map());
  const [loopVersion, setLoopVersion] = useState(0);
  const [aiLoopIdx, setAiLoopIdx] = useState(0);
  const [aiSubtitle, setAiSubtitle] = useState('');
  const [aiSpeakingNow, setAiSpeakingNow] = useState(false);
  const [aiLangLoading, setAiLangLoading] = useState(false);
  const [aiMuted, setAiMuted] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [aiPlayNotice, setAiPlayNotice] = useState('');
  const [askingAi, setAskingAi] = useState(false);
  const [loopVideoIdx, setLoopVideoIdx] = useState(0);
  const [isDucking, setIsDucking] = useState(false);
  const [featuredProductId, setFeaturedProductId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioDelayTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const userPausedAiRef = useRef(false);
  const syncedInitialSlotRef = useRef<string | null>(null);

  const loadRoom = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await v28Api.getBoothLiveRoom(boothId);
      setData(res);
      setComments(res.comments || []);
      const videoCount = res.liveConfig?.liveVideos?.length || 0;
      if (videoCount > 1) {
        setLoopVideoIdx(computeLiveBroadcastSlot(boothId, videoCount, 30));
      }
    } catch (err) {
      setError((err as Error).message || 'Không tải được phòng Livestream.');
    } finally {
      setLoading(false);
    }
  }, [boothId]);

  useEffect(() => {
    loadRoom();
  }, [loadRoom]);

  // Auto-sync liveConfig changes (e.g. switching AI Live <-> Facebook <-> TikTok in /admin) without reloading the page
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const syncRoomConfig = async () => {
      if (cancelled || inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      inFlight = true;
      try {
        const res = await v28Api.getBoothLiveRoom(boothId);
        if (cancelled) return;
        setData((prev) => {
          if (!prev) return res;
          if (JSON.stringify(prev.liveConfig ?? null) === JSON.stringify(res.liveConfig ?? null)) {
            return prev;
          }
          return { ...prev, liveConfig: res.liveConfig, products: res.products };
        });
      } catch {
        // ignore transient sync error
      } finally {
        inFlight = false;
      }
    };
    const onFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void syncRoomConfig();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('v28_live_config_sync');
      bc.onmessage = () => {
        void syncRoomConfig();
      };
    }
    const timer = window.setInterval(() => {
      void syncRoomConfig();
    }, 5_000);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      bc?.close();
      window.clearInterval(timer);
    };
  }, [boothId]);

  const stopAiSpeech = useCallback(() => {
    if (audioDelayTimerRef.current) {
      globalThis.clearTimeout(audioDelayTimerRef.current);
      audioDelayTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsDucking(false);
    setAiSpeakingNow(false);
  }, []);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = isDucking ? 0.15 : 1.0;
    }
  }, [isDucking, loopVideoIdx]);

  const speakLine = useCallback(
    (text: string, audioUrl: string | null, langCode: AiLiveLanguage, onEnded?: () => void) => {
      stopAiSpeech();
      setAiSubtitle(text);
      setAiPlayNotice('');
      setIsDucking(true);
      if (aiMuted) {
        setAiSpeakingNow(true);
        const timer = globalThis.setTimeout(() => {
          setIsDucking(false);
          setAiSpeakingNow(false);
          onEnded?.();
        }, 4500);
        return () => globalThis.clearTimeout(timer);
      }
      if (audioUrl) {
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.preload = 'auto';
        audio.src = resolveAssetUrl(audioUrl);
        attachLiveAudioAnalyser(audio);
        audioRef.current = audio;
        setAiSpeakingNow(true);
        audio.onended = () => {
          setIsDucking(false);
          setAiSpeakingNow(false);
          onEnded?.();
        };
        audio.onerror = () => {
          setIsDucking(false);
          setAiSpeakingNow(false);
          globalThis.setTimeout(() => onEnded?.(), 2500);
        };
        const startAudioPlayback = () => {
          if (audioRef.current !== audio) return;
          audio.play()
            .then(() => {
              setAutoplayBlocked(false);
            })
            .catch(() => {
              setAutoplayBlocked(true);
              setAiSpeakingNow(true);
              globalThis.setTimeout(() => {
                setIsDucking(false);
                setAiSpeakingNow(false);
                onEnded?.();
              }, 4500);
            });
        };
        const isVietnamese = langCode === 'vi-south' || langCode === 'vi-north';
        if (isVietnamese && LIVE_MC_VI_AUDIO_START_DELAY_MS > 0) {
          audio.load();
          audioDelayTimerRef.current = globalThis.setTimeout(() => {
            audioDelayTimerRef.current = null;
            startAudioPlayback();
          }, LIVE_MC_VI_AUDIO_START_DELAY_MS);
        } else {
          startAudioPlayback();
        }
        return;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const voices = window.speechSynthesis.getVoices();
        const meta = AI_LIVE_LANG_OPTIONS.find((l) => l.code === langCode);
        const targetLang = meta?.speechLang || 'vi-VN';
        const matchedVoice = voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.split('-')[0].toLowerCase()));
        if (matchedVoice) {
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = targetLang;
          utter.voice = matchedVoice;
          setAiSpeakingNow(true);
          utter.onend = () => {
            setIsDucking(false);
            setAiSpeakingNow(false);
            onEnded?.();
          };
          utter.onerror = () => {
            setIsDucking(false);
            setAiSpeakingNow(false);
            globalThis.setTimeout(() => onEnded?.(), 3500);
          };
          window.speechSynthesis.speak(utter);
          return;
        }
      }
      setAiSpeakingNow(true);
      const timer = globalThis.setTimeout(() => {
        setIsDucking(false);
        setAiSpeakingNow(false);
        onEnded?.();
      }, 4500);
      return () => globalThis.clearTimeout(timer);
    },
    [aiMuted, stopAiSpeech]
  );

  // Preload AI Live MC playlist on mount & language change; use instant cache + background prewarm for smooth 0ms switching
  useEffect(() => {
    let cancelled = false;
    stopAiSpeech();
    const cacheKey = `${boothId}::${aiLang}`;
    const cached = loopCacheRef.current.get(cacheKey);
    if (cached && cached.length > 0) {
      aiLoopItemsRef.current = cached;
      aiLoopLangRef.current = aiLang;
      setAiLoopItems(cached);
      setLoopVersion((v) => v + 1);
      if (syncedInitialSlotRef.current !== boothId && cached.length > 0) {
        syncedInitialSlotRef.current = boothId;
        setAiLoopIdx(computeLiveBroadcastSlot(boothId, cached.length, 18));
      } else {
        setAiLoopIdx((prev) => prev % cached.length);
      }
      setAiLangLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setAiLangLoading(true);
    v28Api
      .getBoothAiLiveLoop(boothId, aiLang)
      .then((res) => {
        if (!cancelled) {
          const nextItems = res.items || [];
          if (nextItems.length > 0) {
            loopCacheRef.current.set(cacheKey, nextItems);
          }
          aiLoopItemsRef.current = nextItems;
          aiLoopLangRef.current = aiLang;
          setAiLoopItems(nextItems);
          setLoopVersion((v) => v + 1);
          if (nextItems.length === 0) {
            setAiSubtitle('Gian hàng chưa có sản phẩm nào để AI MC giới thiệu.');
          }
          if (syncedInitialSlotRef.current !== boothId && nextItems.length > 0) {
            syncedInitialSlotRef.current = boothId;
            setAiLoopIdx(computeLiveBroadcastSlot(boothId, nextItems.length, 18));
          } else {
            setAiLoopIdx((prev) => (nextItems.length > 0 ? prev % nextItems.length : 0));
          }
          setAiLangLoading(false);

          // Background prewarm remaining languages so subsequent switches are instant & smooth
          const otherLangs: AiLiveLanguage[] = (['vi-south', 'vi-north', 'en', 'zh', 'ko', 'th'] as AiLiveLanguage[])
            .filter((l) => l !== aiLang && !loopCacheRef.current.has(`${boothId}::${l}`));
          void (async () => {
            for (const l of otherLangs) {
              if (cancelled) break;
              try {
                const pre = await v28Api.getBoothAiLiveLoop(boothId, l);
                if (!cancelled && pre.items?.length) {
                  loopCacheRef.current.set(`${boothId}::${l}`, pre.items);
                }
              } catch {
                // ignore background prewarm failure
              }
            }
          })();
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAiLangLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [aiLang, boothId, stopAiSpeech]);

  // Strict mode isolation: auto-start AI Live MC immediately when platform === 'ai_247'; stop AI MC in TikTok/Facebook/HLS modes
  const queryPlatParam =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('platform') : null;
  const activeModeForAi =
    queryPlatParam === 'ai_247' || queryPlatParam === 'facebook' || queryPlatParam === 'tiktok' || queryPlatParam === 'hls'
      ? queryPlatParam
      : data?.liveConfig?.livePlatform;

  useEffect(() => {
    const livePlat = activeModeForAi;
    if (livePlat === 'ai_247') {
      if (aiLoopItems.length > 0 && !aiLoopActive && !userPausedAiRef.current) {
        setAiLoopActive(true);
      }
    } else if (livePlat && aiLoopActive) {
      setAiLoopActive(false);
      stopAiSpeech();
    }
  }, [activeModeForAi, aiLoopItems.length, aiLoopActive, stopAiSpeech]);

  // If browser blocked initial autoplay audio, unlock immediately on first click/tap/key anywhere
  useEffect(() => {
    if (!autoplayBlocked || aiMuted || platform !== 'ai_247') return;
    const unlock = () => {
      setAutoplayBlocked(false);
      if (audioRef.current) {
        audioRef.current.play().catch(() => {});
      } else {
        setLoopVersion((v) => v + 1);
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [autoplayBlocked, aiMuted, data?.liveConfig?.livePlatform]);

  useEffect(() => {
    const items = aiLoopItemsRef.current;
    if (!aiLoopActive || items.length === 0 || askingAi || aiLangLoading || aiLoopLangRef.current !== aiLang) return;
    let cancelled = false;
    const currentIdx = aiLoopIdx % items.length;
    const item = items[currentIdx];
    const advance = () => {
      if (!cancelled) {
        setAiLoopIdx((prev) => (prev + 1) % aiLoopItemsRef.current.length);
      }
    };

    // Background-preload next product's audio while current product is speaking (never interrupts current effect!)
    const nextIdx = (currentIdx + 1) % items.length;
    const nextItem = items[nextIdx];
    if (nextItem && !nextItem.audioUrl && nextItem.productId && !aiMuted) {
      v28Api
        .getBoothAiLiveItemAudio(boothId, nextItem.productId, aiLang)
        .then((res) => {
          if (cancelled || !res.audioUrl) return;
          setAiLoopItems((prev) =>
            prev.map((it, i) =>
              i === nextIdx ? { ...it, audioUrl: res.audioUrl, scriptText: res.scriptText || it.scriptText, cached: res.cached } : it
            )
          );
        })
        .catch(() => {});
    }

    let activeCleanup: (() => void) | undefined;

    if (!item.audioUrl && item.productId && !aiMuted) {
      v28Api
        .getBoothAiLiveItemAudio(boothId, item.productId, aiLang)
        .then((res) => {
          if (cancelled) return;
          const nextUrl = res.audioUrl || null;
          if (nextUrl || res.scriptText) {
            setAiLoopItems((prev) =>
              prev.map((it, i) =>
                i === currentIdx
                  ? {
                    ...it,
                    audioUrl: nextUrl || it.audioUrl,
                    scriptText: res.scriptText || it.scriptText,
                    cached: res.cached,
                  }
                  : it
              )
            );
          }
          const c = speakLine(res.scriptText || item.scriptText, nextUrl, aiLang, advance);
          if (typeof c === 'function') activeCleanup = c;
        })
        .catch(() => {
          if (!cancelled) {
            const c = speakLine(item.scriptText, null, aiLang, advance);
            if (typeof c === 'function') activeCleanup = c;
          }
        });
    } else {
      const c = speakLine(item.scriptText, item.audioUrl, aiLang, advance);
      if (typeof c === 'function') activeCleanup = c;
    }

    return () => {
      cancelled = true;
      activeCleanup?.();
      stopAiSpeech();
    };
  }, [aiLoopActive, loopVersion, aiLoopIdx, aiLang, aiLangLoading, aiMuted, askingAi, boothId, speakLine, stopAiSpeech]);

  useEffect(() => () => stopAiSpeech(), [stopAiSpeech]);

  // Multi-viewer presence & real-time comment sync every 3.5s
  useEffect(() => {
    let cancelled = false;
    const syncPulse = () => {
      v28Api
        .pulseBoothLiveRoom(boothId, viewerIdRef.current)
        .then((res) => {
          if (cancelled) return;
          if (typeof res.viewerCount === 'number') setViewerCount(res.viewerCount);
          if (Array.isArray(res.comments)) setComments(res.comments);
        })
        .catch(() => {
          // ignore transient pulse errors
        });
    };
    syncPulse();
    const timer = window.setInterval(syncPulse, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [boothId]);

  const handleAskAiMc = async () => {
    if (!commentText.trim() || askingAi) return;
    setAskingAi(true);
    stopAiSpeech();
    let safetyTimer: number | null = null;
    try {
      const visitor = authorName.trim() || 'Khách';
      const question = commentText.trim();
      const res = await v28Api.askBoothAiLiveMc(boothId, {
        visitorName: visitor,
        question,
        language: aiLang,
      });
      setComments((prev) => [
        ...prev,
        {
          id: res.commentId,
          boothId,
          authorName: visitor,
          message: question,
          replyText: res.answerText,
          language: res.detectedLanguage,
          createdAt: new Date().toISOString(),
        },
      ]);
      setCommentText('');
      setFeaturedProductId(res.matchedProductId || null);
      let finished = false;
      const resumeLoop = () => {
        if (finished) return;
        finished = true;
        if (safetyTimer !== null) window.clearTimeout(safetyTimer);
        setAskingAi(false);
      };
      safetyTimer = window.setTimeout(resumeLoop, 15000);
      speakLine(res.answerText, res.audioUrl, res.detectedLanguage, resumeLoop);
    } catch (err) {
      if (safetyTimer !== null) window.clearTimeout(safetyTimer);
      setError((err as Error).message);
      setAskingAi(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authorName.trim() || !commentText.trim() || posting) return;
    setPosting(true);
    try {
      const res = await v28Api.postBoothLiveComment(boothId, {
        authorName: authorName.trim(),
        message: commentText.trim(),
        language: 'vi-south',
      });
      setComments((prev) => [...prev, res.comment]);
      setCommentText('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPosting(false);
    }
  };

  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const isObsMode = searchParams?.get('mode') === 'obs';
  const obsRatio: '16:9' | '9:16' = searchParams?.get('ratio') === '9:16' ? '9:16' : '16:9';

  useEffect(() => {
    if (!isObsMode) return;
    if ((data?.liveConfig?.liveVideos?.length || 0) === 0) {
      setAiLoopActive(true);
    }
    const id = globalThis.setInterval(() => {
      v28Api
        .listBoothLiveComments(boothId)
        .then((res) => setComments(res.comments || []))
        .catch(() => {});
    }, 5000);
    return () => globalThis.clearInterval(id);
  }, [isObsMode, boothId, data?.liveConfig?.liveVideos?.length]);

  const liveCfg = data?.liveConfig;
  const backdropCfg = liveCfg?.backdropConfig;
  const primaryColor = backdropCfg?.primaryColor || '#15803d';
  const accentColor = backdropCfg?.accentColor || '#f59e0b';
  const backdropImg = useMemo(
    () => (liveCfg?.backdropImageUrl ? resolveAssetUrl(liveCfg.backdropImageUrl) : ''),
    [liveCfg?.backdropImageUrl]
  );

  const requestedPlatform = searchParams?.get('platform');
  const platform =
    requestedPlatform === 'ai_247' ||
    requestedPlatform === 'facebook' ||
    requestedPlatform === 'tiktok' ||
    requestedPlatform === 'hls'
      ? requestedPlatform
      : liveCfg?.livePlatform || 'off';
  const cfgExtra = (liveCfg?.backdropConfig || {}) as Record<string, unknown>;
  const rawPlatformUrl =
    platform === 'tiktok'
      ? (typeof cfgExtra.tiktokUrl === 'string' && cfgExtra.tiktokUrl.trim()) ||
        (liveCfg?.livePlatform === 'tiktok' ? liveCfg?.liveUrl || '' : '')
      : platform === 'facebook'
        ? (typeof cfgExtra.facebookUrl === 'string' && cfgExtra.facebookUrl.trim()) ||
          (liveCfg?.livePlatform === 'facebook' ? liveCfg?.liveUrl || '' : '')
        : liveCfg?.liveUrl || '';
  const liveUrl = rawPlatformUrl;
  const externalLiveUrl = useMemo(() => {
    const trimmed = liveUrl.trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (platform === 'tiktok') {
      const handle = trimmed.replace(/^@+/, '').split('/')[0];
      return handle ? `https://www.tiktok.com/@${encodeURIComponent(handle)}/live` : '';
    }
    return `https://${trimmed}`;
  }, [liveUrl, platform]);
  const isHlsUrl = /\.m3u8(\?|$)/i.test(liveUrl);

  const [tiktokProxyUrl, setTiktokProxyUrl] = useState<string>('');
  const [tiktokStatusHint, setTiktokStatusHint] = useState<string>('');
  const [stageAspectMode, setStageAspectMode] = useState<'auto' | '16:9' | '9:16'>('auto');
  const [detectedAspect, setDetectedAspect] = useState<'16:9' | '9:16' | null>(null);
  const [zaloModalOpen, setZaloModalOpen] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem('v28_live_return_booth', boothId);
    } catch {
      // ignore storage failure
    }
  }, [boothId]);

  useEffect(() => {
    setDetectedAspect(null);
  }, [boothId, platform, liveUrl]);

  const effectiveStageAspect: '16:9' | '9:16' =
    stageAspectMode !== 'auto'
      ? stageAspectMode
      : detectedAspect ?? (platform === 'tiktok' ? '9:16' : '16:9');

  useEffect(() => {
    if (platform !== 'tiktok' || !liveUrl || isHlsUrl) {
      setTiktokProxyUrl('');
      setTiktokStatusHint('');
      return;
    }
    let cancelled = false;
    const resolveStream = async () => {
      try {
        const res = await v28Api.resolveBoothTikTokLive(boothId);
        if (cancelled) return;
        if (res.isLive && res.proxyHlsUrl) {
          setTiktokProxyUrl(res.proxyHlsUrl);
          setTiktokStatusHint('');
        } else {
          setTiktokProxyUrl('');
          setTiktokStatusHint(res.reason || 'Kênh TikTok hiện chưa bật phiên Live.');
        }
      } catch {
        if (!cancelled) {
          setTiktokProxyUrl('');
          setTiktokStatusHint('Chưa lấy được luồng Live TikTok.');
        }
      }
    };
    void resolveStream();
    const timer = globalThis.setInterval(() => {
      void resolveStream();
    }, 15_000);
    return () => {
      cancelled = true;
      globalThis.clearInterval(timer);
    };
  }, [boothId, platform, liveUrl, isHlsUrl]);

  const facebookEmbedUrl = useMemo(() => {
    if (platform !== 'facebook' || !liveUrl) return '';
    if (!/^https?:\/\/(www\.|m\.|web\.)?(facebook\.com|fb\.watch)\//i.test(liveUrl.trim())) return '';
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(liveUrl.trim())}&show_text=false&autoplay=true`;
  }, [platform, liveUrl]);

  const isLive =
    platform === 'tiktok'
      ? Boolean(tiktokProxyUrl)
      : platform === 'facebook'
        ? Boolean(facebookEmbedUrl && liveCfg?.liveStatus === 'live')
        : liveCfg?.liveStatus === 'live' && Boolean(liveUrl);

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0f172a',
          color: '#f8fafc',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        Đang mở phòng Livestream gian hàng...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0f172a',
          color: '#f8fafc',
          fontFamily: 'system-ui, sans-serif',
          padding: 24,
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 700 }}>{error}</div>
        <button
          type="button"
          onClick={onBackToExpo}
          style={{
            padding: '10px 18px',
            borderRadius: 10,
            border: 'none',
            background: '#0284c7',
            color: '#fff',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          ← Quay lại Triển lãm 3D
        </button>
      </div>
    );
  }

  const shopName = backdropCfg?.shopName || data?.company?.name || data?.booth.name || boothId;
  const campaignTitle = backdropCfg?.campaignTitle || liveCfg?.liveTitle || `Phiên Live ${shopName}`;
  const promoTags = backdropCfg?.promoTags || [];

  // Phase A3: Clean Facebook Live Broadcast Stage Mode (?mode=obs&ratio=16:9|9:16)
  // Facebook Live style: clean top campaign/price banner + center video + subtle FB-style comments overlay
  if (isObsMode) {
    const activeVideo =
      (liveCfg?.liveVideos?.length || 0) > 0
        ? liveCfg!.liveVideos![loopVideoIdx % liveCfg!.liveVideos!.length]
        : null;
    const recentComments = comments.slice(-3);
    const shopLogo = data?.company?.logoUrl || data?.booth.logoUrl || '';

    return (
      <div
        data-testid="obs-broadcast-stage"
        data-ratio={obsRatio}
        style={{
          minHeight: '100dvh',
          background: '#020617',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: obsRatio === '9:16' ? 'min(100vw, calc(100dvh * 9 / 16))' : 'min(100vw, calc(100dvh * 16 / 9))',
            aspectRatio: obsRatio === '9:16' ? '9 / 16' : '16 / 9',
            background: backdropImg
              ? `url("${backdropImg}") center/cover no-repeat`
              : `linear-gradient(155deg, ${primaryColor} 0%, #0f172a 100%)`,
            overflow: 'hidden',
            boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
          }}
        >
          {/* Full-screen Background Video (or Backdrop fallback) */}
          {activeVideo ? (
            <video
              ref={videoRef}
              key={activeVideo.id}
              src={resolveAssetUrl(activeVideo.url)}
              autoPlay
              playsInline
              loop={liveCfg!.liveVideos!.length === 1}
              onEnded={() => setLoopVideoIdx((prev) => (prev + 1) % liveCfg!.liveVideos!.length)}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          ) : (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: backdropImg
                  ? `linear-gradient(rgba(2,6,23,0.22), rgba(2,6,23,0.48)), url("${backdropImg}") center/cover no-repeat`
                  : `linear-gradient(160deg, ${primaryColor} 0%, #0f172a 100%)`,
              }}
            >
              {!liveCfg?.mcAvatarConfig?.mode || liveCfg.mcAvatarConfig.mode === 'human_avatar' ? (
                <HumanAvatarStage
                  idleUrl={liveCfg?.mcAvatarConfig?.idleVideoUrl || ''}
                  talkingUrl={liveCfg?.mcAvatarConfig?.talkingVideoUrl || ''}
                  posterUrl={liveCfg?.mcAvatarConfig?.portraitUrl || ''}
                  presetGender={liveCfg?.mcAvatarConfig?.presetGender || 'female'}
                  isTalking={aiSpeakingNow && !aiMuted}
                  fitContain={obsRatio === '16:9'}
                />
              ) : (() => {
                const mockBooth: Booth = {
                  id: boothId,
                  name: shopName,
                  companyName: shopName,
                  tagline: '',
                  description: '',
                  category: 'General',
                  color: primaryColor,
                  logoUrl: '',
                  bannerUrl: '',
                  contactEmail: '',
                  contactUrl: '',
                  positionX: 0,
                  positionZ: 0,
                  rotationY: 0,
                  width: 4,
                  depth: 4,
                };
                const npcOffset = computeNpcPlacement(mockBooth);
                return (
                  <div style={{ width: '100%', height: '100%' }}>
                    <Canvas
                      camera={{ position: [0, 0.96, 2.7], fov: 38 }}
                      gl={{ alpha: true, antialias: true }}
                      style={{ width: '100%', height: '100%' }}
                    >
                      <LiveNpcCameraAim />
                      <ambientLight intensity={1.3} />
                      <directionalLight position={[2, 4, 3]} intensity={1.45} />
                      <directionalLight position={[-2, 2, 1]} intensity={0.6} />
                      <Suspense fallback={null}>
                        <group rotation={[0, -npcOffset.localRotationY, 0]}>
                          <group position={[-npcOffset.localX, -npcOffset.localY, -npcOffset.localZ]}>
                            <SalesAssistantNpc
                              booth={mockBooth}
                              isActiveSession={true}
                              activeAnimation={aiSpeakingNow && !aiMuted ? 'TALKING' : 'IDLE'}
                              onActivate={() => {}}
                            />
                          </group>
                        </group>
                      </Suspense>
                    </Canvas>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Top Facebook Live Bar + Backdrop Promo Strip */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              padding: obsRatio === '9:16' ? '12px 12px 10px' : '12px 18px',
              background: 'linear-gradient(180deg, rgba(2,6,23,0.85) 0%, rgba(2,6,23,0.35) 80%, transparent 100%)',
              display: 'flex',
              flexDirection: obsRatio === '9:16' ? 'column' : 'row',
              alignItems: obsRatio === '9:16' ? 'flex-start' : 'center',
              justifyContent: 'space-between',
              gap: 8,
              zIndex: 2,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {shopLogo ? (
                <img
                  src={resolveAssetUrl(shopLogo)}
                  alt={shopName}
                  style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', border: '2px solid #fff' }}
                />
              ) : (
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: '#1877f2',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 900,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '2px solid #fff',
                  }}
                >
                  {shopName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>{shopName}</span>
                  <span
                    style={{
                      background: '#e11d48',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 900,
                      padding: '2px 7px',
                      borderRadius: 4,
                    }}
                  >
                    TRỰC TIẾP
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#e2e8f0' }}>
                  {campaignTitle}
                  {backdropCfg?.hotline ? ` · ${backdropCfg.hotline}` : ''}
                </div>
              </div>
            </div>

            {/* Clean Promo Price Tags Strip (like Megalive FB reference) */}
            {promoTags.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {promoTags.slice(0, 4).map((tag, idx) => (
                  <div
                    key={`${tag.label}-${idx}`}
                    style={{
                      background: 'rgba(254, 249, 195, 0.94)',
                      color: '#0f172a',
                      padding: '4px 9px',
                      borderRadius: 8,
                      border: `1.5px solid ${accentColor}`,
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    <span style={{ color: '#b91c1c', fontWeight: 900 }}>{tag.price}</span>{' '}
                    <span style={{ color: '#334155' }}>{tag.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bottom Facebook Live Comments & AI MC Subtitle Overlay */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              padding: '24px 14px 12px',
              background: 'linear-gradient(0deg, rgba(2,6,23,0.88) 0%, rgba(2,6,23,0.4) 65%, transparent 100%)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              zIndex: 2,
            }}
          >
            {recentComments.map((c) => (
              <div
                key={c.id}
                style={{
                  background: 'rgba(15, 23, 42, 0.62)',
                  backdropFilter: 'blur(4px)',
                  borderRadius: 12,
                  padding: '6px 10px',
                  fontSize: 12,
                  color: '#f8fafc',
                  maxWidth: obsRatio === '9:16' ? '92%' : '62%',
                }}
              >
                <strong style={{ color: '#ffffff' }}>{c.authorName}</strong>{' '}
                <span style={{ color: '#e2e8f0' }}>{c.message}</span>
                {c.replyText && (
                  <div style={{ color: '#86efac', marginTop: 2, fontSize: 11 }}>
                    <strong>AI MC:</strong> {c.replyText}
                  </div>
                )}
              </div>
            ))}

            {aiSubtitle && (
              <div
                style={{
                  background: 'rgba(24, 119, 242, 0.28)',
                  border: '1px solid rgba(96, 165, 250, 0.55)',
                  borderRadius: 10,
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#eff6ff',
                  maxWidth: obsRatio === '9:16' ? '95%' : '70%',
                }}
              >
                {aiSubtitle}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: '100dvh',
        background: '#0b1120',
        color: '#f8fafc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Promo-Tag Banner */}
      <header
        style={{
          background: `linear-gradient(135deg, ${primaryColor} 0%, #0f172a 100%)`,
          borderBottom: `2px solid ${accentColor}`,
          padding: '12px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onBackToExpo}
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.28)',
              background: 'rgba(15, 23, 42, 0.55)',
              color: '#fff',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            ← {liveT.backToExpo}
          </button>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 800,
                  background: isLive ? '#dc2626' : '#334155',
                  color: '#fff',
                }}
              >
                {isLive ? liveT.liveNow : liveCfg?.liveStatus === 'scheduled' ? liveT.scheduled : liveT.room247}
              </span>
              <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 600 }}>
                {platform === 'facebook'
                  ? 'Facebook Live'
                  : platform === 'tiktok'
                    ? liveT.tiktokStudio
                    : platform === 'hls'
                      ? 'Video Live'
                      : 'AI Live 24/7'}
              </span>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 700,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#e2e8f0',
                }}
                title="Số người đang xem phòng Live"
              >
                {viewerCount} {liveT.watching}
              </span>
              <UiLocaleSelector compact darkSurface />
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 800 }}>{campaignTitle}</h1>
            <div style={{ fontSize: 12, color: '#e2e8f0' }}>
              {shopName}
              {backdropCfg?.scheduleText ? ` · ${backdropCfg.scheduleText}` : ''}
              {backdropCfg?.hotline ? ` · Hotline: ${backdropCfg.hotline}` : ''}
            </div>
          </div>
        </div>

        {/* Promo Tags Strip (like Megalive reference) */}
        {promoTags.length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {promoTags.map((tag, idx) => (
              <div
                key={`${tag.label}-${idx}`}
                style={{
                  background: 'rgba(255,255,255,0.94)',
                  color: '#0f172a',
                  padding: '6px 12px',
                  borderRadius: 10,
                  border: `2px solid ${accentColor}`,
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: 14, fontWeight: 900, color: '#b91c1c' }}>{tag.price}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#334155' }}>{tag.label}</span>
              </div>
            ))}
          </div>
        )}
      </header>

      {/* Main Content Grid */}
      <main
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: isNarrowMobile ? '1fr' : 'minmax(0, 1fr) 360px',
          gap: isNarrowMobile ? 12 : 16,
          padding: isNarrowMobile ? 10 : 16,
          maxWidth: 1440,
          width: '100%',
          margin: '0 auto',
          boxSizing: 'border-box',
        }}
      >
        {/* Left: Video / Livestream Stage */}
        <section
          style={{
            background: '#111827',
            borderRadius: 16,
            border: '1px solid #1e293b',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              position: 'relative',
              width: '100%',
              background: '#020617',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: effectiveStageAspect === '9:16' ? 'min(340px, calc(62dvh * 9 / 16))' : '100%',
                aspectRatio: effectiveStageAspect === '9:16' ? '9 / 16' : '16 / 9',
                maxHeight: effectiveStageAspect === '9:16' ? '62dvh' : undefined,
                background: '#020617',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto',
              }}
            >
            {platform === 'facebook' && facebookEmbedUrl ? (
              <iframe
                title={`Facebook Live - ${shopName}`}
                src={facebookEmbedUrl}
                style={{ width: '100%', height: '100%', border: 'none' }}
                allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : (platform === 'hls' || (platform === 'tiktok' && (isHlsUrl || Boolean(tiktokProxyUrl)))) && (tiktokProxyUrl || liveUrl) ? (
              <HlsVideoPlayer
                src={tiktokProxyUrl ? resolveAssetUrl(tiktokProxyUrl) : liveUrl}
                poster={backdropImg || undefined}
                onAspectDetected={setDetectedAspect}
              />
            ) : (liveCfg?.liveVideos?.length || 0) > 0 ? (
              <>
                <video
                  ref={videoRef}
                  key={liveCfg!.liveVideos![loopVideoIdx % liveCfg!.liveVideos!.length].id}
                  src={resolveAssetUrl(
                    liveCfg!.liveVideos![loopVideoIdx % liveCfg!.liveVideos!.length].url
                  )}
                  controls
                  autoPlay
                  playsInline
                  loop={liveCfg!.liveVideos!.length === 1}
                  poster={backdropImg || undefined}
                  onEnded={() =>
                    setLoopVideoIdx((prev) => (prev + 1) % liveCfg!.liveVideos!.length)
                  }
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    if (v.videoWidth > 0 && v.videoHeight > 0) {
                      setDetectedAspect(v.videoHeight > v.videoWidth ? '9:16' : '16:9');
                    }
                  }}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
                {isDucking && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 12,
                      left: 12,
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: 'rgba(16, 185, 129, 0.9)',
                      color: '#fff',
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    AI MC đang trả lời (tự động giảm âm nền)
                  </div>
                )}
                {featuredProductId &&
                  (() => {
                    const fp = (data?.products || []).find((p) => p.id === featuredProductId);
                    if (!fp) return null;
                    return (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: 16,
                          right: 16,
                          background: 'rgba(15, 23, 42, 0.92)',
                          border: `2px solid ${accentColor}`,
                          borderRadius: 12,
                          padding: '8px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          maxWidth: 260,
                        }}
                      >
                        {fp.images?.[0] && (
                          <img
                            src={resolveAssetUrl(fp.images[0])}
                            alt={fp.name}
                            style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }}
                          />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 800, color: '#fff' }}>{fp.name}</div>
                          <div style={{ fontSize: 12, fontWeight: 900, color: '#fbbf24' }}>
                            {formatPriceVnd(fp.price, fp.currency)}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
              </>
            ) : (
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 24,
                  textAlign: 'center',
                  background: backdropImg
                    ? `linear-gradient(rgba(2,6,23,0.45), rgba(2,6,23,0.75)), url("${backdropImg}") center/cover no-repeat`
                    : `linear-gradient(135deg, ${primaryColor} 0%, #0f172a 100%)`,
                }}
              >
                <div
                  style={{
                    padding: '6px 14px',
                    borderRadius: 999,
                    background: aiLoopActive ? '#059669' : isLive ? '#dc2626' : 'rgba(15,23,42,0.85)',
                    border: '1px solid rgba(255,255,255,0.2)',
                    fontSize: 12,
                    fontWeight: 800,
                    marginBottom: 12,
                  }}
                >
                  {aiLoopActive
                    ? aiSpeakingNow
                      ? `🎙️ ${liveT.mcSpeaking} (${(aiLoopIdx % Math.max(1, aiLoopItems.length)) + 1}/${aiLoopItems.length})`
                      : '🤖 AI LIVE MC 24/24'
                    : platform === 'tiktok'
                      ? liveT.tiktokOffline
                      : platform === 'facebook' && !facebookEmbedUrl
                        ? uiLocale === 'en'
                          ? 'Facebook channel is currently offline'
                          : uiLocale === 'zh'
                            ? 'Facebook 频道目前暂未开播'
                            : 'Kênh Facebook hiện chưa phát trực tiếp'
                        : isLive
                          ? liveT.liveNow
                          : liveT.liveStageTitle}
                </div>

                {aiLoopActive && aiLoopItems.length > 0 ? (() => {
                  const activeItem = aiLoopItems[aiLoopIdx % aiLoopItems.length];
                  const activeProd = (data?.products || []).find((p) => p.id === activeItem.productId) || null;
                  const prodImg = activeProd?.images?.[0] ? resolveAssetUrl(activeProd.images[0]) : '';
                  return (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-end',
                        justifyContent: 'center',
                        gap: 18,
                        flexWrap: 'wrap',
                        maxWidth: 740,
                        width: '100%',
                      }}
                    >
                      {/* Real 3D Female MC Presenter standing beside the product */}
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 6,
                          padding: '10px 12px',
                          borderRadius: 16,
                          background: 'rgba(15, 23, 42, 0.85)',
                          border: aiSpeakingNow ? '1.5px solid #10b981' : '1px solid rgba(255,255,255,0.16)',
                          minWidth: 168,
                        }}
                      >
                        <div style={{ width: 176, height: 236, borderRadius: 12, overflow: 'hidden', background: 'radial-gradient(circle at 50% 35%, rgba(16,185,129,0.22), rgba(2,6,23,0.72))' }}>
                          {!liveCfg?.mcAvatarConfig?.mode || liveCfg.mcAvatarConfig.mode === 'human_avatar' ? (
                            <HumanAvatarStage
                              idleUrl={liveCfg?.mcAvatarConfig?.idleVideoUrl || ''}
                              talkingUrl={liveCfg?.mcAvatarConfig?.talkingVideoUrl || ''}
                              posterUrl={liveCfg?.mcAvatarConfig?.portraitUrl || ''}
                              presetGender={liveCfg?.mcAvatarConfig?.presetGender || 'female'}
                              isTalking={aiSpeakingNow && !aiMuted}
                            />
                          ) : (() => {
                            const mockBooth: Booth = {
                              id: boothId,
                              name: shopName,
                              companyName: shopName,
                              tagline: '',
                              description: '',
                              category: 'General',
                              color: primaryColor,
                              logoUrl: '',
                              bannerUrl: '',
                              contactEmail: '',
                              contactUrl: '',
                              positionX: 0,
                              positionZ: 0,
                              rotationY: 0,
                              width: 4,
                              depth: 4,
                            };
                            const npcOffset = computeNpcPlacement(mockBooth);
                            return (
                              <Canvas
                                camera={{ position: [0, 0.96, 2.7], fov: 38 }}
                                gl={{ alpha: true, antialias: true }}
                                style={{ width: '100%', height: '100%' }}
                              >
                                <LiveNpcCameraAim />
                                <ambientLight intensity={1.3} />
                                <directionalLight position={[2, 4, 3]} intensity={1.45} />
                                <directionalLight position={[-2, 2, 1]} intensity={0.6} />
                                <Suspense fallback={null}>
                                  <group rotation={[0, -npcOffset.localRotationY, 0]}>
                                    <group position={[-npcOffset.localX, -npcOffset.localY, -npcOffset.localZ]}>
                                      <SalesAssistantNpc
                                        booth={mockBooth}
                                        isActiveSession={true}
                                        activeAnimation={aiSpeakingNow && !aiMuted ? 'TALKING' : 'IDLE'}
                                        onActivate={() => { }}
                                      />
                                    </group>
                                  </group>
                                </Suspense>
                              </Canvas>
                            );
                          })()}
                        </div>
                        <div style={{ fontSize: 11, fontWeight: 800, color: '#34d399' }}>
                          {aiSpeakingNow && !aiMuted ? '● MC AI Đang giới thiệu' : 'MC AI Live 24/7'}
                        </div>
                        {autoplayBlocked && !aiMuted && (
                          <button
                            type="button"
                            onClick={() => {
                              setAutoplayBlocked(false);
                              setAiLoopIdx((prev) => prev);
                              speakLine(activeItem.scriptText, activeItem.audioUrl, aiLang, () => {
                                setAiLoopIdx((prev) => (prev + 1) % aiLoopItems.length);
                              });
                            }}
                            style={{
                              padding: '5px 10px',
                              borderRadius: 999,
                              border: 'none',
                              background: '#f59e0b',
                              color: '#0f172a',
                              fontWeight: 800,
                              fontSize: 11,
                              cursor: 'pointer',
                            }}
                          >
                            🔊 Bấm để bật tiếng
                          </button>
                        )}
                      </div>

                      {/* Product Spotlight Card */}
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 10,
                          flex: '1 1 320px',
                          maxWidth: 520,
                          background: 'rgba(15, 23, 42, 0.82)',
                          border: '1px solid rgba(16, 185, 129, 0.45)',
                          borderRadius: 16,
                          padding: 16,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', textAlign: 'left' }}>
                          {prodImg && (
                            <img
                              src={prodImg}
                              alt={activeItem.productName}
                              style={{ width: 76, height: 76, borderRadius: 10, objectFit: 'cover', flexShrink: 0, border: '1px solid rgba(255,255,255,0.2)' }}
                            />
                          )}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 11, color: '#34d399', fontWeight: 700 }}>
                              Sản phẩm {(aiLoopIdx % aiLoopItems.length) + 1} / {aiLoopItems.length}
                            </div>
                            <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', marginTop: 2 }}>
                              {activeItem.productName}
                            </div>
                            {activeProd && (
                              <div style={{ fontSize: 14, fontWeight: 700, color: '#fbbf24', marginTop: 2 }}>
                                {formatPriceVnd(activeProd.price, activeProd.currency)}
                              </div>
                            )}
                          </div>
                        </div>
                        <div style={{ fontSize: 13, color: '#e2e8f0', lineHeight: 1.5, textAlign: 'left', width: '100%' }}>
                          {aiSubtitle || activeItem.scriptText}
                        </div>
                        {aiPlayNotice && (
                          <div style={{ fontSize: 12, color: '#fde68a', width: '100%', textAlign: 'left' }}>
                            {aiPlayNotice}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })() : (
                  <>
                    <h2 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>{shopName}</h2>
                    <p style={{ margin: '8px 0 16px', fontSize: 14, color: '#e2e8f0', maxWidth: 520 }}>
                      {platform === 'ai_247' && aiLoopItems.length > 0
                        ? `▶ ${liveT.turnOnAiMc} (${aiLoopItems.length})`
                        : platform === 'tiktok'
                          ? liveUrl
                            ? liveT.waitingTiktok
                            : liveT.tiktokNotConfigured
                          : liveUrl
                            ? liveT.openExternalHint
                            : liveT.stageReady}
                    </p>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                      {platform === 'ai_247' && aiLoopItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setAiLoopActive(true)}
                          style={{
                            padding: '10px 20px',
                            borderRadius: 10,
                            border: 'none',
                            background: '#10b981',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: 13,
                            cursor: 'pointer',
                          }}
                        >
                          ▶ Bật AI MC Live 24/24 ({aiLoopItems.length} SP)
                        </button>
                      )}
                      <button
                type="button"
                onClick={() => setZaloModalOpen(true)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#0068ff',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                📞 Zalo Call
              </button>
              {platform !== 'ai_247' && externalLiveUrl && (
                        <a
                          href={externalLiveUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            padding: '10px 20px',
                            borderRadius: 10,
                            background: platform === 'tiktok' ? '#fe2c55' : '#1877f2',
                            color: '#fff',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: 14,
                          }}
                        >
                          {liveT.openOn} {platform === 'tiktok' ? 'TikTok' : 'Facebook'} ↗
                        </a>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            </div>
          </div>

          {/* Action Bar below player */}
          <div
            style={{
              padding: '12px 16px',
              borderTop: '1px solid #1e293b',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              fontSize: 13,
            }}
          >
            <div style={{ color: '#cbd5e1' }}>
              {liveT.boothLabel}: <strong style={{ color: '#fff' }}>{data?.booth.name}</strong> ·{' '}
              <span>{data?.products.length || 0} {liveT.productsCount}</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setStageAspectMode('auto')}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: stageAspectMode === 'auto' ? '1px solid #38bdf8' : '1px solid #334155',
                  background: stageAspectMode === 'auto' ? '#0c4a6e' : '#1e293b',
                  color: stageAspectMode === 'auto' ? '#e0f2fe' : '#cbd5e1',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                🔄 {liveT.autoAspect} ({effectiveStageAspect})
              </button>
              <button
                type="button"
                onClick={() => setStageAspectMode('16:9')}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: stageAspectMode === '16:9' ? '1px solid #fbbf24' : '1px solid #334155',
                  background: stageAspectMode === '16:9' ? '#451a03' : '#1e293b',
                  color: '#fbbf24',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                📺 {liveT.frame169}
              </button>
              <button
                type="button"
                onClick={() => setStageAspectMode('9:16')}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: stageAspectMode === '9:16' ? '1px solid #34d399' : '1px solid #334155',
                  background: stageAspectMode === '9:16' ? '#064e3b' : '#1e293b',
                  color: '#34d399',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                📱 {liveT.frame916}
              </button>
              <button
                type="button"
                onClick={() => setZaloModalOpen(true)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#0068ff',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                📞 Zalo Call
              </button>
              {platform !== 'ai_247' && externalLiveUrl && (
                <a
                  href={externalLiveUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    background: '#1e293b',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  {liveT.openOriginalLive} ↗
                </a>
              )}
            </div>
          </div>

          {/* Phase 4: AI Live 24/24 Multilingual MC Controls — ONLY shown in ai_247 mode */}
          {platform === 'ai_247' && (
          <div
            style={{
              padding: '12px 16px',
              borderTop: '1px solid #1e293b',
              background: '#0f172a',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#10b981' }}>🤖 AI MC LIVE 24/24</span>
                <select
                  aria-label="Ngôn ngữ AI MC"
                  value={aiLang}
                  onChange={(e) => {
                    const nextLang = e.target.value as AiLiveLanguage;
                    stopAiSpeech();
                    setAiLang(nextLang);
                    if (nextLang === 'vi-north' || nextLang === 'vi-south') {
                      globalVoiceManager.switchVoice(nextLang);
                    }
                  }}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '1px solid #334155',
                    background: '#1e293b',
                    color: '#f8fafc',
                    fontSize: 12,
                  }}
                >
                  {AI_LIVE_LANG_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              {platform === 'ai_247' ? (
                <button
                  type="button"
                  onClick={() => {
                    setAiMuted((prev) => !prev);
                    setAutoplayBlocked(false);
                  }}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: aiMuted ? '#475569' : '#10b981',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  {aiMuted ? `🔇 ${liveT.aiMutedBtn}` : `🔊 ${liveT.aiSpeakingBtn}`}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setAiLoopActive((prev) => {
                      const next = !prev;
                      userPausedAiRef.current = !next;
                      return next;
                    })
                  }
                  style={{
                    padding: '6px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: aiLoopActive ? '#dc2626' : '#10b981',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  {aiLoopActive ? '⏹ Tạm dừng AI MC' : '▶ Bật AI MC Live 24/24'}
                </button>
              )}
            </div>
            {aiSubtitle && (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  fontSize: 12,
                  color: '#d1fae5',
                }}
              >
                {aiSubtitle}
              </div>
            )}
          </div>
          )}
        </section>

        {/* Right: Comments & Products Sidebar */}
        <aside
          style={{
            background: '#111827',
            borderRadius: 16,
            border: '1px solid #1e293b',
            display: 'flex',
            flexDirection: 'column',
            minHeight: isNarrowMobile ? 340 : 480,
            maxHeight: isNarrowMobile ? '460px' : 'calc(100dvh - 130px)',
          }}
        >
          <div style={{ display: 'flex', borderBottom: '1px solid #1e293b' }}>
            <button
              type="button"
              onClick={() => setActiveTab('comments')}
              style={{
                flex: 1,
                padding: '12px 10px',
                border: 'none',
                background: activeTab === 'comments' ? '#1e293b' : 'transparent',
                color: activeTab === 'comments' ? '#38bdf8' : '#94a3b8',
                fontWeight: 800,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {liveT.commentsTab} ({comments.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              style={{
                flex: 1,
                padding: '12px 10px',
                border: 'none',
                background: activeTab === 'products' ? '#1e293b' : 'transparent',
                color: activeTab === 'products' ? '#38bdf8' : '#94a3b8',
                fontWeight: 800,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {liveT.productsTab} ({data?.products.length || 0})
            </button>
          </div>

          {activeTab === 'comments' ? (
            <>
              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                {comments.length === 0 ? (
                  <div style={{ color: '#64748b', fontSize: 13, textAlign: 'center', marginTop: 24 }}>
                    {liveT.noComments}
                  </div>
                ) : (
                  comments.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        background: '#1e293b',
                        borderRadius: 10,
                        padding: '8px 10px',
                        fontSize: 13,
                      }}
                    >
                      <div style={{ fontWeight: 700, color: '#38bdf8', fontSize: 12 }}>
                        {c.authorName}
                      </div>
                      <div style={{ color: '#f1f5f9', marginTop: 2 }}>{c.message}</div>
                      {c.replyText && (
                        <div
                          style={{
                            marginTop: 6,
                            padding: '6px 8px',
                            borderRadius: 8,
                            background: 'rgba(16, 185, 129, 0.14)',
                            borderLeft: '3px solid #10b981',
                            color: '#d1fae5',
                            fontSize: 12,
                          }}
                        >
                          <strong>AI MC:</strong> {c.replyText}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (platform === 'ai_247' || aiLoopActive) {
                    void handleAskAiMc();
                  } else {
                    void handlePostComment(e);
                  }
                }}
                style={{
                  padding: 12,
                  borderTop: '1px solid #1e293b',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <input
                  type="text"
                  placeholder={liveT.yourName}
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  maxLength={60}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid #334155',
                    background: '#0f172a',
                    color: '#f8fafc',
                    fontSize: 12,
                  }}
                />
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    placeholder={liveT.writeComment}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    maxLength={400}
                    style={{
                      flex: 1,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #334155',
                      background: '#0f172a',
                      color: '#f8fafc',
                      fontSize: 12,
                    }}
                  />
                  <button
                    type="submit"
                    disabled={
                      (platform === 'ai_247' || aiLoopActive ? askingAi : posting || !authorName.trim()) ||
                      !commentText.trim()
                    }
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#0284c7',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {posting ? '...' : liveT.send}
                  </button>
                  {platform === 'ai_247' && (
                  <button
                    type="button"
                    onClick={handleAskAiMc}
                    disabled={askingAi || !commentText.trim()}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#10b981',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {askingAi ? '...' : liveT.askAi}
                  </button>
                  )}
                </div>
              </form>
            </>
          ) : (
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              {(data?.products || []).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedProduct(p)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: 8,
                    borderRadius: 10,
                    border: '1px solid #1e293b',
                    background: '#0f172a',
                    color: '#f8fafc',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  {p.images?.[0] ? (
                    <img
                      src={resolveAssetUrl(p.images[0])}
                      alt={p.name}
                      style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8 }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 8,
                        background: '#1e293b',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                        color: '#64748b',
                      }}
                    >
                      SP
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {p.name}
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#fbbf24', marginTop: 2 }}>
                      {formatPriceVnd(p.price, p.currency)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>
      </main>

      {/* Product Quick Modal */}
      {selectedProduct && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedProduct(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.78)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 50,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: 16,
              maxWidth: 460,
              width: '100%',
              padding: 20,
              color: '#f8fafc',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>{selectedProduct.name}</h3>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                style={{
                  border: 'none',
                  background: '#1e293b',
                  color: '#fff',
                  borderRadius: 8,
                  padding: '4px 10px',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#fbbf24', marginTop: 6 }}>
              {formatPriceVnd(selectedProduct.price, selectedProduct.currency)}
            </div>
            <p style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.5 }}>
              {selectedProduct.description || liveT.defaultDesc}
            </p>
            {selectedProduct.contactUrl && (
              <a
                href={selectedProduct.contactUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-block',
                  marginTop: 8,
                  padding: '8px 14px',
                  borderRadius: 8,
                  background: '#0284c7',
                  color: '#fff',
                  textDecoration: 'none',
                  fontWeight: 700,
                  fontSize: 13,
                }}
              >
                Xem chi tiết / Đặt mua ↗
              </a>
            )}
          </div>
        </div>
      )}
      <ZaloCallModal
        open={zaloModalOpen}
        shopName={shopName}
        rawPhoneOrUrl={
          (typeof cfgExtra.zaloPhone === 'string' && cfgExtra.zaloPhone.trim()) ||
          backdropCfg?.hotline ||
          data?.company?.contactPhone ||
          ''
        }
        onClose={() => setZaloModalOpen(false)}
      />
    </div>
  );
};
