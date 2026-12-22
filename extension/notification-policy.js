// AURÉVA inherited core 4.0 — reminder quiet-period policy.
// Dismissal suppresses repeated nudges, never changes the user's saved site-blocking policy.
(function (root) {
  'use strict';

  const DEFAULT_QUIET_MS = 90 * 60 * 1000;
  const MINIMIZED_QUIET_MS = 30 * 60 * 1000;
  const KIND_QUIET_MS = Object.freeze({
    distraction: 2 * 60 * 60 * 1000,
    doomscroll: 2 * 60 * 60 * 1000,
    agent: 2 * 60 * 60 * 1000,
    routine: 2 * 60 * 60 * 1000,
    reminder: 90 * 60 * 1000,
    'wellbeing-checkin': 60 * 60 * 1000,
    'wellbeing-break': 60 * 60 * 1000,
    'wellbeing-break-check': 30 * 60 * 1000,
    'wellbeing-lock': 30 * 60 * 1000,
    'wellbeing-complete': 90 * 60 * 1000
  });
  const MAX_KINDS = 24;

  function cleanKind(kind) {
    const value = String(kind || 'reminder').trim().toLowerCase().slice(0, 40);
    return /^[a-z0-9][a-z0-9-]*$/.test(value) ? value : 'reminder';
  }

  function quietDuration(kind) {
    const key = cleanKind(kind);
    return KIND_QUIET_MS[key] || DEFAULT_QUIET_MS;
  }

  function isSnoozed(browsing, kind, domain = '', now = Date.now()) {
    const source = browsing && typeof browsing === 'object' ? browsing : {};
    const current = Number(now) || Date.now();
    const perKind = source.notificationKindSnoozes && typeof source.notificationKindSnoozes === 'object'
      ? source.notificationKindSnoozes : {};
    const globalUntil = Number(perKind.all) || 0;
    const kindUntil = Number(perKind[cleanKind(kind)]) || 0;
    const host = String(domain || '').toLowerCase().replace(/^www\./, '').slice(0, 253);
    const domainUntil = host ? Number(source.notificationSnoozes?.[host]) || 0 : 0;
    return globalUntil > current || kindUntil > current || domainUntil > current;
  }

  function recordDismissal(browsing, kind, now = Date.now()) {
    const source = browsing && typeof browsing === 'object' ? browsing : {};
    const current = Number(now) || Date.now();
    const key = cleanKind(kind);
    const existing = source.notificationKindSnoozes && typeof source.notificationKindSnoozes === 'object'
      ? source.notificationKindSnoozes : {};
    const next = Object.fromEntries(Object.entries(existing)
      .filter(([name, until]) => name === 'all' || /^[a-z0-9][a-z0-9-]*$/.test(name) && Number(until) > current)
      .slice(-MAX_KINDS));
    const until = current + quietDuration(key);
    next[key] = until;
    source.notificationKindSnoozes = next;
    return { kind: key, until, quietMs: quietDuration(key) };
  }

  function recordMinimized(browsing, kind, now = Date.now()) {
    const source = browsing && typeof browsing === 'object' ? browsing : {};
    const current = Number(now) || Date.now();
    const key = cleanKind(kind);
    const existing = source.notificationKindSnoozes && typeof source.notificationKindSnoozes === 'object' ? source.notificationKindSnoozes : {};
    const until = Math.max(Number(existing[key]) || 0, current + MINIMIZED_QUIET_MS);
    source.notificationKindSnoozes = { ...existing, [key]: until };
    return { kind: key, until, quietMs: until - current };
  }

  function pruneSnoozes(browsing, now = Date.now()) {
    const source = browsing && typeof browsing === 'object' ? browsing : {};
    const current = Number(now) || Date.now();
    for (const property of ['notificationSnoozes', 'notificationKindSnoozes']) {
      const existing = source[property];
      if (!existing || typeof existing !== 'object') continue;
      source[property] = Object.fromEntries(Object.entries(existing)
        .filter(([key, until]) => key.length <= 253 && Number.isFinite(Number(until)) && Number(until) > current)
        .slice(-MAX_KINDS * (property === 'notificationSnoozes' ? 5 : 1)));
    }
    return source;
  }

  const api = Object.freeze({ DEFAULT_QUIET_MS, MINIMIZED_QUIET_MS, KIND_QUIET_MS, cleanKind, quietDuration, isSnoozed, recordDismissal, recordMinimized, pruneSnoozes });
  root.AurevaNotificationPolicy = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
