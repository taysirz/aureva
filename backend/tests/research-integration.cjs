'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const server = read('server.js');
const service = read('account-service.js');
const extension = fs.readFileSync(path.join(root, '..', 'extension', 'research-analytics.js'), 'utf8');
const background = fs.readFileSync(path.join(root, '..', 'extension', 'background.js'), 'utf8');

// The public feature must fail closed until a deployment deliberately enables it.
assert.match(server, /AUREVA_RESEARCH_ENABLED\s*\|\|\s*'false'/);
assert.match(server, /AUREVA_RESEARCH_HASH_SECRET/);
assert.match(server, /AUREVA_RESEARCH_ENCRYPTION_SECRET/);
assert.match(server, /url\.pathname === '\/v1\/account\/research-preference'/);
assert.match(server, /url\.pathname === '\/v1\/account\/research\/domain-usage'/);
assert.match(server, /url\.pathname === '\/v1\/admin\/research\/domains'/);
assert.match(server, /if \(!ownerAuthorized\(req\)\)/);

// User uploads must be authenticated, and the service must re-check consent/device under locks.
assert.match(service, /adult_attested/);
assert.match(service, /email_verified_at/);
assert.match(service, /FOR UPDATE/);
assert.match(service, /FOR SHARE/);
assert.match(service, /researchAvailable\(\)/);
assert.match(service, /createCipheriv\('aes-256-gcm'/);
assert.match(service, /createHmac\('sha256'/);
assert.match(service, /COUNT\(DISTINCT contributor_key\) >= \$3/);
assert.match(service, /Math\.max\(10,/);
assert.match(service, /INTERVAL '30 days'/);
assert.match(service, /INTERVAL '35 days'/);
assert.match(service, /DROP CONSTRAINT IF EXISTS aureva_research_domain_daily_pkey/);
assert.match(service, /pg_get_constraintdef\(oid\) ILIKE '%purpose%'/);

// The extension's research retry queue is session-only and its event payload is intentionally narrow.
assert.match(extension, /chrome\.storage\?\.session/);
assert.doesNotMatch(extension, /chrome\.storage\.local/);
assert.match(extension, /eventId: crypto\.randomUUID\(\), domain, date: localDay\(sample\.at\), category, purpose, seconds/);
assert.doesNotMatch(extension, /pageTitle|fullUrl|searchQuery|pageContent/);
assert.match(background, /AurevaResearch\.recordSample\(effects\.researchSample\)/);
assert.match(background, /Math\.min\(70,/);

console.log('AURÉVA research integration safeguards passed.');
