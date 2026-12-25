import { API_BASE_URL } from '../../config/apiConfig';
import {
  v28Request,
  VISITOR_TOKEN_STORAGE_KEY,
  AiLiveLanguage,
  V28AiLiveLoopItem,
  V28BoothLiveComment,
  V28BoothLiveRoomData,
  V28Company,
  V28CompanyAssetProgressSnapshot,
  V28ExhibitionVersionDetail,
  V28RecordBoothVisitResponse,
  V28StartBoothEngagementResponse,
  V28VisitorInteractionType,
  V28VisitorJourneyResponse,
  V28VisitorSessionResponse,
} from './apiTypes';

export function getStoredVisitorToken(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(VISITOR_TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function readStoredVisitorToken(): string | null {
  return getStoredVisitorToken();
}

function saveStoredVisitorToken(token: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(VISITOR_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // ignore storage errors
  }
}

export const v28VisitorApi = {
  async ensureSession(): Promise<V28VisitorSessionResponse> {
    const existing = readStoredVisitorToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (existing) headers['X-Visitor-Token'] = existing;
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/session`, {
      method: 'POST',
      headers,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Lỗi phiên khách tham quan (${res.status})`);
    }
    const data = body as V28VisitorSessionResponse;
    saveStoredVisitorToken(data.visitorToken);
    return data;
  },

  async getJourney(versionId: string): Promise<V28VisitorJourneyResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
    let res = await fetch(`${API_BASE_URL}/api/v28/visitor/journey${qs}`, {
      headers: { 'X-Visitor-Token': token },
    });
    if (res.status === 401) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
      res = await fetch(`${API_BASE_URL}/api/v28/visitor/journey${qs}`, {
        headers: { 'X-Visitor-Token': token },
      });
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể tải tiến độ tham quan (${res.status})`);
    }
    return body as V28VisitorJourneyResponse;
  },

  async startVisitEngagement(input: {
    versionId: string;
    boothId: string;
  }): Promise<V28StartBoothEngagementResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/visits/engage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Visitor-Token': token,
      },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể khởi tạo phiên tương tác (${res.status})`);
    }
    return body as V28StartBoothEngagementResponse;
  },

  async recordVisit(input: {
    versionId: string;
    boothId: string;
    interactionType: V28VisitorInteractionType;
    engagementToken: string;
  }): Promise<V28RecordBoothVisitResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/visits`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Visitor-Token': token,
      },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể ghi nhận lượt tham quan (${res.status})`);
    }
    return body as V28RecordBoothVisitResponse;
  },
};

export type V28RedemptionStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'FULFILLED';
export type V28RewardRiskLevel = 'low' | 'medium' | 'high';

export interface V28VisitorRedemptionSummary {
  id: string;
  redemptionCode: string;
  status: V28RedemptionStatus;
  recipientName: string;
  maskedContact: string;
  recordedUniqueBooths: number;
  requiredUniqueBooths: number;
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  fulfilledAt: string | null;
}

export interface V28VisitorRewardStatusResponse {
  exhibitionId: string;
  versionId: string;
  totalBooths: number;
  recordedUniqueBooths: number;
  requiredUniqueBooths: number;
  rewardTitle: string;
  rewardDescription: string;
  policyEnabled: boolean;
  eligibleToSubmit: boolean;
  redemption: V28VisitorRedemptionSummary | null;
}

