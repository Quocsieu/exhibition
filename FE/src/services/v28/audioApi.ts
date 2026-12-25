import { API_BASE_URL } from '../../config/apiConfig';
import {
  v28Request,
  type V28AudioSourceType,
  type V28HybridAudioAsset,
  type V28AudioAssetRecord,
} from './apiTypes';

// ============================================================================
// PHASE 1 — HYBRID MULTI-PROVIDER TTS & ADMIN AUDIO MANAGEMENT API CLIENT
// ============================================================================

export type V28TtsProviderId = 'gemini' | 'vbee' | 'edge' | 'fpt' | 'local-fallback';
export type V28AudioBusinessStatus = 'missing' | 'generating' | 'ready' | 'needs_update' | 'failed';
export type V28AudioMode = 'AUTO' | 'AI_GENERATED' | 'RECORDED';

export interface V28VoiceApprovalRecord {
  approvalId: string;
  configSignature: string;
  provider: V28TtsProviderId;
  modelId: string;
  voiceId: string;
  speed: number;
  style: string;
  sampleAudioId: string;
  sampleAudioUrl: string;
  sampleTranscript: string;
  status: 'previewed' | 'approved' | 'revoked';
  approvedBy: string;
  approvedAt: string;
  createdAt: string;
}

export interface V28TtsVoiceOption {
  id: string;
  label: string;
  provider: V28TtsProviderId;
  language: string;
  gender: 'female' | 'male';
  region?: 'north' | 'south' | 'central' | 'neutral';
  description: string;
  recommended?: boolean;
}

export type V28TtsProviderHealthState =
  | 'unconfigured'
  | 'configured_unverified'
  | 'ready_verified'
  | 'permission_denied'
  | 'quota_exhausted'
  | 'cooldown_locked'
  | 'unavailable'
  | 'disabled';

export interface V28TtsProviderStatus {
  id: V28TtsProviderId;
  displayName: string;
  enabled: boolean;
  configured: boolean;
  available: boolean;
  healthState?: V28TtsProviderHealthState;
  healthLabel?: string;
  cooldownRemainingSec?: number;
  lastError?: string;
  lastCheckedAt?: string;
  defaultModel: string;
  defaultVoice: string;
  audioFormat: 'wav' | 'mp3';
  priorityRank: number;
  paidApi: boolean;
  notes: string;
  reason?: string;
  voices: V28TtsVoiceOption[];
}

export interface V28AdminAudioItem {
  entityType: 'product' | 'booth' | 'welcome';
  entityId: string;
  slotKey: string;
  entityName: string;
  imageUrl: string;
  subtitle: string;
  audioMode: V28AudioMode;
  preferredProvider: string;
  configuredModelId: string;
  configuredVoiceId: string;
  configuredSpeed: number;
  configuredStyle: string;
  defaultTranscript: string;
  transcript: string;
  status: V28AudioBusinessStatus;
  sourceType: V28AudioSourceType | null;
  provider: string | null;
  modelId: string | null;
  voiceId: string | null;
  mimeType: string | null;
  durationSec: number;
  needsUpdate: boolean;
  originalFilename: string;
  errorMessage: string;
  audioId: string | null;
  audioUrl: string | null;
  updatedAt: string | null;
}

export interface V28AudioBatchEstimate {
  totalTargets: number;
  skippedAlreadyReady: number;
  skippedManualUploaded: number;
  totalCharacters: number;
  estimatedDurationSec: number;
  estimatedCostNote: string;
  concurrency: number;
  voiceApproved: boolean;
  approvedConfigSignature: string | null;
  targets: Array<{
    entityType: 'product' | 'booth' | 'welcome';
    entityId: string;
    slotKey: string;
    label: string;
    chars: number;
    reason: 'missing' | 'needs_update' | 'failed';
  }>;
}

export interface V28AudioBatchJobStatus {
  jobId: string;
  status: 'queued' | 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';
  totalItems: number;
  completedItems: number;
  succeededItems: number;
  failedItems: number;
  skippedItems: number;
  concurrency: number;
  providerOverride: string;
  voiceId: string;
  logicalVoiceId?: string;
  approvalId: string;
  pauseReason: string;
  createdBy: string;
  errors: Array<{ entityType: string; entityId: string; label: string; error: string }>;
  pendingItems?: Array<{ entityType: string; entityId: string; slotKey: string; label: string; logicalVoiceId?: string }>;
  createdAt: string;
  updatedAt: string;
}

