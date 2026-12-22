// AURÉVA 4.0 — local, explicit-marker mature-content guard.
// It does not classify images or read/upload page text. It reacts only to explicit site labels
// or structured rating metadata, and only blurs a bounded card—not an entire page.
(() => {
  'use strict';
  if (globalThis.__aurevaMatureContentGuardReady) return;
  globalThis.__aurevaMatureContentGuardReady = true;

  const STYLE_ID = 'aureva-mature-content-guard-style';
  const MAX_PER_PAGE = 30;
  const EXCLUDED = 'body,html,nav,header,footer,aside,form,[role="navigation"],[role="log"],[role="textbox"],[contenteditable="true"],[class*="chat" i],[id*="chat" i],[class*="message" i],[id*="message" i],#aureva-floating-widget,#aureva-inpage-notification-host,#aureva-ai-content-interruption-root';
  const RATING_METADATA = '[itemprop="contentRating"]';
  const STRUCTURED = [
    '[data-nsfw="true" i]', '[data-nsfw="1" i]', '[data-content-rating="adult" i]',
    '[data-content-rating="mature" i]', '[data-rating="r18" i]',
    '[data-sensitive-content="adult" i]', '[data-mature-content="true" i]',
    '[data-age-rating="adult" i]', '[data-age-rating="18+" i]', '[data-maturity-rating="adult" i]',
    '[data-rating="rta-5042-1996-1400-1577-rta" i]', '[data-rating="r18" i]',
    '[class~="nsfw"]', '[id*="nsfw" i]'
  ].join(',');
  const policy = globalThis.AUREVAAdultContentPolicy;
  const isAdultLabel = value => policy?.isExplicitAdultLabel ? policy.isExplicitAdultLabel(value) : /^(?:nsfw|18\+|r18\+?|mature|adult|adult content|explicit content)$/i.test(String(value || '').trim());

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      [data-aureva-mature-guarded="true"] { filter: blur(18px) !important; pointer-events: none !important; user-select: none !important; }
      [data-aureva-mature-guard-notice="true"] { box-sizing:border-box; margin:4px 0 12px; padding:9px 12px; border:1px solid #b7791f; border-radius:10px; background:#251c13; color:#ffe2a8; font:600 12px/1.45 system-ui,sans-serif; }
    `;
    (document.head || document.documentElement).append(style);
  }
  function explicitMarker(node) {
    if (!node || node.nodeType !== 1 || node.closest(EXCLUDED)) return false;
    if (node.matches(STRUCTURED)) return true;
    if (node.matches(RATING_METADATA)) {
      const rating = node.getAttribute('content') || node.getAttribute('aria-label') || node.textContent;
      if (isAdultLabel(rating)) return true;
    }
    const values = [node.getAttribute('aria-label'), node.getAttribute('title'), node.getAttribute('alt'), node.getAttribute('content'), node.textContent];
    return values.some(isAdultLabel);
  }
  function safeCard(marker) {
    let node = marker;
    for (let depth = 0; node && depth < 7; depth += 1, node = node.parentElement) {
      if (node === document.body || node === document.documentElement || node.matches(EXCLUDED)) return null;
      let candidate = false;
      try {
        candidate = node.matches('figure,article,[role="article"],[role="figure"],[data-testid*="post" i],[data-testid*="media" i],[class*="post-card" i],[class*="media-card" i],[class*="content-card" i]');
      } catch {}
      const rect = node.getBoundingClientRect?.();
      const textLength = String(node.innerText || node.textContent || '').trim().length;
      if (candidate && rect && rect.width > 0 && rect.height > 0 && rect.width * rect.height < window.innerWidth * window.innerHeight * 0.85 && (textLength < 12000)) return node;
    }
    return null;
  }
  function guard(marker) {
    const target = safeCard(marker);
    if (!target || target.dataset.aurevaMatureGuarded === 'true') return false;
    target.dataset.aurevaMatureGuarded = 'true';
    if (target.hasAttribute('aria-label')) target.dataset.aurevaPreviousAriaLabel = target.getAttribute('aria-label');
    target.setAttribute('aria-label', 'Mature content hidden by AURÉVA');
    const notice = document.createElement('div');
    notice.dataset.aurevaMatureGuardNotice = 'true';
    notice.setAttribute('role', 'note');
    notice.textContent = '🛡️ Mature content hidden by AURÉVA · This site explicitly labelled the item.';
    target.insertAdjacentElement('afterend', notice);
    return true;
  }
  function clearGuards() {
    document.querySelectorAll('[data-aureva-mature-guarded="true"]').forEach(node => {
      node.removeAttribute('data-aureva-mature-guarded');
      if (Object.prototype.hasOwnProperty.call(node.dataset, 'aurevaPreviousAriaLabel')) { node.setAttribute('aria-label', node.dataset.aurevaPreviousAriaLabel); delete node.dataset.aurevaPreviousAriaLabel; }
      else node.removeAttribute('aria-label');
    });
    document.querySelectorAll('[data-aureva-mature-guard-notice="true"]').forEach(node => node.remove());
  }
  let enabled = false, scanQueued = false, lastScanAt = 0, scanTimer = null;
  async function refreshSetting() {
    try {
      const { aurevaState } = await chrome.storage.local.get('aurevaState');
      enabled = aurevaState?.digitalProtection?.adultSiteBlockingEnabled !== false;
      if (!enabled) { clearGuards(); return; }
      ensureStyle(); scan();
    } catch { enabled = false; clearGuards(); }
  }
  function scan() {
    if (!enabled || scanQueued || !document.documentElement) return;
    const delay = Math.max(0, 900 - (Date.now() - lastScanAt));
    if (delay > 0) {
      if (!scanTimer) scanTimer = setTimeout(() => { scanTimer = null; scan(); }, delay);
      return;
    }
    scanQueued = true;
    Promise.resolve().then(() => {
      scanQueued = false;
      lastScanAt = Date.now();
      let count = document.querySelectorAll('[data-aureva-mature-guarded="true"]').length;
      if (count >= MAX_PER_PAGE) return;
      const seen = new Set();
      for (const selector of [STRUCTURED, RATING_METADATA, 'span,small,strong,em,figcaption,[aria-label],[title]']) {
        let nodes = [];
        try { nodes = Array.from(document.querySelectorAll(selector)).slice(0, 500); } catch {}
        for (const node of nodes) {
          if (seen.has(node)) continue;
          seen.add(node);
          if (explicitMarker(node) && guard(node) && ++count >= MAX_PER_PAGE) return;
        }
      }
    });
  }
  refreshSetting();
  const observer = new MutationObserver(() => scan());
  try { observer.observe(document.documentElement, { childList: true, subtree: true }); } catch {}
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.aurevaState) refreshSetting();
    });
  } catch {}
})();
