import React, { useCallback, useEffect, useRef, useState } from 'react';
import { v28Api, type V28CompanyAssetProgressSnapshot } from '../../services/v28Api';

interface Props {
  companyId: string;
  refreshSignal?: number;
}

const BASE_POLL_MS = 3000;
const MAX_BACKOFF_MS = 24000;

export const AssetLifecycleProgressCard: React.FC<Props> = ({ companyId, refreshSignal = 0 }) => {
  const [progress, setProgress] = useState<V28CompanyAssetProgressSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoffRef = useRef(BASE_POLL_MS);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const fetchProgress = useCallback(async () => {
    if (!companyId || !mountedRef.current) return;
    setLoading(true);
    try {
      const res = await v28Api.getCompanyAssetProgress(companyId);
      if (!mountedRef.current) return;
      setProgress(res.progress);
      setErrorMsg(null);
      backoffRef.current = BASE_POLL_MS;

      const activeWork =
        res.progress.overall.pending +
        res.progress.overall.processing +
        res.progress.overall.retryWait;
      clearTimer();
      if (activeWork > 0 && mountedRef.current) {
        timerRef.current = setTimeout(() => {
          void fetchProgress();
        }, BASE_POLL_MS);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg((err as Error).message || 'Không thể tải tiến độ tài nguyên.');
      const nextDelay = Math.min(MAX_BACKOFF_MS, backoffRef.current * 2);
      backoffRef.current = nextDelay;
      clearTimer();
      timerRef.current = setTimeout(() => {
        void fetchProgress();
      }, nextDelay);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [companyId, clearTimer]);

  useEffect(() => {
    mountedRef.current = true;
    void fetchProgress();
    return () => {
      mountedRef.current = false;
      clearTimer();
    };
  }, [fetchProgress, refreshSignal, clearTimer]);

  const handleRetryFailed = async () => {
    if (!companyId || retrying) return;
    setRetrying(true);
    setErrorMsg(null);
    try {
      const res = await v28Api.retryFailedCompanyAssets(companyId);
      if (!mountedRef.current) return;
      setProgress(res.progress);
      if (res.retriedCount > 0) {
        clearTimer();
        timerRef.current = setTimeout(() => {
          void fetchProgress();
        }, BASE_POLL_MS);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg((err as Error).message || 'Không thể thử lại tài nguyên lỗi.');
    } finally {
      if (mountedRef.current) setRetrying(false);
    }
  };

  if (!companyId) return null;

  const activeWork = progress
    ? progress.overall.pending + progress.overall.processing + progress.overall.retryWait
    : 0;
  const failedCount = progress ? progress.overall.failed : 0;

  return (
    <div
      data-testid="v28-asset-lifecycle-progress"
      style={{
        marginTop: 12,
        padding: '12px 14px',
        borderRadius: 10,
        border: '1px solid #cbd5e1',
        background: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        fontSize: 12.5,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <strong>Tiến độ chuẩn bị tài nguyên tự động (Ảnh WebP & Audio Bắc/Nam)</strong>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {progress && (
            <span
              data-testid="v28-quota-counter"
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                fontWeight: 700,
                background: progress.remainingQuota === 0 ? '#fee2e2' : '#e0f2fe',
                color: progress.remainingQuota === 0 ? '#b91c1c' : '#0369a1',
              }}
            >
              Kho: {progress.activeProducts} / {progress.maxProducts} (Còn thêm được {progress.remainingQuota})
            </span>
          )}
          <button
            type="button"
            onClick={() => void fetchProgress()}
            disabled={loading}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              background: '#fff',
              cursor: loading ? 'wait' : 'pointer',
              fontSize: 12,
            }}
          >
            {loading ? 'Đang cập nhật...' : 'Làm mới'}
          </button>
          {failedCount > 0 && (
            <button
              type="button"
              data-testid="v28-retry-failed-assets-btn"
              onClick={() => void handleRetryFailed()}
              disabled={retrying}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                border: 'none',
                background: '#dc2626',
                color: '#fff',
                fontWeight: 700,
                cursor: retrying ? 'wait' : 'pointer',
                fontSize: 12,
              }}
            >
              {retrying ? 'Đang thử lại...' : `Thử lại tài nguyên lỗi (${failedCount})`}
            </button>
          )}
        </div>
      </div>

      {progress?.remainingQuota === 0 && (
        <div
          data-testid="v28-quota-full-warning"
          style={{
            padding: '6px 10px',
            borderRadius: 6,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontWeight: 600,
          }}
        >
          Kho sản phẩm đã đạt giới hạn tối đa {progress.maxProducts}/{progress.maxProducts}. Vui lòng xóa bớt hoặc thay thế danh mục để thêm sản phẩm mới.
        </div>
      )}

      {errorMsg && (
        <div style={{ color: '#b91c1c', fontWeight: 600 }}>{errorMsg}</div>
      )}

      {progress && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <span>SP READY: <strong>{progress.productCounts.ready}</strong></span>
            <span>Đang xử lý: <strong>{activeWork}</strong></span>
            <span>Lỗi: <strong style={{ color: failedCount > 0 ? '#dc2626' : '#1e293b' }}>{failedCount}</strong></span>
            {progress.overall.paused > 0 && (
              <span style={{ color: '#b45309' }}>Tạm dừng (Provider): <strong>{progress.overall.paused}</strong></span>
            )}
            <span>Chưa phân bổ slot (overflow): <strong>{progress.unallocatedOverflowCount}</strong></span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, color: '#475569' }}>
            <span>
              Ảnh WebP: <strong>{progress.byAssetType.image.ready}</strong> ready ·{' '}
              {progress.byAssetType.image.pending + progress.byAssetType.image.processing} chờ ·{' '}
              {progress.byAssetType.image.failed} lỗi
            </span>
            <span>
              Audio Miền Bắc: <strong>{progress.byAssetType.audio_north.ready}</strong> ready ·{' '}
              {progress.byAssetType.audio_north.pending + progress.byAssetType.audio_north.processing} chờ ·{' '}
              {progress.byAssetType.audio_north.failed} lỗi
            </span>
            <span>
              Audio Miền Nam: <strong>{progress.byAssetType.audio_south.ready}</strong> ready ·{' '}
              {progress.byAssetType.audio_south.pending + progress.byAssetType.audio_south.processing} chờ ·{' '}
              {progress.byAssetType.audio_south.failed} lỗi
            </span>
          </div>

          {progress.errors.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
              {progress.errors.slice(0, 5).map((e) => (
                <div key={e.jobId} style={{ fontSize: 11.5, color: '#991b1b' }}>
                  • <strong>{e.productName}</strong> [{e.assetType}]: {e.errorCode} — {e.errorMessage}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
