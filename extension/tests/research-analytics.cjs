'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const store = new Map();
global.chrome = { storage: { session: {
  async get(key) { return { [key]: store.get(key) }; },
  async set(values) { for (const [key, value] of Object.entries(values)) store.set(key, value); },
  async remove(key) { for (const item of Array.isArray(key) ? key : [key]) store.delete(item); }
} } };
let preferenceEnabled = true;
let submitted = [];
global.AurevaAccount = {
  async readSession() { return { token: 'session' }; },
  async getResearchPreference() { return { preference: { enabled: preferenceEnabled, policyVersion: 2, adultAttested: true, ageBand: '25-34' } }; },
  async linkCurrentDevice() { return { linked: true }; },
  async submitResearchUsage(payload) { submitted = submitted.concat(payload.events); return { accepted: payload.events.length, excluded: 0 }; }
};
global.AurevaData = {
  async readState() { return {}; },
  async ensureInstallIdentity() { return { installId: '11111111-1111-4111-8111-111111111111', installToken: 'install-token' }; }
};
const Research = require('../research-analytics');
(async () => {
  assert.equal(Research.normalizeDomain('www.youtube.com'), 'youtube.com');
  assert.equal(Research.normalizeDomain('mail.google.com'), null);
  assert.equal(Research.normalizeDomain('https://youtube.com/watch'), null);
  assert.equal(await Research.refreshPreference({ force: true }), true);
  assert.equal(await Research.recordSample({ domain: 'youtube.com', category: 'productive', purpose: 'education', seconds: 30, at: Date.now() }), true);
  assert.equal(await Research.recordSample({ domain: 'mail.google.com', category: 'productive', seconds: 30, at: Date.now() }), false);
  assert.equal((await Research.readPending()).length, 1);
  const flushed = await Research.flush();
  assert.equal(flushed.uploaded, 1);
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].purpose, 'education');
  assert.equal((await Research.readPending()).length, 0);
  await Research.recordSample({ domain: 'wikipedia.org', category: 'unclassified', seconds: 20, at: Date.now() });
  assert.equal((await Research.readPending()).length, 1);
  preferenceEnabled = false;
  assert.equal(await Research.refreshPreference({ force: true }), false);
  assert.equal((await Research.readPending()).length, 0);
  await Research.stop();
  console.log('AURÉVA research analytics tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
