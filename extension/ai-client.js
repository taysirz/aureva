// AURÉVA 4.0.0 — consent-aware, recoverable hosted-AI connection.
(() => {
  'use strict';
  const config = globalThis.AurevaServiceConfig || {};
  const DEFAULT_ENDPOINT = String(config.defaultEndpoint || (config.mode === 'local' ? 'http://127.0.0.1:8787' : '')).trim();
  const AI_PATHS = new Set(['/v1/ai/test', '/v1/classify', '/v1/agent/plan', '/v1/agent/decision', '/v1/coach', '/v1/visual-insight/status', '/v1/visual-insight/visual-inspect', '/v1/product-intelligence/status', '/v1/product-intelligence/command', '/v1/product-intelligence/diagnose']);

  function cleanEndpoint(raw) {
    const candidate = String(raw || DEFAULT_ENDPOINT || '').trim();
    if (!candidate) throw new Error('The AURÉVA service has not been connected by its publisher yet.');
    let u;
    try { u = new URL(candidate); } catch { throw new Error('The configured AURÉVA service address is invalid.'); }
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('The AURÉVA service URL must use HTTP or HTTPS.');
    if (u.username || u.password || u.search || u.hash || (u.pathname && u.pathname !== '/')) throw new Error('Use the service origin only, without credentials, path, query or fragment.');
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname.toLowerCase());
    if (u.protocol === 'http:' && !local) throw new Error('A hosted AURÉVA service must use HTTPS. Plain HTTP is allowed only for localhost development.');
    return u.origin.replace(/\/$/, '');
  }
  function isLocalEndpoint(raw) {
    try { const u = new URL(String(raw || '')); return u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname.toLowerCase()); }
    catch { return false; }
  }
  function configFromState(state) {
    let endpoint = String(state?.profile?.dataCollection?.endpoint || '').trim();
    if (config.mode === 'hosted' && (!endpoint || isLocalEndpoint(endpoint))) endpoint = DEFAULT_ENDPOINT;
    if (!endpoint) endpoint = DEFAULT_ENDPOINT;
    const token = String(state?.aiCompanion?.serviceAccessToken || '').trim().replace(/^Bearer\s+/i, '');
    return { endpoint: cleanEndpoint(endpoint), token };
  }
  function hasConsent(state) {
    const dc = state?.profile?.dataCollection || {};
    return dc.enabled === true && Boolean(dc.consentAt) && Number(dc.consentVersion) === Number(globalThis.AurevaData?.CONSENT_VERSION || 6);
  }

  function friendlyError(error) {
    const message = String(error?.message || error || '').toLowerCase();
    if (/local ollama|could not reach.*ollama|could not find model|model .*(not found|not installed)|ollama.*(not running|unavailable)/i.test(message)) {
      return 'AURÉVA Powerhouse is not ready on this service yet. Its intelligence connection needs attention from the service administrator. Your garden, tracking, Focus and protection still work.';
    }
    if (/not configured|api.?key|missing credential|service has not been connected|invalid.*service address/i.test(message)) {
      return 'AURÉVA Powerhouse has not been fully connected yet. Your garden, tracking, Focus and protection continue to work while the intelligence service is being set up.';
    }
    if (/429|rate.?limit|quota|busy|too many requests/i.test(message)) {
      return 'AURÉVA Powerhouse is busy right now. Wait a moment and try again. Your other AURÉVA features are unaffected.';
    }
    if (/timeout|timed out|aborterror|aborted/i.test(message)) {
      return 'AURÉVA Powerhouse took too long to respond. Try again in a moment. Your other AURÉVA features are unaffected.';
    }
    if (/failed to fetch|fetch failed|network|econnrefused|enotfound|offline|could not connect|could not reach/i.test(message)) {
      return 'AURÉVA Powerhouse cannot reach its service right now. Check the connection and try again later. Your garden, tracking, Focus and protection continue to work.';
    }
    if (/consent|sharing choice|data-sharing/i.test(message)) {
      return 'AURÉVA Powerhouse is paused until you review your data-sharing choice in Settings.';
    }
    if (/401|403|unauthori[sz]ed|token|session/i.test(message)) {
      return 'AURÉVA Powerhouse needs a secure reconnection. Open Settings and check your account and service connection.';
    }
    return 'AURÉVA Powerhouse could not complete that request. Your garden, tracking, Focus and protection still work. Please try again shortly.';
  }
  async function readState() {
    const { aurevaState } = await chrome.storage.local.get('aurevaState');
    return aurevaState || {};
  }
  async function perform(url, options, token) {
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(url, { ...options, headers, cache: 'no-store', credentials: 'omit' });
  }
  async function request(path, options = {}, suppliedState = null) {
    const relative = String(path).startsWith('/') ? String(path) : `/${path}`;
    let state = suppliedState || await readState();
    if (AI_PATHS.has(relative) && !hasConsent(state)) throw new Error('AURÉVA AI is paused because data-sharing consent is off. Review Setup to reconnect.');
    let { endpoint, token } = configFromState(state);
    const shouldEnroll = hasConsent(state) && globalThis.AurevaData?.ensureServiceAccessToken && relative !== '/health' && relative !== '/v1/enroll' && relative !== '/v1/dashboard/exchange';
    if (shouldEnroll) {
      const credential = await globalThis.AurevaData.ensureServiceAccessToken();
      if (config.mode === 'hosted' && credential.requiresAccessToken !== true) throw new Error('The hosted AURÉVA service did not issue an access token. The server may not be running in public mode.');
      token = credential.token || '';
      endpoint = credential.endpoint || endpoint;
      state = await readState();
      if (AI_PATHS.has(relative) && !hasConsent(state)) throw new Error('Sharing consent was turned off while AURÉVA AI was connecting. No AI request was sent.');
    }
    const requestHeaders = { ...(options.headers || {}) };
    if (relative.startsWith('/v1/visual-insight/') || relative.startsWith('/v1/product-intelligence/')) {
      const installId = String(state?.profile?.dataCollection?.installId || '').trim();
      if (installId) requestHeaders['X-AUREVA-Install-Id'] = installId;
    }
    const requestOptions = { ...options, headers:requestHeaders };
    let response = await perform(`${endpoint}${relative}`, requestOptions, token);
    let responseError = null;
    if (response.status === 401 || response.status === 403) {
      const errorBody = await response.clone().json().catch(() => ({}));
      responseError = String(errorBody.error || '');
    }
    const recoverableConsentState = response.status === 403 && /no active current data-sharing consent/i.test(responseError);
    if ((response.status === 401 || recoverableConsentState) && hasConsent(state) && globalThis.AurevaData?.ensureServiceAccessToken) {
      // A token may expire/rotate, or the server may have lost the active-consent marker while
      // local consent remains current. Re-enroll once, then retry only while the same consent holds.
      const credential = await globalThis.AurevaData.ensureServiceAccessToken({ force: true });
      state = await readState();
      if (AI_PATHS.has(relative) && !hasConsent(state)) throw new Error('Sharing consent was turned off during reconnection. No AI request was retried.');
      endpoint = credential.endpoint || configFromState(state).endpoint;
      response = await perform(`${endpoint}${relative}`, requestOptions, credential.token || '');
    }
    return response;
  }
  globalThis.AurevaAI = Object.freeze({ DEFAULT_ENDPOINT, cleanEndpoint, configFromState, hasConsent, friendlyError, request });
})();
