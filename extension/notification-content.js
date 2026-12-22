// AURÉVA 4.0.0 — persistent, actionable in-page interventions.
// Cards collapse into a small dock instead of vanishing before the user notices them.
// They remain dismissible; any blocking action still follows the user's saved protection settings
// or requires the user to press an explicit action button.
(() => {
  if (window.__aurevaNotificationBridgeReady) return;
  window.__aurevaNotificationBridgeReady = true;

  let host = null, dockTimer = null;
  const send = async (type, extra = {}) => chrome.runtime.sendMessage({ type, ...extra });

  function clearTimers() {
    if (dockTimer) clearTimeout(dockTimer);
    dockTimer = null;
  }
  function removeCard() {
    clearTimers();
    if (host?.isConnected) host.remove();
    host = null;
  }
  function showCard(message) {
    if (window.top !== window || !document.documentElement) return;
    removeCard();
    host = document.createElement('div');
    host.id = 'aureva-inpage-notification-host';
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;right:18px;top:18px;width:min(390px,calc(100vw - 36px));';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host{all:initial}*{box-sizing:border-box;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
        .card{padding:16px;border-radius:20px;border:1px solid #454b72;background:linear-gradient(145deg,#191e3b,#272149 65%,#123b45);color:#f4f6ff;box-shadow:0 18px 48px #0508178c;animation:in .22s ease-out;font-size:13px;line-height:1.5}
        header{display:flex;align-items:center;gap:9px;margin-bottom:9px}.mark{width:34px;height:34px;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#6e6bf6,#2ac8ad);font-size:18px;color:#fff;flex:none}
        strong{font-size:14px;line-height:1.3}.close{margin-left:auto;border:0;background:transparent;color:#bdc5e7;font-size:20px;cursor:pointer;padding:0 2px}
        p{margin:0;color:#d0d7f3;font-size:12px}.hint{margin-top:8px;color:#aeb9dc;font-size:10px}
        footer{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}button{border:1px solid transparent;border-radius:12px;padding:9px 11px;font-size:11px;font-weight:800;cursor:pointer;transition:transform .15s,opacity .15s}button:hover{transform:translateY(-1px)}button:disabled{opacity:.6;cursor:wait;transform:none}
        .primary{background:linear-gradient(120deg,#6f73ff,#3ac9bc);color:#080d27}.secondary{background:#323858;color:#e9edff;border-color:#535d87}.tertiary{background:transparent;color:#cbd5f3;border-color:#535d87}.close{border:0}
        .dock{display:none;align-items:center;gap:8px;width:max-content;max-width:100%;padding:5px 9px;border:1px solid #454b72;border-radius:999px;background:#191e3b;color:#f4f6ff;box-shadow:0 12px 36px #0508178c}
        .dock-open{display:flex;align-items:center;gap:9px;border:0;background:transparent;color:#f4f6ff;padding:4px 3px;font-size:12px;font-weight:750}.dock-mark{width:22px;height:22px;display:grid;place-items:center;border-radius:50%;background:#333b67}.dock-close{border:0!important;background:transparent!important;color:#cbd5f3!important;padding:0 2px!important;font-size:17px!important}
        :host([data-minimized="true"]) .card{display:none}:host([data-minimized="true"]) .dock{display:flex}
        @keyframes in{from{opacity:0;transform:translateY(-7px)}to{opacity:1;transform:translateY(0)}}
        @media(prefers-reduced-motion:reduce){.card{animation:none}button{transition:none}}
        @media(max-width:420px){.card{padding:12px}}
      </style>
      <section class="card" role="status" aria-live="polite">
        <header><span class="mark">✦</span><strong></strong><button class="close" type="button" aria-label="Dismiss reminder">×</button></header>
        <p class="message"></p><p class="hint"></p>
        <footer><button class="primary" type="button">Open AURÉVA</button><button class="secondary" type="button">Got it</button><button class="tertiary" type="button" hidden></button></footer>
      </section>
      <div class="dock"><button class="dock-open" type="button"><span class="dock-mark">🌱</span><span class="dock-label">AURÉVA reminder</span><span aria-hidden="true">· Review</span></button><button class="dock-close" type="button" aria-label="Dismiss reminder">×</button></div>`;

    const title = shadow.querySelector('strong');
    const paragraph = shadow.querySelector('.message');
    const primary = shadow.querySelector('.primary');
    const secondary = shadow.querySelector('.secondary');
    const tertiary = shadow.querySelector('.tertiary');
    const dockLabel = shadow.querySelector('.dock-label');
    const hint = shadow.querySelector('.hint');
    const dockOpen = shadow.querySelector('.dock-open');
    title.textContent = String(message?.title || 'A AURÉVA check-in').slice(0, 140);
    paragraph.textContent = String(message?.message || 'Pause for a second and choose your next step.').slice(0, 650);
    dockLabel.textContent = String(message?.title || 'AURÉVA reminder').slice(0, 52);
    hint.textContent = ['distraction', 'doomscroll'].includes(message?.kind)
      ? 'Snoozing hides reminders; your saved page-stop settings still apply.'
      : 'Dismissal quiets this reminder type for a while. Your saved protection settings remain unchanged.';

    const dismiss = async () => {
      try { await send('AUREVA_NOTIFICATION_DISMISSED', { kind: String(message?.kind || 'reminder') }); } catch {}
      removeCard();
    };
    const minimize = () => {
      if (!host || host.hasAttribute('data-minimized')) return;
      host.setAttribute('data-minimized', 'true');
      // Ignored reminders quiet their own type for a short period. The dock remains available.
      void send('AUREVA_NOTIFICATION_MINIMIZED', { kind: String(message?.kind || 'reminder') }).catch(() => {});
    };
    const restore = () => { if (host) host.removeAttribute('data-minimized'); clearTimers(); };
    const configureButton = (button, label, handler) => {
      button.textContent = label;
      button.hidden = false;
      button.addEventListener('click', async () => {
        button.disabled = true;
        try { await handler(); }
        catch (error) { paragraph.textContent = String(error?.message || 'That action could not be completed.'); button.disabled = false; }
      });
    };

    shadow.querySelector('.close').addEventListener('click', dismiss);
    shadow.querySelector('.dock-close').addEventListener('click', event => { event.stopPropagation(); dismiss(); });
    dockOpen.addEventListener('click', restore);

    if (message?.kind === 'agent' && message.agentDecisionId) {
      const decisionId = String(message.agentDecisionId).slice(0, 80);
      configureButton(secondary, 'Not now', async () => { await send('AUREVA_AGENT_FEEDBACK', { decisionId, rating: 'not_now' }); removeCard(); });
      if (message.agentAction === 'suggest_focus') {
        const minutes = [15, 25, 50, 90].includes(Number(message.focusMinutes)) ? Number(message.focusMinutes) : 25;
        configureButton(primary, `Start Focus · ${minutes}m`, async () => {
          const started = await send('AUREVA_START_FOCUS', { durationMinutes: minutes, originDecisionId: decisionId });
          if (!started?.ok) throw new Error(started?.error || 'Focus could not start.');
          await send('AUREVA_AGENT_FEEDBACK', { decisionId, rating: 'helpful' }); removeCard();
        });
      } else {
        configureButton(primary, 'Helpful', async () => { await send('AUREVA_AGENT_FEEDBACK', { decisionId, rating: 'helpful' }); removeCard(); });
      }
    } else if (['distraction', 'doomscroll'].includes(message?.kind)) {
      const minutes = [25, 50, 90].includes(Number(message.focusMinutes)) ? Number(message.focusMinutes) : 25;
      configureButton(primary, `Start Focus · ${minutes}m`, async () => {
        const started = await send('AUREVA_START_FOCUS', { durationMinutes: minutes });
        if (!started?.ok) throw new Error(started?.error || 'Focus could not start.');
        removeCard();
      });
      configureButton(secondary, 'Pause this site · 15m', async () => {
        const paused = await send('AUREVA_PAUSE_CURRENT_SITE', { minutes: 15 });
        if (!paused?.ok) throw new Error(paused?.error || 'This site could not be paused.');
        removeCard();
      });
      configureButton(tertiary, 'Snooze nudges · 10m', async () => {
        const result = await send('AUREVA_SNOOZE_CURRENT_PAGE', { minutes: 10 });
        if (!result?.ok) throw new Error(result?.error || 'Snooze could not be saved.');
        removeCard();
      });
    } else if (message?.kind === 'wellbeing-checkin') {
      configureButton(primary, "I'm okay", async () => { await send('AUREVA_WELLBEING_CHECKIN_ACK', { response: 'acknowledged' }); removeCard(); });
      configureButton(secondary, 'Start 5-minute reset', async () => {
        const result = await send('AUREVA_BREAK_START', { breakType: 'short-reset' });
        if (!result?.ok) throw new Error(result?.error || 'Could not start reset.');
        paragraph.textContent = 'Reset started. Step away from the computer for at least five minutes.';
        primary.disabled = true; secondary.disabled = true;
      });
    } else if (message?.kind === 'wellbeing-break') {
      configureButton(primary, 'Start water + outdoor reset', async () => {
        const result = await send('AUREVA_BREAK_START', { breakType: 'hourly-water-outdoor' });
        if (!result?.ok) throw new Error(result?.error || 'Could not start break.');
        paragraph.textContent = 'Reset started. Step away for five minutes if possible. AURÉVA cannot verify where you went.';
        primary.disabled = true; secondary.disabled = true;
      });
      configureButton(secondary, 'Skip this time', async () => { await send('AUREVA_BREAK_SKIP', { breakId: String(message.breakId || '') }); removeCard(); });
    } else if (message?.kind === 'wellbeing-break-check') {
      configureButton(primary, 'I took it honestly', async () => {
        const result = await send('AUREVA_BREAK_CONFIRM', { breakId: String(message.breakId || '') });
        if (!result?.ok) { paragraph.textContent = result?.error || 'The check could not be verified.'; title.textContent = result?.locked ? 'Strict 60-minute lock activated' : 'Break not verified'; primary.disabled = true; return; }
        paragraph.textContent = result.log?.rewardPending ? 'Break logged. Growth rewards will be processed after Focus ends.' : `Break recorded. ${result.points > 0 ? `You earned ${result.points} growth points.` : 'The daily reward budget may be full.'}`;
        primary.disabled = true; secondary.disabled = true;
      });
      configureButton(secondary, "I wasn't honest", async () => {
        await send('AUREVA_BREAK_ADMIT_LIE', { breakId: String(message.breakId || '') });
        title.textContent = 'Strict 60-minute lock activated';
        paragraph.textContent = 'Garden Guard will remain locked for one hour.';
        primary.disabled = true; secondary.disabled = true;
      });
    } else if (message?.kind === 'wellbeing-lock') {
      configureButton(primary, 'Understood', dismiss); configureButton(secondary, 'Close', dismiss);
    } else {
      configureButton(primary, 'Open AURÉVA', async () => { await send('AUREVA_OPEN_MINI_APP'); removeCard(); });
      configureButton(secondary, 'Got it', dismiss);
    }

    document.documentElement.append(host);
    // Important interventions collapse into a persistent dock rather than disappearing.
    // Other check-ins collapse after a longer window; users can reopen or dismiss them.
    dockTimer = window.setTimeout(minimize, message?.kind === 'wellbeing-break-check' ? 60000 : 18000);
  }

  try {
    chrome.runtime.onMessage.addListener(message => {
      if (message?.type === 'AUREVA_IN_APP_NOTIFICATION') showCard(message);
    });
  } catch (error) {
    console.debug('AURÉVA reminder bridge could not start:', error?.message || error);
  }
})();
