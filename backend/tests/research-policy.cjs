'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Policy = require('../research-policy');

assert.equal(Policy.normalizeResearchDomain('www.youtube.com'), 'youtube.com');
assert.equal(Policy.normalizeResearchDomain('m.wikipedia.org'), 'm.wikipedia.org');
for (const value of [
  'https://youtube.com/watch?v=abc', 'localhost', '127.0.0.1', 'mail.google.com',
  'accounts.google.com', 'my-bank.example', 'health.example', 'therapy.example',
  'discord.com', 'schoolportal.example', 'example.local'
]) assert.equal(Policy.normalizeResearchDomain(value), null, `${value} should be excluded`);
const today = new Date().toISOString().slice(0, 10);
const event = Policy.validateResearchEvent({ eventId: crypto.randomUUID(), domain: 'youtube.com', date: today, category: 'productive', seconds: 42 });
assert.deepEqual({ domain: event.domain, category: event.category, purpose: event.purpose, seconds: event.seconds, excluded: event.excluded }, { domain: 'youtube.com', category: 'productive', purpose: 'general', seconds: 42, excluded: false });
assert.equal(Policy.validateResearchEvent({ eventId: crypto.randomUUID(), domain: 'mail.google.com', date: today, category: 'unclassified', seconds: 5 }).excluded, true);
assert.throws(() => Policy.validateResearchEvent({ eventId: crypto.randomUUID(), domain: 'youtube.com', date: today, category: 'unknown', seconds: 5 }), /category/);
assert.throws(() => Policy.validateResearchEvent({ eventId: crypto.randomUUID(), domain: 'youtube.com', date: today, category: 'productive', seconds: 71 }), /duration/);
assert.throws(() => Policy.validateResearchEvent({ eventId: crypto.randomUUID(), domain: 'youtube.com', date: '2020-01-01', category: 'productive', seconds: 5 }), /last 30 days/);
console.log('AURÉVA research policy tests passed.');
