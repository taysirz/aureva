'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const elements = new Map();
function element(id) {
  if (!elements.has(id)) {
    const listeners = {};
    const classSet = new Set();
    const e = {
      id, textContent: '', value: '', title: '', dataset: {}, style: {},
      classList: {
        add: (...x) => x.forEach(v => classSet.add(v)),
        remove: (...x) => x.forEach(v => classSet.delete(v)),
        toggle: (x, force) => { const on = force === undefined ? !classSet.has(x) : Boolean(force); on ? classSet.add(x) : classSet.delete(x); return on; },
        contains: x => classSet.has(x)
      },
      addEventListener(type, fn) { listeners[type] = fn; },
      focus() {}, click() {},
      closest(selector) { return selector === '.browsing-card' ? card : null; },
      _listeners: listeners
    };
    elements.set(id, e);
  }
  return elements.get(id);
}
const card = { dataset: {}, classList: { add(){}, remove(){}, toggle(){} } };
const document = { getElementById: element };
const chrome = { storage: { local: { async get(){ return {}; }, async set(){} } } };
const window = {};
const context = { document, chrome, window, console, Date, Math, Number, String, Boolean, encodeURIComponent, URLSearchParams, AbortSignal, fetch: async () => { throw new Error('network not used by this test'); } };
context.globalThis = context;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'aureva-refresh.js'), 'utf8'), context, { filename: 'aureva-refresh.js' });

const d = new Date();
const day = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
window.AurevaRefresh.render({
  browsing: {
    trackingEnabled: true,
    dailyActiveMinutes: { [day]: 480 },
    dailyMinutesByCategory: { [`${day}:productive`]: 0, [`${day}:distracting`]: 0 },
    dailyBrowserPoints: { [day]: 0 }
  },
  digitalAwareness: {}
});
assert.equal(element('browsePointsToday').textContent, '+0');
assert.equal(element('browseTrackedMinutes').textContent, '480m');
assert.equal(element('browseUsefulMinutes').textContent, '0m');
assert.equal(element('browseOtherMinutes').textContent, '480m');
assert.match(element('browsePointsNote').textContent, /tracked 480 minutes/i);
assert.equal(card.dataset.status, 'unclassified');
console.log('PASS AUREVA refresh: 8-hour zero-point state is explained as tracked-but-uncredited browsing.');
