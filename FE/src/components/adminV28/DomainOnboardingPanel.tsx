import React, { useCallback, useEffect, useState } from 'react';
import { V28DomainOnboardingRequest, v28Api } from '../../services/v28Api';

interface DomainOnboardingPanelProps {
  mode: 'admin' | 'exhibitor';
  companyId?: string;
  boothId?: string;
  booths?: Array<{ id: string; name: string; companyId: string | null; companyName: string }>;
  onApproved?: () => void;
}

export const DomainOnboardingPanel: React.FC<DomainOnboardingPanelProps> = ({
  mode,
  companyId,
  boothId,
  booths = [],
  onApproved,
}) => {
  const [domainUrl, setDomainUrl] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [targetCount, setTargetCount] = useState(50);
  const [selectedScanBoothId, setSelectedScanBoothId] = useState<string>(boothId || '');
  const [approveBoothMap, setApproveBoothMap] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [queue, setQueue] = useState<V28DomainOnboardingRequest[]>([]);

  const loadQueue = useCallback(async () => {
    if (mode !== 'admin') return;
    try {
      const res = await v28Api.listDomainOnboarding();
      setQueue(res.requests || []);
    } catch {
      // ignore
    }
  }, [mode]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainUrl.trim() || scanning) return;
    setScanning(true);
    setError('');
    setMessage('');
    try {
      const res = await v28Api.scanDomainOnboarding({
        domainUrl: domainUrl.trim(),
        companyName: companyName.trim() || undefined,
        targetCount: Math.min(50, Math.max(1, targetCount)),
        companyId,
        boothId: boothId || selectedScanBoothId || undefined,
      });
      setMessage(
        `Đã quét ${res.request.extractedProducts.length} sản phẩm từ ${res.request.domainUrl} và gửi vào hàng chờ Admin duyệt (${res.request.status}).`
      );
      setDomainUrl('');
      setCompanyName('');
      await loadQueue();
    } catch (err) {
      setError((err as Error).message || 'Quét website thất bại.');
    } finally {
      setScanning(false);
    }
  };

  const handleApprove = async (id: string, defaultBoothId?: string | null) => {
    setError('');
    setMessage('');
    try {
      const assignBoothId = (approveBoothMap[id] ?? defaultBoothId ?? '').trim() || undefined;
      const res = await v28Api.approveDomainOnboarding(id, { assignBoothId });
      if (res.placementStatus === 'waiting_assets' && res.companyId && res.boothId) {
        setMessage(
          `Đã duyệt ${res.createdCount} sản phẩm! Đang xử lý hình WebP & tạo giọng nói Bắc/Nam — sản phẩm sẽ tự động lên gian ${res.boothId} ngay khi xong...`
        );
        void loadQueue();
        const pollTimer = window.setInterval(async () => {
          try {
            const prog = await v28Api.getCompanyAssetProgress(res.companyId);
            const overall = prog.progress?.overall;
            const activeJobs = (overall?.pending || 0) + (overall?.processing || 0);
            if (activeJobs === 0) {
              window.clearInterval(pollTimer);
              setMessage(
                `Hoàn tất 100% hình WebP & giọng nói Bắc/Nam (${overall?.ready || 0} tài nguyên READY) — ${res.createdCount} sản phẩm đã tự động lên gian ${res.boothId} (hỗ trợ phân trang)!`
              );
              onApproved?.();
            } else {
              setMessage(
                `Đang xử lý hình WebP & tạo giọng nói Bắc/Nam (${overall?.ready || 0} xong, còn ${activeJobs} chờ) — hoàn tất sẽ tự lên gian ${res.boothId}...`
              );
            }
          } catch {
            window.clearInterval(pollTimer);
          }
        }, 2000);
      } else {
        setMessage(
          `Đã duyệt! Tạo mới ${res.createdCount} sản phẩm${res.boothId ? ` và gắn lên gian ${res.boothId}` : ''}.`
        );
        await loadQueue();
        onApproved?.();
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleReject = async (id: string) => {
    setError('');
    setMessage('');
    try {
      await v28Api.rejectDomainOnboarding(id, 'Admin từ chối yêu cầu onboarding.');
      setMessage('Đã từ chối yêu cầu.');
      await loadQueue();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="v28-card" style={{ marginTop: 16 }}>
      <div className="v28-card-title">Quét Website Doanh Nghiệp & Hàng Chờ Duyệt</div>
      <p style={{ margin: '4px 0 12px', fontSize: 13, color: '#475569' }}>
        Nhập tên miền website có sẵn để quét tối đa 50 sản phẩm (0 tốn Gemini TTS khi quét). Chỉ tạo ảnh & audio khi Admin duyệt.
      </p>

      <form onSubmit={handleScan} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input
          type="text"
          className="v28-input"
          placeholder="Tên miền website (vd: nongsanvanson.vn)"
          value={domainUrl}
          onChange={(e) => setDomainUrl(e.target.value)}
          style={{ flex: '2 1 220px' }}
        />
        <input
          type="text"
          className="v28-input"
          placeholder="Tên doanh nghiệp (tùy chọn)"
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          style={{ flex: '1 1 160px' }}
        />
        <input
          type="number"
          className="v28-input"
          min={1}
          max={50}
          value={targetCount}
          onChange={(e) => setTargetCount(Math.min(50, Math.max(1, Number(e.target.value) || 50)))}
          style={{ width: 84 }}
          title="Số sản phẩm tối đa (50)"
        />
        {mode === 'admin' && booths.length > 0 && (
          <select
            className="v28-input"
            value={selectedScanBoothId}
            onChange={(e) => setSelectedScanBoothId(e.target.value)}
            style={{ flex: '1 1 190px' }}
            title="Chọn gian hàng đích (tùy chọn)"
          >
            <option value="">-- Gắn vào gian hàng (tùy chọn) --</option>
            {booths.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.id})
              </option>
            ))}
          </select>
        )}
        <button type="submit" className="v28-btn v28-btn--primary" disabled={scanning || !domainUrl.trim()}>
          {scanning ? 'Đang quét...' : 'Quét Domain → Chờ duyệt'}
        </button>
      </form>

      {message && <div style={{ marginTop: 8, fontSize: 13, color: '#047857', fontWeight: 600 }}>{message}</div>}
      {error && <div style={{ marginTop: 8, fontSize: 13, color: '#b91c1c', fontWeight: 600 }}>{error}</div>}

      {mode === 'admin' && queue.length > 0 && (
        <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
          {queue.map((reqItem) => (
            <div
              key={reqItem.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
              }}
            >
              <div style={{ fontSize: 13 }}>
                <strong>{reqItem.companyName}</strong> ({reqItem.domainUrl}) ·{' '}
                <span>{reqItem.extractedProducts.length} sản phẩm</span> ·{' '}
                <strong>{reqItem.status}</strong>
              </div>
              {reqItem.status === 'pending_approval' && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  {booths.length > 0 && (
                    <select
                      className="v28-input"
                      value={approveBoothMap[reqItem.id] ?? reqItem.boothId ?? ''}
                      onChange={(e) =>
                        setApproveBoothMap((prev) => ({ ...prev, [reqItem.id]: e.target.value }))
                      }
                      style={{ minWidth: 185 }}
                    >
                      <option value="">-- Chọn gian hàng đích --</option>
                      {booths.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.id})
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className="v28-btn v28-btn--primary"
                    onClick={() => void handleApprove(reqItem.id, reqItem.boothId)}
                  >
                    Duyệt & Tạo Tài Sản
                  </button>
                  <button
                    type="button"
                    className="v28-btn v28-btn--secondary"
                    onClick={() => void handleReject(reqItem.id)}
                  >
                    Từ chối
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
