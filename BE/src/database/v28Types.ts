import type { Booth } from '../schemas/expoSchemas.js';
import type { BoothLifecycleStatus } from '../schemas/v28Schemas.js';

export const MAX_PRODUCTS_PER_COMPANY = 300;
export const DEFAULT_EXHIBITOR_MAX_PRODUCTS = 50;

export interface V28CompanyAccount {
  id: string;
  username: string;
  companyId: string;
  companyName?: string;
  boothId: string | null;
  boothName?: string | null;
  maxProducts: number;
  status: 'active' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

export interface V28BoothLiveVideoItem {
  id: string;
  title: string;
  url: string;
  sourceType: 'url' | 'upload' | 'ai_generated';
  aspectRatio?: '16:9' | '9:16';
  productId?: string | null;
  createdAt: string;
}

export interface V28McAvatarConfig {
  mode: '3d_npc' | 'human_avatar';
  presetGender?: 'female' | 'male' | 'custom';
  portraitUrl: string;
  idleVideoUrl: string;
  talkingVideoUrl: string;
  updatedAt: string;
}

export interface V28BoothLiveConfig {
  boothId: string;
  companyId: string | null;
  livePlatform: 'off' | 'facebook' | 'tiktok' | 'hls' | 'ai_247';
  liveUrl: string;
  liveStatus: 'off' | 'scheduled' | 'live';
  liveTitle: string;
  backdropConfig: {
    templateStyle: 'agri_green' | 'ocop_gold' | 'tech_blue';
    campaignTitle: string;
    shopName: string;
    scheduleText: string;
    hotline: string;
    websiteText: string;
    primaryColor: string;
    accentColor: string;
    promoTags: Array<{ label: string; price: string }>;
    showQr: boolean;
  };
  backdropImageUrl: string;
  liveVideos: V28BoothLiveVideoItem[];
  mcAvatarConfig: V28McAvatarConfig;
  updatedAt: string;
}

export interface V28BoothLiveComment {
  id: string;
  boothId: string;
  authorName: string;
  message: string;
  replyText: string | null;
  language: string;
  createdAt: string;
}

export interface V28DomainOnboardingProduct {
  name: string;
  sku: string;
  price: number;
  currency: string;
  description: string;
  images: string[];
  sourceUrl: string;
}

export interface V28DomainOnboardingRequest {
  id: string;
  domainUrl: string;
  companyName: string;
  companyIntro: string;
  companyId: string | null;
  boothId: string | null;
  submittedBy: string;
  requestedProductsCount: number;
  extractedProducts: V28DomainOnboardingProduct[];
  status: 'pending_approval' | 'approved' | 'rejected';
  reviewNote: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface V28BoothSubmission {
  id: string;
  companyId: string;
  companyName?: string;
  boothId: string;
  boothName?: string;
  submittedBy: string;
  status: 'pending' | 'approved' | 'rejected';
  payload: {
    boothName?: string;
    tagline?: string;
    description?: string;
    color?: string;
    logoUrl?: string;
    contactEmail?: string;
    contactUrl?: string;
    slotProductIds?: Array<string | null>;
  };
  reviewerNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export interface V28BoothRecord extends Booth {
  companyId: string | null;
  status: BoothLifecycleStatus;
}

export interface V28MigrationReport {
  fromVersion: number;
  toVersion: number;
  journalMode: string;
  foreignKeyCheckOk: boolean;
  integrityCheckOk: boolean;
  counts: {
    companies: number;
    booths: number;
    products: number;
    boothSlotAssignments: number;
    importJobs: number;
  };
}
