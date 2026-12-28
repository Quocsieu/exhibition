/**
 * COTAB AI Worker 24/7 — Standalone Embeddable Website Chat Widget
 * Embed on https://cotabvn.com/ or any external website with 1 tag:
 *   <script src="https://3dtrienlamso.mbws.vn/cotab-ai-chat-widget.js" defer></script>
 */
(function () {
  if (window.__COTAB_AI_WIDGET_LOADED__) return;
  window.__COTAB_AI_WIDGET_LOADED__ = true;

  var API_URL =
    window.COTAB_AI_CHAT_API || 'https://3dtrienlamso.mbws.vn/api/cotab-ai-chat';
  var STORAGE_KEY = 'cotab_ai_worker_embed_v1';

  var state = { open: false, mode: 'concise', busy: false, messages: [], sessionState: {}, chips: [
    'Trái cây xuất khẩu', 'Kết nối XTTM B2B', 'Đăng ký hội viên COTAB', 'Hỗ trợ pháp lý & kỹ thuật'
  ]};

  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed.messages)) state.messages = parsed.messages.slice(-20);
      if (parsed.sessionState) state.sessionState = parsed.sessionState;
    }
  } catch (e) {}

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        messages: state.messages.slice(-20),
        sessionState: state.sessionState
      }));
    } catch (e) {}
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMsg(str) {
    return escapeHtml(str)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener" style="color:#38bdf8;text-decoration:underline">$1</a>')
      .replace(/\n/g, '<br>');
  }

  var root = document.createElement('div');
  root.id = 'cotab-ai-worker-root';
  root.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483000;font-family:system-ui,-apple-system,sans-serif;';
  document.body.appendChild(root);

  function render() {
    if (!state.open) {
      root.innerHTML =
        '<button id="cotab-ai-open-btn" style="display:inline-flex;align-items:center;gap:8px;padding:12px 16px;border-radius:999px;border:1px solid rgba(52,211,153,.7);background:linear-gradient(135deg,#064e3b,#0e7490);color:#ecfdf5;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 12px 30px rgba(0,0,0,.45)">' +
        '<span style="width:9px;height:9px;border-radius:50%;background:#34d399;box-shadow:0 0 8px #34d399"></span>' +
        '<span>💬 AI Chat COTAB 24/7</span></button>';
      root.querySelector('#cotab-ai-open-btn').onclick = function () {
        state.open = true;
        render();
      };
      return;
    }

    var msgsHtml =
      '<div style="align-self:flex-start;max-width:88%;padding:9px 12px;border-radius:14px 14px 14px 4px;background:rgba(30,41,59,.9);border:1px solid rgba(148,163,184,.18);font-size:12.5px;line-height:1.48;color:#e2e8f0">' +
      formatMsg('Chào anh chị! Em là **AI Worker 24/7** của **CLB COTAB**. Mình cần tư vấn trái cây xuất khẩu, kết nối XTTM B2B, đăng ký hội viên hay hỗ trợ pháp lý ạ?') +
      '</div>';

    for (var i = 0; i < state.messages.length; i++) {
      var m = state.messages[i];
      var isUser = m.role === 'user';
      msgsHtml +=
        '<div style="align-self:' + (isUser ? 'flex-end' : 'flex-start') + ';max-width:86%;padding:9px 12px;border-radius:' +
        (isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px') + ';background:' +
        (isUser ? 'linear-gradient(135deg,#0284c7,#059669)' : 'rgba(30,41,59,.9)') +
        ';font-size:12.5px;line-height:1.48;color:#f8fafc">' + formatMsg(m.content) + '</div>';
    }
    if (state.busy) {
      msgsHtml += '<div style="align-self:flex-start;padding:7px 11px;border-radius:10px;background:rgba(30,41,59,.7);font-size:12px;color:#94a3b8">AI COTAB đang trả lời...</div>';
    }

    var chipsHtml = '';
    if (!state.busy && state.chips.length) {
      chipsHtml = '<div style="display:flex;flex-wrap:wrap;gap:5px;padding:6px 10px;border-top:1px solid rgba(148,163,184,.12);background:rgba(2,10,20,.6)">';
      for (var c = 0; c < Math.min(4, state.chips.length); c++) {
        chipsHtml += '<button data-chip="' + escapeHtml(state.chips[c]) + '" style="padding:4px 9px;border-radius:999px;border:1px solid rgba(52,211,153,.35);background:rgba(16,185,129,.12);color:#a7f3d0;font-size:11px;font-weight:600;cursor:pointer">' + escapeHtml(state.chips[c]) + '</button>';
      }
      chipsHtml += '</div>';
    }

    root.innerHTML =
      '<div style="width:min(390px,calc(100vw - 24px));height:min(540px,78vh);display:flex;flex-direction:column;border-radius:18px;background:linear-gradient(160deg,#060b16,#09111e);border:1px solid rgba(52,211,153,.45);box-shadow:0 24px 64px rgba(0,0,0,.72);overflow:hidden;color:#f8fafc">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:11px 13px;background:linear-gradient(90deg,rgba(6,78,59,.75),rgba(15,23,42,.9));border-bottom:1px solid rgba(52,211,153,.22)">' +
          '<div><div style="font-size:13px;font-weight:800">🤖 COTAB AI Worker 24/7</div><div style="font-size:10.5px;color:#6ee7b7">● Trực tuyến · cotabvn.com</div></div>' +
          '<button id="cotab-ai-close" style="width:28px;height:28px;border-radius:8px;border:1px solid rgba(248,113,113,.4);background:rgba(239,68,68,.16);color:#fca5a5;font-weight:700;cursor:pointer">✕</button>' +
        '</div>' +
        '<div id="cotab-ai-list" style="flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:9px">' + msgsHtml + '</div>' +
        chipsHtml +
        '<form id="cotab-ai-form" style="display:flex;gap:7px;padding:9px 10px;background:#030914;border-top:1px solid rgba(148,163,184,.16)">' +
          '<input id="cotab-ai-input" type="text" placeholder="Nhập câu hỏi hoặc để lại SĐT..." style="flex:1;min-width:0;padding:9px 11px;border-radius:10px;border:1px solid rgba(148,163,184,.28);background:#0f172a;color:#f8fafc;font-size:12.5px;outline:none" />' +
          '<button type="submit" style="padding:9px 13px;border-radius:10px;border:none;background:linear-gradient(135deg,#10b981,#0284c7);color:#fff;font-size:12.5px;font-weight:700;cursor:pointer">Gửi</button>' +
        '</form>' +
      '</div>';

    root.querySelector('#cotab-ai-close').onclick = function () { state.open = false; render(); };
    var listEl = root.querySelector('#cotab-ai-list');
    if (listEl) listEl.scrollTop = listEl.scrollHeight;

    var chipBtns = root.querySelectorAll('[data-chip]');
    for (var b = 0; b < chipBtns.length; b++) {
      chipBtns[b].onclick = function () { send(this.getAttribute('data-chip')); };
    }
    root.querySelector('#cotab-ai-form').onsubmit = function (e) {
      e.preventDefault();
      var inp = root.querySelector('#cotab-ai-input');
      if (inp && inp.value.trim()) send(inp.value.trim());
    };
  }

  function send(text) {
    if (!text || state.busy) return;
    state.messages.push({ role: 'user', content: text });
    state.busy = true;
    persist();
    render();

    fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: state.messages,
        sessionState: state.sessionState,
        mode: state.mode,
        locale: 'vi',
        channel: 'cotabvn_embed'
      })
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var reply = (data && (data.chatReply || data.reply)) || 'Dạ em đang hỗ trợ anh chị ạ!';
        state.messages.push({ role: 'assistant', content: reply });
        if (data && Array.isArray(data.followUpChips) && data.followUpChips.length) {
          state.chips = data.followUpChips;
        }
        if (data && data.sessionState) state.sessionState = data.sessionState;
      })
      .catch(function () {
        state.messages.push({ role: 'assistant', content: 'Kết nối tạm gián đoạn, anh chị thử lại hoặc gọi Hotline **0917 879 944** nhé!' });
      })
      .finally(function () {
        state.busy = false;
        persist();
        render();
      });
  }

  render();
})();
