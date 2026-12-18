(() => {
  const $ = id => document.getElementById(id);
  const KINDS = {
    all:    { label: 'Tất cả' },
    claude: { label: 'Claude Code', ico: '🤖', bg: '#3a2418' },
    agy:    { label: 'Antigravity', ico: '🛸', bg: '#172743' },
    gpu:    { label: 'Train AI', ico: '🧠', bg: '#2c1d45' },
    build:  { label: 'Build / lệnh', ico: '🔨', bg: '#3a3115' },
    codex:  { label: 'Codex / ChatGPT', ico: '💬', bg: '#16362a' },
    other:  { label: 'Khác', ico: '⚙️', bg: '#23262f' },
    system: { label: 'Hệ thống', ico: '🔔', bg: '#23262f', hidden: true },
  };
  const STATUS = { ok: 'Xong', fail: 'Lỗi', wait: 'Chờ anh' };
  const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  let filter = localStorage.getItem('filter') || 'all';
  let reg = null;

  // ---------- tiện ích ----------
  const b64url = s => {
    const p = '='.repeat((4 - s.length % 4) % 4);
    const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  };
  const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtDur = s => {
    if (!s && s !== 0) return '';
    s = Math.round(s);
    if (s >= 3600) return `${Math.floor(s / 3600)}h${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}m`;
    if (s >= 60) return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
    return `${s}s`;
  };
  const fmtTime = ts => new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const ago = ts => {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'vừa xong';
    if (m < 60) return `${m} phút`;
    if (m < 1440) return `${Math.round(m / 60)} giờ`;
    return `${Math.round(m / 1440)} ngày`;
  };
  const dayLabel = ts => {
    const d = new Date(ts), t = new Date();
    const key = x => x.toDateString();
    const y = new Date(); y.setDate(t.getDate() - 1);
    if (key(d) === key(t)) return 'Hôm nay';
    if (key(d) === key(y)) return 'Hôm qua';
    return d.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric' });
  };

  // ---------- trạng thái kết nối ----------
  async function refreshStatus() {
    const st = $('status'), txt = $('statusText');
    $('installCard').classList.toggle('hidden', standalone);
    if (!standalone) { st.className = 'status off'; txt.textContent = 'Chưa cài vào màn hình chính'; $('pairCard').classList.add('hidden'); return; }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      st.className = 'status off'; txt.textContent = 'Máy này không hỗ trợ Web Push (cần iOS 16.4+)'; return;
    }
    const sub = reg && await reg.pushManager.getSubscription();
    const paired = localStorage.getItem('pairedAt');
    if (sub && paired && Notification.permission === 'granted') {
      st.className = 'status on'; txt.textContent = 'Đã kết nối với PC';
      $('pairCard').classList.add('hidden');
    } else {
      st.className = 'status off'; txt.textContent = 'Chưa ghép với PC';
      $('pairCard').classList.remove('hidden');
    }
  }

  // ---------- ghép cặp ----------
  // Dữ liệu gửi cho PC: "PCN1:" + base64url(JSON {name, subscription})
  let pairData = '';
  const toB64url = str => btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const showErr = msg => { const e = $('pairErr'); e.textContent = msg; e.classList.toggle('hidden', !msg); };

  async function ensureSubscription() {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Anh chưa cho phép thông báo. Vào Cài đặt > Thông báo > PcNotify để bật.');
    reg = reg || await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64url(window.PCNOTIFY_VAPID) });
    pairData = 'PCN1:' + toB64url(JSON.stringify({ name: 'iPhone 15 Pro Max', subscription: sub.toJSON() }));
  }

  async function startPair() {
    const btn = $('btnPair');
    showErr(''); btn.disabled = true;
    try {
      await ensureSubscription();
      $('pairStep1').classList.add('hidden');
      $('pairStep2').classList.remove('hidden');
      $('pcAddr').value = localStorage.getItem('pcAddr') || '192.168.1.';
    } catch (e) {
      showErr(e.message || String(e));
    } finally { btn.disabled = false; }
  }

  function sendToPc() {
    showErr('');
    const addr = $('pcAddr').value.trim().replace(/[,\s]+/g, '.').replace(/^https?:\/\//, '').replace(/[:/].*$/, '');
    const pin = $('pcPin').value.trim();
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(addr)) return showErr('Địa chỉ PC chưa đúng, dạng 192.168.1.10.');
    if (!/^\d{4}$/.test(pin)) return showErr('PIN gồm 4 chữ số.');
    if (!pairData) return showErr('Chưa bật thông báo, bấm lại bước 1.');
    localStorage.setItem('pcAddr', addr);
    localStorage.setItem('pendingPair', String(Date.now()));
    // Mở trang trên PC (http trong mạng LAN). PC nhận dữ liệu và gửi thông báo xác nhận.
    window.location.href = `http://${addr}:47800/pair?pin=${pin}&d=${pairData.slice(5)}`;
  }

  async function copyPairData() {
    showErr('');
    if (!pairData) await ensureSubscription();
    localStorage.setItem('pendingPair', String(Date.now()));
    const ta = $('pairData');
    ta.value = pairData; ta.classList.remove('hidden');
    try { await navigator.clipboard.writeText(pairData); $('btnCopyData').textContent = 'Đã copy ✓'; }
    catch { ta.focus(); ta.select(); $('btnCopyData').textContent = 'Chọn và copy đoạn bên dưới'; }
  }

  // ---------- danh sách ----------
  function renderFilters(events) {
    const used = new Set(events.map(e => e.kind));
    const nav = $('filters'); nav.innerHTML = '';
    for (const [k, v] of Object.entries(KINDS)) {
      if (v.hidden || (k !== 'all' && !used.has(k) && filter !== k)) continue;
      const b = document.createElement('button');
      b.className = 'chip' + (filter === k ? ' on' : '');
      b.textContent = v.label;
      b.onclick = () => { filter = k; localStorage.setItem('filter', k); render(); };
      nav.appendChild(b);
    }
  }

  async function render() {
    const events = await PcDB.all();
    // Lần đầu nhận tin sau khi tạo mã => coi như đã ghép.
    if (events.length && localStorage.getItem('pendingPair') && events[0].ts >= +localStorage.getItem('pendingPair') - 60000) {
      localStorage.setItem('pairedAt', String(Date.now())); localStorage.removeItem('pendingPair');
      refreshStatus();
    }
    const today = new Date().toDateString();
    const td = events.filter(e => new Date(e.ts).toDateString() === today && e.kind !== 'system');
    $('stDone').textContent = td.filter(e => e.status === 'ok').length;
    $('stFail').textContent = td.filter(e => e.status === 'fail').length;
    const real = events.find(e => e.kind !== 'system');
    $('stLast').textContent = real ? ago(real.ts) : '–';
    renderFilters(events);

    const shown = events.filter(e => filter === 'all' || e.kind === filter);
    $('empty').classList.toggle('hidden', shown.length > 0);
    const list = $('list'); list.innerHTML = '';
    let lastDay = '';
    for (const e of shown) {
      const d = dayLabel(e.ts);
      if (d !== lastDay) { lastDay = d; list.insertAdjacentHTML('beforeend', `<div class="day">${esc(d)}</div>`); }
      const k = KINDS[e.kind] || KINDS.other;
      const meta = [fmtTime(e.ts), e.durationSec ? 'chạy ' + fmtDur(e.durationSec) : '', e.host].filter(Boolean).map(esc).join(' · ');
      const el = document.createElement('div');
      el.className = 'item' + (e.read ? '' : ' unread');
      el.innerHTML = `<div class="ico" style="background:${k.bg}">${k.ico}</div>
        <div class="body"><div class="title">${esc(e.title)}</div>
        ${e.body ? `<div class="text">${esc(e.body)}</div>` : ''}
        <div class="meta"><span class="pill ${esc(e.status)}">${STATUS[e.status] || ''}</span><span>${meta}</span></div></div>`;
      el.onclick = () => el.classList.toggle('open');
      list.appendChild(el);
    }
  }

  async function markRead() {
    await PcDB.markAllRead();
    if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
  }

  // ---------- cài đặt ----------
  const sheet = $('settings');
  $('btnSettings').onclick = () => sheet.showModal();
  $('btnClose').onclick = () => sheet.close();
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
  $('btnPair').onclick = startPair;
  $('btnSend').onclick = sendToPc;
  // Bàn phím số tiếng Việt trên iPhone chỉ có dấu phẩy: tự đổi thành dấu chấm.
  $('pcAddr').addEventListener('input', e => {
    const el = e.target, v = el.value.replace(/,/g, '.').replace(/[^\d.]/g, '');
    if (v !== el.value) { const p = el.selectionStart; el.value = v; el.setSelectionRange(p, p); }
  });
  $('btnCopyData').onclick = () => copyPairData().catch(e => showErr(e.message || String(e)));
  $('btnRepair').onclick = () => { sheet.close(); localStorage.removeItem('pairedAt'); $('pairCard').classList.remove('hidden'); startPair(); };
  $('btnLocalTest').onclick = async () => {
    if (Notification.permission !== 'granted') await Notification.requestPermission();
    reg = reg || await navigator.serviceWorker.ready;
    await reg.showNotification('🔔 Thử thông báo', { body: 'Thông báo trên iPhone đang hoạt động.', icon: 'icon-192.png' });
  };
  $('btnClear').onclick = async () => {
    if (!confirm('Xóa toàn bộ lịch sử thông báo trên máy này?')) return;
    await PcDB.clear(); sheet.close(); render();
  };

  // ---------- khởi động ----------
  async function init() {
    if ('serviceWorker' in navigator) {
      try { reg = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; } catch (e) { console.error(e); }
      navigator.serviceWorker.addEventListener('message', ev => { if (ev.data && ev.data.type === 'event') render().then(() => document.visibilityState === 'visible' && setTimeout(markRead, 4000)); });
    }
    await refreshStatus();
    await render();
    setTimeout(markRead, 2500);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { render(); refreshStatus(); setTimeout(markRead, 2500); }
    });
    setInterval(() => document.visibilityState === 'visible' && render(), 60000);
  }
  init();
})();
