import React, { useCallback, useEffect, useState } from 'react';
import {
  V28_ENVIRONMENT_THEMES,
  v28Api,
  type V28EnvironmentTheme,
  type V28Product,
} from '../../services/v28Api';
import { EnvironmentThemeSelector } from './EnvironmentThemeSelector';
import { LiveBackdropStudio } from './LiveBackdropStudio';
import { McAvatarSetupCard } from './McAvatarSetupCard';
import { DomainOnboardingPanel } from './DomainOnboardingPanel';
import {
  fetchBoothOrderEmails,
  fetchBoothRegistrations,
  reviewBoothRegistration,
  saveBoothOrderEmail,
  type V28BoothRegistrationRequest,
} from '../../services/v28OrderApi';

export const AdminMultiShopView: React.FC<{
  onWorldUpdated?: () => void;
}> = ({ onWorldUpdated }) => {
  const [accounts, setAccounts] = useState<
    Array<{
      id: string;
      username: string;
      companyId: string;
      companyName?: string;
      boothId: string | null;
      boothName?: string | null;
      maxProducts: number;
      status: 'active' | 'disabled';
    }>
  >([]);
  const [booths, setBooths] = useState<Array<{ id: string; name: string; companyId: string | null; companyName: string }>>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [submissions, setSubmissions] = useState<
    Array<{
      id: string;
      companyId: string;
      companyName?: string;
      boothId: string;
      boothName?: string;
      submittedBy: string;
      status: 'pending' | 'approved' | 'rejected';
      payload: { boothName?: string; tagline?: string; slotProductIds?: Array<string | null> };
      reviewerNote: string;
      createdAt: string;
    }>
  >([]);
  const [companyName, setCompanyName] = useState('');
  const [category, setCategory] = useState('Đặc sản & Nông sản');
  const [boothId, setBoothId] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [emailMap, setEmailMap] = useState<Record<string, string>>({});
  const [regRequests, setRegRequests] = useState<V28BoothRegistrationRequest[]>([]);
  const [regBoothPicks, setRegBoothPicks] = useState<Record<string, string>>({});
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [maxProducts, setMaxProducts] = useState(50);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [exRes, subRes, compRes] = await Promise.all([
        v28Api.listAdminExhibitors(),
        v28Api.listAdminSubmissions(),
        v28Api.listCompanies().catch(() => ({ companies: [] })),
      ]);
      setAccounts(exRes.accounts || []);
      setBooths(exRes.booths || []);
      setSubmissions(subRes.submissions || []);
      setCompanies((compRes.companies || []).map((c) => ({ id: c.id, name: c.name })));
      const tok = localStorage.getItem('expo_admin_token') || '';
      if (tok) {
        const [emails, regs] = await Promise.all([
          fetchBoothOrderEmails({ Authorization: `Bearer ${tok}` }).catch(() => ({})),
          fetchBoothRegistrations({ Authorization: `Bearer ${tok}` }).catch(() => []),
        ]);
        setEmailMap(emails);
        setRegRequests(regs);
      }
    } catch (e) {
      setErr((e as Error).message || 'Không tải được dữ liệu Multi-Shop.');
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMsg('');
    setErr('');
    try {
      await v28Api.createAdminExhibitor({
        companyId: selectedCompanyId || undefined,
        companyName: selectedCompanyId ? undefined : companyName.trim(),
        category: selectedCompanyId ? undefined : category.trim(),
        boothId: boothId || null,
        username: username.trim(),
        password,
        maxProducts,
      });
      if (boothId && ownerEmail.trim()) {
        const tok = localStorage.getItem('expo_admin_token') || '';
        await saveBoothOrderEmail({ Authorization: `Bearer ${tok}` }, boothId, ownerEmail.trim()).catch(() => {});
      }
      setMsg(`Đã tạo tài khoản '${username.trim()}' (tối đa ${maxProducts} sản phẩm).`);
      setCompanyName('');
      setSelectedCompanyId('');
      setUsername('');
      setPassword('');
      setOwnerEmail('');
      await loadData();
      onWorldUpdated?.();
    } catch (e2) {
      setErr((e2 as Error).message || 'Tạo tài khoản thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAccount = async (id: string, current: 'active' | 'disabled') => {
    setErr('');
    try {
      await v28Api.updateAdminExhibitor(id, { status: current === 'active' ? 'disabled' : 'active' });
      await loadData();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const handleReview = async (id: string, decision: 'approved' | 'rejected') => {
    setErr('');
    setMsg('');
    try {
      await v28Api.reviewAdminSubmission(id, decision);
      setMsg(decision === 'approved' ? 'Đã duyệt và cập nhật gian hàng lên triển lãm.' : 'Đã từ chối yêu cầu.');
      await loadData();
      onWorldUpdated?.();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {msg && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: '#ecfdf5', color: '#065f46', fontSize: 13 }}>
          {msg}
        </div>
      )}
      {err && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: '#fef2f2', color: '#991b1b', fontSize: 13 }}>
          {err}
        </div>
      )}

      <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid #e2e8f0' }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>
          📨 Yêu cầu đăng ký mở gian hàng ({regRequests.filter((r) => r.status === 'pending').length} chờ duyệt)
        </div>
        {regRequests.length === 0 ? (
          <div style={{ fontSize: 13, color: '#64748b' }}>Chưa có yêu cầu đăng ký gian hàng nào.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {regRequests.map((req) => (
              <div
                key={req.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  padding: '10px 12px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ fontSize: 13, flex: 1, minWidth: 230 }}>
                  <strong>{req.companyName}</strong> ({req.category}) · <code>{req.username}</code>
                  <div style={{ fontSize: 12, color: '#475569' }}>
                    📧 {req.ownerEmail} {req.contactPhone ? `· 📞 ${req.contactPhone}` : ''}
                  </div>
                  {req.note && <div style={{ fontSize: 12, color: '#64748b' }}>📝 {req.note}</div>}
                </div>
                {req.status === 'pending' ? (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <select
                      value={regBoothPicks[req.id] || ''}
                      onChange={(e) => setRegBoothPicks((p) => ({ ...p, [req.id]: e.target.value }))}
                      style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12 }}
                    >
                      <option value="">-- Gán gian 3D (tùy chọn) --</option>
                      {booths.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.id})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="v28-btn v28-btn--primary"
                      style={{ padding: '6px 12px', fontSize: 12.5 }}
                      onClick={async () => {
                        const tok = localStorage.getItem('expo_admin_token') || '';
                        try {
                          await reviewBoothRegistration(
                            { Authorization: `Bearer ${tok}` },
                            req.id,
                            { decision: 'approved', boothId: regBoothPicks[req.id] || null }
                          );
                          setMsg(`Đã duyệt '${req.companyName}' — tài khoản '${req.username}' đăng nhập được ngay!`);
                          await loadData();
                          onWorldUpdated?.();
                        } catch (e) {
                          setErr((e as Error).message || 'Không thể duyệt.');
                        }
                      }}
                    >
                      ✅ Duyệt
                    </button>
                    <button
                      type="button"
                      className="v28-btn v28-btn--secondary"
                      style={{ padding: '6px 12px', fontSize: 12.5 }}
                      onClick={async () => {
                        const tok = localStorage.getItem('expo_admin_token') || '';
                        try {
                          await reviewBoothRegistration(
                            { Authorization: `Bearer ${tok}` },
                            req.id,
                            { decision: 'rejected', reviewerNote: 'Chưa đủ điều kiện' }
                          );
                          setMsg(`Đã từ chối '${req.companyName}'.`);
                          await loadData();
                        } catch (e) {
                          setErr((e as Error).message || 'Không thể từ chối.');
                        }
                      }}
                    >
                      ❌ Từ chối
                    </button>
                  </div>
                ) : (
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      padding: '3px 10px',
                      borderRadius: 999,
                      background: req.status === 'approved' ? '#ecfdf5' : '#fef2f2',
                      color: req.status === 'approved' ? '#047857' : '#b91c1c',
                    }}
                  >
                    {req.status === 'approved' ? 'Đã duyệt' : 'Đã từ chối'}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <details style={{ background: '#fff', borderRadius: 14, padding: 14, border: '1px solid #e2e8f0' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 13.5, color: '#334155' }}>
          + Tạo tài khoản thủ công (tùy chọn)
        </summary>
        <form
          onSubmit={handleCreate}
          style={{
            paddingTop: 12,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 12,
          }}
        >
        <div style={{ gridColumn: '1 / -1', fontWeight: 700, fontSize: 15, color: '#0f172a' }}>
          Cấp Gian hàng & Tài khoản Doanh nghiệp (Quota mặc định 50 SP)
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, gridColumn: '1 / -1' }}>
          Gắn vào doanh nghiệp có sẵn (để giữ nguyên kho sản phẩm &amp; audio cũ)
          <select
            value={selectedCompanyId}
            onChange={(e) => setSelectedCompanyId(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #0284c7', background: selectedCompanyId ? '#f0f9ff' : '#fff' }}
          >
            <option value="">-- Tạo doanh nghiệp mới --</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.id})
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, opacity: selectedCompanyId ? 0.55 : 1 }}>
          Tên doanh nghiệp {selectedCompanyId ? '(đã chọn ở trên)' : '*'}
          <input
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            required={!selectedCompanyId}
            disabled={Boolean(selectedCompanyId)}
            placeholder="VD: Đặc sản Vân Sơn"
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Ngành hàng
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Gán gian hàng 3D
          <select
            value={boothId}
            onChange={(e) => setBoothId(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          >
            <option value="">-- Chưa gán gian --</option>
            {booths.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.id})
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Tên đăng nhập *
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            minLength={3}
            placeholder="shop_vanson"
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Mật khẩu * (tối thiểu 6 ký tự)
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Giới hạn sản phẩm
          <input
            type="number"
            min={1}
            max={300}
            value={maxProducts}
            onChange={(e) => setMaxProducts(Number(e.target.value) || 50)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Email nhận đơn hàng
          <input
            type="email"
            value={ownerEmail}
            onChange={(e) => setOwnerEmail(e.target.value)}
            placeholder="chugian@email.com"
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" disabled={loading} className="v28-btn v28-btn--primary">
            {loading ? 'Đang tạo...' : '+ Cấp tài khoản doanh nghiệp'}
          </button>
        </div>
      </form>
      </details>

      <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid #e2e8f0' }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>
          Danh sách Tài khoản Doanh nghiệp ({accounts.length})
        </div>
        {accounts.length === 0 ? (
          <div style={{ fontSize: 13, color: '#64748b' }}>Chưa có tài khoản doanh nghiệp nào.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {accounts.map((acc) => (
              <div
                key={acc.id}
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
                <div style={{ fontSize: 13, flex: 1, minWidth: 240 }}>
                  <strong>{acc.username}</strong> — {acc.companyName || acc.companyId} · Gian:{' '}
                  <strong>{acc.boothName || acc.boothId || 'Chưa gán'}</strong> · Quota:{' '}
                  <strong>{acc.maxProducts} SP</strong>
                  {acc.boothId && (
                    <div style={{ fontSize: 12, color: '#475569', marginTop: 4 }}>
                      📧 Email nhận đơn: <strong>{emailMap[acc.boothId] || 'sieunguyensal@gmail.com'}</strong>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="v28-btn v28-btn--secondary"
                  onClick={() => void handleToggleAccount(acc.id, acc.status)}
                >
                  {acc.status === 'active' ? 'Đang bật (Khóa)' : 'Đã khóa (Mở lại)'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid #e2e8f0' }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>
          Yêu cầu duyệt cập nhật Gian hàng ({submissions.filter((s) => s.status === 'pending').length} chờ duyệt)
        </div>
        {submissions.length === 0 ? (
          <div style={{ fontSize: 13, color: '#64748b' }}>Chưa có yêu cầu duyệt nào.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {submissions.map((sub) => (
              <div
                key={sub.id}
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
                  <strong>{sub.payload.boothName || sub.boothName || sub.boothId}</strong> ({sub.companyName || sub.companyId}) ·{' '}
                  <span>Trạng thái: <strong>{sub.status}</strong></span> · Slots:{' '}
                  {Array.isArray(sub.payload.slotProductIds) ? sub.payload.slotProductIds.filter(Boolean).length : 0}/6
                </div>
                {sub.status === 'pending' && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="v28-btn v28-btn--primary"
                      onClick={() => void handleReview(sub.id, 'approved')}
                    >
                      Duyệt & Cập nhật gian
                    </button>
                    <button
                      type="button"
                      className="v28-btn v28-btn--secondary"
                      onClick={() => void handleReview(sub.id, 'rejected')}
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

      <details
        style={{
          background: '#fff',
          borderRadius: 14,
          padding: '12px 16px',
          border: '1px solid #e2e8f0',
        }}
      >
        <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 13.5, color: '#334155' }}>
          Duyệt yêu cầu quét website (Onboarding)
        </summary>
        <div style={{ marginTop: 12 }}>
          <DomainOnboardingPanel mode="admin" booths={booths} onApproved={onWorldUpdated} />
        </div>
      </details>
    </div>
  );
};

export const ExhibitorPortalView: React.FC<{
  companyId: string;
  onOpenCatalog: () => void;
}> = ({ companyId, onOpenCatalog }) => {
  const [boothName, setBoothName] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#0ea5e9');
  const [logoUrl, setLogoUrl] = useState('');
  const [boothId, setBoothId] = useState('');
  const [quota, setQuota] = useState({ max: 50, activeCount: 0, remaining: 50 });
  const [activeTab, setActiveTab] = useState<'info' | 'live' | 'mc'>('info');
  const [products, setProducts] = useState<V28Product[]>([]);
  const [slots, setSlots] = useState<Array<string | null>>([null, null, null, null, null, null]);
  const [submissions, setSubmissions] = useState<
    Array<{ id: string; status: string; createdAt: string; reviewerNote: string }>
  >([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [activeExhId, setActiveExhId] = useState('');
  const [envTheme, setEnvTheme] = useState<V28EnvironmentTheme>('indoor_hall');
  const [savingEnvTheme, setSavingEnvTheme] = useState(false);
  const [boothLinkCopied, setBoothLinkCopied] = useState(false);

  const handleCopyBoothShareLink = async () => {
    if (!boothId) return;
    const url = `${window.location.origin}/?booth=${encodeURIComponent(boothId)}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = url;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setBoothLinkCopied(true);
      window.setTimeout(() => setBoothLinkCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const loadBooth = useCallback(async () => {
    try {
      const [res, prodRes, activeRes] = await Promise.all([
        v28Api.getExhibitorBooth(companyId),
        v28Api.listProducts({ companyId, status: 'active', limit: 50 }),
        v28Api.getActiveWorld(null, true).catch(() => null),
      ]);
      if (activeRes?.world) {
        setActiveExhId(activeRes.world.exhibitionId);
        setEnvTheme(activeRes.world.environmentTheme || 'indoor_hall');
      }
      if (res.booth) {
        setBoothId(res.booth.id);
        setBoothName(res.booth.name);
        setTagline(res.booth.tagline);
        setDescription(res.booth.description);
        setColor(res.booth.color || '#0ea5e9');
        setLogoUrl(res.booth.logoUrl || '');
      }
      setQuota(res.quota);
      const activeProducts = prodRes.items || [];
      setProducts(activeProducts);
      const nextSlots: Array<string | null> = [null, null, null, null, null, null];
      for (const s of res.slots || []) {
        const m = /^slot[-_](\d+)$/i.exec(s.slotId);
        if (m) {
          const idx = Number(m[1]) - 1;
          if (idx >= 0 && idx < 6) nextSlots[idx] = s.productId;
        }
      }
      if (nextSlots.every((id) => !id) && activeProducts.length > 0) {
        for (let i = 0; i < Math.min(6, activeProducts.length); i += 1) {
          nextSlots[i] = activeProducts[i].id;
        }
      }
      setSlots(nextSlots);
      setSubmissions(res.submissions || []);
    } catch (e) {
      setErr((e as Error).message || 'Không tải được thông tin gian hàng.');
    }
  }, [companyId]);

  useEffect(() => {
    void loadBooth();
  }, [loadBooth]);

  const handleSubmitBooth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!boothId) return;
    setSubmitting(true);
    setMsg('');
    setErr('');
    try {
      await v28Api.submitExhibitorBooth({
        companyId,
        boothId,
        boothName,
        tagline,
        description,
        color,
        logoUrl,
        slotProductIds: slots,
        autoApply: true,
      });
      setMsg('Đã lưu và cập nhật sản phẩm lên gian hàng 3D ngay lập tức!');
      await loadBooth();
    } catch (e2) {
      setErr((e2 as Error).message || 'Cập nhật gian hàng thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          background: '#fff',
          borderRadius: 14,
          padding: 18,
          border: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 16, color: '#0f172a' }}>
            Gian hàng của tôi {boothId ? `(${boothId})` : ''}
          </div>
          <div style={{ fontSize: 13, color: '#475569' }}>
            Kho sản phẩm: <strong>{quota.activeCount} / {quota.max}</strong> (Còn thêm được {quota.remaining} sản phẩm)
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {boothId && (
            <button
              type="button"
              onClick={() => void handleCopyBoothShareLink()}
              className="v28-btn v28-btn--secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                borderColor: boothLinkCopied ? '#10b981' : undefined,
                color: boothLinkCopied ? '#047857' : undefined,
                background: boothLinkCopied ? '#ecfdf5' : undefined,
              }}
            >
              {boothLinkCopied ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
              )}
              <span>{boothLinkCopied ? 'Đã chép link gian' : 'Chia sẻ gian hàng'}</span>
            </button>
          )}
          <button type="button" className="v28-btn v28-btn--primary" onClick={onOpenCatalog}>
            Quản lý Kho sản phẩm &amp; Import URL
          </button>
        </div>
      </div>

      {/* Zero-scroll 3-Tab Switcher for Exhibitor Portal */}
      <div
        role="tablist"
        aria-label="Mục quản lý gian hàng"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 6,
          padding: 4,
          borderRadius: 12,
          background: '#e2e8f0',
          width: '100%',
          maxWidth: 680,
        }}
      >
        {(
          [
            { id: 'info', label: 'Thông tin & Không gian' },
            { id: 'live', label: 'Livestream & Phông nền' },
            { id: 'mc', label: 'Nhân viên tư vấn ảo (MC)' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '8px 16px',
                borderRadius: 9,
                border: 'none',
                background: active ? '#ffffff' : 'transparent',
                color: active ? '#0f172a' : '#475569',
                fontWeight: active ? 700 : 600,
                fontSize: 13,
                cursor: 'pointer',
                boxShadow: active ? '0 1px 4px rgba(15,23,42,0.12)' : 'none',
                transition: 'all 140ms ease',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {msg && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: '#ecfdf5', color: '#065f46', fontSize: 13 }}>
          {msg}
        </div>
      )}
      {err && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: '#fef2f2', color: '#991b1b', fontSize: 13 }}>
          {err}
        </div>
      )}

      {activeTab === 'info' && activeExhId && (
        <div
          style={{
            background: '#fff',
            borderRadius: 14,
            padding: '14px 18px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 14.5, color: '#0f172a' }}>
              Không gian Triển lãm 3D (Buổi sáng)
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
              Chọn bối cảnh không gian 3D cho triển lãm (Trong nhà, Phố đi bộ Nguyễn Huệ, Quảng trường biển Nha Trang, Làng quê).
            </div>
          </div>
          <EnvironmentThemeSelector
            value={envTheme}
            disabled={savingEnvTheme}
            onChange={(nextTheme) => {
              setEnvTheme(nextTheme);
              setSavingEnvTheme(true);
              setMsg('');
              setErr('');
              void v28Api
                .updateExhibitionEnvironmentTheme(activeExhId, nextTheme)
                .then(() => {
                  if (typeof BroadcastChannel !== 'undefined') {
                    const ch = new BroadcastChannel('v28_live_config_sync');
                    ch.postMessage({ environmentTheme: nextTheme, ts: Date.now() });
                    ch.close();
                  }
                  const label = V28_ENVIRONMENT_THEMES.find((t) => t.id === nextTheme)?.label || nextTheme;
                  setMsg(`Đã đổi không gian 3D sang "${label}". Web 3D sẽ tự cập nhật ngay lập tức!`);
                })
                .catch((error) => {
                  setErr((error as Error).message || 'Không thể đổi không gian 3D.');
                })
                .finally(() => setSavingEnvTheme(false));
            }}
          />
        </div>
      )}

      {activeTab === 'info' && !boothId && (
        <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid #e2e8f0', fontSize: 13 }}>
          Tài khoản chưa được Admin gán gian hàng 3D. Bạn vẫn có thể chuẩn bị sản phẩm trong Kho sản phẩm trước.
        </div>
      )}
      {activeTab === 'info' && boothId && (
        <form
          onSubmit={handleSubmitBooth}
          style={{
            background: '#fff',
            borderRadius: 14,
            padding: 18,
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 15 }}>Thông tin Gian hàng</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(210px, 100%), 1fr))', gap: 12, alignItems: 'end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              Tên gian hàng
              <input
                value={boothName}
                onChange={(e) => setBoothName(e.target.value)}
                required
                style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', width: '100%' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              Slogan ngắn
              <input
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', width: '100%' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              Logo URL
              <input
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', width: '100%' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              Màu chủ đạo
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                style={{ height: 36, width: '100%', borderRadius: 8, border: '1px solid #cbd5e1', padding: 2, background: '#fff' }}
              />
            </label>
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
            Mô tả gian hàng
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
            />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" disabled={submitting} className="v28-btn v28-btn--primary">
              {submitting ? 'Đang cập nhật...' : 'Lưu & Cập nhật gian hàng ngay'}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'live' && boothId && (
        <LiveBackdropStudio boothId={boothId} showMcCard={false} />
      )}
      {activeTab === 'live' && !boothId && (
        <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid #e2e8f0', fontSize: 13 }}>
          Tài khoản chưa được Admin gán gian hàng 3D nên chưa thể cấu hình Livestream.
        </div>
      )}

      {activeTab === 'mc' && boothId && (
        <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid #e2e8f0' }}>
          <McAvatarSetupCard boothId={boothId} />
        </div>
      )}
      {activeTab === 'mc' && !boothId && (
        <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid #e2e8f0', fontSize: 13 }}>
          Tài khoản chưa được Admin gán gian hàng 3D nên chưa thể cấu hình Nhân viên MC.
        </div>
      )}
    </div>
  );
};
