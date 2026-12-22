#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const { createAccountService, hashPassword, verifyPassword, normalizeEmail, validatePassword, hashToken } = require('../account-service');

(async () => {
  assert.equal(normalizeEmail('  Example.User@Example.COM  '), 'example.user@example.com');
  assert.throws(() => normalizeEmail('not-an-email'), /valid email/i);
  assert.throws(() => validatePassword('short'), /10 characters/i);
  assert.throws(() => validatePassword('x'.repeat(129)), /128 characters/i);
  assert.equal(validatePassword('a sufficiently long password'), 'a sufficiently long password');

  const password = 'AURÉVA sample password 2026';
  const encoded = await hashPassword(password);
  assert.match(encoded, /^scrypt\$32768\$8\$1\$/);
  assert.equal(await verifyPassword(password, encoded), true);
  assert.equal(await verifyPassword('a different password', encoded), false);
  assert.equal(await verifyPassword(password, 'invalid'), false);

  const tokenA = hashToken('opaque-session-token');
  const tokenB = hashToken('opaque-session-token');
  assert.equal(tokenA, tokenB);
  assert.match(tokenA, /^[a-f0-9]{64}$/);
  assert.notEqual(tokenA, hashToken('another-token'));

  const service = createAccountService({ poolProvider: () => null });
  await assert.rejects(() => service.init(), error => error.status === 503 && /PostgreSQL/i.test(error.message));
  await assert.rejects(() => service.authenticate('a'.repeat(43)), error => error.status === 503);
  console.log('AURÉVA account-service tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
