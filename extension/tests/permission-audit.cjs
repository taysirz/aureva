'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const permissions = new Set(manifest.permissions || []);
assert.equal(permissions.has('tabs'), false, 'the broad tabs permission is unnecessary with matching HTTP/HTTPS host permissions');
for (const required of ['storage','alarms','webNavigation','declarativeNetRequest','idle','scripting','contextMenus']) {
  assert.equal(permissions.has(required), true, `${required} remains because the source uses it`);
}
const bg = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
assert.match(bg, /aurevaExtensionPageTabs/, 'own extension pages are reused using session-scoped tab IDs rather than enumerating every tab URL');
assert.doesNotMatch(bg, /chrome\.tabs\.query\(\{\s*\}\)/, 'background does not enumerate every browser tab just to reuse its own page');
assert.match(bg, /chrome\.contextMenus\?\.create/, 'contextMenus is used by explicit image actions');
assert.match(bg, /chrome\.webNavigation\?\.onBeforeNavigate/, 'webNavigation is used for navigation protection');
assert.match(bg, /chrome\.scripting\?\.executeScript/, 'scripting is used for content-script recovery');
assert.match(bg, /chrome\.idle\?\.queryState/, 'idle is used to avoid counting inactive time');
assert.match(bg, /chrome\.declarativeNetRequest\./, 'declarativeNetRequest is used for filtering');
assert.match(bg, /chrome\.alarms\./, 'alarms is used for scheduled work');
assert.match(bg, /chrome\.storage\./, 'storage is used for local state');
assert.deepEqual(manifest.host_permissions, ['http://*/*','https://*/*'], 'core all-site awareness still needs HTTP/HTTPS host access');
console.log('PASS AURÉVA permission audit: removed redundant tabs permission and verified retained permissions');
