'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const css = read('aureva-shell.css');

for (const name of ['popup.html', 'miniapp.html', 'dashboard.html']) {
  const html = read(name);
  assert.match(html, /<link rel="stylesheet" href="aureva-shell\.css">/, `${name} loads the shared stable shell last`);
  assert.ok(fs.existsSync(path.join(root, 'aureva-shell.css')), 'shared shell stylesheet exists');
}

assert.match(css, /--aureva-shell-max:\s*1180px/, 'full-app max width is a single shared design token');
assert.match(css, /--aureva-content-max:\s*1180px/, 'content column max width is a single shared design token');
assert.match(css, /html\.dashboard-mode #app\.app,[\s\S]*?html\.miniapp-tab-mode #app\.app[\s\S]*?width:\s*100% !important;[\s\S]*?max-width:\s*var\(--aureva-shell-max\) !important;/, 'dashboard and mini-app share one fixed-width shell');
assert.match(css, /html\.dashboard-mode #app > main,[\s\S]*?html\.miniapp-tab-mode #app > main[\s\S]*?width:\s*100% !important;[\s\S]*?max-width:\s*var\(--aureva-content-max\) !important;/, 'all tabs share one fixed-width content column');
assert.match(css, /#app > main > \.screen\.active[\s\S]*?display:\s*block !important;[\s\S]*?width:\s*100% !important;[\s\S]*?max-width:\s*100% !important;/, 'active section fills the fixed content column');
assert.match(css, /#app > \.bottom-nav[\s\S]*?width:\s*100% !important/, 'bottom navigation follows the fixed shell width');
assert.match(css, /html:not\(\.dashboard-mode\):not\(\.miniapp-tab-mode\) #app\.app[\s\S]*?width:\s*410px !important;[\s\S]*?max-width:\s*410px !important;/, 'toolbar popup retains a fixed compact width');


const miniLayout = fs.readFileSync(path.join(root, 'miniapp-layout.css'), 'utf8');
assert.match(miniLayout, /html\.miniapp-tab-mode\s*\{[\s\S]*?overflow-y:\s*auto !important;/, 'the document root is the sole vertical scroll owner');
assert.match(miniLayout, /html\.miniapp-tab-mode body\s*\{[\s\S]*?overflow-y:\s*visible !important;/, 'body is not a second scroll container');
assert.match(miniLayout, /#app > main\s*\{[\s\S]*?overflow-y:\s*visible !important;/, 'main does not create a nested scrollbar');
assert.doesNotMatch(miniLayout, /scrollbar-gutter:\s*stable/, 'no reserved scrollbar gutter creates artificial empty space on the right');
assert.match(miniLayout, /#app > main[\s\S]*?max-width:\s*100% !important;/, 'mini-app main uses the available viewport width');
assert.match(miniLayout, /#app > main > \.screen,\s*html\.miniapp-tab-mode #app > main > \.screen\.active[\s\S]*?width:\s*100% !important;[\s\S]*?max-width:\s*100% !important;/, 'every section shares the same full content width');
assert.match(miniLayout, /\.plant-hero \.balance\s*\{[\s\S]*?flex-flow:\s*row nowrap !important;/, 'growth score remains on one line');
assert.match(miniLayout, /\.plant-hero \.balance span\s*\{[\s\S]*?white-space:\s*nowrap !important;[\s\S]*?overflow-wrap:\s*normal !important;/, 'growth point label cannot split mid-word');
assert.match(miniLayout, /\.outside-main\s*\{[\s\S]*?display:\s*grid !important;[\s\S]*?grid-template-columns:\s*42px minmax\(58px, \.72fr\) minmax\(0, 1\.28fr\)/, 'weather card reserves a flexible text column');
assert.match(miniLayout, /\.outside-main \.weather-tip\s*\{[\s\S]*?min-width:\s*0 !important;[\s\S]*?word-break:\s*normal !important;[\s\S]*?overflow-wrap:\s*break-word !important;/, 'weather text wraps at word boundaries without clipping');
assert.match(miniLayout, /@media \(max-width:\s*360px\)[\s\S]*?\.outside-main \.weather-tip\s*\{[\s\S]*?grid-column:\s*1 \/ -1 !important;/, 'weather guidance moves to a full-width row on very narrow screens');
assert.match(miniLayout, /#app > \.bottom-nav\s*\{[\s\S]*?grid-template-columns:\s*repeat\(5, minmax\(0, 1fr\)\)/, 'all five bottom tabs retain equal available widths');
assert.match(miniLayout, /#app > \.bottom-nav \.nav-item small\s*\{[\s\S]*?font-size:\s*clamp\(9px, 2\.7vw, 10\.5px\) !important;[\s\S]*?white-space:\s*nowrap !important;/, 'bottom navigation labels are compact and single-line');
assert.match(css, /--aureva-content-max:\s*1180px/, 'the content width token matches the outer shell');

console.log('PASS AURÉVA stable shell: fixed app width, shared content width and section-independent navigation across popup, mini-app and dashboard.');
