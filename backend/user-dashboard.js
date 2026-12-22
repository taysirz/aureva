(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let dashboardToken = '';
  let latestPayload = null;
  let latestDataset = null;
  let pendingDashboardCode = '';
  let dashboardSnapshots = [];
  let activityRows = [];
  let activityPage = 0;
  const ACTIVITY_PAGE_SIZE = 50;

  function download(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function safeText(value, fallback = '—') { return value === null || value === undefined || value === '' ? fallback : String(value); }
  function getState(payload) {
    const storage = payload?.latest?.userData?.storage || {};
    return storage.aurevaState && typeof storage.aurevaState === 'object' ? storage.aurevaState : storage;
  }
  function flatten(value, prefix = '', rows = []) {
    if (Array.isArray(value)) {
      if (!value.length) rows.push([prefix, '[]']);
      else value.forEach((item, index) => flatten(item, `${prefix}[${index}]`, rows));
    } else if (value && typeof value === 'object') {
      const entries = Object.entries(value);
      if (!entries.length) rows.push([prefix, '{}']);
      else entries.forEach(([key, item]) => flatten(item, prefix ? `${prefix}.${key}` : key, rows));
    } else rows.push([prefix, value === null ? 'null' : String(value)]);
    return rows;
  }
  function csvEscape(value) { let text=String(value ?? ''); if (/^[\t\r ]*[=+\-@]/.test(text)) text=`'${text}`; return `"${text.replace(/"/g, '""')}"`; }
  function makeLibrary(title, value) {
    const details = document.createElement('details');
    const summary = document.createElement('summary'); summary.textContent = title;
    details.dataset.search = `${String(title || '')} ${JSON.stringify(value)}`.toLowerCase();
    const pre = document.createElement('pre'); pre.textContent = JSON.stringify(value, null, 2);
    details.append(summary, pre); return details;
  }
  function appendSimple(container, title, subtitle) {
    const row = document.createElement('div'); row.className = 'simple-item';
    const b = document.createElement('b'); b.textContent = title;
    const small = document.createElement('small'); small.textContent = subtitle;
    row.append(b, small); container.append(row);
  }
  function render(payload) {
    latestPayload = payload;
    const s = getState(payload);
    latestDataset = payload.latest.userData;
    const plant = s.plant || {};
    const activities = Array.isArray(s.lifeGrowth?.activityLog) ? s.lifeGrowth.activityLog : [];
    activityRows = window.AurevaDashboardAnalytics.getActivityRows(s, 5000);
    activityPage = 0;
    const weekly = window.AurevaDashboardAnalytics.buildWeeklySummary(s.browsing || {}, new Date(), 7);

    $('growthPoints').textContent = Number(plant.growthPoints || 0).toLocaleString();
    $('plantHealth').textContent = Number.isFinite(Number(plant.health)) ? `${Math.round(Number(plant.health))}%` : safeText(plant.health, 'Not recorded');
    $('growthDays').textContent = Number(plant.growthDays || 0).toLocaleString();
    $('activityCount').textContent = activityRows.length.toLocaleString();
    $('productiveWeek').textContent = `${Math.round(weekly.totals.productive).toLocaleString()} min`;
    $('snapshotCount').textContent = Number(payload.snapshotCount || 0).toLocaleString();
    $('recordRange').textContent = `${activityRows.length.toLocaleString()} recent entries available`;
    $('weeklyTotal').textContent = `${Math.round(weekly.totals.total).toLocaleString()} minutes`;
    $('savedAt').textContent = `Latest server save: ${payload.latest.receivedAt ? new Date(payload.latest.receivedAt).toLocaleString() : 'unknown'}`;
    renderWeeklyChart(weekly);
    renderActivityTable();

    const routine = $('routineList'); routine.replaceChildren();
    appendSimple(routine, 'Saved profile notes', 'Your goal notes, routine notes and custom objective labels stay on this device; they are not part of cloud sync.');
    appendSimple(routine, 'Progress data shared', 'Plant totals, completed activity types and durations, Focus-session lengths, and daily browsing-category totals.');

    const browse = $('browsingSummary'); browse.replaceChildren();
    const categories = s.browsing?.dailyMinutesByCategory || {};
    const sum = type => Object.entries(categories).filter(([key]) => key.endsWith(`:${type}`)).reduce((total, [, value]) => total + (Number(value) || 0), 0);
    appendSimple(browse, 'Helpful browsing', `${Math.round(sum('productive')).toLocaleString()} saved minutes`);
    appendSimple(browse, 'Possible distractions', `${Math.round(sum('distracting')).toLocaleString()} saved minutes · estimates, not proof of intent`);
    appendSimple(browse, 'Focus sessions', `${Array.isArray(s.digitalAwareness?.focusSessions) ? s.digitalAwareness.focusSessions.length : Array.isArray(s.digitalAwareness?.focusHistory) ? s.digitalAwareness.focusHistory.length : 0} saved entries`);

    const lifeSummary = $('lifeActivitySummary'); lifeSummary.replaceChildren();
    const categoryTotals = window.AurevaDashboardAnalytics.categoryTotals(activities);
    categoryTotals.slice(0, 6).forEach(item => appendSimple(lifeSummary, item.type, `${item.count.toLocaleString()} record${item.count === 1 ? '' : 's'} · ${Math.round(item.minutes).toLocaleString()} minutes · ${item.points >= 0 ? '+' : ''}${item.points} points`));
    if (!lifeSummary.children.length) appendSimple(lifeSummary, 'No activity history yet', 'Your completed activities will appear here.');

    const aiSummary = $('aiLearningSummary'); aiSummary.replaceChildren();
    appendSimple(aiSummary, 'AI conversations', 'Not included in progress sync. Your chat history and AI memory stay on this device.');
    appendSimple(aiSummary, 'AI requests', 'When you use an AI feature, only the prompt and the small feature-specific context described in Settings are sent.');

    const library = $('dataLibrary'); library.replaceChildren();
    const storage = payload.latest.userData?.storage || {};
    const hasNestedState = storage.aurevaState && typeof storage.aurevaState === 'object' && !Array.isArray(storage.aurevaState);
    const source = hasNestedState ? storage.aurevaState : storage;
    const preferred = ['plant','lifeGrowth','digitalAwareness','browsing'];
    const keys = [...preferred.filter(key => Object.prototype.hasOwnProperty.call(source, key)), ...Object.keys(source).filter(key => !preferred.includes(key))];
    if (hasNestedState) {
      keys.forEach(key => library.append(makeLibrary(key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()), source[key])));
      const extraKeys = Object.keys(storage).filter(key => key !== 'aurevaState');
      extraKeys.forEach(key => library.append(makeLibrary(`Other storage · ${key}`, storage[key])));
      library.append(makeLibrary('Synced progress summary', storage));
    } else {
      keys.forEach(key => library.append(makeLibrary(key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()), source[key])));
    }
    if (!library.children.length) library.append(makeLibrary('Stored data', storage));

    $('connectPanel').classList.add('hidden'); $('dashboard').classList.remove('hidden');
    $('syncState').textContent = payload.installation?.consentActive ? 'Sharing enabled' : 'Sharing paused · existing data available';
  }

  function renderActivityTable() {
    const query = $('activitySearch')?.value || '';
    const kind = $('activityKind')?.value || 'all';
    const matching = window.AurevaDashboardAnalytics.filterActivityRows(activityRows, query, kind);
    const pageCount = Math.max(1, Math.ceil(matching.length / ACTIVITY_PAGE_SIZE));
    activityPage = Math.max(0, Math.min(activityPage, pageCount - 1));
    const filtered = matching.slice(activityPage * ACTIVITY_PAGE_SIZE, (activityPage + 1) * ACTIVITY_PAGE_SIZE);
    const tbody = $('activityRows'); tbody.replaceChildren();
    for (const item of filtered) {
      const tr = document.createElement('tr');
      const title = safeText(item.label || item.title || item.action || item.activityType || item.category, 'AURÉVA record').slice(0, 120);
      const type = safeText(item.type || item.activityType || item.category || item.source || item._kind).slice(0, 50);
      const date = item.createdAt || item.endedAt || item.completedAt || item.at || item.startedAt || item.date || item.timestamp;
      const points = Number(item.points);
      const explicitMinutes = Number(item.durationMinutes ?? item.minutes ?? item.actualMinutes);
      const startMs = Date.parse(item.startedAt || item.startTime || '');
      const endMs = Date.parse(item.endedAt || item.completedAt || item.endTime || '');
      const minutes = Number.isFinite(explicitMinutes) && explicitMinutes > 0 ? explicitMinutes : Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs ? (endMs - startMs) / 60000 : NaN;
      for (const val of [title, type, date && Number.isFinite(Date.parse(date)) ? new Date(date).toLocaleString() : '—', Number.isFinite(minutes) && minutes > 0 ? `${Math.round(minutes)} min` : '—', Number.isFinite(points) ? `${points > 0 ? '+' : ''}${points}` : '—']) {
        const td = document.createElement('td'); td.textContent = val; tr.append(td);
      }
      tbody.append(tr);
    }
    $('activityEmpty').classList.toggle('hidden', matching.length > 0);
    $('recordRange').textContent = `${matching.length.toLocaleString()} matching · ${activityRows.length.toLocaleString()} available`;
    $('activityPageInfo').textContent = matching.length ? `Page ${activityPage + 1} of ${pageCount}` : 'No records';
    $('activityPrev').disabled = activityPage <= 0;
    $('activityNext').disabled = activityPage >= pageCount - 1;
  }

  function renderWeeklyChart(weekly) {
    const chart = $('weeklyChart'); chart.replaceChildren();
    const max = Math.max(1, ...weekly.days.map(day => day.total));
    for (const day of weekly.days) {
      const column = document.createElement('div'); column.className = 'day-column';
      const total = document.createElement('span'); total.className = 'day-total'; total.textContent = `${Math.round(day.total)}m`;
      const stack = document.createElement('div'); stack.className = 'day-stack';
      stack.setAttribute('aria-label', `${day.dateLabel}: ${Math.round(day.productive)} helpful, ${Math.round(day.distracting)} possible distraction, ${Math.round(day.neutral)} neutral minutes`);
      for (const [name, value] of [['productive', day.productive], ['neutral', day.neutral], ['distracting', day.distracting]]) {
        if (!value) continue;
        const segment = document.createElement('span'); segment.className = `day-segment ${name}`;
        const heightBand = Math.max(10, Math.min(100, Math.ceil(value / max * 10) * 10));
        segment.classList.add(`height-${heightBand}`);
        segment.title = `${name}: ${Math.round(value)} minutes`;
        stack.append(segment);
      }
      if (!stack.children.length) stack.classList.add('day-stack-empty');
      const label = document.createElement('span'); label.className = 'day-label'; label.textContent = day.label;
      column.append(total, stack, label); chart.append(column);
    }
    $('weeklyAccessibleSummary').textContent = weekly.days.map(day => `${day.dateLabel}: ${Math.round(day.productive)} helpful, ${Math.round(day.distracting)} possible distraction, ${Math.round(day.neutral)} neutral minutes`).join('; ');
  }

  function filterDataLibrary() {
    const query = String($('librarySearch')?.value || '').trim().toLowerCase();
    for (const item of $('dataLibrary').querySelectorAll('details')) {
      item.classList.toggle('hidden', Boolean(query) && !String(item.dataset.search || '').includes(query));
    }
  }

  async function dashboardJson(url) {
    const response = await fetch(url, {
      headers: { Authorization:`Bearer ${dashboardToken}`, Accept:'application/json' },
      cache:'no-store', credentials:'same-origin', signal:AbortSignal.timeout(15000)
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) {
      dashboardToken = '';
      throw new Error(body.error || 'Your private dashboard session expired. Reopen the dashboard from AURÉVA.');
    }
    if (!response.ok || !body.ok) throw new Error(body.error || `Dashboard request failed (HTTP ${response.status}).`);
    return body;
  }

  async function loadSnapshots() {
    const body = await dashboardJson('/v1/dashboard/snapshots');
    dashboardSnapshots = Array.isArray(body.snapshots) ? body.snapshots : [];
    $('historyCount').textContent = `${dashboardSnapshots.length} saved restore point${dashboardSnapshots.length === 1 ? '' : 's'}`;
    const list = $('snapshotList'); list.replaceChildren();
    if (!dashboardSnapshots.length) {
      const empty = document.createElement('p'); empty.className = 'empty';
      empty.textContent = 'Your first progress-summary recovery point is created after the initial sync. New restore points are saved weekly when your summary changes.';
      list.append(empty); return;
    }
    for (const item of dashboardSnapshots) {
      const row = document.createElement('div'); row.className = 'snapshot-row';
      const info = document.createElement('div');
      const title = document.createElement('b'); title.textContent = new Date(item.receivedAt).toLocaleString();
      const detail = document.createElement('small'); detail.textContent = 'Saved progress summary · JSON backup';
      info.append(title, detail);
      const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Download restore point';
      button.addEventListener('click', () => downloadSnapshot(item).catch(showError));
      row.append(info, button); list.append(row);
    }
  }

  async function downloadSnapshot(item) {
    const body = await dashboardJson(`/v1/dashboard/snapshots/${encodeURIComponent(item.id)}`);
    if (!body.snapshot) throw new Error('Could not download this recovery point.');
    download(`aureva-progress-restore-${new Date(item.receivedAt).toISOString().slice(0,10)}.json`, JSON.stringify({ format:'aureva-progress-recovery-snapshot-v1', exportedAt:new Date().toISOString(), snapshot:body.snapshot }, null, 2), 'application/json');
  }

  async function exchangeAndLoad() {
    const connectMessage = $('connectMessage');
    $('retryConnect').classList.add('hidden');
    const params = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (!pendingDashboardCode) pendingDashboardCode = params.get('code') || '';
    if (!dashboardToken) {
      if (!pendingDashboardCode) throw new Error('The short-lived dashboard link is missing. Open your dashboard again from AURÉVA.');
      const response = await fetch('/v1/dashboard/exchange', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ code:pendingDashboardCode }), cache:'no-store', credentials:'same-origin' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok || !body.sessionToken) throw new Error(body.error || `Dashboard connection failed (HTTP ${response.status}).`);
      dashboardToken = body.sessionToken;
      pendingDashboardCode = '';
      history.replaceState(null, '', location.pathname + location.search);
    }
    connectMessage.textContent = 'Loading your private records…';
    const body = await dashboardJson('/v1/dashboard/data');
    render(body);
    await loadSnapshots();
  }

  $('activitySearch').addEventListener('input', () => { activityPage = 0; renderActivityTable(); });
  $('activityKind').addEventListener('change', () => { activityPage = 0; renderActivityTable(); });
  $('activityPrev').addEventListener('click', () => { activityPage = Math.max(0, activityPage - 1); renderActivityTable(); });
  $('activityNext').addEventListener('click', () => { activityPage += 1; renderActivityTable(); });
  $('librarySearch').addEventListener('input', filterDataLibrary);
  $('refreshData').addEventListener('click', () => exchangeAndLoad().catch(showError));
  $('retryConnect').addEventListener('click', () => exchangeAndLoad().catch(showError));
  $('downloadJson').addEventListener('click', () => {
    if (!latestPayload) return;
    download(`aureva-progress-backup-${new Date().toISOString().slice(0,10)}.json`, JSON.stringify({ format:'aureva-progress-server-backup-v1', exportedAt:new Date().toISOString(), ...latestPayload }, null, 2), 'application/json');
  });
  $('downloadCsv').addEventListener('click', () => {
    if (!latestDataset) return;
    const rows = [['field','value'], ...flatten(latestDataset.storage || {})];
    download(`aureva-data-${new Date().toISOString().slice(0,10)}.csv`, rows.map(row => row.map(csvEscape).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
  });
  $('downloadHtml').addEventListener('click', () => {
    if (!latestPayload) return;
    const content = `<!doctype html><html lang="en"><meta charset="utf-8"><title>AURÉVA data report</title><style>body{font:14px system-ui;max-width:900px;margin:40px auto;padding:0 20px;color:#203d2d}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f2f6f2;padding:18px;border-radius:12px;font-size:11px}h1{font-size:28px}</style><h1>AURÉVA · Data report</h1><p>Exported ${new Date().toLocaleString()} · Last server save ${new Date(latestPayload.latest.receivedAt).toLocaleString()}</p><pre>${escapeHtml(JSON.stringify(latestPayload, null, 2))}</pre></html>`;
    download(`aureva-report-${new Date().toISOString().slice(0,10)}.html`, content, 'text/html;charset=utf-8');
  });
  $('printPdf').addEventListener('click', () => {
    const details = [...document.querySelectorAll('#dataLibrary details')];
    const original = details.map(item => item.open);
    details.forEach(item => { item.open = true; });
    window.addEventListener('afterprint', () => details.forEach((item, index) => { item.open = original[index]; }), { once:true });
    window.print();
  });

  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])); }
  function showError(error) {
    const message = String(error?.message || 'Could not securely open your dashboard.');
    const needsFreshLink = /session expired|link expired|fresh link|open your dashboard again/i.test(message);
    $('connectPanel').classList.remove('hidden'); $('dashboard').classList.add('hidden');
    $('connectMessage').textContent = needsFreshLink ? `${message} Return to the extension → Data & privacy → Open my data dashboard.` : message;
    $('retryConnect').classList.toggle('hidden', needsFreshLink || !pendingDashboardCode && !dashboardToken);
    $('syncState').textContent = 'Connection needs attention';
  }
  exchangeAndLoad().catch(showError);
})();
