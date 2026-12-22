'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function waitForHealth(base, child) {
  const until = Date.now() + 10000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error('Backend exited before startup.');
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) return response.json();
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Backend health timeout.');
}
async function runScenario(cloudflareStatus, expectedProvider, expectedFallback) {
  const port = await freePort();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aureva-provider-failover-'));
  const preload = path.join(__dirname, 'mock-provider-separation-fetch.cjs');
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: String(port), HOST: '127.0.0.1', AUREVA_PUBLIC_MODE: 'false',
      AUREVA_DB_PATH: path.join(tmp, 'store.json'),
      AI_PROVIDER: 'cloudflare',
      CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
      CLOUDFLARE_API_TOKEN: 'mock-cloudflare-token',
      CLOUDFLARE_AI_MODEL: '@cf/openai/gpt-oss-20b',
      AI_GROQ_FALLBACK_ENABLED: 'true',
      GROQ_PRODUCT_API_KEY: 'mock-groq-fallback-key',
      MOCK_GROQ_JSON_VALIDATION_ONCE: expectedFallback ? 'true' : 'false',
      GROQ_PRODUCT_ACCOUNT_OWNER_APPROVED: 'false',
      GROQ_AI_FALLBACK_OWNER_APPROVED: 'true',
      GROQ_API_KEY: 'legacy-generic-key-must-be-ignored',
      MOCK_CLOUDFLARE_STATUS: String(cloudflareStatus),
      MOCK_CLOUDFLARE_TOKEN: 'mock-cloudflare-token',
      MOCK_GROQ_KEY: 'mock-groq-fallback-key',
      NODE_OPTIONS: [process.env.NODE_OPTIONS || '', '--require', preload].filter(Boolean).join(' ')
    }
  });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk.toString(); });
  child.stderr.on('data', chunk => { logs += chunk.toString(); });
  const base = `http://127.0.0.1:${port}`;
  try {
    const health = await waitForHealth(base, child);
    assert.equal(health.aiProvider, 'cloudflare');
    assert.equal(health.primaryConfigured, true);
    assert.equal(health.fallbackConfigured, true);
    assert.equal(health.fallbackProvider, 'groq');
    const response = await fetch(`${base}/v1/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dataConsentVersion: 6,
        dataConsentAt: new Date().toISOString(),
        allowCloudFallback: true
      })
    });
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    assert.equal(result.ok, true);
    assert.equal(result.provider, expectedProvider);
    assert.equal(result.fallbackUsed, expectedFallback);
    assert.match(result.reply, /AURÉVA AI is responding/i);
    if (expectedFallback) assert.equal(result.providerLabel, 'Groq (automatic fallback)');
    else assert.equal(result.providerLabel, 'Cloudflare Workers AI');

    const planResponse = await fetch(`${base}/v1/agent/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dataConsentVersion: 6,
        dataConsentAt: new Date().toISOString(),
        allowCloudFallback: true,
        snapshot: {},
        tone: 'gentle'
      })
    });
    const planResult = await planResponse.json();
    assert.equal(planResponse.status, 200, JSON.stringify(planResult));
    assert.equal(planResult.provider, expectedProvider);
    assert.equal(planResult.plan.objectives.length, 3);
    assert.equal(planResult.plan.focusMinutes, 25);

    const coachResponse = await fetch(`${base}/v1/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dataConsentVersion: 6,
        dataConsentAt: new Date().toISOString(),
        allowCloudFallback: true,
        mode: 'routine',
        prompt: 'Help me choose one manageable priority for today.'
      })
    });
    const coachResult = await coachResponse.json();
    assert.equal(coachResponse.status, 200, JSON.stringify(coachResult));
    assert.equal(coachResult.mode, 'routine');
    assert.match(coachResult.answer, /AURÉVA AI is responding/i);
    assert.equal(coachResult.provider, expectedProvider);

    if (expectedFallback) assert.match(logs, /Groq JSON validation rejected a generation; retrying once/);

    assert.equal(logs.includes('mock-cloudflare-token'), false);
    assert.equal(logs.includes('mock-groq-fallback-key'), false);
    assert.equal(logs.includes('legacy-generic-key-must-be-ignored'), false);
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
    fs.rmSync(tmp, { recursive: true, force: true });
    if (child.exitCode !== 0 && child.signal !== 'SIGTERM') console.error(logs.slice(-1400));
  }
}
(async () => {
  await runScenario(200, 'cloudflare', false);
  await runScenario(429, 'groq', true);
  console.log('PASS Cloudflare/Groq failover: Cloudflare is primary, Groq is used automatically after Cloudflare quota exhaustion, consent remains required, and provider credentials are not logged.');
})().catch(error => { console.error(error); process.exitCode = 1; });
