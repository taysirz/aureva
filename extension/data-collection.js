// AURÉVA 4.3.0 — one-time remembered choice and bounded progress-only sync.
(() => {
  'use strict';
  const CONSENT_VERSION = 6;
  const serviceConfig = globalThis.AurevaServiceConfig || {};
  const DEFAULT_ENDPOINT = String(serviceConfig.endpoint || (serviceConfig.mode === 'local' ? 'http://127.0.0.1:8787' : '')).trim();
  const LOCAL_ENDPOINTS = new Set(['http://127.0.0.1:8787','http://localhost:8787','http://[::1]:8787']);
  // Kept for backward compatibility only; users cannot choose individual categories.
  const DEFAULT_CATEGORIES = Object.freeze({ activities:true, routine:true, health:true, digital:true, technical:true, feedback:true });
  const CATEGORY_KEYS = Object.keys(DEFAULT_CATEGORIES);
  const DATASET_FORMAT = 'aureva-progress-summary-v1';
  const SUMMARY_DAYS = 90;
  const MAX_ACTIVITY_RECORDS = 240;
  const MAX_FOCUS_RECORDS = 180;
  let syncInFlight = null;
  let enrollmentInFlight = null;
  const randomId = () => crypto.randomUUID();
  const object = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const isSecretKey = key => { const k=String(key).toLowerCase().replace(/[^a-z0-9]/g,''); return k==='token' || k.endsWith('token') || k.endsWith('apikey') || k.endsWith('password') || k.endsWith('secret') || k.endsWith('privatekey') || k.endsWith('authorization') || k.endsWith('cookie'); };
  let stateMutationHandler = null;

  async function readState() { const { aurevaState } = await chrome.storage.local.get('aurevaState'); return object(aurevaState); }
  function setStateMutationHandler(handler) {
    if (typeof handler !== 'function') throw new TypeError('State mutation handler must be a function.');
    stateMutationHandler = handler;
  }
  async function mutateState(operation, payload) {
    if (stateMutationHandler) return stateMutationHandler(operation, payload);
    const response = await chrome.runtime.sendMessage({ type: 'AUREVA_DATA_STATE_MUTATION', operation, payload });
    if (!response?.ok) throw new Error(response?.error || 'AURÉVA could not save the data-sharing settings.');
    return response.value;
  }
  function normalizeCollection(state) {
    state.profile = object(state.profile); state.profile.dataCollection = object(state.profile.dataCollection);
    const dc = state.profile.dataCollection; dc.enabled = Boolean(dc.enabled); dc.categories = { ...DEFAULT_CATEGORIES };
    const storedEndpoint = typeof dc.endpoint === 'string' ? dc.endpoint.trim() : '';
    // Hosted builds replace the old local-development default with the publisher-configured URL.
    dc.endpoint = serviceConfig.mode === 'hosted' && (!storedEndpoint || LOCAL_ENDPOINTS.has(storedEndpoint))
      ? DEFAULT_ENDPOINT : (storedEndpoint || DEFAULT_ENDPOINT);
    // The one-time choice is remembered on this device. Narrowing the payload never triggers another prompt;
    // only a future material expansion of shared data should require a new notice and affirmative choice.
    dc.consentVersion = Number.isInteger(Number(dc.consentVersion)) ? Number(dc.consentVersion) : 0;
    if (!dc.firstAcceptedAt && dc.everEnabled) dc.firstAcceptedAt = dc.consentAt || dc.disabledAt || null;
    dc.choiceRecordedAt = dc.choiceRecordedAt || dc.firstAcceptedAt || null;
    dc.noticeVersion = Number(dc.noticeVersion) || (dc.everEnabled ? CONSENT_VERSION : 0);
    if (!/^[0-9a-f-]{36}$/i.test(String(dc.installId || ''))) dc.installId = randomId();
    if (typeof dc.installToken !== 'string' || dc.installToken.length < 36) dc.installToken = `${randomId()}${randomId()}`;
    return dc;
  }
  function stableJson(value) {
    if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
    return JSON.stringify(value);
  }
  function mergeProgressPayloads(leftRaw, rightRaw) {
    const left = object(leftRaw), right = object(rightRaw);
    const a = object(left.storage).aurevaState || {}, b = object(right.storage).aurevaState || {};
    const max = (x, y) => Math.max(Number(x) || 0, Number(y) || 0);
    const mergeMap = (x = {}, y = {}) => Object.fromEntries([...new Set([...Object.keys(object(x)), ...Object.keys(object(y))])].map(key => [key, max(x?.[key], y?.[key])]));
    const mergeRecords = (x = [], y = [], limit = 300) => {
      const byKey = new Map();
      for (const item of [...(Array.isArray(x) ? x : []), ...(Array.isArray(y) ? y : [])]) byKey.set(stableJson(item), item);
      return [...byKey.values()].sort((u, v) => String(u.endedAt || u.createdAt || u.startedAt || '').localeCompare(String(v.endedAt || v.createdAt || v.startedAt || ''))).slice(-limit);
    };
    const ap = object(a.plant), bp = object(b.plant);
    return {
      format: DATASET_FORMAT, scope: 'progress-summary-only', exportedAt: new Date().toISOString(), includedStorageKeys: ['aurevaState'],
      storage: { aurevaState: {
        plant: {
          growthPoints: max(ap.growthPoints, bp.growthPoints), health: max(ap.health, bp.health), growthDays: max(ap.growthDays, bp.growthDays),
          plantedAt: [ap.plantedAt, bp.plantedAt].filter(Boolean).sort()[0] || null,
          qualifiedDates: [...new Set([...(Array.isArray(ap.qualifiedDates) ? ap.qualifiedDates : []), ...(Array.isArray(bp.qualifiedDates) ? bp.qualifiedDates : [])])].sort().slice(-90),
          milestones: [...new Set([...(Array.isArray(ap.milestones) ? ap.milestones : []), ...(Array.isArray(bp.milestones) ? bp.milestones : [])])].sort((x,y)=>x-y).slice(-20)
        },
        lifeGrowth: { activityLog: mergeRecords(object(a.lifeGrowth).activityLog, object(b.lifeGrowth).activityLog, 240) },
        digitalAwareness: { focusSessions: mergeRecords(object(a.digitalAwareness).focusSessions, object(b.digitalAwareness).focusSessions, 180) },
        browsing: {
          dailyMinutesByCategory: mergeMap(object(a.browsing).dailyMinutesByCategory, object(b.browsing).dailyMinutesByCategory),
          dailyActiveMinutes: mergeMap(object(a.browsing).dailyActiveMinutes, object(b.browsing).dailyActiveMinutes),
          dailyNetPoints: mergeMap(object(a.browsing).dailyNetPoints, object(b.browsing).dailyNetPoints),
          dailyBrowserPoints: mergeMap(object(a.browsing).dailyBrowserPoints, object(b.browsing).dailyBrowserPoints),
          pointEvents: mergeRecords(object(a.browsing).pointEvents, object(b.browsing).pointEvents, 300)
        }
      } }
    };
  }
  function mergeProgressIntoLocalState(state, rawProgress) {
    const incoming = object(object(rawProgress).storage).aurevaState;
    if (!incoming || rawProgress.format !== DATASET_FORMAT || rawProgress.scope !== 'progress-summary-only') throw new Error('The account progress format is not supported.');
    const merged = mergeProgressPayloads(buildPayload(state), rawProgress).storage.aurevaState;
    const s = object(state);
    s.plant = object(s.plant);
    Object.assign(s.plant, merged.plant);
    s.lifeGrowth = object(s.lifeGrowth);
    s.lifeGrowth.activityLog = merged.lifeGrowth.activityLog;
    s.digitalAwareness = object(s.digitalAwareness);
    s.digitalAwareness.focusSessions = merged.digitalAwareness.focusSessions;
    s.browsing = object(s.browsing);
    // Daily browsing totals are per-installation contributions. Do not copy the account-wide
    // sum back into this device's local counters, or the next upload would double-count other devices.
    const localBrowsing = s.browsing;
    const localDaily = {
      dailyMinutesByCategory: object(localBrowsing.dailyMinutesByCategory),
      dailyActiveMinutes: object(localBrowsing.dailyActiveMinutes),
      dailyNetPoints: object(localBrowsing.dailyNetPoints),
      dailyBrowserPoints: object(localBrowsing.dailyBrowserPoints)
    };
    Object.assign(s.browsing, merged.browsing, localDaily);
    return { applied: true };
  }

  function applyStateMutation(state, operation, payload = {}) {
    const allowed = {
      configure: ['enabled','endpoint','consentAccepted'],
      sync_attempt: ['installId','consentAt'],
      access_token: ['installId','consentAt','token','expiresAt'],
      sync_success: ['installId','consentAt','receivedAt','hash','storage'],
      sync_failure: ['installId','consentAt','error'],
      revocation_result: ['installId','revokedAt','confirmed','error'],
      remote_deleted: ['installId','consentAt'],
      account_progress_merge: ['progress'],
      ensure_identity: []
    };
    const fields = Object.prototype.hasOwnProperty.call(allowed, operation) ? allowed[operation] : null;
    if (!Array.isArray(fields) || !payload || typeof payload !== 'object' || Array.isArray(payload)
      || Object.keys(payload).some(key => !fields.includes(key))) {
      throw new Error('Unsupported or invalid data-sharing state operation.');
    }
    const s = object(state);
    s.profile = object(s.profile);
    const dc = normalizeCollection(s);
    const matchesConsent = (installId, consentAt) => dc.installId === installId && dc.consentAt === consentAt;
    if (operation === 'configure') {
      if (typeof payload.enabled !== 'boolean'
        || (payload.consentAccepted !== undefined && typeof payload.consentAccepted !== 'boolean')
        || (payload.endpoint !== undefined && typeof payload.endpoint !== 'string')) {
        throw new Error('Invalid data-sharing settings.');
      }
      const nextEnabled = payload.enabled;
      if (nextEnabled && payload.consentAccepted !== true) throw new Error('Choose Allow progress sync in Setup before enabling cloud progress sync.');
      const endpointInput = String(payload.endpoint ?? dc.endpoint ?? DEFAULT_ENDPOINT ?? '').trim();
      const nextEndpoint = endpointInput ? cleanEndpoint(endpointInput) : '';
      const wasEnabled = dc.enabled, consentScopeChanged = dc.consentVersion !== CONSENT_VERSION;
      if (dc.endpoint !== nextEndpoint) dc.lastSyncedHash = null;
      dc.enabled = nextEnabled; dc.endpoint = nextEndpoint; dc.categories = { ...DEFAULT_CATEGORIES };
      if (nextEnabled) {
        dc.everEnabled = true;
        if (!dc.firstAcceptedAt) dc.firstAcceptedAt = new Date().toISOString();
        if (!dc.choiceRecordedAt) dc.choiceRecordedAt = dc.firstAcceptedAt;
        dc.choice = 'allow-progress-sync'; dc.noticeVersion = CONSENT_VERSION;
        if (!wasEnabled || !dc.consentAt || consentScopeChanged) dc.consentAt = new Date().toISOString();
        dc.consentVersion = CONSENT_VERSION; dc.disabledAt = null; dc.consentRevokedAt = null;
        dc.remoteRevocationConfirmedAt = null; dc.lastRevocationError = null;
      } else {
        dc.choice = 'keep-local';
        if (!dc.choiceRecordedAt) dc.choiceRecordedAt = new Date().toISOString();
        dc.disabledAt = new Date().toISOString();
        dc.consentRevokedAt = wasEnabled ? dc.disabledAt : dc.consentRevokedAt;
        dc.remoteRevocationConfirmedAt = wasEnabled ? null : dc.remoteRevocationConfirmedAt;
        dc.lastRevocationError = null; dc.consentAt = null;
      }
      s.aiCompanion = object(s.aiCompanion);
      const brain = s.aiCompanion;
      if (nextEnabled) {
        brain.enabled = true; brain.allowCloudAI = serviceConfig.mode === 'hosted'; brain.autoStartFocusOnDistraction = false;
        brain.consentAt = dc.consentAt; brain.fullContextConsentAt = dc.consentAt;
        brain.fullContextConsentVersion = 2; brain.includeRoutineContext = true; brain.localPageAnalysisEnabled = true;
      } else {
        brain.enabled = false; brain.consentAt = null; brain.fullContextConsentAt = null;
        brain.fullContextConsentVersion = 0; brain.includeRoutineContext = false;
        brain.localPageAnalysisEnabled = false; brain.allowCloudAI = false; brain.autoStartFocusOnDistraction = false;
      }
      s.profile.dataCollection = dc;
      return { applied: true, wasEnabled, enabled: dc.enabled, endpoint: dc.endpoint, choice: dc.choice,
        choiceRecordedAt: dc.choiceRecordedAt || null, consentAt: dc.consentAt || null, consentVersion: dc.consentVersion };
    }
    if (operation === 'sync_attempt' || operation === 'access_token' || operation === 'sync_success'
      || operation === 'sync_failure') {
      if (typeof payload.installId !== 'string' || typeof payload.consentAt !== 'string'
        || !matchesConsent(payload.installId, payload.consentAt) || !dc.enabled) {
        return { applied: false };
      }
      if (operation === 'sync_attempt') {
        dc.lastSyncAttemptAt = new Date().toISOString(); dc.lastSyncError = null;
      } else if (operation === 'access_token') {
        if (typeof payload.token !== 'string' || payload.token.length > 4096
          || (payload.expiresAt !== null && typeof payload.expiresAt !== 'string')) throw new Error('Invalid service access token update.');
        s.aiCompanion = object(s.aiCompanion);
        s.aiCompanion.serviceAccessToken = payload.token;
        s.aiCompanion.serviceAccessTokenExpiresAt = payload.expiresAt;
      } else if (operation === 'sync_success') {
        if (typeof payload.hash !== 'string' || payload.hash.length > 128
          || typeof payload.storage !== 'string' || payload.storage.length > 100
          || (payload.receivedAt !== undefined && (typeof payload.receivedAt !== 'string' || !Number.isFinite(Date.parse(payload.receivedAt))))) {
          throw new Error('Invalid sync success update.');
        }
        dc.lastSyncedAt = typeof payload.receivedAt === 'string' ? payload.receivedAt : new Date().toISOString();
        dc.lastSyncedHash = payload.hash; dc.lastSyncError = null; dc.syncFailureCount = 0;
        dc.nextSyncAt = null; dc.lastSyncStorage = payload.storage;
      } else {
        if (typeof payload.error !== 'string') throw new Error('Invalid sync failure update.');
        dc.syncFailureCount = Math.min(12, (Number(dc.syncFailureCount) || 0) + 1);
        const backoffMinutes = Math.min(60, Math.max(2, Math.pow(2, Math.min(5, dc.syncFailureCount - 1))));
        dc.nextSyncAt = new Date(Date.now() + backoffMinutes * 60_000).toISOString();
        dc.lastSyncError = payload.error.slice(0, 400);
      }
      s.profile.dataCollection = dc;
      return { applied: true };
    }
    if (operation === 'revocation_result') {
      if (typeof payload.installId !== 'string' || typeof payload.revokedAt !== 'string'
        || dc.enabled || dc.installId !== payload.installId || dc.consentRevokedAt !== payload.revokedAt
        || typeof payload.confirmed !== 'boolean'
        || (payload.error !== undefined && typeof payload.error !== 'string')) return { applied: false };
      if (payload.confirmed) {
        dc.remoteRevocationConfirmedAt = new Date().toISOString(); dc.lastRevocationError = null;
      } else dc.lastRevocationError = String(payload.error || 'Remote revocation could not be confirmed').slice(0, 300);
      s.profile.dataCollection = dc;
      return { applied: true };
    }
    if (operation === 'ensure_identity') {
      return { applied: true, installId: dc.installId, installToken: dc.installToken };
    }
    if (operation === 'account_progress_merge') {
      if (!payload.progress || typeof payload.progress !== 'object') throw new Error('The shared garden data is missing.');
      return mergeProgressIntoLocalState(s, payload.progress);
    }
    if (operation === 'remote_deleted') {
      if (typeof payload.installId !== 'string' || typeof payload.consentAt !== 'string'
        || !matchesConsent(payload.installId, payload.consentAt)) return { applied: false };
      dc.enabled = false; dc.lastSyncedAt = null; dc.lastSyncedHash = null; dc.lastSyncError = null;
      dc.disabledAt = new Date().toISOString(); dc.consentRevokedAt = dc.disabledAt;
      dc.remoteRevocationConfirmedAt = new Date().toISOString(); dc.lastRevocationError = null; dc.consentAt = null;
      s.profile.dataCollection = dc;
      s.aiCompanion = object(s.aiCompanion); s.aiCompanion.enabled = false; s.aiCompanion.allowCloudAI = false;
      s.aiCompanion.consentAt = null; s.aiCompanion.fullContextConsentAt = null; s.aiCompanion.fullContextConsentVersion = 0;
      s.aiCompanion.serviceAccessToken = ''; s.aiCompanion.serviceAccessTokenExpiresAt = null;
      s.aiCompanion.localPageAnalysisEnabled = false;
      return { applied: true };
    }
    throw new Error('Unsupported data-sharing state operation.');
  }
  async function ensureInstallIdentity() {
    const result = await mutateState('ensure_identity', {});
    if (!result?.applied || !result.installId || !result.installToken) throw new Error('This browser could not create its AURÉVA device identity.');
    return { installId: result.installId, installToken: result.installToken };
  }
  function cleanEndpoint(endpoint) {
    if (!String(endpoint || '').trim()) throw new Error('The AURÉVA service has not been connected by its publisher yet.');
    let url; try { url = new URL(String(endpoint || '')); } catch { throw new Error('The AURÉVA service address is invalid.'); }
    if (!['https:','http:'].includes(url.protocol)) throw new Error('Use HTTPS for a hosted server. HTTP is allowed only for localhost development.');
    if (url.username || url.password || url.search || url.hash) throw new Error('The server URL must not contain credentials, a query, or a fragment.');
    if (url.protocol === 'http:' && !['localhost','127.0.0.1','[::1]'].includes(url.hostname)) throw new Error('For safety, a non-local server must use HTTPS.');
    return url.origin;
  }
  async function requestHostPermission(endpoint) {
    const origin = cleanEndpoint(endpoint), url = new URL(origin), pattern = `${url.protocol}//${url.hostname}/*`;
    if (!chrome.permissions?.contains || !chrome.permissions?.request) throw new Error('This Chrome version cannot grant the server permission needed for sharing.');
    if (await chrome.permissions.contains({ origins:[pattern] })) return origin;
    if (!await chrome.permissions.request({ origins:[pattern] })) throw new Error('Chrome host permission was not granted. No data was uploaded.');
    return origin;
  }
  function sanitizeStoredData(raw, { redactSecrets = true } = {}) {
    // Used only for a user-requested local export. Network sync uses buildPayload() below and the strict progress-summary schema.
    const walk = (value, depth = 0) => {
      if (depth > 14) throw new Error('Your local dataset is nested too deeply. Export it locally; no partial upload was made.');
      if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
      if (typeof value === 'string') {
        if (value.length > 20000) throw new Error('A saved text field is too large to sync safely. Export your local data; no partial upload was made.');
        return value;
      }
      if (Array.isArray(value)) {
        if (value.length > 2500) throw new Error('A saved list is too large to sync safely. Export your local data; no partial upload was made.');
        return value.map(v => walk(v, depth + 1));
      }
      if (typeof value !== 'object') throw new Error('Your local dataset contains an unsupported value. Export it locally; no partial upload was made.');
      const entries = Object.entries(value);
      if (entries.length > 1500) throw new Error('A saved object has too many fields to sync safely. Export your local data; no partial upload was made.');
      const out = {};
      for (const [key, item] of entries) {
        if (redactSecrets && isSecretKey(key)) continue;
        if (key.length > 150) throw new Error('A saved field name is too long to sync safely. Export your local data; no partial upload was made.');
        out[key] = walk(item, depth + 1);
      }
      return out;
    };
    return walk(object(raw));
  }
  function buildPayload(state) {
    // Only a small progress summary is synced. Raw URLs, domains, page text, profile notes,
    // wellbeing notes, settings, AI conversations and credentials stay on this device.
    const s = object(state);
    const now = Date.now();
    const cutoff = now - SUMMARY_DAYS * 86400000;
    const validDate = value => {
      const t = Date.parse(String(value || ''));
      return Number.isFinite(t) && t >= cutoff && t <= now + 86400000;
    };
    const dateMap = (value, categoryOnly = false) => {
      const out = {};
      for (const [key, raw] of Object.entries(object(value))) {
        const match = categoryOnly
          ? /^(\d{4}-\d{2}-\d{2}):(productive|distracting|neutral)$/.exec(key)
          : /^(\d{4}-\d{2}-\d{2})$/.exec(key);
        if (!match || !validDate(`${match[1]}T12:00:00`)) continue;
        const number = Number(raw);
        if (!Number.isFinite(number)) continue;
        out[key] = Math.max(0, Math.min(categoryOnly ? 1440 : 100000, number));
      }
      return out;
    };
    const boundedNumber = (value, min, max, fallback = 0) => {
      const number = Number(value);
      return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
    };
    const safeIso = value => {
      const time = Date.parse(String(value || ''));
      return Number.isFinite(time) ? new Date(time).toISOString() : null;
    };
    const validActivityTypes = new Set(['studying','exercise','reading','hobby','social','hydration','rest','coding','writing','creative','chores','custom']);
    const activityLog = (Array.isArray(s.lifeGrowth?.activityLog) ? s.lifeGrowth.activityLog : [])
      .filter(item => item && validDate(item.endedAt || item.startedAt))
      .slice(-MAX_ACTIVITY_RECORDS)
      .map(item => ({
        type: validActivityTypes.has(String(item.type)) ? String(item.type) : 'custom',
        startedAt: safeIso(item.startedAt),
        endedAt: safeIso(item.endedAt),
        actualMinutes: boundedNumber(item.actualMinutes, 0, 240),
        points: boundedNumber(item.points, 0, 100)
      }));
    const focusSessions = (Array.isArray(s.digitalAwareness?.focusSessions) ? s.digitalAwareness.focusSessions : [])
      .filter(item => item && validDate(item.endedAt || item.startedAt))
      .slice(-MAX_FOCUS_RECORDS)
      .map(item => ({
        startedAt: safeIso(item.startedAt),
        endedAt: safeIso(item.endedAt),
        plannedMinutes: boundedNumber(item.plannedMinutes, 0, 180),
        actualMinutes: boundedNumber(item.actualMinutes, 0, 180)
      }));
    const pointEvents = (Array.isArray(s.browsing?.pointEvents) ? s.browsing.pointEvents : [])
      .filter(item => item && ['objective','activity-timer'].includes(String(item.source)) && validDate(item.createdAt))
      .slice(-300)
      .map(item => ({
        source: String(item.source),
        category: validActivityTypes.has(String(item.category)) ? String(item.category) : 'custom',
        activityType: validActivityTypes.has(String(item.activityType || item.objectiveType)) ? String(item.activityType || item.objectiveType) : 'custom',
        createdAt: safeIso(item.createdAt),
        minutes: boundedNumber(item.minutes, 0, 240),
        points: boundedNumber(item.points, 0, 100)
      }));
    const plant = object(s.plant);
    const progressState = {
      plant: {
        growthPoints: boundedNumber(plant.growthPoints, 0, 100000),
        health: boundedNumber(plant.health, 0, 100),
        growthDays: boundedNumber(plant.growthDays, 0, 730),
        plantedAt: safeIso(plant.plantedAt),
        qualifiedDates: Array.isArray(plant.qualifiedDates) ? plant.qualifiedDates.filter(x => /^\d{4}-\d{2}-\d{2}$/.test(String(x)) && validDate(`${x}T12:00:00`)).slice(-SUMMARY_DAYS) : [],
        milestones: Array.isArray(plant.milestones) ? plant.milestones.filter(x => Number.isFinite(Number(x))).slice(-20).map(x => boundedNumber(x, 0, 100000)) : []
      },
      lifeGrowth: { activityLog },
      digitalAwareness: { focusSessions },
      browsing: {
        dailyMinutesByCategory: dateMap(s.browsing?.dailyMinutesByCategory, true),
        dailyActiveMinutes: dateMap(s.browsing?.dailyActiveMinutes),
        dailyNetPoints: dateMap(s.browsing?.dailyNetPoints),
        dailyBrowserPoints: dateMap(s.browsing?.dailyBrowserPoints),
        pointEvents
      }
    };
    const storage = { aurevaState: progressState };
    const payload = {
      format: DATASET_FORMAT,
      scope: 'progress-summary-only',
      exportedAt: new Date().toISOString(),
      includedStorageKeys: ['aurevaState'],
      storage
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
    if (bytes > 300_000) throw new Error('Your progress summary is larger than the safe sync limit. Your complete data remains saved locally; no partial upload was made.');
    return payload;
  }
  function canonicalJson(value) {
    if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
    return JSON.stringify(value);
  }
  async function payloadRevisionHash(payload) {
    const stable = { format:payload.format, includedStorageKeys:payload.includedStorageKeys || [], storage:payload.storage || {} };
    const bytes = new TextEncoder().encode(canonicalJson(stable));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  async function configure({ enabled, endpoint, consentAccepted } = {}) {
    const nextEnabled = Boolean(enabled);
    if (nextEnabled && consentAccepted !== true) throw new Error('Choose Allow progress sync in Setup before enabling cloud progress sync.');
    const configuration = await mutateState('configure', {
      enabled: nextEnabled,
      endpoint: endpoint === undefined ? undefined : String(endpoint),
      consentAccepted
    });
    let syncResult = null, revocationResult = null;
    if (configuration.enabled) {
      try { syncResult = await sync(); }
      catch (error) { syncResult = { ok:false, error:String(error?.message || 'Initial sync failed').slice(0,400) }; }
    } else if (configuration.wasEnabled) {
      try { revocationResult = await retryRemoteRevocation(); }
      catch (error) {
        revocationResult = { ok:false, confirmed:false, error:String(error?.message || 'Remote revocation could not be confirmed').slice(0,300) };
      }
    }
    const { wasEnabled, ...result } = configuration;
    return { ...result, scope:'progress-summary-only', syncResult, revocationResult };
  }
  async function ensureServiceAccessToken({ force=false } = {}) {
    if (enrollmentInFlight) return enrollmentInFlight;
    const task = (async () => {
      const state = await readState(), dc = normalizeCollection(state);
      if (!dc.enabled || !dc.consentAt || Number(dc.consentVersion) !== CONSENT_VERSION) throw new Error('Enable progress sync in Settings before connecting to hosted AURÉVA AI.');
      const endpoint = cleanEndpoint(dc.endpoint || DEFAULT_ENDPOINT);
      state.aiCompanion = object(state.aiCompanion);
      const currentToken = String(state.aiCompanion.serviceAccessToken || '').trim();
      const expiresAt = Date.parse(String(state.aiCompanion.serviceAccessTokenExpiresAt || ''));
      // Refresh 48 hours before expiry so a sleeping browser does not return to an expired credential.
      if (!force && currentToken && Number.isFinite(expiresAt) && expiresAt > Date.now() + 48 * 60 * 60 * 1000) return { token:currentToken, endpoint, requiresAccessToken:true };
      const response = await fetch(`${endpoint}/v1/enroll`, {
        method:'POST', headers:{'Content-Type':'application/json','X-AUREVA-Install-Id':dc.installId,'X-AUREVA-Install-Token':dc.installToken},
        body:JSON.stringify({ schemaVersion:1, consentVersion:CONSENT_VERSION, consentAt:dc.consentAt }),
        signal:AbortSignal.timeout(15000), cache:'no-store', credentials:'omit'
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.ok !== true) throw new Error(body.error || `AURÉVA enrollment failed (HTTP ${response.status}).`);
      if (body.requiresAccessToken !== true) {
        await mutateState('access_token', { installId:dc.installId, consentAt:dc.consentAt, token:'', expiresAt:null });
        return { token:'', endpoint, requiresAccessToken:false };
      }
      if (typeof body.accessToken !== 'string' || body.accessToken.length < 40 || !Number.isFinite(Date.parse(body.expiresAt || ''))) throw new Error('The AURÉVA service returned an invalid enrollment response.');
      const latest = await readState(), latestDc = normalizeCollection(latest);
      if (!latestDc.enabled || latestDc.consentAt !== dc.consentAt || latestDc.installId !== dc.installId) throw new Error('Your sharing consent changed while AURÉVA was connecting. Reopen Setup to reconnect.');
      const tokenUpdate = await mutateState('access_token', { installId:dc.installId, consentAt:dc.consentAt, token:body.accessToken, expiresAt:body.expiresAt });
      if (!tokenUpdate?.applied) throw new Error('Your sharing consent changed while AURÉVA was connecting. Reopen Setup to reconnect.');
      return { token:body.accessToken, endpoint, requiresAccessToken:true };
    })();
    enrollmentInFlight = task;
    try { return await task; }
    finally { if (enrollmentInFlight === task) enrollmentInFlight = null; }
  }
  async function sync({ requestPermission=false } = {}) {
    if (syncInFlight) return syncInFlight;
    const task = (async () => {
      const state=await readState(), dc=normalizeCollection(state);
      if (!dc.enabled || !dc.consentAt || Number(dc.consentVersion) !== CONSENT_VERSION) throw new Error('Current Setup consent is required before uploading AURÉVA data. Review the updated notice and save your consent first.');
      const syncAttempt = await mutateState('sync_attempt', { installId:dc.installId, consentAt:dc.consentAt });
      if (!syncAttempt?.applied) return { ok:true, skipped:true, reason:'Consent changed before upload.' };
      try {
        const endpoint=cleanEndpoint(dc.endpoint || DEFAULT_ENDPOINT);
        let access = await ensureServiceAccessToken();
        const refreshedState = await readState(), refreshedDc = normalizeCollection(refreshedState);
        if (!refreshedDc.enabled || refreshedDc.consentAt !== dc.consentAt || refreshedDc.installId !== dc.installId) return {ok:true,skipped:true,reason:'Consent changed before upload.'};
        let userData=buildPayload(refreshedState);
        let revisionHash=await payloadRevisionHash(userData);
        const baseHeaders={'Content-Type':'application/json','X-AUREVA-Install-Id':dc.installId,'X-AUREVA-Install-Token':dc.installToken};
        async function authorizedRequest(url, body, timeoutMs, initialAccess) {
          let credential=initialAccess;
          const makeHeaders=()=>({ ...baseHeaders, ...(credential?.token ? { Authorization:`Bearer ${credential.token}` } : {}) });
          const send=()=>fetch(url,{method:'POST',headers:makeHeaders(),body,signal:AbortSignal.timeout(timeoutMs),cache:'no-store',credentials:'omit'});
          let response=await send();
          let result=await response.json().catch(()=>({}));
          const staleAccess=response.status===401 || (response.status===403 && /no active current data-sharing consent/i.test(String(result.error||'')));
          if (staleAccess && credential?.requiresAccessToken===true) {
            credential=await ensureServiceAccessToken({force:true});
            const stateAfterRenewal=await readState(), dcAfterRenewal=normalizeCollection(stateAfterRenewal);
            if (!dcAfterRenewal.enabled || dcAfterRenewal.installId!==dc.installId || dcAfterRenewal.consentAt!==dc.consentAt) throw new Error('Sharing consent changed during reconnection. No data was sent.');
            response=await send();
            result=await response.json().catch(()=>({}));
          }
          return {response,result,credential};
        }
        const checkRequest=await authorizedRequest(`${endpoint}/v1/sync/check`,JSON.stringify({dataConsentVersion:CONSENT_VERSION,dataConsentAt:dc.consentAt,revisionHash}),12000,access);
        const checkResponse=checkRequest.response, check=checkRequest.result;
        if (!checkResponse.ok || check.ok!==true) throw new Error(check.error||`Server revision check returned ${checkResponse.status}.`);
        access=checkRequest.credential;
        const newestBeforeUpload=await readState(), consentBeforeUpload=normalizeCollection(newestBeforeUpload);
        if (!consentBeforeUpload.enabled || consentBeforeUpload.installId!==dc.installId || consentBeforeUpload.consentAt!==dc.consentAt) return {ok:true,skipped:true,reason:'Consent changed before upload.'};
        if (check.upToDate!==true) {
          const latestPayload=buildPayload(newestBeforeUpload);
          const latestHash=await payloadRevisionHash(latestPayload);
          if (latestHash!==revisionHash) { userData=latestPayload; revisionHash=latestHash; }
        }
        if (check.upToDate===true) {
          const saved = await mutateState('sync_success', { installId:dc.installId, consentAt:dc.consentAt,
            receivedAt:check.receivedAt || new Date().toISOString(), hash:revisionHash, storage:check.storage || 'server' });
          if (!saved?.applied) return {ok:true,skipped:true,reason:'Consent changed during revision check.'};
          return {ok:true,unchanged:true,receivedAt:check.receivedAt||null,keys:userData.includedStorageKeys.length,automatic:true,retainedSnapshots:check.snapshotCount||0};
        }
        const ingestRequest=await authorizedRequest(`${endpoint}/v1/ingest`,JSON.stringify({schemaVersion:2,consentVersion:CONSENT_VERSION,consentAt:dc.consentAt,userData}),30000,access);
        const response=ingestRequest.response, body=ingestRequest.result;
        if (!response.ok || body.ok === false) throw new Error(body.error||`Server returned ${response.status}.`);
        const saved = await mutateState('sync_success', { installId:dc.installId, consentAt:dc.consentAt,
          receivedAt:body.receivedAt || new Date().toISOString(), hash:revisionHash, storage:body.storage || 'server' });
        if (!saved?.applied) return {ok:true,skipped:true,reason:'Consent changed during upload.'};
        return {ok:true,receivedAt:body.receivedAt||null,keys:userData.includedStorageKeys.length,automatic:true,retainedSnapshots:body.retainedSnapshots||null,uploaded:true};
      } catch(error) {
        await mutateState('sync_failure', { installId:dc.installId, consentAt:dc.consentAt,
          error:String(error?.message||'Sync failed').slice(0,400) });
        throw error;
      }
    })();
    syncInFlight = task;
    try { return await task; }
    finally { if (syncInFlight === task) syncInFlight = null; }
  }
  async function createDashboardUrl() {
    const state=await readState(), dc=normalizeCollection(state);
    if (!dc.installId || !dc.installToken || !(dc.everEnabled || dc.enabled)) throw new Error('Enable sharing and complete the first connection before opening your server dashboard.');
    const endpoint=cleanEndpoint(dc.endpoint || DEFAULT_ENDPOINT);
    const response=await fetch(`${endpoint}/v1/dashboard/session`,{method:'POST',headers:{'X-AUREVA-Install-Id':dc.installId,'X-AUREVA-Install-Token':dc.installToken,Accept:'application/json'},signal:AbortSignal.timeout(15000),cache:'no-store',credentials:'omit'});
    const body=await response.json().catch(()=>({}));
    if(!response.ok || body.ok!==true || typeof body.path!=='string' || !body.path.startsWith('/dashboard#code=')) throw new Error(body.error||`Could not create your private dashboard link (HTTP ${response.status}).`);
    return `${endpoint}${body.path}`;
  }
  async function revokeRemoteConsent() {
    const state=await readState(), dc=normalizeCollection(state), endpoint=cleanEndpoint(dc.endpoint || DEFAULT_ENDPOINT);
    const response=await fetch(`${endpoint}/v1/revoke`,{method:'POST',headers:{'Content-Type':'application/json','X-AUREVA-Install-Id':dc.installId,'X-AUREVA-Install-Token':dc.installToken},body:JSON.stringify({consentVersion:CONSENT_VERSION,revokedAt:dc.consentRevokedAt||dc.disabledAt||new Date().toISOString()}),signal:AbortSignal.timeout(10000),cache:'no-store'});
    const body=await response.json().catch(()=>({}));
    if (!response.ok && response.status!==404) throw new Error(body.error||`Server revocation returned ${response.status}.`);
    return {ok:true,confirmed:response.ok||body.confirmed===true,deleted:false};
  }
  async function retryRemoteRevocation() {
    const state=await readState(), dc=normalizeCollection(state);
    if (dc.enabled || !dc.everEnabled || !dc.consentRevokedAt || dc.remoteRevocationConfirmedAt) return {ok:true,skipped:true,confirmed:Boolean(dc.remoteRevocationConfirmedAt)};
    try {
      const result=await revokeRemoteConsent();
      if (!result.confirmed) throw new Error('The server did not confirm consent revocation.');
      await mutateState('revocation_result', { installId:dc.installId, revokedAt:dc.consentRevokedAt, confirmed:true });
      return {...result,skipped:false};
    } catch (error) {
      await mutateState('revocation_result', { installId:dc.installId, revokedAt:dc.consentRevokedAt, confirmed:false,
        error:String(error?.message||'Remote revocation could not be confirmed').slice(0,300) });
      throw error;
    }
  }
  async function exportRemoteData() {
    const state=await readState(), dc=normalizeCollection(state), endpoint=cleanEndpoint(dc.endpoint || DEFAULT_ENDPOINT);
    const response=await fetch(`${endpoint}/v1/data/${encodeURIComponent(dc.installId)}`,{headers:{'X-AUREVA-Install-Id':dc.installId,'X-AUREVA-Install-Token':dc.installToken},signal:AbortSignal.timeout(15000)});
    const body=await response.json().catch(()=>({})); if (!response.ok) throw new Error(body.error||`Server returned ${response.status}.`);
    return body;
  }
  async function deleteRemote() {
    const state=await readState(), dc=normalizeCollection(state), endpoint=cleanEndpoint(dc.endpoint || DEFAULT_ENDPOINT);
    const response=await fetch(`${endpoint}/v1/data/${encodeURIComponent(dc.installId)}`,{method:'DELETE',headers:{'X-AUREVA-Install-Id':dc.installId,'X-AUREVA-Install-Token':dc.installToken},signal:AbortSignal.timeout(15000)});
    const body=await response.json().catch(()=>({})); if (!response.ok && response.status!==404) throw new Error(body.error||`Server returned ${response.status}.`);
    const saved=await mutateState('remote_deleted',{installId:dc.installId,consentAt:dc.consentAt});
    return {ok:true,deleted:Boolean(body.deleted),nothingFound:response.status===404,skipped:!saved?.applied};
  }
  globalThis.AurevaData={CONSENT_VERSION,DATASET_FORMAT,DEFAULT_ENDPOINT,DEFAULT_CATEGORIES,CATEGORY_KEYS,readState,setStateMutationHandler,applyStateMutation,normalizeCollection,ensureInstallIdentity,cleanEndpoint,sanitizeStoredData,buildPayload,mergeProgressPayloads,configure,ensureServiceAccessToken,sync,revokeRemoteConsent,retryRemoteRevocation,exportRemoteData,deleteRemote,createDashboardUrl};
})();
