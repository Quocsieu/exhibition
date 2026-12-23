import React, { useEffect, useState } from 'react';
import {
  v28RewardApi,
  type V28RedemptionStatus,
  type V28VisitorRewardStatusResponse,
} from '../../services/v28Api';
import { useUiLocale, type UiLocale } from '../../services/uiLocaleManager';

export interface RewardRedemptionModalProps {
  versionId: string;
  rewardStatus: V28VisitorRewardStatusResponse | null;
  loading: boolean;
  isMobileUi: boolean;
  isMobileLandscape: boolean;
  onStatusUpdated: (next: V28VisitorRewardStatusResponse) => void;
  onClose: () => void;
}

type RewardTextPack = {
  dialogLabel: string;
  defaultTitle: string;
  subtitle: string;
  closeLabel: string;
  checkingProgress: string;
  progressTitle: (done: number, total: number) => string;
  recordedSummary: (recorded: number, total: string | number) => string;
  requestCode: string;
  recipientLine: string;
  contactLine: string;
  rejectionReason: string;
  nameLabel: string;
  namePlaceholder: string;
  phoneLabel: string;
  phonePlaceholder: string;
  emailLabel: string;
  emailPlaceholder: string;
  consentText: string;
  submitBtn: string;
  submittingBtn: string;
  submitError: string;
  loadingReq: string;
  remainingPrefix: string;
  remainingBooths: (n: number) => string;
  remainingSuffix: string;
  status: Record<V28RedemptionStatus, { label: string; bg: string; color: string; desc: string }>;
};

const REWARD_I18N: Record<UiLocale, RewardTextPack> = {
  vi: {
    dialogLabel: 'Đăng ký nhận quà tham quan',
    defaultTitle: 'Quà tặng Triển Lãm 3D',
    subtitle: 'Ban tổ chức xác minh trước khi trao quà',
    closeLabel: 'Đóng cửa sổ nhận quà',
    checkingProgress: 'Đang kiểm tra tiến độ...',
    progressTitle: (done, total) => `Đã tham quan ${done}/${total} gian`,
    recordedSummary: (recorded, total) => `Đã ghi nhận: ${recorded}/${total} gian`,
    requestCode: 'Mã yêu cầu:',
    recipientLine: 'Người nhận:',
    contactLine: 'Liên hệ:',
    rejectionReason: 'Lý do từ chối:',
    nameLabel: 'Tên người nhận *',
    namePlaceholder: 'Nguyễn Văn A',
    phoneLabel: 'Số điện thoại',
    phonePlaceholder: '0901234567',
    emailLabel: 'Email (tuỳ chọn)',
    emailPlaceholder: 'ban@example.com',
    consentText: 'Đồng ý cung cấp thông tin để BTC xác minh và trao quà.',
    submitBtn: 'Gửi đăng ký nhận quà',
    submittingBtn: 'Đang gửi...',
    submitError: 'Không thể gửi yêu cầu đăng ký nhận quà.',
    loadingReq: 'Đang tải điều kiện tham quan...',
    remainingPrefix: 'Khám phá thêm',
    remainingBooths: (n) => `${n} gian nữa`,
    remainingSuffix: 'để mở đăng ký nhận quà.',
    status: {
      PENDING: {
        label: 'Chờ duyệt',
        bg: '#fef3c7',
        color: '#92400e',
        desc: 'Đã ghi nhận. BTC sẽ xác minh và liên hệ trao quà.',
      },
      APPROVED: {
        label: 'Đã duyệt',
        bg: '#dcfce7',
        color: '#166534',
        desc: 'BTC sẽ sớm liên hệ xác minh và trao quà.',
      },
      REJECTED: {
        label: 'Từ chối',
        bg: '#fee2e2',
        color: '#991b1b',
        desc: 'Yêu cầu chưa đạt điều kiện xác minh.',
      },
      FULFILLED: {
        label: 'Đã trao quà',
        bg: '#dbeafe',
        color: '#1e40af',
        desc: 'Đã hoàn tất trao quà cho yêu cầu này.',
      },
    },
  },
  en: {
    dialogLabel: 'Visitor Gift Registration',
    defaultTitle: '3D Expo Visitor Gift',
    subtitle: 'Verified by organizers before fulfillment',
    closeLabel: 'Close gift dialog',
    checkingProgress: 'Checking progress...',
    progressTitle: (done, total) => `Visited ${done}/${total} booths`,
    recordedSummary: (recorded, total) => `Recorded: ${recorded}/${total} booths`,
    requestCode: 'Request code:',
    recipientLine: 'Recipient:',
    contactLine: 'Contact:',
    rejectionReason: 'Reason:',
    nameLabel: 'Full name *',
    namePlaceholder: 'John Doe',
    phoneLabel: 'Phone number',
    phonePlaceholder: '+84 901 234 567',
    emailLabel: 'Email (optional)',
    emailPlaceholder: 'you@example.com',
    consentText: 'I agree to share contact details for gift verification.',
    submitBtn: 'Submit gift request',
    submittingBtn: 'Submitting...',
    submitError: 'Could not submit gift request.',
    loadingReq: 'Loading eligibility requirements...',
    remainingPrefix: 'Visit',
    remainingBooths: (n) => `${n} more booth${n === 1 ? '' : 's'}`,
    remainingSuffix: 'to unlock gift registration.',
    status: {
      PENDING: {
        label: 'Pending',
        bg: '#fef3c7',
        color: '#92400e',
        desc: 'Request received. Organizers will verify and reach out.',
      },
      APPROVED: {
        label: 'Approved',
        bg: '#dcfce7',
        color: '#166534',
        desc: 'Approved! Organizers will contact you soon.',
      },
      REJECTED: {
        label: 'Rejected',
        bg: '#fee2e2',
        color: '#991b1b',
        desc: 'Request did not meet verification criteria.',
      },
      FULFILLED: {
        label: 'Fulfilled',
        bg: '#dbeafe',
        color: '#1e40af',
        desc: 'Your gift has been fulfilled.',
      },
    },
  },
  zh: {
    dialogLabel: '参观礼遇登记',
    defaultTitle: '3D 展览参观礼遇',
    subtitle: '主办方核实参观记录后发放',
    closeLabel: '关闭礼遇窗口',
    checkingProgress: '正在检查进度...',
    progressTitle: (done, total) => `已参观 ${done}/${total} 个展位`,
    recordedSummary: (recorded, total) => `已记录：${recorded}/${total} 个展位`,
    requestCode: '申请编号：',
    recipientLine: '领取人：',
    contactLine: '联系方式：',
    rejectionReason: '拒绝原因：',
    nameLabel: '收件人姓名 *',
    namePlaceholder: '请输入姓名',
    phoneLabel: '手机号码',
    phonePlaceholder: '请输入电话',
    emailLabel: '邮箱（选填）',
    emailPlaceholder: 'you@example.com',
    consentText: '同意提供以上信息仅用于本次活动核实与发奖。',
    submitBtn: '提交礼遇申请',
    submittingBtn: '提交中...',
    submitError: '无法提交礼遇申请。',
    loadingReq: '正在加载参与条件...',
    remainingPrefix: '再参观',
    remainingBooths: (n) => `${n} 个展位`,
    remainingSuffix: '即可解锁礼遇登记。',
    status: {
      PENDING: {
        label: '待审核',
        bg: '#fef3c7',
        color: '#92400e',
        desc: '已提交申请，主办方将核实并与您联系。',
      },
      APPROVED: {
        label: '已通过',
        bg: '#dcfce7',
        color: '#166534',
        desc: '审核已通过，主办方将尽快联系发放。',
      },
      REJECTED: {
        label: '未通过',
        bg: '#fee2e2',
        color: '#991b1b',
        desc: '申请未满足核实条件。',
      },
      FULFILLED: {
        label: '已发放',
        bg: '#dbeafe',
        color: '#1e40af',
        desc: '已完成礼遇发放。',
      },
    },
  },
};

