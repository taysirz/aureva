// AURÉVA inherited core 4.0.0 — conservative cosmetic ad-slot cleanup.
// Network blocking remains in declarativeNetRequest. This file only collapses common,
// unmistakably labelled ad containers that remain after their requests are blocked.
(() => {
  'use strict';
  if (globalThis.__aurevaCosmeticAdsReady) return;
  globalThis.__aurevaCosmeticAdsReady = true;

  const STYLE_ID = 'aureva-cosmetic-ad-rules';
  const SELECTORS = [
    'ins.adsbygoogle',
    '[data-ad]',
    '[data-ad-slot]',
    '[data-ad-unit]',
    '[data-ad-container]',
    '[aria-label="Advertisement" i]',
    '[aria-label="Advertising" i]',
    '[data-ad-client]',
    '[data-google-query-id]',
    '[id^="google_ads_iframe"]',
    '[id^="div-gpt-ad"]',
    '[id^="ad-container-"]',
    '[class~="ad-container"]',
    '[class~="advertisement"]',
    '[class*="ad-slot-"]',
    'iframe[src*="doubleclick.net"]',
    'iframe[src*="googlesyndication.com"]',
    'iframe[src*="adservice.google.com"]',
    'iframe[src*="amazon-adsystem.com"]',
    'iframe[src*="adnxs.com"]',
    'iframe[src*="adform.net"]',
    'iframe[src*="taboola.com"]',
    'iframe[src*="outbrain.com"]'
  ];
  const css = SELECTORS.map(selector => `html[data-aureva-ad-blocking="on"] ${selector}`).join(',') + ` {
    display: none !important;
    visibility: hidden !important;
    width: 0 !important;
    height: 0 !important;
    min-width: 0 !important;
    min-height: 0 !important;
    max-width: 0 !important;
    max-height: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
    overflow: hidden !important;
  }
  html[data-aureva-ad-blocking="on"] [data-aureva-ad-placeholder="true"],
  html[data-aureva-ad-blocking="on"] [data-ad-placeholder] { display:none !important; }`;

  function setEnabled(enabled) {
    const root = document.documentElement;
    if (!root) return;
    if (enabled) {
      root.setAttribute('data-aureva-ad-blocking', 'on');
      if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = css;
        (document.head || root).append(style);
      }
    } else {
      root.removeAttribute('data-aureva-ad-blocking');
      document.getElementById(STYLE_ID)?.remove();
    }
  }

  async function refresh() {
    try {
      const { aurevaState } = await chrome.storage.local.get('aurevaState');
      setEnabled(aurevaState?.digitalProtection?.adBlockEnabled !== false);
    } catch {
      // Fail open if settings cannot be read; request-level rules remain the primary filter.
      setEnabled(false);
    }
  }

  refresh();
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.aurevaState) refresh();
    });
  } catch {}
})();
