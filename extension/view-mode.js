/* AURÉVA: CSP-safe view mode bootstrap. No inline script or eval. */
(() => {
  'use strict';
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'dashboard') {
      document.documentElement.classList.add('dashboard-mode');
    }
  } catch (error) {
    // Keep the standard popup usable if query parsing is unavailable.
  }
})();