export const RewardRedemptionModal: React.FC<RewardRedemptionModalProps> = ({
  versionId,
  rewardStatus,
  loading,
  isMobileUi,
  isMobileLandscape,
  onStatusUpdated,
  onClose,
}) => {
  const [uiLocale] = useUiLocale();
  const t = REWARD_I18N[uiLocale] || REWARD_I18N.vi;

  const [recipientName, setRecipientName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const recorded = rewardStatus?.recordedUniqueBooths ?? 0;
  const required = rewardStatus?.requiredUniqueBooths ?? null;
  const pct =
    required && required > 0
      ? Math.min(100, Math.round((recorded / required) * 100))
      : 0;
  const redemption = rewardStatus?.redemption ?? null;
  const rawTitle = rewardStatus?.rewardTitle?.trim() || '';
  const displayTitle =
    rawTitle && uiLocale === 'vi' && !/grand\s*expo|v28/i.test(rawTitle)
      ? rawTitle
      : t.defaultTitle;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const updated = await v28RewardApi.submitRedemption({
        versionId,
        recipientName: recipientName.trim(),
        contactPhone: contactPhone.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
        consentAccepted,
      });
      onStatusUpdated(updated);
    } catch (err) {
      setError((err as Error).message || t.submitError);
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '8px 10px',
    borderRadius: 9,
    border: '1px solid #cbd5e1',
    fontSize: 13,
    background: '#fff',
    color: '#0f172a',
  };

  return (
    <div
      data-testid="v28-reward-modal-backdrop"
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 40,
        background: 'rgba(15, 23, 42, 0.56)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isMobileLandscape ? 10 : 16,
        pointerEvents: 'auto',
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t.dialogLabel}
        data-testid="v28-reward-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: isMobileUi ? 'min(410px, 100%)' : 420,
          maxHeight: isMobileLandscape ? '92dvh' : '86dvh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: 16,
          padding: isMobileLandscape ? 14 : 16,
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.35)',
          border: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: '#fff7ed',
                border: '1px solid #fed7aa',
                color: '#ea580c',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="8" width="18" height="4" rx="1" />
                <path d="M12 8v13" />
                <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
                <path d="M7.5 8a2.5 2.5 0 0 1 0-5C9 3 12 8 12 8s3-5 4.5-5a2.5 2.5 0 0 1 0 5" />
              </svg>
            </span>
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: 15, color: '#0f172a', display: 'block', lineHeight: 1.25 }}>
                {displayTitle}
              </strong>
              <span style={{ fontSize: 11.5, color: '#64748b' }}>
                {t.subtitle}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeLabel}
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#334155',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Compact Progress Bar */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 11,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, fontWeight: 700, color: '#0f172a' }}>
            <span>
              {loading || required === null
                ? t.checkingProgress
                : t.progressTitle(Math.min(recorded, required), required)}
            </span>
            <span style={{ color: required !== null && recorded >= required ? '#059669' : '#0284c7' }}>
              {pct}%
            </span>
          </div>
          <div style={{ marginTop: 6, height: 7, borderRadius: 999, background: '#e2e8f0', overflow: 'hidden' }}>
            <div
              style={{
                width: `${pct}%`,
                height: '100%',
                borderRadius: 999,
                background: required !== null && recorded >= required ? '#10b981' : '#0284c7',
                transition: 'width 200ms ease',
              }}
            />
          </div>
          <div style={{ marginTop: 5, fontSize: 11, color: '#64748b' }}>
            {t.recordedSummary(recorded, rewardStatus?.totalBooths ?? '...')}
          </div>
        </div>

        {/* Case 1: Already submitted */}
        {redemption ? (
          <div
            data-testid="v28-reward-status-card"
            style={{
              padding: 12,
              borderRadius: 11,
              border: '1px solid #cbd5e1',
              background: '#fff',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>
                {t.requestCode} <strong style={{ color: '#0f172a' }}>{redemption.redemptionCode}</strong>
              </span>
              <span
                data-testid="v28-reward-status-badge"
                style={{
                  background: t.status[redemption.status].bg,
                  color: t.status[redemption.status].color,
                  fontSize: 11.5,
                  fontWeight: 800,
                  padding: '2px 9px',
                  borderRadius: 999,
                }}
              >
                {t.status[redemption.status].label}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#334155', lineHeight: 1.4 }}>
              {t.status[redemption.status].desc}
            </p>
            <div style={{ fontSize: 11.5, color: '#475569' }}>
              {t.recipientLine} <strong>{redemption.recipientName}</strong> · {t.contactLine} <strong>{redemption.maskedContact}</strong>
            </div>
            {redemption.rejectionReason && (
              <div
                style={{
                  padding: '7px 9px',
                  borderRadius: 8,
                  background: '#fef2f2',
                  color: '#991b1b',
                  fontSize: 11.5,
                }}
              >
                {t.rejectionReason} {redemption.rejectionReason}
              </div>
            )}
          </div>
        ) : rewardStatus?.eligibleToSubmit ? (
          /* Case 2: Eligible -> Compact Redemption Form */
          <form onSubmit={handleSubmit} data-testid="v28-reward-form" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontWeight: 600, color: '#0f172a' }}>
              {t.nameLabel}
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder={t.namePlaceholder}
                data-testid="v28-reward-name-input"
                style={inputStyle}
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontWeight: 600, color: '#0f172a' }}>
                {t.phoneLabel}
                <input
                  type="tel"
                  maxLength={24}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder={t.phonePlaceholder}
                  data-testid="v28-reward-phone-input"
                  style={inputStyle}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontWeight: 600, color: '#0f172a' }}>
                {t.emailLabel}
                <input
                  type="email"
                  maxLength={120}
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder={t.emailPlaceholder}
                  data-testid="v28-reward-email-input"
                  style={inputStyle}
                />
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: '#475569', cursor: 'pointer', lineHeight: 1.35 }}>
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                data-testid="v28-reward-consent-checkbox"
              />
              <span>{t.consentText}</span>
            </label>

            {error && (
              <div style={{ padding: '7px 9px', borderRadius: 8, background: '#fef2f2', color: '#991b1b', fontSize: 12 }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              data-testid="v28-reward-submit-btn"
              style={{
                minHeight: 40,
                borderRadius: 10,
                border: 'none',
                background: submitting ? '#94a3b8' : 'var(--v28-youth-blue, #0057b8)',
                color: '#fff',
                fontWeight: 700,
                fontSize: 13,
                cursor: submitting ? 'not-allowed' : 'pointer',
              }}
            >
              {submitting ? t.submittingBtn : t.submitBtn}
            </button>
          </form>
        ) : (
          /* Case 3: Not yet eligible */
          <div style={{ fontSize: 12, color: '#475569', lineHeight: 1.45 }}>
            {required === null ? (
              t.loadingReq
            ) : (
              <>
                {t.remainingPrefix}{' '}
                <strong>{t.remainingBooths(Math.max(0, required - recorded))}</strong>{' '}
                {t.remainingSuffix}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
