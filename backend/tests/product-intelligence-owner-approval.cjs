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
(async () => {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aureva-groq-owner-gate-'));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: String(port), HOST: '127.0.0.1', AUREVA_PUBLIC_MODE: 'false',
      AUREVA_DB_PATH: path.join(dir, 'store.json'),
      AUREVA_PRODUCT_INTELLIGENCE_ENABLED: 'true', GROQ_PRODUCT_API_KEY: 'mock-private-key',
      GROQ_PRODUCT_ACCOUNT_OWNER_APPROVED: 'false'
    }
  });
  let logs = '';
  child.stdout.on('data', chunk => logs += chunk.toString());
  child.stderr.on('data', chunk => logs += chunk.toString());
  const base = `http://127.0.0.1:${port}`;
  try {
    let health;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`Backend exited before startup: ${logs}`);
      try {
        const response = await fetch(`${base}/health`);
        if (response.ok) { health = await response.json(); break; }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(health, 'Backend health endpoint did not become ready.');
    assert.equal(health.productIntelligence.enabled, true);
    assert.equal(health.productIntelligence.configured, false);
    assert.match(health.productIntelligence.reason, /adult service account owner/i);
    console.log('PASS  Groq Customer gate: adult account-owner approval is required; no end-user age allowlist is configured or required.');
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
