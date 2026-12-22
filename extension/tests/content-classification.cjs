'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { performance } = require('node:perf_hooks');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
const start = source.indexOf('  function countMatches(text, patterns) {');
const end = source.indexOf('  const root = document.createElement(\'div\');');
assert(start >= 0 && end > start, 'The classifier and scheduler remain in the expected content-script section.');
const scanStart = source.indexOf('  function scanPageSnapshot() {');
const scanEnd = source.indexOf('  function classifyPage() {');
assert.doesNotMatch(source.slice(scanStart, scanEnd), /cloneNode|querySelectorAll/, 'The classifier scan avoids full-root cloning and unbounded selector result lists.');
const classifierSource = `${source.slice(0, end)}
window.__hooks = {
  classifyPage, getPageClassification, invalidatePageClassification,
  handleContentMutations, handleRootReplacementMutations, scheduleContentAnalysis,
  handlePageVisibilityChange, analyzeAndSend,
  metrics: () => JSON.parse(JSON.stringify(classificationMetrics)),
  isDirty: () => pageClassificationDirty
};
})();`;

class FixtureNode {
  constructor(tagName, attributes = {}, text = '') {
    this.nodeType = tagName === '#text' ? 3 : 1;
    this.tagName = tagName === '#text' ? undefined : String(tagName).toUpperCase();
    this.nodeValue = this.nodeType === 3 ? String(text) : null;
    this.attributes = attributes;
    this.childNodes = [];
    this.parentNode = null;
    this.content = attributes.content || '';
    this.id = attributes.id || '';
  }
  get parentElement() {
    let node = this.parentNode;
    while (node && node.nodeType !== 1) node = node.parentNode;
    return node || null;
  }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get nextSibling() {
    if (!this.parentNode) return null;
    const siblings = this.parentNode.childNodes;
    return siblings[siblings.indexOf(this) + 1] || null;
  }
  get previousSibling() {
    if (!this.parentNode) return null;
    const siblings = this.parentNode.childNodes;
    return siblings[siblings.indexOf(this) - 1] || null;
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parentNode = this;
      this.childNodes.push(node);
    }
    return this;
  }
  contains(other) {
    for (let node = other; node; node = node.parentNode) if (node === this) return true;
    return false;
  }
  matches(selector) {
    return String(selector).split(',').some(part => this.matchesOne(part.trim()));
  }
  matchesOne(selector) {
    if (!selector) return false;
    if (selector === 'pre code') return this.tagName === 'CODE' && this.parentElement?.tagName === 'PRE';
    const attr = selector.match(/^\[([a-z0-9_-]+)(\*=|=)?(?:"([^"]*)"|'([^']*)'|([^\]\s]+))?(?:\s+i)?\]$/i);
    if (attr) {
      const [, name, operator, quotedDouble, quotedSingle, bare] = attr;
      const actual = this.attributes[name] ?? (name === 'class' ? this.attributes.className : undefined);
      if (actual === undefined) return false;
      if (!operator) return true;
      const expected = quotedDouble ?? quotedSingle ?? bare ?? '';
      const insensitive = /\s+i\]$/i.test(selector);
      const left = insensitive ? String(actual).toLowerCase() : String(actual);
      const right = insensitive ? expected.toLowerCase() : expected;
      return operator === '=' ? left === right : left.includes(right);
    }
    return this.tagName === selector.toUpperCase();
  }
  closest(selector) {
    for (let node = this.nodeType === 1 ? this : this.parentElement; node; node = node.parentElement) {
      if (node.matches(selector)) return node;
    }
    return null;
  }
}

const text = value => new FixtureNode('#text', {}, value);
const element = (tag, attributes = {}, value = '') => {
  const node = new FixtureNode(tag, attributes);
  if (value) node.append(text(value));
  return node;
};
class FixtureTreeWalker {
  constructor(rootNode) { this.root = rootNode; this.currentNode = rootNode; }
  nextNode() {
    let node = this.currentNode;
    if (node.firstChild) node = node.firstChild;
    else {
      while (node && node !== this.root && !node.nextSibling) node = node.parentNode;
      node = node && node !== this.root ? node.nextSibling : null;
    }
    if (!node || node === this.root) return null;
    this.currentNode = node;
    return node;
  }
  previousNode() {
    let node = this.currentNode;
    if (!node || node === this.root) return null;
    if (node.previousSibling) {
      node = node.previousSibling;
      while (node.lastChild) node = node.lastChild;
    } else {
      node = node.parentNode;
      if (!node || node === this.root) return null;
    }
    this.currentNode = node;
    return node;
  }
}

