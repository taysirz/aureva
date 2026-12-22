'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const css = read('aureva-mvp.css');
const popupCss = read('popup.css');
const miniCss = read('miniapp-layout.css');
const dashboardCss = read('dashboard.css');

for (const name of ['popup.html', 'miniapp.html', 'dashboard.html']) {
  const html = read(name);
  const polishAt = html.indexOf('aureva-polish.css');
  const mvpAt = html.indexOf('aureva-mvp.css');
  assert.ok(mvpAt > polishAt && polishAt >= 0, `${name} loads the unified MVP layer last`);
  assert.match(html, /href="aureva-mvp\.css"/, `${name} loads the shared presentation stylesheet`);
  assert.doesNotMatch(html, /id="openProductIntelligenceProvider"/, `${name} does not expose provider tooling in the consumer UI`);

  // Named processing destinations are retained only inside the explicit, expanded data-sharing disclosure.
  const everydayUi = html.replace(/<details class="data-consent-details">[\s\S]*?<\/details>/i, '');
  assert.doesNotMatch(everydayUi, /\b(?:Ollama|Groq|Gemini|Qwen)\b/i, `${name} does not promote provider names in everyday product UI`);
  assert.match(html, /<details class="data-consent-details">/, `${name} keeps the expanded data-sharing disclosure`);
  assert.match(html, /configured external AI processor \(currently Ollama\)/i, `${name} keeps the actual processing recipient disclosed`);
}

for (const token of ['#18243A', '#8F91C9', '#C7B8E8', '#F0D59B', '#F5F2EC', '#F7EAF0']) {
  assert.ok(css.toUpperCase().includes(token.toUpperCase()), `MVP presentation palette includes ${token}`);
}
assert.match(css, /font-size:\s*14px\s*!important/i, 'base type is no longer compact 10px UI text');
assert.match(css, /--aureva-control-height:\s*46px/i, 'touch controls have a 44px design target');
assert.match(css, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,1fr\)\)/, 'care actions have room for readable labels');
assert.match(css, /overflow-wrap:\s*break-word/i, 'long text can wrap without forcing arbitrary mid-word breaks');
assert.doesNotMatch(css + popupCss + miniCss + dashboardCss, /overflow-wrap:\s*anywhere|word-break:\s*break-all/i, 'arbitrary mid-word splitting rules are removed');
assert.match(css, /prefers-reduced-motion:\s*reduce/i, 'transitions respect reduced-motion preferences');
assert.match(css, /data-aureva-theme="dark"/, 'Dusk remains supported by the same design system');
assert.doesNotMatch(popupCss + miniCss + dashboardCss, /color-scheme:\s*dark|#111427|#101326|#202441/i, 'obsolete midnight-glass overrides no longer compete with the shared theme');
assert.match(css, /main \.screen \.eyebrow \{ font-size: 11px/, 'eyebrow labels are no longer rendered at 9–10px');
assert.match(css, /button:not\(\.icon-btn\):not\(\.mini-icon-btn\)[\s\S]*?min-height: 44px/, 'regular controls use the larger 44px target');

const popup = read('popup.html');
assert.match(popup, /AURÉVA Powerhouse/, 'the user-facing service is branded as AURÉVA Powerhouse');
assert.match(popup, /Check connection/, 'connection check uses product language');
const script = read('popup.js');
assert.doesNotMatch(script, /openProductIntelligenceProvider/, 'consumer popup no longer contains a provider-tool shortcut');
assert.doesNotMatch(script, /Thinking with local Qwen|Local Qwen|Ollama Cloud|Local Ollama/, 'routine status copy does not name model providers');
console.log('PASS AURÉVA MVP presentation: unified styles, readable type, larger controls, responsive wrapping, branded status copy and explicit provider disclosure.');
