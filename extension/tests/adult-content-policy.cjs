'use strict';
const assert = require('node:assert/strict');
require('../adult-content-policy.js');
const policy = globalThis.AUREVAAdultContentPolicy;
assert.ok(policy && typeof policy.isExplicitAdultLabel === 'function');
for (const value of ['NSFW', '18+', 'R18', 'mature content', 'adult', 'explicit content', 'TV-MA']) {
  assert.equal(policy.isExplicitAdultLabel(value), true, `${value} should be recognised as an explicit mature-content label`);
}
for (const value of ['', 'General', 'PG', 'PG-13', 'R', 'Teen', 'Family', 'This post discusses adult websites']) {
  assert.equal(policy.isExplicitAdultLabel(value), false, `${value} must not be treated as an explicit adult label`);
}
console.log('PASS  Adult-content policy: explicit mature labels only; ordinary film ratings and generic discussion are not flagged');