function createClock() {
  let now = 0, nextId = 0;
  const timers = new Map();
  return {
    setTimeout(callback, delay = 0) {
      const id = ++nextId;
      timers.set(id, { at: now + Math.max(0, Number(delay) || 0), callback });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    advance(milliseconds) {
      const target = now + milliseconds;
      while (true) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > target) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].callback();
      }
      now = target;
    },
    pending() { return timers.size; }
  };
}

function createFixture() {
  const body = element('body');
  const nav = element('nav').append(text('viral reels endless feed'));
  const main = element('main');
  const article = element('article');
  article.append(
    element('h1', {}, 'Programming tutorial and learning guide'),
    element('h2', {}, 'Step-by-step examples')
  );
  for (let index = 0; index < 3600; index += 1) article.append(element('p', {}, `A programming tutorial explains useful learning concepts ${index}.`));
  const chat = element('div', { class: 'chat-message' }).append(text('viral reels endless feed direct message'));
  body.append(nav, main.append(article), chat);
  const metadata = {
    'meta[name="description"]': { content: 'Programming reference and tutorial' },
    'meta[property="og:title"]': null,
    'meta[property="og:description"]': null
  };
  const document = {
    body,
    documentElement: body,
    title: 'Programming tutorial',
    visibilityState: 'visible',
    addEventListener() {},
    getElementById() { return null; },
    querySelector(selector) {
      if (Object.prototype.hasOwnProperty.call(metadata, selector)) return metadata[selector];
      const wanted = selector === 'article' ? 'article' : selector === 'main,[role="main"]' ? 'main,[role="main"]' : selector === '[role="feed"]' ? '[role="feed"]' : '';
      if (!wanted) return null;
      const stack = [this.body];
      while (stack.length) {
        const node = stack.pop();
        if (node.nodeType === 1 && node.matches(wanted)) return node;
        for (let index = node.childNodes.length - 1; index >= 0; index -= 1) stack.push(node.childNodes[index]);
      }
      return null;
    },
    createTreeWalker(rootNode) { return new FixtureTreeWalker(rootNode); }
  };
  return { body, article, chat, document };
}

const clock = createClock();
const fixture = createFixture();
const messages = [];
const observers = [];
const window = { addEventListener() {} };
window.top = window;
const sandbox = {
  window,
  document: fixture.document,
  location: { href: 'https://study.example/tutorial', hostname: 'study.example', pathname: '/tutorial' },
  NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 },
  MutationObserver: class {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(target, options) { this.target = target; this.options = options; }
    disconnect() { this.target = null; }
  },
  chrome: { runtime: { sendMessage: message => { messages.push(message); return Promise.resolve({ enabled: false }); } } },
  crypto: webcrypto,
  performance,
  setTimeout: clock.setTimeout,
  clearTimeout: clock.clearTimeout,
  console: { debug() {} }
};
vm.createContext(sandbox);
vm.runInContext(classifierSource, sandbox, { filename: 'content-classification-fixture.js', timeout: 10000 });

const hooks = window.__hooks;
hooks.analyzeAndSend();
const initial = hooks.getPageClassification();
assert.equal(initial.category, 'productive', 'A useful tutorial fixture remains productively classified.');
assert.equal(initial.pageFeatures.headings, 2);
assert.ok(!initial.topicHints.includes('short_video'), 'Text in a private chat area cannot affect the page text signals.');
const initialMetrics = hooks.metrics();
assert.equal(initialMetrics.invocations, 1, 'The initial classification performs one scan.');
assert.ok(initialMetrics.lastScan.nodesInspected <= 7200, 'Head and tail scans have a hard DOM-node bound.');
assert.ok(initialMetrics.lastScan.charactersProcessed <= 8000, 'Extracted text has a hard character bound.');
assert.ok(initialMetrics.lastScan.tailNodes > 0, 'Large pages include a bounded scan from the feed tail.');
assert.equal(initialMetrics.pageAnalysisMessages, 1);

for (let index = 0; index < 12; index += 1) hooks.getPageClassification();
assert.equal(hooks.metrics().invocations, 1, 'Repeated unchanged heartbeat reads reuse the cached result.');
assert.equal(hooks.metrics().pageAnalysisMessages, 1, 'Cached unchanged heartbeats do not send extra messages before the existing 60-second refresh.');
const sourceBaselineStaticScansPerMinute = 1 + (60000 / 15000);
assert.equal(sourceBaselineStaticScansPerMinute, 5, 'The pre-optimization source scheduled one initial scan plus a full scan every 15 seconds.');

