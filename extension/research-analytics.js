// AURÉVA Intelligence — opt-in, bounded domain-usage contribution.
// Temporary samples live only in chrome.storage.session and are cleared after upload/withdrawal.
(() => {
  'use strict';
  const PENDING_KEY = 'aurevaResearchPendingV2';
  const AGE_BANDS = new Set(['18-24', '25-34', '35-44', '45-54', '55+']);
  const PURPOSES = new Set(['education', 'reference', 'work_creation', 'social_community', 'entertainment', 'search', 'news_information', 'shopping', 'general']);
  const SENSITIVE_PARTS = [
    'bank', 'wallet', 'payment', 'pay', 'finance', 'invest', 'broker', 'crypto',
    'health', 'medical', 'clinic', 'hospital', 'doctor', 'therapy', 'mental', 'pharmacy',
    'adult', 'porn', 'sex', 'dating', 'escort', 'casino', 'gambling', 'betting',
    'politic', 'election', 'government', 'mosque', 'church', 'temple', 'synagogue', 'religion',
    'mail', 'inbox', 'webmail', 'messenger', 'whatsapp', 'signal', 'telegram', 'chat',
    'discord', 'slack', 'teams', 'drive', 'dropbox', 'icloud', 'protonmail', 'schoolportal', 'studentportal', 'login', 'signin', 'auth', 'account'
  ];
  const SENSITIVE_HOSTS = new Set([
    'accounts.google.com', 'mail.google.com', 'docs.google.com', 'drive.google.com',
    'outlook.live.com', 'outlook.office.com', 'mail.yahoo.com', 'icloud.com', 'proton.me',
    'web.whatsapp.com', 'telegram.org', 'web.telegram.org', 'signal.org', 'discord.com',
    'slack.com', 'teams.microsoft.com', 'messenger.com'
  ]);
  let enabled = false;
  let lastPreferenceCheck = 0;
  let preferenceInFlight = null;
  let flushInFlight = null;

  function normalizeDomain(raw) {
    const host = String(raw || '').trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    if (!host || host.length > 253 || /[/:@?#]/.test(host) || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return null;
    const labels = host.split('.');
    if (labels.length < 2 || !labels.every(label => label.length > 0 && label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) return null;
    if (!/^[a-z]{2,}$/.test(labels.at(-1)) && !/^xn--[a-z0-9-]+$/.test(labels.at(-1))) return null;
    if (['gov', 'mil', 'bank', 'health'].includes(labels.at(-1)) || SENSITIVE_HOSTS.has(host)) return null;
    if (labels.some(label => SENSITIVE_PARTS.some(part => label.includes(part)))) return null;
    return host;
  }
  function localDay(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  async function readPending() {
    if (!chrome.storage?.session) return [];
    const stored = await chrome.storage.session.get(PENDING_KEY);
    return Array.isArray(stored?.[PENDING_KEY]) ? stored[PENDING_KEY] : [];
  }
  async function writePending(events) {
    if (!chrome.storage?.session) return false;
    await chrome.storage.session.set({ [PENDING_KEY]: events.slice(-500) });
    return true;
  }
  async function clearPending() {
    if (chrome.storage?.session) await chrome.storage.session.remove(PENDING_KEY);
  }
  async function refreshPreference({ force = false } = {}) {
    if (preferenceInFlight) return preferenceInFlight;
    if (!force && Date.now() - lastPreferenceCheck < 5 * 60 * 1000) return enabled;
    preferenceInFlight = (async () => {
      try {
        const session = await globalThis.AurevaAccount?.readSession?.();
        if (!session?.token) {
          enabled = false; lastPreferenceCheck = Date.now(); await clearPending(); return false;
        }
        const result = await globalThis.AurevaAccount.getResearchPreference();
        const preference = result?.preference || {};
        enabled = preference.enabled === true && Number(preference.policyVersion) === 2 && preference.adultAttested === true && AGE_BANDS.has(preference.ageBand);
        lastPreferenceCheck = Date.now();
        if (!enabled) await clearPending();
        return enabled;
      } catch (error) {
        // Fail closed for new capture; retain only the session buffer for a retry after transient network failures.
        enabled = false;
        lastPreferenceCheck = 0;
        return false;
      }
    })();
    try { return await preferenceInFlight; }
    finally { preferenceInFlight = null; }
  }
  async function recordSample(sample) {
    if (!enabled || !sample || !chrome.storage?.session) return false;
    const domain = normalizeDomain(sample.domain);
    const seconds = Math.trunc(Number(sample.seconds));
    const category = ['productive', 'distracting'].includes(sample.category) ? sample.category : 'unclassified';
    const purpose = PURPOSES.has(sample.purpose) ? sample.purpose : 'general';
    if (!domain || !Number.isInteger(seconds) || seconds < 1 || seconds > 70) return false;
    const events = await readPending();
    events.push({ eventId: crypto.randomUUID(), domain, date: localDay(sample.at), category, purpose, seconds });
    await writePending(events);
    return true;
  }
  async function flush() {
    if (flushInFlight) return flushInFlight;
    flushInFlight = (async () => {
      if (!await refreshPreference({ force: true })) return { ok: true, skipped: true, reason: 'Research participation is not enabled.' };
      const events = await readPending();
      if (!events.length) return { ok: true, skipped: true, reason: 'No research samples are waiting.' };
      if (!globalThis.AurevaAccount?.submitResearchUsage || !globalThis.AurevaData?.ensureInstallIdentity) return { ok: false, error: 'Research sync services are unavailable.' };
      const state = await globalThis.AurevaData.readState();
      const identity = await globalThis.AurevaData.ensureInstallIdentity();
      await globalThis.AurevaAccount.linkCurrentDevice(state);
      const batch = events.slice(0, 100);
      const result = await globalThis.AurevaAccount.submitResearchUsage({ installId: identity.installId, events: batch });
      const acceptedIds = new Set(batch.map(item => item.eventId));
      const latest = await readPending();
      await writePending(latest.filter(item => !acceptedIds.has(item.eventId)));
      return { ok: true, uploaded: Number(result?.accepted || 0), excluded: Number(result?.excluded || 0), remaining: Math.max(0, latest.length - acceptedIds.size) };
    })();
    try { return await flushInFlight; }
    finally { flushInFlight = null; }
  }
  async function stop() {
    enabled = false; lastPreferenceCheck = Date.now(); await clearPending();
  }
  globalThis.AurevaResearch = Object.freeze({ POLICY_VERSION: 2, normalizeDomain, refreshPreference, recordSample, flush, stop, readPending });
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.AurevaResearch;
})();
