// AURÉVA account client — keeps the opaque account session in extension-local storage.
(() => {
  'use strict';
  const STORAGE_KEY = 'aurevaAccountSession';
  const RESEARCH_KEY = 'aurevaResearchConsent';
  const config = globalThis.AurevaServiceConfig || {};
  const endpoint = String(config.endpoint || '').trim().replace(/\/$/, '');

  async function readSession() {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const session = stored?.[STORAGE_KEY];
    return session && typeof session.token === 'string' ? session : null;
  }
  async function saveSession(session) {
    if (!session || typeof session.sessionToken !== 'string') throw new Error('The account session could not be saved.');
    await chrome.storage.local.set({ [STORAGE_KEY]: { token: session.sessionToken, expiresAt: session.expiresAt, account: session.account || null } });
  }
  async function clearSession() { await chrome.storage.local.remove([STORAGE_KEY, RESEARCH_KEY]); }
  async function readResearchConsent() { const stored = await chrome.storage.local.get(RESEARCH_KEY); return stored?.[RESEARCH_KEY] === true; }
  async function saveResearchConsent(enabled) { await chrome.storage.local.set({ [RESEARCH_KEY]: Boolean(enabled) }); }
  async function request(path, { method = 'GET', body, authenticated = false } = {}) {
    if (!endpoint) throw new Error('AURÉVA account services are not connected in this build.');
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (authenticated) {
      const session = await readSession();
      if (!session?.token) throw new Error('Sign in to your AURÉVA account first.');
      headers.Authorization = `Bearer ${session.token}`;
    }
    const response = await fetch(`${endpoint}${path}`, {
      method, headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store', credentials: 'omit', redirect: 'error',
      signal: AbortSignal.timeout(20000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) throw new Error(data.error || `Account service returned HTTP ${response.status}.`);
    return data;
  }

  const api = {
    readSession,
    clearLocalSession: clearSession,
    async register(payload) { return request('/v1/account/register', { method: 'POST', body: payload }); },
    async login(payload) {
      const result = await request('/v1/account/login', { method: 'POST', body: payload });
      await saveSession(result);
      return result;
    },
    async verify(token) { return request('/v1/account/verify', { method: 'POST', body: { token } }); },
    async resendVerification(email) { return request('/v1/account/resend-verification', { method: 'POST', body: { email } }); },
    async forgotPassword(email) { return request('/v1/account/forgot-password', { method: 'POST', body: { email } }); },
    async resetPassword(token, password) { return request('/v1/account/reset-password', { method: 'POST', body: { token, password } }); },
    async me() { return request('/v1/account/me', { authenticated: true }); },
    async getProgress() { return request('/v1/account/progress', { authenticated: true }); },
    async saveProgress(payload) { return request('/v1/account/progress', { method: 'PUT', body: payload, authenticated: true }); },
    async getResearchPreference() { return request('/v1/account/research-preference', { authenticated: true }); },
    async setResearchPreference(enabled, options = {}) {
      const result = await request('/v1/account/research-preference', { method: 'PUT', body: { enabled: Boolean(enabled), policyVersion: 2, adultAttested: options.adultAttested === true, ageBand: options.ageBand || null }, authenticated: true });
      await saveResearchConsent(Boolean(result.preference?.enabled));
      return result;
    },
    async submitResearchUsage(payload) { return request('/v1/account/research/domain-usage', { method: 'POST', body: payload, authenticated: true }); },
    readResearchConsent,
    async logout() {
      try { await request('/v1/account/logout', { method: 'POST', authenticated: true }); }
      finally { await clearSession(); }
    },
    async linkCurrentDevice(state) {
      let dc = state?.profile?.dataCollection || {};
      if ((!dc.installId || !dc.installToken) && globalThis.AurevaData?.ensureInstallIdentity) {
        const identity = await globalThis.AurevaData.ensureInstallIdentity();
        dc = { ...dc, ...identity };
      }
      if (!dc.installId || !dc.installToken) return { linked: false, message: 'This device has no local installation identity yet.' };
      return request('/v1/account/devices/link', {
        method: 'POST', authenticated: true,
        body: { installId: dc.installId, installToken: dc.installToken, deviceLabel: 'AURÉVA · Chrome' }
      });
    },
    async devices() { return request('/v1/account/devices', { authenticated: true }); },
    async unlinkDevice(installId) { return request(`/v1/account/devices/${encodeURIComponent(installId)}`, { method: 'DELETE', authenticated: true }); },
    async sessions() { return request('/v1/account/sessions', { authenticated: true }); },
    async revokeSession(sessionId) { return request(`/v1/account/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE', authenticated: true }); },
    async exportData() { return request('/v1/account/export', { authenticated: true }); },
    async deleteAccount(password) {
      const result = await request('/v1/account', { method: 'DELETE', body: { password }, authenticated: true });
      await clearSession();
      return result;
    }
  };
  globalThis.AurevaAccount = Object.freeze(api);
})();
