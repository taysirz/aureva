'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const api = async (path, body) => {
    const response = await fetch(`${location.origin}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body || {}), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) throw new Error(data.error || `Account service returned HTTP ${response.status}.`);
    return data;
  };
  function cleanTokenFromUrl() {
    const url = new URL(location.href);
    url.searchParams.delete('token');
    history.replaceState(null, '', url.pathname);
  }
  async function start() {
    const path = location.pathname;
    const token = new URLSearchParams(location.search).get('token') || '';
    if (path.endsWith('/verify')) {
      $('pageTitle').textContent = 'Your email, confirmed.';
      $('pageIntro').textContent = 'AURÉVA is checking the secure link you received.';
      $('verifyPanel').hidden = false;
      try {
        if (!token) throw new Error('This verification link is missing or has expired.');
        const result = await api('/v1/account/verify', { token });
        $('verifyStatus').textContent = `Email verified for ${result.account?.email || 'your AURÉVA account'}. You can now sign in in the extension.`;
      } catch (error) { $('verifyStatus').textContent = error.message; }
      finally { cleanTokenFromUrl(); }
      return;
    }
    if (path.endsWith('/reset')) {
      $('pageTitle').textContent = 'A fresh start.';
      $('pageIntro').textContent = 'Choose a new password for your AURÉVA account.';
      $('resetPanel').hidden = false;
      $('resetPanel').addEventListener('submit', async event => {
        event.preventDefault();
        const password = $('newPassword').value;
        if (password !== $('confirmPassword').value) { $('resetStatus').textContent = 'Those passwords do not match.'; return; }
        const button = $('resetPanel').querySelector('button'); button.disabled = true;
        try {
          if (!token) throw new Error('This reset link is missing or has expired.');
          const result = await api('/v1/account/reset-password', { token, password });
          $('resetStatus').textContent = result.message || 'Password updated. Sign in again in AURÉVA.';
          $('newPassword').value = ''; $('confirmPassword').value = '';
          cleanTokenFromUrl();
        } catch (error) { $('resetStatus').textContent = error.message; }
        finally { button.disabled = false; }
      });
      if (!token) $('resetStatus').textContent = 'This reset link is missing or has expired.';
      return;
    }
    $('pageTitle').textContent = 'Welcome to your AURÉVA account.';
    $('pageIntro').textContent = 'Account settings, sign-in and linked devices are managed inside the AURÉVA extension.';
    $('genericPanel').hidden = false;
  }
  start().catch(error => { const status = $('verifyStatus') || $('resetStatus'); if (status) status.textContent = error.message; });
})();
