'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

assert.equal(manifest.name, 'AURÉVA — Personal Growth & Digital Wellbeing');
assert.match(manifest.version, /^\d+\.\d+\.\d+$/, 'Chrome requires an internal numeric manifest version');
for (const htmlName of ['popup.html', 'miniapp.html', 'dashboard.html', 'product-intelligence.html', 'visual-insight.html', 'visual-insight-confirm.html']) {
  const html = fs.readFileSync(path.join(root, htmlName), 'utf8');
  assert.doesNotMatch(html, /AURÉVA\s+v?\d+\.\d+\.\d+/i, `${htmlName} does not show a version in product branding`);
}
const serviceConfig = fs.readFileSync(path.join(root, 'service-config.js'), 'utf8');
assert.match(serviceConfig, /const apiBaseUrl = '';\s*const localDefault/,'the distributed package must not point at an unverified service');
assert.doesNotMatch(serviceConfig, /aureva-beta\.onrender\.com/i,'an unverified host must not receive AURÉVA data');
for (const key of ['icon16.png', 'icon32.png', 'icon48.png', 'icon128.png']) {
  assert.ok(fs.existsSync(path.join(root, key)), `manifest icon exists: ${key}`);
}
for (const entry of manifest.content_scripts ?? []) {
  for (const file of entry.js ?? []) assert.ok(fs.existsSync(path.join(root, file)), `content script exists: ${file}`);
  for (const file of entry.css ?? []) assert.ok(fs.existsSync(path.join(root, file)), `content stylesheet exists: ${file}`);
}
for (const group of manifest.web_accessible_resources ?? []) {
  for (const file of group.resources ?? []) assert.ok(fs.existsSync(path.join(root, file)), `web accessible resource exists: ${file}`);
}
for (const ruleSet of manifest.declarative_net_request?.rule_resources ?? []) {
  assert.ok(fs.existsSync(path.join(root, ruleSet.path)), `rule set exists: ${ruleSet.path}`);
}
for (const htmlName of ['popup.html', 'miniapp.html', 'dashboard.html']) {
  const html = fs.readFileSync(path.join(root, htmlName), 'utf8');
  assert.match(html, /aureva-theme\.css/, `${htmlName} loads AURÉVA theme`);
  assert.match(html, /aureva-refresh\.css/, `${htmlName} loads the AURÉVA refresh layer`);
  assert.match(html, /aureva-mvp\.css/, `${htmlName} loads the shared AURÉVA finishing layer`);
  assert.match(html, /aureva-refresh\.js/, `${htmlName} loads the points/weather renderer`);
  assert.match(html, /aureva-theme\.js/, `${htmlName} loads AURÉVA preference logic`);
  const localAssets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(x => x[1]);
  for (const asset of localAssets) {
    assert.ok(!/^https?:\/\//i.test(asset), `${htmlName} does not remotely load executable/style asset ${asset}`);
    assert.ok(fs.existsSync(path.join(root, asset)), `${htmlName} referenced asset exists: ${asset}`);
  }
}
console.log('PASS AURÉVA package integrity: manifest resources, toolbar icons, local assets and theme wiring');