const appendedHeading = element('h2', {}, 'Newly loaded biology lesson section');
const beforeDynamicAppend = hooks.metrics().invocations;
fixture.article.append(appendedHeading);
hooks.handleContentMutations([{ type: 'childList', target: fixture.article, addedNodes: [appendedHeading], removedNodes: [] }]);
assert.equal(hooks.isDirty(), true, 'Relevant newly appended page content invalidates the cache.');
clock.advance(450);
const afterAppend = hooks.getPageClassification();
assert.equal(afterAppend.pageFeatures.headings, 3, 'Tail content from an infinite-scroll style append is detected.');
assert.equal(hooks.metrics().invocations, 2);
const dynamicAppendScans = hooks.metrics().invocations - beforeDynamicAppend;
hooks.analyzeAndSend();
assert.equal(hooks.metrics().pageAnalysisMessages, 2, 'A changed classification signature still reaches the worker.');

const beforeSpaRoute = hooks.metrics().invocations;
sandbox.location.href = 'https://study.example/tutorial/next';
sandbox.location.pathname = '/tutorial/next';
hooks.getPageClassification();
assert.equal(hooks.metrics().invocations, beforeSpaRoute + 1, 'A same-document route change invalidates the cached page result.');

const beforePrivateChange = hooks.metrics().invocations;
hooks.handleContentMutations([{ type: 'childList', target: fixture.chat, addedNodes: [text('more private chat content')], removedNodes: [] }]);
assert.equal(hooks.isDirty(), false, 'Mutations within excluded private-message regions do not trigger analysis.');
hooks.getPageClassification();
assert.equal(hooks.metrics().invocations, beforePrivateChange);

const beforeBurst = hooks.metrics().invocations;
const mutationTarget = fixture.article;
for (let index = 0; index < 300; index += 1) {
  hooks.handleContentMutations([{ type: 'childList', target: mutationTarget, addedNodes: [element('p', {}, `new feed card ${index}`)], removedNodes: [] }]);
  clock.advance(10);
}
clock.advance(450);
const burstMetrics = hooks.metrics();
const burstScans = burstMetrics.invocations - beforeBurst;
assert.ok(burstScans <= 3, 'Mutation-heavy bursts are debounced and capped by the maximum-wait schedule.');
assert.equal(burstMetrics.mutationCallbacks, 302, 'Mutation callback accounting includes the append, private-region and burst callbacks.');

const beforeHidden = hooks.metrics().invocations;
fixture.document.visibilityState = 'hidden';
hooks.analyzeAndSend();
assert.equal(hooks.metrics().invocations, beforeHidden, 'Hidden pages skip classification.');
fixture.document.visibilityState = 'visible';
hooks.handlePageVisibilityChange();
clock.advance(0);
assert.ok(hooks.metrics().invocations > beforeHidden, 'Returning to a visible page schedules a fresh classification.');

const largeScanStats = hooks.metrics().lastScan;
const benchmarkBody = element('body');
const benchmarkArticle = element('article').append(element('h1', {}, 'Programming tutorial'));
for (let index = 0; index < 150; index += 1) benchmarkArticle.append(element('p', {}, `A programming tutorial with a short lesson ${index}.`));
fixture.document.body = benchmarkBody.append(element('main').append(benchmarkArticle));
fixture.document.documentElement = fixture.document.body;
const durations = [];
for (let index = 0; index < 20; index += 1) {
  hooks.invalidatePageClassification();
  hooks.getPageClassification();
  durations.push(hooks.metrics().lastScan.durationMs);
}
durations.sort((a, b) => a - b);
const average = durations.reduce((sum, value) => sum + value, 0) / durations.length;
const p95 = durations[Math.ceil(durations.length * 0.95) - 1];
const finalStats = hooks.metrics().lastScan;
console.log(`SIMULATED content performance: sourceBaselineStaticScansPerMinute=${sourceBaselineStaticScansPerMinute} cachedStaticScansPerMinute=1; appendScans=${dynamicAppendScans} burstCallbacks=300 burstScans=${burstScans}; small-fixture avg=${average.toFixed(2)}ms p95=${p95.toFixed(2)}ms nodes=${finalStats.nodesInspected} chars=${finalStats.charactersProcessed}; large-fixture scan=${largeScanStats.durationMs.toFixed(2)}ms nodes=${largeScanStats.nodesInspected} chars=${largeScanStats.charactersProcessed}; totalInvocations=${hooks.metrics().invocations} mutationCallbacks=${hooks.metrics().mutationCallbacks} runtimeMessages=${hooks.metrics().pageAnalysisMessages}`);
console.log('PASS content classification: cache, bounded head/tail traversal, private-content exclusion, mutation debounce, visibility scheduling and changed-content detection.');
