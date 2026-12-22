import { useSyncExternalStore } from 'react';
import type { LogicalVoiceId } from './globalVoiceManager';

export type UiLocale = 'vi' | 'en' | 'zh';
export type SyncedAiLiveLanguage = 'vi-south' | 'vi-north' | 'en' | 'zh';

const STORAGE_KEY = 'grand-expo.ui-locale.v1';

export const UI_LOCALE_OPTIONS: Array<{ id: UiLocale; shortLabel: string; label: string }> = [
  { id: 'vi', shortLabel: 'VI', label: 'Tiếng Việt' },
  { id: 'en', shortLabel: 'EN', label: 'English' },
  { id: 'zh', shortLabel: '中文', label: '中文' },
];

export interface UiLocaleStrings {
  backToExpo: string;
  mainAvenue: string;
  returnToCenter: string;
  favorite: string;
  favoriteList: string;
  chat: string;
  zaloCall: string;
  web: string;
  buyNow: string;
  share: string;
  shared: string;
  shareFailed: string;
  salesWebsite: string;
  visitWeb: string;
  noWebsite: string;
  contactForPrice: string;
  defaultProductDesc: string;
  products: string;
  boothList: string;
  rewards: string;
  controlGuide: string;
  firstPersonView: string;
  thirdPersonView: string;
  viewMode: string;
  muteAudio: string;
  unmuteAudio: string;
  close: string;
  askAiLive: string;
  more: string;
  graphics3d: string;
  aiConsultant: string;
  mapLabel: string;
  visited: string;
  online: string;
  profile: string;
  returnMainAvenue: string;
  returnCenterHall: string;
  pageLabel: string;
  prevPage: string;
  nextPage: string;
  chatAi: string;
  chatZalo: string;
  productDescTitle: string;
  liveOffline: string;
  liveOnline: string;
  enterLiveRoom: string;
  featuringBadge: string;
}