export type V28NeutralVoiceProfileId = 'female_standard' | 'male_standard' | 'female_warm';

export interface V28NeutralVoiceProfile {
  id: V28NeutralVoiceProfileId;
  label: string;
  gender: 'female' | 'male';
  description: string;
  recommended?: boolean;
}

export const v28AudioApi = {
  getProviders: () =>
    v28Request<{
      priority: V28TtsProviderId[];
      providers: V28TtsProviderStatus[];
      voices: V28TtsVoiceOption[];
      voiceProfiles?: V28NeutralVoiceProfile[];
      legacyFallbackEnabled: boolean;
      storageDriver: string;
    }>('/tts/providers'),

  getOverview: (limit = 30) =>
    v28Request<{
      overview: {
        totalAssets: number;
        readyCount: number;
        realReadyCount?: number;
        boothReadyCount?: number;
        productReadyCount?: number;
        sharedCompanyReadyCount?: number;
        legacyChimeCount?: number;
        pendingCount: number;
        failedCount: number;
        currentFailedEntities?: number;
        historicalFailedRows?: number;
        needsUpdateCount: number;
        uploadedCount: number;
        scope?: {
          companyId?: string;
          exhibitionTitle?: string;
          occupiedBoothCount: number;
          totalBoothSlots: number;
          activeProductCount: number;
        };
        providerLabel: string;
        storageDriver: string;
        providers: V28TtsProviderStatus[];
        metrics: {
          cacheHits: number;
          cacheMisses: number;
          generationFailures: number;
          inFlightDeduplicated: number;
          uploadedHits: number;
          pregeneratedHits: number;
        };
      };
    }>(`/audio/overview?limit=${limit}`),

  resolveAudioFirst: (params: {
    entityType: 'product' | 'booth' | 'welcome' | 'faq';
    entityId: string;
    slotKey?: string;
    voice?: string;
  }) => {
    const qs = new URLSearchParams({
      entityType: params.entityType,
      entityId: params.entityId,
    });
    if (params.slotKey) qs.set('slotKey', params.slotKey);
    if (params.voice) qs.set('voice', params.voice);
    return v28Request<{
      found: boolean;
      source: 'uploaded' | 'pre_generated' | 'cached' | null;
      asset: V28HybridAudioAsset | null;
    }>(`/audio/resolve?${qs.toString()}`);
  },

  synthesizeRealtime: (
    payload: {
      text: string;
      entityType?: 'product' | 'booth' | 'welcome' | 'faq';
      entityId?: string;
      slotKey?: string;
      voiceId?: string;
      speed?: number;
    },
    signal?: AbortSignal
  ) =>
    v28Request<{
      asset: V28HybridAudioAsset;
      source: 'uploaded' | 'pre_generated' | 'cached' | 'synthesized';
      cacheHit: boolean;
      fallbackUsed: boolean;
    }>('/tts/synthesize', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  checkProviderConnection: (provider: V28TtsProviderId, runLiveSynthesis = false) =>
    v28Request<{
      provider: V28TtsProviderId;
      ok: boolean;
      mode: 'config_only' | 'live_synthesis';
      status: V28TtsProviderStatus;
      message: string;
    }>('/admin/audio/providers/check', {
      method: 'POST',
      body: JSON.stringify({ provider, runLiveSynthesis }),
    }),

  listAdminItems: (params?: {
    entityType?: 'product' | 'booth' | 'welcome' | 'all';
    companyId?: string;
    status?: V28AudioBusinessStatus | 'all';
    q?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.entityType) qs.set('entityType', params.entityType);
    if (params?.companyId) qs.set('companyId', params.companyId);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    return v28Request<{
      items: V28AdminAudioItem[];
      total: number;
      page: number;
      totalPages: number;
      summary: Record<V28AudioBusinessStatus, number>;
      scopedCompanyId?: string | null;
      scopedCompanyName?: string | null;
    }>(`/admin/audio/items?${qs.toString()}`);
  },

  generateAdminAudio: (payload: {
    entityType: 'product' | 'booth' | 'welcome';
    entityId: string;
    slotKey?: string;
    transcript: string;
    voiceId?: string;
    preferredProvider?: V28TtsProviderId;
    speed?: number;
  }) =>
    v28Request<{ asset: V28HybridAudioAsset; fallbackUsed: boolean }>('/admin/audio/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadAdminAudio: (payload: {
    entityType: 'product' | 'booth' | 'welcome';
    entityId: string;
    slotKey?: string;
    transcript?: string;
    filename: string;
    mimeType: string;
    fileBase64: string;
  }) =>
    v28Request<{ asset: V28HybridAudioAsset }>('/admin/audio/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmUploadedAudio: (audioId: string) =>
    v28Request<{ asset: V28HybridAudioAsset }>(`/admin/audio/${encodeURIComponent(audioId)}/confirm`, {
      method: 'POST',
    }),

  deleteAdminAudio: (audioId: string) =>
    v28Request<{ deleted: boolean; blobDeleted: boolean }>(`/admin/audio/${encodeURIComponent(audioId)}`, {
      method: 'DELETE',
    }),

  setEntityMode: (payload: {
    entityType: 'product' | 'booth' | 'welcome';
    entityId: string;
    audioMode: V28AudioMode;
    preferredProvider?: string;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
    customTranscript?: string;
  }) =>
    v28Request<{ config: { entityId: string; audioMode: V28AudioMode } }>('/admin/audio/mode', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  bulkSetEntityMode: (payload: {
    entityType: 'product' | 'booth' | 'welcome';
    entityIds: string[];
    audioMode: V28AudioMode;
    preferredProvider?: string;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
  }) =>
    v28Request<{ updatedCount: number }>('/admin/audio/mode/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listVoiceApprovals: () =>
    v28Request<{ approvals: V28VoiceApprovalRecord[] }>('/admin/audio/voice/approvals'),

  previewVoice: (payload: {
    provider?: V28TtsProviderId;
    modelId?: string;
    voiceId?: string;
    voiceProfile?: V28NeutralVoiceProfileId;
    speed?: number;
    style?: string;
    productId?: string;
    transcript?: string;
  }) =>
    v28Request<{
      preview: V28VoiceApprovalRecord;
      voiceProfile?: V28NeutralVoiceProfileId;
      limitations?: string[];
      durationSec: number;
      mimeType: string;
      cacheHit: boolean;
    }>('/admin/audio/voice/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveVoice: (configSignature: string) =>
    v28Request<{ approval: V28VoiceApprovalRecord }>('/admin/audio/voice/approve', {
      method: 'POST',
      body: JSON.stringify({ configSignature }),
    }),

  estimateBatch: (payload: {
    entityType?: 'product' | 'booth' | 'welcome' | 'all';
    entityIds?: string[];
    includeNeedsUpdate?: boolean;
    onlyMissing?: boolean;
    limit?: number;
    providerOverride?: V28TtsProviderId;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
  }) =>
    v28Request<{ estimate: V28AudioBatchEstimate }>('/admin/audio/batch/estimate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  startBatch: (payload: {
    confirmed: boolean;
    entityType?: 'product' | 'booth' | 'welcome' | 'all';
    entityIds?: string[];
    includeNeedsUpdate?: boolean;
    onlyMissing?: boolean;
    configSignature?: string;
    approvalId?: string;
    providerOverride?: V28TtsProviderId;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
    concurrency?: number;
    limit?: number;
  }) =>
    v28Request<{ job: V28AudioBatchJobStatus }>('/admin/audio/batch/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listBatchJobs: (limit = 10) =>
    v28Request<{ jobs: V28AudioBatchJobStatus[] }>(`/admin/audio/batch?limit=${limit}`),

  getBatchJob: (jobId: string) =>
    v28Request<{ job: V28AudioBatchJobStatus }>(`/admin/audio/batch/${encodeURIComponent(jobId)}`),

  resumeBatchJob: (jobId: string, limit?: number) =>
    v28Request<{ job: V28AudioBatchJobStatus }>(`/admin/audio/batch/${encodeURIComponent(jobId)}/resume`, {
      method: 'POST',
      body: JSON.stringify(limit ? { limit } : {}),
    }),

  pauseBatchJob: (jobId: string) =>
    v28Request<{ job: V28AudioBatchJobStatus }>(`/admin/audio/batch/${encodeURIComponent(jobId)}/pause`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  cancelBatchJob: (jobId: string) =>
    v28Request<{ job: V28AudioBatchJobStatus }>(`/admin/audio/batch/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    }),
};
