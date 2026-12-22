'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadEnvFile, parseEnvValue } = require('../load-env');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aureva-env-test-'));
  const file = path.join(dir, '.env');
  const env = { KEEP_ME:'platform-value' };
  try {
    fs.writeFileSync(file, [
      '# comments are ignored',
      'LOCAL_VALUE=hello',
      'QUOTED_VALUE="value with spaces # preserved"',
      "SINGLE_VALUE='another value'",
      'INLINE_COMMENT=value # removed',
      'MULTILINE="first\\nsecond"',
      'KEEP_ME=file-value',
      'export EXPORTED=yes',
      'INVALID LINE'
    ].join('\n'));
    const result = loadEnvFile(file, env);
    assert.equal(result.loaded, true);
    assert.equal(result.count, 6);
    assert.equal(env.LOCAL_VALUE, 'hello');
    assert.equal(env.QUOTED_VALUE, 'value with spaces # preserved');
    assert.equal(env.SINGLE_VALUE, 'another value');
    assert.equal(env.INLINE_COMMENT, 'value');
    assert.equal(env.MULTILINE, 'first\nsecond');
    assert.equal(env.KEEP_ME, 'platform-value', 'pre-existing Render/platform variables are never overwritten');
    assert.equal(env.EXPORTED, 'yes');
    assert.equal(parseEnvValue('simple'), 'simple');
    assert.equal(loadEnvFile(path.join(dir, 'missing.env'), {}).loaded, false);
    console.log('PASS  Local environment loader: .env parsing, quoted values, comments, exports, platform precedence and missing-file handling');
  } finally {
    fs.rmSync(dir, { recursive:true, force:true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
