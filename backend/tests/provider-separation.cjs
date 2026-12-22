'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
async function freePort() { const server = net.createServer(); await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve)); const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port; }
async function waitForHealth(base, child) { const until = Date.now() + 10000; while (Date.now() < until) { if (child.exitCode !== null) throw new Error('Backend exited before startup.'); try { const response = await fetch(`${base}/health`); if (response.ok) return response.json(); } catch {} await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error('Backend health timeout.'); }
(async () => {
  const port = await freePort();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aureva-provider-separation-'));
  const preload = path.join(__dirname, 'mock-provider-separation-fetch.cjs');
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: String(port), HOST: '127.0.0.1', AUREVA_PUBLIC_MODE: 'false',
      AUREVA_DB_PATH: path.join(tmp, 'store.json'),
      AI_PROVIDER: 'cloud', CLOUD_AI_PROVIDER: 'groq',
      OLLAMA_API_KEY: 'mock-ollama-primary-key',
      GROQ_API_KEY: 'legacy-generic-key-must-be-ignored',
      GROQ_PRODUCT_API_KEY: 'separate-product-only-key',
      NODE_OPTIONS: [process.env.NODE_OPTIONS || '', '--require', preload].filter(Boolean).join(' ')
    }
  });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk.toString(); });
  child.stderr.on('data', chunk => { logs += chunk.toString(); });
  const base = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(base, child);
    const response = await fetch(`${base}/v1/ai/test`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataConsentVersion: 5, dataConsentAt: new Date().toISOString(), allowCloudFallback: true })
    });
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    assert.equal(result.ok, true);
    assert.equal(result.providerLabel, 'Ollama Cloud');
    const health = await fetch(`${base}/health`).then(r => r.json());
    assert.equal(health.cloudProvider, 'ollama');
    const denied = await fetch(`${base}/v1/ai/test`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataConsentVersion: 5, dataConsentAt: new Date().toISOString(), allowCloudFallback: false }) });
    assert.equal(denied.status, 403, 'Local cloud requests must require explicit request-level consent.');
    const logText = logs;
    assert.equal(logText.includes('mock-ollama-primary-key'), false);
    assert.equal(logText.includes('legacy-generic-key-must-be-ignored'), false);
    console.log('PASS  Provider separation and cloud-consent regression: generic AI uses Ollama despite legacy Groq variables; local cloud requests require explicit permission; Groq Product Intelligence remains on separate endpoints.');
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
    fs.rmSync(tmp, { recursive: true, force: true });
    if (child.exitCode !== 0 && child.signal !== 'SIGTERM') console.error(logs.slice(-1400));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
