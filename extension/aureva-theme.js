/* AURÉVA appearance preference. Stores only a visual preference in extension-local storage. */
(() => {
  'use strict';
  const KEY = 'aurevaTheme';
  const valid = new Set(['light', 'dark', 'system']);
  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let preference = 'light';

  function apply(value) {
    preference = valid.has(value) ? value : 'light';
    const isDark = preference === 'dark' || (preference === 'system' && Boolean(media?.matches));
    document.documentElement.dataset.aurevaTheme = isDark ? 'dark' : 'light';
    document.documentElement.dataset.aurevaPreference = preference;
    const select = document.getElementById('aurevaTheme');
    if (select && select.value !== preference) select.value = preference;
  }

  async function save(value) {
    const next = valid.has(value) ? value : 'light';
    apply(next);
    try {
      if (globalThis.chrome?.storage?.local) await chrome.storage.local.set({ [KEY]: next });
    } catch (error) {
      console.warn('AURÉVA could not save the appearance preference:', error);
    }
  }

  async function init() {
    try {
      const stored = globalThis.chrome?.storage?.local
        ? await chrome.storage.local.get({ [KEY]: 'light' })
        : { [KEY]: 'light' };
      apply(stored[KEY]);
    } catch (error) {
      apply('light');
      console.warn('AURÉVA appearance preference could not be loaded:', error);
    }
    const select = document.getElementById('aurevaTheme');
    select?.addEventListener('change', () => save(select.value));
    if (media?.addEventListener) media.addEventListener('change', () => {
      if (preference === 'system') apply('system');
    });
  }

  if (globalThis.chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[KEY]) apply(changes[KEY].newValue);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
