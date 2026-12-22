'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Minimal .env loader for local development only.
 * Existing process/hosting environment variables always win. No variable interpolation
 * or command execution is supported. This keeps Render's injected environment untouched.
 */
function parseEnvValue(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  const quote = value[0];
  if (quote === '"' || quote === "'") {
    const end = value.lastIndexOf(quote);
    if (end > 0) {
      const inner = value.slice(1, end);
      return quote === '"' ? inner.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\') : inner;
    }
  }
  return value.replace(/\s+#.*$/, '').trim();
}

function loadEnvFile(filePath = path.join(__dirname, '.env'), target = process.env) {
  let source;
  try { source = fs.readFileSync(filePath, 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return { loaded:false, path:filePath, count:0 };
    throw error;
  }
  let count = 0;
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1];
    if (Object.prototype.hasOwnProperty.call(target, key)) continue;
    target[key] = parseEnvValue(match[2]);
    count += 1;
  }
  return { loaded:true, path:filePath, count };
}

module.exports = { loadEnvFile, parseEnvValue };
