'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '..', 'aureva-theme.js'), 'utf8');
const listeners = {};
const storageChanged = [];
const stored = { aurevaTheme: 'dark' };
const selectListeners = {};
const select = {
  value: 'light',
  addEventListener(type, fn) { selectListeners[type] = fn; }
};
const documentListeners = {};
const root = { dataset: {} };
const document = {
  readyState: 'complete',
  documentElement: root,
  getElementById(id) { return id === 'aurevaTheme' ? select : null; },
  addEventListener(type, fn) { documentListeners[type] = fn; }
};
const mediaListeners = {};
const media = {
  matches: true,
  addEventListener(type, fn) { mediaListeners[type] = fn; }
};
const chrome = {
  storage: {
    local: {
      async get(defaults) { return { ...defaults, ...stored }; },
      async set(value) { Object.assign(stored, value); }
    },
    onChanged: {
      addListener(fn) { storageChanged.push(fn); }
    }
  }
};
const window = { matchMedia() { return media; } };
const context = { chrome, document, window, console, globalThis: null, Set, Boolean };
context.globalThis = context;
vm.runInNewContext(script, context, { filename: 'aureva-theme.js' });

(async () => {
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(root.dataset.aurevaTheme, 'dark', 'saved Dusk preference applies');
  assert.equal(root.dataset.aurevaPreference, 'dark');
  assert.equal(select.value, 'dark', 'selector reflects saved preference');

  select.value = 'light';
  selectListeners.change();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(root.dataset.aurevaTheme, 'light', 'Light preference applies immediately');
  assert.equal(stored.aurevaTheme, 'light', 'Light preference persists locally');

  select.value = 'system';
  selectListeners.change();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(root.dataset.aurevaPreference, 'system');
  assert.equal(root.dataset.aurevaTheme, 'dark', 'system preference follows device setting');

  media.matches = false;
  mediaListeners.change();
  assert.equal(root.dataset.aurevaTheme, 'light', 'system setting changes update appearance');

  storageChanged[0]({ aurevaTheme: { newValue: 'dark' } }, 'local');
  assert.equal(root.dataset.aurevaTheme, 'dark', 'cross-view local preference changes apply');

  console.log('PASS AURÉVA appearance preference: saved mode, light/dusk/system selection, OS changes and cross-view updates');
const themeCss = fs.readFileSync(path.join(__dirname, '..', 'aureva-theme.css'), 'utf8').toLowerCase();
for (const hex of ['#18243a', '#8f91c9', '#c7b8e8', '#f0d59b', '#f5f2ec']) {
  assert.ok(themeCss.includes(hex), `canonical Celestial Dawn colour present: ${hex}`);
}
for (const hex of ['#f6e9c8', '#efe1c8', '#e8d9c1', '#faf0d9']) {
  assert.ok(themeCss.includes(hex), `warm butter/beige surface token present: ${hex}`);
}
assert.match(themeCss, /--aureva-bg:\s*var\(--aureva-butter\)/i, 'warm butter is the default canvas');
assert.match(themeCss, /--aureva-surface:\s*var\(--aureva-beige\)/i, 'beige is the default card surface');
assert.doesNotMatch(themeCss, /background:\s*#fff(?:fff)?(?:fc)?\s*!important/i, 'main light surfaces do not fall back to stark white');
assert.match(themeCss, /plant-card[\s\S]*linear-gradient[\s\S]*#18243a/i, 'signature progress card uses midnight blue');
assert.match(themeCss, /primary-btn[\s\S]*var\(--celestial-periwinkle\)/i, 'primary action uses periwinkle');
const widgetCss = fs.readFileSync(path.join(__dirname, '..', 'widget.css'), 'utf8').toLowerCase();
for (const hex of ['#18243a', '#8f91c9', '#c7b8e8', '#f0d59b', '#f5f2ec', '#f6e9c8', '#efe1c8']) {
  assert.ok(widgetCss.includes(hex), `floating widget uses canonical/warm surface colour: ${hex}`);
}
const blockedHtml = fs.readFileSync(path.join(__dirname, '..', 'blocked.html'), 'utf8').toLowerCase();
assert.match(blockedHtml, /--paper:#f6e9c8/, 'pause page uses the warm butter canvas');
assert.match(blockedHtml, /--surface:#efe1c8/, 'pause page uses beige surfaces');
const contentJs = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');
assert.match(contentJs, /aurevaTheme/, 'floating widget synchronises saved appearance preference');

})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

const refreshCss = fs.readFileSync(path.join(__dirname, '..', 'aureva-refresh.css'), 'utf8').toLowerCase();
for (const hex of ['#f4ebdd', '#fff7ea', '#302547', '#7556cf', '#c4b3f0', '#ff8878', '#ffd06c']) {
  assert.ok(refreshCss.includes(hex), `editable AURÉVA visual token present: ${hex}`);
}
assert.match(refreshCss, /plant-hero[\s\S]*plant-illustration/i, 'plant-first hero is styled');
