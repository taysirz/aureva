/* AURÉVA service connection. The distributed package ships disconnected.
 * Configure only after the matching AURÉVA backend has passed staging acceptance.
 * Never place API keys, database URLs, owner tokens or signing secrets here.
 */
(() => {
  'use strict';
  const mode = 'hosted'; // 'local' only for development.
  const apiBaseUrl = 'https://aureva-api-og1y.onrender.com';
  const localDefault = 'http://127.0.0.1:8787';
  const cleanUrl = apiBaseUrl.trim().replace(/\/$/, '');
  const configured = mode === 'local' || /^https:\/\//i.test(cleanUrl);
  globalThis.AurevaServiceConfig = Object.freeze({
    mode,
    endpoint: configured ? (mode === 'local' ? localDefault : cleanUrl) : '',
    defaultEndpoint: configured ? (mode === 'local' ? localDefault : cleanUrl) : '',
    configured,
    isHosted: mode === 'hosted'
  });
})();