export interface V28AdminRedemptionListItem {
  id: string;
  redemptionCode: string;
  exhibitionId: string;
  versionId: string;
  recipientName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  recordedUniqueBooths: number;
  requiredUniqueBooths: number;
  status: V28RedemptionStatus;
  riskLevel: V28RewardRiskLevel;
  riskFlags: string[];
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  fulfilledBy: string | null;
  fulfilledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface V28AdminRedemptionDetail extends V28AdminRedemptionListItem {
  visitDurationSec: number;
  visits: Array<{
    boothId: string;
    boothNumber: number;
    zoneCode: string;
    interactionType: string;
    firstVisitedAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    action: string;
    fromStatus: string | null;
    toStatus: string;
    actor: string;
    note: string;
    createdAt: string;
  }>;
}

export interface V28AdminRewardPolicyResponse {
  exhibitionId: string;
  versionId: string;
  totalActiveBooths: number;
  policy: {
    versionId: string;
    requiredUniqueBooths: number;
    rewardTitle: string;
    rewardDescription: string;
    enabled: boolean;
  };
  policyExceedsActiveBooths: boolean;
}

export const v28RewardApi = {
  async getVisitorRewardStatus(versionId: string): Promise<V28VisitorRewardStatusResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/reward-status${qs}`, {
      headers: { 'X-Visitor-Token': token },
      cache: 'no-store',
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể kiểm tra điều kiện nhận quà (${res.status})`);
    }
    return body as V28VisitorRewardStatusResponse;
  },

  getAdminRewardPolicy: (versionId?: string) => {
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
    return v28Request<V28AdminRewardPolicyResponse>(`/admin/reward-policy${qs}`, {
      cache: 'no-store',
    });
  },

  updateAdminRewardPolicy: (input: {
    versionId?: string;
    requiredUniqueBooths: number;
    enabled?: boolean;
  }) =>
    v28Request<V28AdminRewardPolicyResponse>('/admin/reward-policy', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),

  async submitRedemption(input: {
    versionId: string;
    recipientName: string;
    contactPhone?: string;
    contactEmail?: string;
    consentAccepted: boolean;
  }): Promise<V28VisitorRewardStatusResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/redemptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Visitor-Token': token,
      },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể gửi yêu cầu nhận quà (${res.status})`);
    }
    return body as V28VisitorRewardStatusResponse;
  },

  listAdminRedemptions: (params?: { versionId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.versionId) qs.set('versionId', params.versionId);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return v28Request<{ redemptions: V28AdminRedemptionListItem[] }>(`/admin/redemptions${suffix}`);
  },

  getAdminRedemptionDetail: (id: string) =>
    v28Request<{ redemption: V28AdminRedemptionDetail }>(`/admin/redemptions/${encodeURIComponent(id)}`),

  reviewRedemption: (id: string, input: { decision: 'APPROVED' | 'REJECTED'; rejectionReason?: string }) =>
    v28Request<{ redemption: V28AdminRedemptionDetail }>(
      `/admin/redemptions/${encodeURIComponent(id)}/review`,
      { method: 'POST', body: JSON.stringify(input) }
    ),

  fulfillRedemption: (id: string, note?: string) =>
    v28Request<{ redemption: V28AdminRedemptionDetail }>(
      `/admin/redemptions/${encodeURIComponent(id)}/fulfill`,
      { method: 'POST', body: JSON.stringify({ note }) }
    ),

  setBoothVisibility: (exhibitionId: string, versionId: string, boothId: string, hidden: boolean) =>
    v28Request<{ version: V28ExhibitionVersionDetail; activeBoothCount: number }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}/visibility`,
      { method: 'PATCH', body: JSON.stringify({ hidden }) }
    ),

  removeEmptyBooths: (
    exhibitionId: string,
    versionId: string,
    input: { mode: 'single' | 'zone' | 'all'; boothId?: string; zoneId?: string }
  ) =>
    v28Request<{
      version: V28ExhibitionVersionDetail;
      removedBoothIds: string[];
      removedCount: number;
      removedZoneCodes: string[];
      compacted: boolean;
      remainingBoothCount: number;
      remainingZoneCount: number;
    }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/empty-booths/remove`,
      { method: 'POST', body: JSON.stringify(input) }
    ),

  // Phase 6: Automatic Asset Lifecycle Progress & Retry
  getCompanyAssetProgress: (companyId: string) =>
    v28Request<{ progress: V28CompanyAssetProgressSnapshot }>(
      `/companies/${encodeURIComponent(companyId)}/asset-progress`
    ),
  retryFailedCompanyAssets: (
    companyId: string,
    payload?: { productIds?: string[]; assetTypes?: Array<'image' | 'audio_north' | 'audio_south'> }
  ) =>
    v28Request<{ retriedCount: number; progress: V28CompanyAssetProgressSnapshot }>(
      `/companies/${encodeURIComponent(companyId)}/asset-progress/retry`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    ),

  // Multi-Shop Phase 1: Admin Exhibitor Accounts & Exhibitor Portal
  listAdminExhibitors: () =>
    v28Request<{
      accounts: Array<{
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
      }>;
      booths: Array<{ id: string; name: string; companyId: string | null; companyName: string }>;
    }>('/admin/exhibitors'),

  createAdminExhibitor: (payload: {
    companyId?: string;
    companyName?: string;
    category?: string;
    boothId?: string | null;
    username: string;
    password: string;
    maxProducts?: number;
  }) =>
    v28Request<{ account: unknown }>('/admin/exhibitors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAdminExhibitor: (
    id: string,
    payload: { status?: 'active' | 'disabled'; password?: string; boothId?: string | null; maxProducts?: number }
  ) =>
    v28Request<{ account: unknown }>(`/admin/exhibitors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listAdminSubmissions: (status?: 'pending' | 'approved' | 'rejected') =>
    v28Request<{
      submissions: Array<{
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
          slotProductIds?: Array<string | null>;
        };
        reviewerNote: string;
        createdAt: string;
        reviewedAt: string | null;
      }>;
    }>(`/admin/submissions${status ? `?status=${encodeURIComponent(status)}` : ''}`),

  reviewAdminSubmission: (id: string, decision: 'approved' | 'rejected', reviewerNote = '') =>
    v28Request<{ submission: unknown }>(`/admin/submissions/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, reviewerNote }),
    }),

  getExhibitorBooth: (companyId?: string) =>
    v28Request<{
      company: V28Company;
      booth: {
        id: string;
        name: string;
        tagline: string;
        description: string;
        color: string;
        logoUrl: string;
        contactEmail: string;
        contactUrl: string;
      } | null;
      slots: Array<{ slotId: string; productId: string }>;
      quota: { max: number; activeCount: number; remaining: number };
      submissions: Array<{
        id: string;
        status: 'pending' | 'approved' | 'rejected';
        reviewerNote: string;
        createdAt: string;
        reviewedAt: string | null;
      }>;
    }>(`/exhibitor/booth${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),

  submitExhibitorBooth: (payload: {
    companyId?: string;
    boothId?: string;
    boothName?: string;
    tagline?: string;
    description?: string;
    color?: string;
    logoUrl?: string;
    contactEmail?: string;
    contactUrl?: string;
    slotProductIds?: Array<string | null>;
    autoApply?: boolean;
  }) =>
    v28Request<{ submission: unknown; appliedImmediately?: boolean }>('/exhibitor/booth/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Phase 2: Live Backdrop Studio & Live Config
  getBoothLiveConfig: (boothId: string) =>
    v28Request<{
      liveConfig: {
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
        updatedAt: string;
      };
    }>(`/booths/${encodeURIComponent(boothId)}/live-config`),

  updateBoothLiveConfig: (
    boothId: string,
    payload: {
      livePlatform?: 'off' | 'facebook' | 'tiktok' | 'hls' | 'ai_247';
      liveUrl?: string;
      liveStatus?: 'off' | 'scheduled' | 'live';
      liveTitle?: string;
      backdropConfig?: Record<string, unknown>;
    }
  ) =>
    v28Request<{ liveConfig: unknown }>(`/booths/${encodeURIComponent(boothId)}/live-config`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  renderBoothBackdrop: (boothId: string, backdropConfig?: Record<string, unknown>) =>
    v28Request<{ liveConfig: { backdropImageUrl: string }; rendered: { imageUrl: string; bytes: number } }>(
      `/booths/${encodeURIComponent(boothId)}/backdrop/render`,
      {
        method: 'POST',
        body: JSON.stringify(backdropConfig ? { backdropConfig } : {}),
      }
    ),

  uploadProductImage: (dataUrl: string, sourceLabel?: string) =>
    v28Request<{ imageUrl: string; filename?: string; bytes?: number; deduplicated?: boolean }>(
      '/product-images/upload',
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl, sourceLabel }),
      }
    ),

  uploadBoothBackdrop: (boothId: string, dataUrl: string) =>
    v28Request<{ imageUrl: string; liveConfig: { backdropImageUrl: string } }>(
      `/booths/${encodeURIComponent(boothId)}/backdrop/upload`,
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      }
    ),

  resolveBoothFacebookLive: (boothId: string, url?: string) =>
    v28Request<{ hasUrl: boolean; liveUrl: string; coverUrl: string | null; proxyCoverUrl: string | null }>(
      `/booths/${encodeURIComponent(boothId)}/facebook-live/preview${url ? `?url=${encodeURIComponent(url)}` : ''}`
    ),

  // Phase 3: Booth Live Room & Comments
  getBoothLiveRoom: (boothId: string) =>
    v28Request<V28BoothLiveRoomData>(`/booths/${encodeURIComponent(boothId)}/live-room`),

  pulseBoothLiveRoom: (boothId: string, viewerId: string) =>
    v28Request<{ boothId: string; viewerCount: number; comments: V28BoothLiveComment[] }>(
      `/booths/${encodeURIComponent(boothId)}/live-room/pulse?viewerId=${encodeURIComponent(viewerId)}`
    ),

  resolveBoothTikTokLive: (boothId: string, url?: string) =>
    v28Request<{
      isLive: boolean;
      status: number;
      uniqueId: string | null;
      roomId: string | null;
      title: string;
      coverUrl: string | null;
      viewerCount: number;
      hlsUrl: string | null;
      proxyHlsUrl: string | null;
      reason?: string;
    }>(
      `/booths/${encodeURIComponent(boothId)}/tiktok-live/resolve${url ? `?url=${encodeURIComponent(url)}` : ''}`
    ),

  listBoothLiveComments: (boothId: string) =>
    v28Request<{ comments: V28BoothLiveComment[] }>(`/booths/${encodeURIComponent(boothId)}/live-comments`),

  postBoothLiveComment: (
    boothId: string,
    payload: { authorName: string; message: string; language?: string }
  ) =>
    v28Request<{ comment: V28BoothLiveComment }>(`/booths/${encodeURIComponent(boothId)}/live-comments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Phase 4: AI Live 24/24 Multilingual MC
  getBoothAiLiveLoop: (boothId: string, lang: AiLiveLanguage = 'vi-south') =>
    v28Request<{
      boothId: string;
      language: AiLiveLanguage;
      items: V28AiLiveLoopItem[];
    }>(`/booths/${encodeURIComponent(boothId)}/ai-live/loop?lang=${encodeURIComponent(lang)}`),

  getBoothAiLiveItemAudio: (boothId: string, productId: string, lang: AiLiveLanguage = 'vi-south') =>
    v28Request<{ audioUrl: string | null; scriptText?: string; cached: boolean }>(
      `/booths/${encodeURIComponent(boothId)}/ai-live/item?productId=${encodeURIComponent(productId)}&lang=${encodeURIComponent(lang)}`
    ),

  askBoothAiLiveMc: (
    boothId: string,
    payload: { visitorName: string; question: string; language?: AiLiveLanguage }
  ) =>
    v28Request<{
      answerText: string;
      detectedLanguage: AiLiveLanguage;
      audioUrl: string | null;
      commentId: string;
      matchedProductId: string | null;
    }>(`/booths/${encodeURIComponent(boothId)}/ai-live/ask`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};


