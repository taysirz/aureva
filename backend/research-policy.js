'use strict';

const AGE_BANDS = Object.freeze(['18-24', '25-34', '35-44', '45-54', '55+']);
const CATEGORIES = new Set(['productive', 'distracting', 'unclassified']);
const PURPOSES = new Set(['education', 'reference', 'work_creation', 'social_community', 'entertainment', 'search', 'news_information', 'shopping', 'general']);
const SENSITIVE_PARTS = Object.freeze([
  'bank', 'wallet', 'payment', 'pay', 'finance', 'invest', 'broker', 'crypto',
  'health', 'medical', 'clinic', 'hospital', 'doctor', 'therapy', 'mental', 'pharmacy',
  'adult', 'porn', 'sex', 'dating', 'escort', 'casino', 'gambling', 'betting',
  'politic', 'election', 'government', 'mosque', 'church', 'temple', 'synagogue', 'religion',
  'mail', 'inbox', 'webmail', 'messenger', 'whatsapp', 'signal', 'telegram', 'chat',
  'discord', 'slack', 'teams', 'drive', 'dropbox', 'icloud', 'protonmail', 'schoolportal', 'studentportal', 'login', 'signin', 'auth', 'account'
]);
const SENSITIVE_HOSTS = new Set([
  'accounts.google.com', 'mail.google.com', 'docs.google.com', 'drive.google.com',
  'outlook.live.com', 'outlook.office.com', 'mail.yahoo.com', 'icloud.com', 'proton.me',
  'web.whatsapp.com', 'telegram.org', 'web.telegram.org', 'signal.org', 'discord.com',
  'slack.com', 'teams.microsoft.com', 'facebook.com/messages', 'messenger.com',
  'chase.com', 'bankofamerica.com', 'wellsfargo.com', 'capitalone.com', 'citi.com', 'citibank.com',
  'americanexpress.com', 'amex.com', 'paypal.com', 'venmo.com', 'cash.app', 'wise.com', 'revolut.com',
  'coinbase.com', 'binance.com', 'kraken.com', 'mychart.com', 'healthcare.gov'
]);

function normalizeResearchDomain(raw) {
  const host = String(raw || '').trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  if (!host || host.length > 253 || host.includes('/') || host.includes(':') || host.includes('@') || host.includes('?') || host.includes('#')) return null;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(':')) return null;
  const labels = host.split('.');
  if (labels.length < 2 || !labels.every(label => label.length > 0 && label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) return null;
  const tld = labels[labels.length - 1];
  if (!/^[a-z]{2,}$/.test(tld) && !/^xn--[a-z0-9-]+$/.test(tld)) return null;
  if (['gov', 'mil', 'bank', 'health'].includes(tld)) return null;
  if ([...SENSITIVE_HOSTS].some(sensitive => host === sensitive || host.endsWith(`.${sensitive}`))) return null;
  if (labels.some(label => SENSITIVE_PARTS.some(part => label.includes(part)))) return null;
  return host;
}

function validateResearchEvent(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('A research usage event must be an object.');
  const eventId = String(raw.eventId || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(eventId)) throw new Error('A research event identifier is invalid.');
  const domain = normalizeResearchDomain(raw.domain);
  if (!domain) return { excluded: true, eventId };
  const category = String(raw.category || 'unclassified');
  if (!CATEGORIES.has(category)) throw new Error('A research category is invalid.');
  const purpose = String(raw.purpose || 'general');
  if (!PURPOSES.has(purpose)) throw new Error('A research purpose is invalid.');
  const seconds = Number(raw.seconds);
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 70) throw new Error('Research sample duration is outside the allowed range.');
  const date = String(raw.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T12:00:00Z`))) throw new Error('A research date is invalid.');
  const dayMs = Date.parse(`${date}T00:00:00Z`);
  if (dayMs > now + 2 * 86400000 || dayMs < now - 31 * 86400000) throw new Error('Research events must be from the last 30 days.');
  return { excluded: false, eventId, domain, category, purpose, seconds, date };
}

module.exports = { AGE_BANDS, CATEGORIES, PURPOSES, normalizeResearchDomain, validateResearchEvent };
