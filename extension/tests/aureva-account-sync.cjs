'use strict';
const assert = require('node:assert/strict');
globalThis.AurevaServiceConfig = { mode: 'hosted', endpoint: 'https://api.aureva.test' };
globalThis.crypto ||= require('node:crypto').webcrypto;
let savedState = { profile: { dataCollection: {} }, browsing: { dailyMinutesByCategory: {}, dailyActiveMinutes: {}, dailyNetPoints: {}, dailyBrowserPoints: {} } };
const storage = new Map();
let requests = [];
globalThis.chrome = {
  storage: { local: {
    async get(key) {
      if (key === 'aurevaState') return { aurevaState: structuredClone(savedState) };
      return Object.fromEntries((Array.isArray(key) ? key : [key]).filter(k => storage.has(k)).map(k => [k, structuredClone(storage.get(k))]));
    },
    async set(value) {
      if (value?.aurevaState) savedState = structuredClone(value.aurevaState);
      for (const [key, item] of Object.entries(value || {})) if (key !== 'aurevaState') storage.set(key, structuredClone(item));
    },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) storage.delete(key); }
  } },
  runtime: { async sendMessage(message) {
    assert.equal(message.type, 'AUREVA_DATA_STATE_MUTATION');
    const value = globalThis.AurevaData.applyStateMutation(savedState, message.operation, message.payload);
    return { ok: true, value };
  } }
};
const today = new Date().toISOString().slice(0, 10);
const recent = new Date(Date.now() - 60 * 60 * 1000).toISOString();
globalThis.fetch = async (url, options = {}) => {
  requests.push({ url: String(url), options });
  const path = new URL(String(url)).pathname;
  let body = {};
  try { body = options.body ? JSON.parse(options.body) : {}; } catch {}
  if (path === '/v1/account/login') return { ok: true, status: 200, async json() { return { ok: true, sessionToken: 'opaque-session-token-for-tests-only', expiresAt: new Date(Date.now() + 3600000).toISOString(), account: { email: 'test@example.com', emailVerified: true } }; } };
  if (path === '/v1/account/devices/link') return { ok: true, status: 200, async json() { return { ok: true, linked: true, installId: body.installId }; } };
  if (path === '/v1/account/progress') return { ok: true, status: 200, async json() { return options.method === 'PUT' ? { ok: true, progress: body.progress, revision: 1 } : { ok: true, progress: null, revision: 0 }; } };
  return { ok: false, status: 404, async json() { return { ok: false, error: 'Unexpected test route.' }; } };
};
require('../data-collection.js');
require('../account-client.js');

(async () => {
  const identity = await globalThis.AurevaData.ensureInstallIdentity();
  assert.match(identity.installId, /^[0-9a-f-]{36}$/i, 'the device identity is UUID-shaped');
  assert.ok(identity.installToken.length >= 36, 'the device identity token is generated');
  assert.equal(savedState.profile.dataCollection.installId, identity.installId, 'the identity is persisted through the background state mutation');

  const local = {
    profile: { dataCollection: { enabled: true, consentAt: recent, consentVersion: 5, installId: identity.installId, installToken: identity.installToken } },
    plant: { growthPoints: 22, health: 75, growthDays: 3, plantedAt: recent, qualifiedDates: [today], milestones: [20] },
    lifeGrowth: { activityLog: [] }, digitalAwareness: { focusSessions: [] },
    browsing: { dailyMinutesByCategory: { [`${today}:productive`]: 24 }, dailyActiveMinutes: { [today]: 40 }, dailyNetPoints: { [today]: 2 }, dailyBrowserPoints: { [today]: 1 }, pointEvents: [] }
  };
  const remote = {
    format: globalThis.AurevaData.DATASET_FORMAT, scope: 'progress-summary-only', exportedAt: new Date().toISOString(), includedStorageKeys: ['aurevaState'],
    storage: { aurevaState: {
      plant: { growthPoints: 55, health: 80, growthDays: 5, plantedAt: recent, qualifiedDates: [today], milestones: [20, 50] },
      lifeGrowth: { activityLog: [{ type: 'reading', startedAt: recent, endedAt: recent, actualMinutes: 15, points: 2 }] },
      digitalAwareness: { focusSessions: [] },
      browsing: { dailyMinutesByCategory: { [`${today}:productive`]: 65 }, dailyActiveMinutes: { [today]: 70 }, dailyNetPoints: { [today]: 4 }, dailyBrowserPoints: { [today]: 3 }, pointEvents: [] }
    } }
  };
  const applied = globalThis.AurevaData.applyStateMutation(local, 'account_progress_merge', { progress: remote });
  assert.equal(applied.applied, true);
  assert.equal(local.plant.growthPoints, 55, 'shared garden growth is merged into the device');
  assert.equal(local.lifeGrowth.activityLog.length, 1, 'shared activity history is restored');
  assert.equal(local.browsing.dailyActiveMinutes[today], 40, 'account-wide daily browsing totals are not copied into per-device counters');
  assert.equal(local.browsing.dailyMinutesByCategory[`${today}:productive`], 24, 'local category totals remain device-specific to avoid double counting');

  await globalThis.AurevaAccount.login({ email: 'test@example.com', password: 'testing-only-password' });
  const linked = await globalThis.AurevaAccount.linkCurrentDevice({});
  assert.equal(linked.linked, true, 'a signed-in account can link this browser identity');
  assert.equal(requests.at(-1).options.headers.Authorization, 'Bearer opaque-session-token-for-tests-only');
  const payload = globalThis.AurevaData.buildPayload(local);
  const saved = await globalThis.AurevaAccount.saveProgress({ installId: identity.installId, consentAt: recent, consentVersion: 5, progress: payload });
  assert.equal(saved.revision, 1, 'account progress sync endpoint accepts a bounded summary');
  assert.ok(requests.some(entry => new URL(entry.url).pathname === '/v1/account/progress' && entry.options.method === 'PUT'));
  console.log('AURÉVA account identity, device linking and shared-garden client tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
