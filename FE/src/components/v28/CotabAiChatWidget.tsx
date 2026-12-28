import React, { useEffect, useRef, useState } from 'react';
import { useUiLocale } from '../../services/uiLocaleManager';

type ChatMode = 'concise' | 'detailed';
type ChatLocale = 'vi' | 'en' | 'zh';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

interface CotabSessionState {
  sessionId?: string;
  mode?: ChatMode;
  locale?: ChatLocale;
  intent?: 'sales' | 'support' | 'renewal';
  customerPhone?: string | null;
  customerEmail?: string | null;
  leadSyncedPhones?: string[];
  isSupportOrRenewal?: boolean;
  phoneConfirmedOnce?: boolean;
}

const STORAGE_KEY = 'cotab_ai_worker_247_v1';

function renderFormattedText(raw: string): React.ReactNode {
  const lines = raw.split('\n');
  return lines.map((line, li) => {
    const tokens = line.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g);
    return (
      <React.Fragment key={li}>
        {tokens.map((tok, ti) => {
          if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
            return (
              <strong key={ti} style={{ color: '#f8fafc', fontWeight: 700 }}>
                {tok.slice(2, -2)}
              </strong>
            );
          }
          if (/^https?:\/\//i.test(tok)) {
            return (
              <a
                key={ti}
                href={tok}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#38bdf8', textDecoration: 'underline', wordBreak: 'break-all' }}
              >
                {tok}
              </a>
            );
          }
          return <React.Fragment key={ti}>{tok}</React.Fragment>;
        })}
        {li < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

export interface CotabBoothQuickItem {
  boothId: string;
  boothName: string;
  zoneCode: string;
  slotIndex: number;
  category?: string;
}

export const CotabAiChatWidget: React.FC<{
  isBoothFocused: boolean;
  hideDock?: boolean;
  onEnterImmersive?: () => void;
  externalOpen?: boolean;
  onExternalClose?: () => void;
  zoneDBooths?: CotabBoothQuickItem[];
  similarBooths?: CotabBoothQuickItem[];
  onReturnToMainAvenue?: () => void;
  onCloseFocus?: () => void;
  onSelectBoothById?: (boothId: string) => void;
}> = ({
  isBoothFocused,
  hideDock = false,
  onEnterImmersive,
  externalOpen = false,
  onExternalClose,
  zoneDBooths = [],
  similarBooths = [],
  onReturnToMainAvenue,
  onCloseFocus,
  onSelectBoothById,
}) => {
  const [uiLocale] = useUiLocale();
  const lang: ChatLocale = uiLocale === 'en' ? 'en' : uiLocale === 'zh' ? 'zh' : 'vi';
  const tr = (vi: string, en: string, zh: string) => (lang === 'en' ? en : lang === 'zh' ? zh : vi);

  const [open, setOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);

  useEffect(() => {
    const onBoardToggle = (ev: Event) => {
      const isOpen = Boolean((ev as CustomEvent<{ open?: boolean }>).detail?.open);
      setBoardOpen(isOpen);
    };
    window.addEventListener('cotab-digital-board-open', onBoardToggle);
    return () => window.removeEventListener('cotab-digital-board-open', onBoardToggle);
  }, []);
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  const [zoneMenuOpen, setZoneMenuOpen] = useState(false);
  const [mode, setMode] = useState<ChatMode>('concise');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { messages?: ChatMsg[] };
        if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
          return parsed.messages.slice(-20);
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [sessionState, setSessionState] = useState<CotabSessionState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { sessionState?: CotabSessionState };
        if (parsed.sessionState) return parsed.sessionState;
      }
    } catch {
      // ignore
    }
    return {};
  });
  const [chips, setChips] = useState<string[]>([
    'Trái cây xuất khẩu',
    'Kết nối XTTM B2B',
    'Đăng ký hội viên COTAB',
    'Hỗ trợ pháp lý & kỹ thuật',
  ]);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (externalOpen && isBoothFocused) {
      setOpen(true);
    }
  }, [externalOpen, isBoothFocused]);

  useEffect(() => {
    if (!isBoothFocused) {
      setOpen(false);
      setHomeMenuOpen(false);
      setZoneMenuOpen(false);
    }
  }, [isBoothFocused]);

  useEffect(() => {
    const onHomeToggle = () => {
      if (!isBoothFocused) return;
      setZoneMenuOpen(false);
      setHomeMenuOpen((v) => !v);
    };
    const onZoneToggle = () => {
      if (!isBoothFocused) return;
      setHomeMenuOpen(false);
      setZoneMenuOpen((v) => !v);
    };
    window.addEventListener('cotab-home-menu-toggle', onHomeToggle);
    window.addEventListener('cotab-zone-menu-toggle', onZoneToggle);
    return () => {
      window.removeEventListener('cotab-home-menu-toggle', onHomeToggle);
      window.removeEventListener('cotab-zone-menu-toggle', onZoneToggle);
    };
  }, [isBoothFocused]);

  // Keep default chips synced to selected language when chat is fresh
  useEffect(() => {
    if (messages.length === 0) {
      setChips(
        lang === 'en'
          ? ['Tropical fruit exports', 'B2B trade promotion', 'Join COTAB membership', 'Legal & AgriTech support']
          : lang === 'zh'
            ? ['热带水果出口', 'B2B 商贸对接', '申请加入 COTAB', '法律与技术支持']
            : ['Trái cây xuất khẩu', 'Kết nối XTTM B2B', 'Đăng ký hội viên COTAB', 'Hỗ trợ pháp lý & kỹ thuật']
      );
    }
  }, [lang, messages.length]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ messages: messages.slice(-20), sessionState }));
    } catch {
      // ignore
    }
  }, [messages, sessionState]);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, messages, busy]);

  if (!isBoothFocused) return null;

  const closeWidget = () => {
    setOpen(false);
    onExternalClose?.();
  };

  const sendText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || busy) return;
    const nextMessages: ChatMsg[] = [...messages, { role: 'user', content: text }];
    setMessages(nextMessages);
    setInput('');
    setBusy(true);

    try {
      const res = await fetch('/api/cotab-ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages,
          sessionState: { ...sessionState, mode, locale: lang },
          mode,
          locale: lang,
          channel: 'website_3d_booth',
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        chatReply?: string;
        followUpChips?: string[];
        sessionState?: CotabSessionState;
      };
      const botText = data.chatReply || data.reply || tr('Dạ em đang hỗ trợ anh chị ạ!', 'How can I assist you?', '请问有什么可以帮您？');
      setMessages((prev) => [...prev, { role: 'assistant', content: botText }]);
      if (Array.isArray(data.followUpChips) && data.followUpChips.length > 0) {
        setChips(data.followUpChips);
      }
      if (data.sessionState) {
        setSessionState(data.sessionState);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: tr(
            'Dạ kết nối tạm gián đoạn, anh chị thử gửi lại hoặc gọi Hotline **0917 879 944** nhé!',
            'Connection interrupted. Please retry or call Hotline **0917 879 944**.',
            '网络暂时中断，请重试或致电热线 **0917 879 944**。'
          ),
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const resetChat = () => {
    setMessages([]);
    setSessionState({});
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const welcomeBubble = tr(
    'Chào anh chị! Em là **AI Worker 24/7** của **CLB COTAB**. Mình cần tư vấn trái cây xuất khẩu, kết nối XTTM B2B, đăng ký hội viên hay hỗ trợ pháp lý ạ?',
    'Hello! I am **COTAB AI Worker 24/7**. Ask me about tropical fruit exports, B2B trade promotion, membership, or legal support!',
    '您好！我是 **COTAB 24/7 智能顾问**。欢迎咨询热带水果出口、B2B 商贸促进、申请入会或法律技术支持！'
  );

  return (
    <>
      {/* Khoanh 1 + 2: Home & Similar Booths Dropdown (triggered by clicking 🏠 on COTAB 3D sign) */}
      {homeMenuOpen && (
        <div
          role="menu"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: isMobile ? 64 : 76,
            left: isMobile ? 12 : 24,
            zIndex: 10025,
            width: isMobile ? 'calc(100vw - 24px)' : 320,
            maxHeight: '72vh',
            overflowY: 'auto',
            borderRadius: 16,
            padding: 12,
            background: 'linear-gradient(160deg, rgba(6, 11, 22, 0.96), rgba(15, 23, 42, 0.97))',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(16px)',
            color: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8' }}>
              🏠 {tr('Điều hướng & Gian tương tự', 'Navigation & Similar Booths', '导航与相似展位')}
            </span>
            <button
              type="button"
              onClick={() => setHomeMenuOpen(false)}
              style={{
                width: 26,
                height: 26,
                borderRadius: 7,
                border: '1px solid rgba(148,163,184,0.3)',
                background: 'rgba(255,255,255,0.06)',
                color: '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setHomeMenuOpen(false);
              onReturnToMainAvenue?.();
            }}
            style={{
              padding: '9px 12px',
              borderRadius: 10,
              border: '1px solid rgba(56, 189, 248, 0.5)',
              background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.25), rgba(16, 185, 129, 0.22))',
              color: '#f8fafc',
              fontSize: 12.5,
              fontWeight: 700,
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            🏠 {tr('Quay về Đường chính', 'Return to Main Avenue', '返回主大道')}
          </button>

          {onCloseFocus && (
            <button
              type="button"
              onClick={() => {
                setHomeMenuOpen(false);
                onCloseFocus();
              }}
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid rgba(251, 191, 36, 0.4)',
                background: 'rgba(245, 158, 11, 0.14)',
                color: '#fde68a',
                fontSize: 12,
                fontWeight: 700,
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              ← {tr('Thoát xem gian hàng', 'Exit Booth View', '退出展位视角')}
            </button>
          )}

          {similarBooths.length > 0 && (
            <>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8', marginTop: 4 }}>
                ✨ {tr('GIAN HÀNG TƯƠNG TỰ GỢI Ý', 'SIMILAR BOOTHS', '相似推荐展位')}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {similarBooths.slice(0, 5).map((b) => (
                  <button
                    key={b.boothId}
                    type="button"
                    onClick={() => {
                      setHomeMenuOpen(false);
                      onSelectBoothById?.(b.boothId);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid rgba(148,163,184,0.16)',
                      background: 'rgba(255,255,255,0.04)',
                      color: '#f8fafc',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {b.zoneCode}-{b.slotIndex + 1} · {b.boothName}
                      </div>
                      {b.category && <div style={{ fontSize: 10, color: '#94a3b8' }}>{b.category}</div>}
                    </div>
                    <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700, flexShrink: 0 }}>
                      {tr('Đi tới →', 'Go →', '前往 →')}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Khoanh 6: Zone D Booths Dropdown (triggered by clicking D-22 on COTAB 3D sign) */}
      {zoneMenuOpen && (
        <div
          role="menu"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: isMobile ? 64 : 76,
            right: isMobile ? 12 : 24,
            zIndex: 10025,
            width: isMobile ? 'calc(100vw - 24px)' : 320,
            maxHeight: '72vh',
            overflowY: 'auto',
            borderRadius: 16,
            padding: 12,
            background: 'linear-gradient(160deg, rgba(6, 11, 22, 0.96), rgba(15, 23, 42, 0.97))',
            border: '1px solid rgba(251, 191, 36, 0.5)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(16px)',
            color: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#fbbf24' }}>
              📍 {tr('Các gian hàng cùng Khu D', 'Other Booths in Zone D', 'D 区其他展位')} ({zoneDBooths.length})
            </span>
            <button
              type="button"
              onClick={() => setZoneMenuOpen(false)}
              style={{
                width: 26,
                height: 26,
                borderRadius: 7,
                border: '1px solid rgba(148,163,184,0.3)',
                background: 'rgba(255,255,255,0.06)',
                color: '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {zoneDBooths.map((b) => {
              const isCurrent = b.boothId === 'v28-46a2b5-b022';
              return (
                <button
                  key={b.boothId}
                  type="button"
                  onClick={() => {
                    setZoneMenuOpen(false);
                    if (!isCurrent) onSelectBoothById?.(b.boothId);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: isCurrent ? '1px solid rgba(52,211,153,0.65)' : '1px solid rgba(148,163,184,0.16)',
                    background: isCurrent ? 'rgba(16,185,129,0.2)' : 'rgba(255,255,255,0.04)',
                    color: '#f8fafc',
                    textAlign: 'left',
                    cursor: isCurrent ? 'default' : 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <span style={{ color: '#fbbf24', marginRight: 6 }}>{b.zoneCode}-{b.slotIndex + 1}</span>
                      {b.boothName}
                    </div>
                  </div>
                  <span style={{ fontSize: 10.5, color: isCurrent ? '#34d399' : '#38bdf8', fontWeight: 700, flexShrink: 0 }}>
                    {isCurrent ? tr('Đang xem', 'Current', '当前') : tr('Đi tới →', 'Go →', '前往 →')}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Action Dock: Mobile = 4-button horizontal row (Xem 3D, Chat AI, Web, Zalo); Desktop = vertical bottom-right stack */}
      {!open && !hideDock && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            left: isMobile ? 8 : undefined,
            right: isMobile ? 8 : 18,
            bottom: isMobile ? 'max(12px, env(safe-area-inset-bottom, 12px))' : 18,
            zIndex: 10010,
            display: 'flex',
            flexDirection: isMobile ? 'row' : 'column',
            alignItems: isMobile ? 'center' : 'stretch',
            justifyContent: isMobile ? 'center' : undefined,
            gap: isMobile ? 6 : 8,
            minWidth: isMobile ? undefined : 138,
          }}
        >
          {isMobile && onEnterImmersive && (
            <button
              type="button"
              onClick={onEnterImmersive}
              aria-label={tr('Xem 3D', '3D View', '3D 实景')}
              style={{
                flex: 1,
                minWidth: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                padding: '9px 6px',
                borderRadius: 999,
                border: '1px solid rgba(56, 189, 248, 0.75)',
                background: 'linear-gradient(135deg, rgba(14, 116, 144, 0.95), rgba(30, 58, 138, 0.95))',
                color: '#f0f9ff',
                fontSize: 11,
                fontWeight: 800,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                boxShadow: '0 8px 20px rgba(14, 165, 233, 0.35)',
                backdropFilter: 'blur(10px)',
              }}
            >
              <span>👁️ {tr('Xem 3D', '3D View', '3D 实景')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Mở AI Chat 24/7 COTAB"
            style={{
              flex: isMobile ? 1 : undefined,
              minWidth: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: isMobile ? 4 : 7,
              padding: isMobile ? '9px 6px' : '10px 15px',
              borderRadius: 999,
              border: '1px solid rgba(52, 211, 153, 0.65)',
              background: 'linear-gradient(135deg, rgba(6, 78, 59, 0.95), rgba(14, 116, 144, 0.95))',
              color: '#ecfdf5',
              fontSize: isMobile ? 11 : 12.5,
              fontWeight: 800,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              boxShadow: '0 10px 26px rgba(0, 0, 0, 0.45), 0 0 18px rgba(16, 185, 129, 0.32)',
              backdropFilter: 'blur(10px)',
            }}
          >
            {!isMobile && (
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: '#34d399',
                  boxShadow: '0 0 8px #34d399',
                }}
              />
            )}
            <span>💬 {isMobile ? tr('Chat AI', 'AI Chat', 'AI 客服') : tr('AI Chat 24/7', 'AI Chat 24/7', 'AI 24/7')}</span>
          </button>
          <a
            href="https://cotabvn.com/"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              flex: isMobile ? 0.85 : undefined,
              minWidth: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              padding: isMobile ? '9px 6px' : '10px 13px',
              borderRadius: 999,
              border: '1px solid rgba(148, 163, 184, 0.45)',
              background: 'rgba(15, 23, 42, 0.9)',
              color: '#e2e8f0',
              fontSize: isMobile ? 11 : 12.5,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              textDecoration: 'none',
              boxShadow: '0 8px 22px rgba(0, 0, 0, 0.4)',
              backdropFilter: 'blur(10px)',
            }}
          >
            {isMobile ? '🌐 Web' : '🌐 Web ↗'}
          </a>
          <a
            href="https://zalo.me/0917879944"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              flex: isMobile ? 0.85 : undefined,
              minWidth: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              padding: isMobile ? '9px 6px' : '10px 14px',
              borderRadius: 999,
              border: '1px solid rgba(59, 130, 246, 0.7)',
              background: 'linear-gradient(135deg, #0068ff, #2563eb)',
              color: '#ffffff',
              fontSize: isMobile ? 11 : 12.5,
              fontWeight: 800,
              whiteSpace: 'nowrap',
              textDecoration: 'none',
              boxShadow: '0 8px 22px rgba(0, 104, 255, 0.42)',
            }}
          >
            📞 Zalo
          </a>
        </div>
      )}

      {/* Dark Glassmorphic AI Worker 24/7 Chat Window */}
      {open && (
        <div
          role="dialog"
          aria-label="COTAB AI Chat 24/7"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            left: isMobile ? 10 : undefined,
            right: isMobile ? 10 : 18,
            bottom: isMobile ? 'max(10px, env(safe-area-inset-bottom, 10px))' : 18,
            zIndex: 10030,
            width: isMobile ? 'calc(100vw - 20px)' : 'min(400px, 92vw)',
            height: isMobile ? 'min(520px, 72dvh)' : 'min(560px, 78vh)',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: 18,
            background:
              'radial-gradient(circle at 85% 15%, rgba(16, 185, 129, 0.2), transparent 45%), linear-gradient(160deg, rgba(6, 11, 22, 0.96) 0%, rgba(9, 17, 30, 0.98) 100%)',
            border: '1px solid rgba(52, 211, 153, 0.42)',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72), 0 0 28px rgba(16, 185, 129, 0.18)',
            backdropFilter: 'blur(18px)',
            overflow: 'hidden',
            color: '#f8fafc',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '11px 13px',
              background: 'linear-gradient(90deg, rgba(6, 78, 59, 0.65), rgba(15, 23, 42, 0.85))',
              borderBottom: '1px solid rgba(52, 211, 153, 0.22)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, #10b981, #0ea5e9)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 16,
                  flexShrink: 0,
                }}
              >
                🤖
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#ffffff' }}>
                  COTAB AI Worker 24/7
                </div>
                <div style={{ fontSize: 10.5, color: '#6ee7b7', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399' }} />
                  {tr('Trực tuyến · Tư vấn XTTM & Hội viên', 'Online · Trade & Membership AI', '在线 · 商贸与会员顾问')}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <button
                type="button"
                title={tr('Làm mới cuộc trò chuyện', 'Reset chat', '重置对话')}
                onClick={resetChat}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  border: '1px solid rgba(148,163,184,0.28)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#cbd5e1',
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                ↻
              </button>
              <button
                type="button"
                aria-label="Đóng"
                onClick={closeWidget}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  border: '1px solid rgba(248,113,113,0.4)',
                  background: 'rgba(239,68,68,0.16)',
                  color: '#fca5a5',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Mode Toggle + Silent Phone Captured Indicator */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '7px 12px',
              background: 'rgba(2, 10, 20, 0.72)',
              borderBottom: '1px solid rgba(148, 163, 184, 0.12)',
              fontSize: 11,
            }}
          >
            <div style={{ display: 'inline-flex', gap: 4 }}>
              <button
                type="button"
                onClick={() => setMode('concise')}
                style={{
                  padding: '3px 9px',
                  borderRadius: 7,
                  border: mode === 'concise' ? '1px solid #34d399' : '1px solid rgba(148,163,184,0.2)',
                  background: mode === 'concise' ? 'rgba(16,185,129,0.24)' : 'transparent',
                  color: mode === 'concise' ? '#a7f3d0' : '#94a3b8',
                  fontSize: 10.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ⚡ {tr('Ngắn gọn', 'Concise', '简洁')}
              </button>
              <button
                type="button"
                onClick={() => setMode('detailed')}
                style={{
                  padding: '3px 9px',
                  borderRadius: 7,
                  border: mode === 'detailed' ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.2)',
                  background: mode === 'detailed' ? 'rgba(56,189,248,0.22)' : 'transparent',
                  color: mode === 'detailed' ? '#bae6fd' : '#94a3b8',
                  fontSize: 10.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                📋 {tr('Chi tiết', 'Detailed', '详细')}
              </button>
            </div>

            {sessionState.customerPhone ? (
              <span style={{ fontSize: 10, color: '#34d399', fontWeight: 700 }}>
                ✓ {sessionState.customerPhone}
              </span>
            ) : (
              <span style={{ fontSize: 10, color: '#94a3b8' }}>Hotline: 0917 879 944</span>
            )}
          </div>

          {/* Messages List */}
          <div
            ref={listRef}
            style={{
              flex: 1,
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
            }}
          >
            {/* Opening assistant bubble */}
            <div
              style={{
                alignSelf: 'flex-start',
                maxWidth: '88%',
                padding: '9px 12px',
                borderRadius: '14px 14px 14px 4px',
                background: 'rgba(30, 41, 59, 0.85)',
                border: '1px solid rgba(148, 163, 184, 0.16)',
                fontSize: 12.5,
                lineHeight: 1.48,
                color: '#e2e8f0',
              }}
            >
              {renderFormattedText(welcomeBubble)}
            </div>

            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '86%',
                  padding: '9px 12px',
                  borderRadius: m.role === 'user' ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                  background:
                    m.role === 'user'
                      ? 'linear-gradient(135deg, #0284c7, #059669)'
                      : 'rgba(30, 41, 59, 0.85)',
                  border:
                    m.role === 'user'
                      ? '1px solid rgba(56, 189, 248, 0.4)'
                      : '1px solid rgba(148, 163, 184, 0.16)',
                  fontSize: 12.5,
                  lineHeight: 1.48,
                  color: '#f8fafc',
                }}
              >
                {renderFormattedText(m.content)}
              </div>
            ))}

            {busy && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '8px 12px',
                  borderRadius: 12,
                  background: 'rgba(30, 41, 59, 0.7)',
                  fontSize: 12,
                  color: '#94a3b8',
                }}
              >
                {tr('AI COTAB đang trả lời...', 'COTAB AI is typing...', 'COTAB 智能顾问正在输入...')}
              </div>
            )}
          </div>

          {/* Quick Follow-Up Chips */}
          {chips.length > 0 && !busy && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 5,
                padding: '6px 10px',
                borderTop: '1px solid rgba(148, 163, 184, 0.1)',
                background: 'rgba(2, 10, 20, 0.55)',
              }}
            >
              {chips.slice(0, 4).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void sendText(chip)}
                  style={{
                    padding: '4px 9px',
                    borderRadius: 999,
                    border: '1px solid rgba(52, 211, 153, 0.35)',
                    background: 'rgba(16, 185, 129, 0.12)',
                    color: '#a7f3d0',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendText(input);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '9px 10px',
              background: 'rgba(3, 9, 20, 0.92)',
              borderTop: '1px solid rgba(148, 163, 184, 0.16)',
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={tr('Nhập câu hỏi hoặc để lại SĐT...', 'Ask a question or leave phone...', '输入问题或留下联系电话...')}
              disabled={busy}
              style={{
                flex: 1,
                minWidth: 0,
                padding: '9px 11px',
                borderRadius: 10,
                border: '1px solid rgba(148, 163, 184, 0.28)',
                background: 'rgba(15, 23, 42, 0.88)',
                color: '#f8fafc',
                fontSize: 12.5,
                outline: 'none',
              }}
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              style={{
                padding: '9px 13px',
                borderRadius: 10,
                border: 'none',
                background:
                  busy || !input.trim()
                    ? 'rgba(100, 116, 139, 0.35)'
                    : 'linear-gradient(135deg, #10b981, #0284c7)',
                color: '#ffffff',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: busy || !input.trim() ? 'not-allowed' : 'pointer',
              }}
            >
              {tr('Gửi', 'Send', '发送')}
            </button>
          </form>
        </div>
      )}
    </>
  );
};