const DICT: Record<UiLocale, UiLocaleStrings> = {
  vi: {
    backToExpo: 'Quay lại',
    mainAvenue: 'Đường chính',
    returnToCenter: 'Về trung tâm',
    favorite: 'Yêu thích',
    favoriteList: 'Yêu thích',
    chat: 'Chat',
    zaloCall: 'Zalo Call',
    web: 'Web',
    buyNow: 'Mua ngay',
    share: 'Chia sẻ',
    shared: 'Đã copy link',
    shareFailed: 'Không copy được',
    salesWebsite: 'Trang web bán hàng',
    visitWeb: 'Truy cập web ↗',
    noWebsite: 'Chưa có website',
    contactForPrice: 'Liên hệ báo giá',
    defaultProductDesc: 'Sản phẩm trưng bày chính thức tại gian hàng.',
    products: 'SP',
    boothList: 'Danh sách gian',
    rewards: 'Quà tham quan',
    controlGuide: 'Hướng dẫn điều khiển',
    firstPersonView: 'Góc nhìn 1',
    thirdPersonView: 'Góc nhìn 3',
    viewMode: 'Góc nhìn',
    muteAudio: 'Tắt âm thanh',
    unmuteAudio: 'Bật âm thanh',
    close: 'Đóng',
    askAiLive: 'Hỏi AI Live',
    more: 'Thêm',
    graphics3d: 'Đồ họa 3D',
    aiConsultant: 'Tư vấn AI',
    mapLabel: 'Bản đồ',
    visited: 'Đã tham quan',
    online: 'trực tuyến',
    profile: 'Hồ sơ',
    returnMainAvenue: 'Trở về đường chính',
    returnCenterHall: 'Về sảnh trung tâm',
    pageLabel: 'Trang',
    prevPage: 'Trang trước',
    nextPage: 'Trang tiếp',
    chatAi: 'Chat với AI',
    chatZalo: 'Chat Zalo',
    productDescTitle: 'MÔ TẢ SẢN PHẨM',
    liveOffline: 'CHƯA CÓ PHIÊN LIVE',
    liveOnline: '● ĐANG LIVE',
    enterLiveRoom: 'VÀO PHÒNG LIVE →',
    featuringBadge: '★ Đang giới thiệu',
  },
  en: {
    backToExpo: 'Back',
    mainAvenue: 'Main Road',
    returnToCenter: 'Center',
    favorite: 'Favorite',
    favoriteList: 'Favorites',
    chat: 'Chat',
    zaloCall: 'Zalo Call',
    web: 'Web',
    buyNow: 'Buy Now',
    share: 'Share',
    shared: 'Link copied',
    shareFailed: 'Copy failed',
    salesWebsite: 'Official Store',
    visitWeb: 'Visit site ↗',
    noWebsite: 'No website',
    contactForPrice: 'Contact for price',
    defaultProductDesc: 'Official product showcased at this booth.',
    products: 'Items',
    boothList: 'Booths',
    rewards: 'Rewards',
    controlGuide: 'Controls',
    firstPersonView: '1st Person',
    thirdPersonView: '3rd Person',
    viewMode: 'View',
    muteAudio: 'Mute',
    unmuteAudio: 'Unmute',
    close: 'Close',
    askAiLive: 'Ask AI Live',
    more: 'More',
    graphics3d: '3D Graphics',
    aiConsultant: 'AI Advisor',
    mapLabel: 'Map',
    visited: 'Visited',
    online: 'online',
    profile: 'Profile',
    returnMainAvenue: 'Back to Main Road',
    returnCenterHall: 'Center Hall',
    pageLabel: 'Page',
    prevPage: 'Previous page',
    nextPage: 'Next page',
    chatAi: 'AI Chat',
    chatZalo: 'Zalo Chat',
    productDescTitle: 'DESCRIPTION',
    liveOffline: 'NO LIVE SESSION',
    liveOnline: '● LIVE NOW',
    enterLiveRoom: 'JOIN LIVE ROOM →',
    featuringBadge: '★ Now Featuring',
  },
  zh: {
    backToExpo: '返回',
    mainAvenue: '主干道',
    returnToCenter: '回中心',
    favorite: '收藏',
    favoriteList: '收藏夹',
    chat: '咨询',
    zaloCall: 'Zalo通话',
    web: '官网',
    buyNow: '立即购买',
    share: '分享',
    shared: '已复制链接',
    shareFailed: '复制失败',
    salesWebsite: '官方商城',
    visitWeb: '访问官网 ↗',
    noWebsite: '暂无官网',
    contactForPrice: '联系询价',
    defaultProductDesc: '本展位官方展示商品。',
    products: '件商品',
    boothList: '展位列表',
    rewards: '参观礼遇',
    controlGuide: '操作指南',
    firstPersonView: '第一人称',
    thirdPersonView: '第三人称',
    viewMode: '视角',
    muteAudio: '静音',
    unmuteAudio: '取消静音',
    close: '关闭',
    askAiLive: '问AI主播',
    more: '更多',
    graphics3d: '3D画质',
    aiConsultant: 'AI顾问',
    mapLabel: '地图',
    visited: '已参观',
    online: '在线',
    profile: '资料',
    returnMainAvenue: '返回主干道',
    returnCenterHall: '返回中心厅',
    pageLabel: '第',
    prevPage: '上一页',
    nextPage: '下一页',
    chatAi: 'AI咨询',
    chatZalo: 'Zalo聊天',
    productDescTitle: '商品详情',
    liveOffline: '暂无直播',
    liveOnline: '● 直播中',
    enterLiveRoom: '进入直播间 →',
    featuringBadge: '★ 正在推荐',
  },
};

function readInitialLocale(): UiLocale {
  try {
    if (typeof window === 'undefined') return 'vi';
    const raw = window.localStorage.getItem(STORAGE_KEY)?.trim().toLowerCase();
    if (raw === 'en' || raw === 'zh' || raw === 'vi') return raw;
  } catch {
    // ignore storage access failures
  }
  return 'vi';
}

let currentLocale: UiLocale = readInitialLocale();
const listeners = new Set<() => void>();

export function getUiLocale(): UiLocale {
  return currentLocale;
}

export function setUiLocale(next: UiLocale): void {
  if (currentLocale === next) return;
  currentLocale = next;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, next);
      document.documentElement.lang = next === 'zh' ? 'zh-CN' : next;
    }
  } catch {
    // ignore
  }
  listeners.forEach((fn) => fn());
}

export function subscribeUiLocale(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useUiLocale(): [UiLocale, UiLocaleStrings, (next: UiLocale) => void] {
  const locale = useSyncExternalStore(subscribeUiLocale, getUiLocale, () => 'vi' as UiLocale);
  return [locale, DICT[locale], setUiLocale];
}

export function getUiStrings(locale: UiLocale = currentLocale): UiLocaleStrings {
  return DICT[locale];
}

export function resolveAiLiveLanguageForLocale(
  locale: UiLocale,
  viVoice: LogicalVoiceId = 'vi-south'
): SyncedAiLiveLanguage {
  if (locale === 'en') return 'en';
  if (locale === 'zh') return 'zh';
  return viVoice === 'vi-north' ? 'vi-north' : 'vi-south';
}
