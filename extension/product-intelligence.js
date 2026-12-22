(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = { available:false, proposal:null };
  const consent = async () => {
    const { aurevaState = {} } = await chrome.storage.local.get('aurevaState');
    const dc = aurevaState.profile?.dataCollection || {};
    if (dc.enabled !== true || !dc.consentAt || Number(dc.consentVersion) !== Number(globalThis.AurevaData?.CONSENT_VERSION || 5)) throw new Error('Enable progress sync and hosted AURÉVA AI in Settings first.');
    return { dataConsentVersion: Number(dc.consentVersion), dataConsentAt: dc.consentAt, installId:dc.installId, state:aurevaState };
  };
  const post = async (path, body) => {
    const response = await globalThis.AurevaAI.request(path, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
    return data;
  };
  const message = (text, bad=false) => { $('pageMessage').textContent=text; $('pageMessage').style.color=bad?'#a13e32':'#286b49'; };
  async function loadStatus() {
    const card=$('statusCard');
    try {
      const response=await globalThis.AurevaAI.request('/v1/product-intelligence/status');
      const data=await response.json().catch(()=>({}));
      if(!response.ok || data.ok!==true) throw new Error(data.error || `Status unavailable (HTTP ${response.status}).`);
      state.available=data.available===true;
      card.classList.toggle('ready',state.available); card.classList.toggle('blocked',!state.available);
      $('statusTitle').textContent=state.available?'Product Intelligence is available':'Product Intelligence is not available';
      $('statusText').textContent=state.available?'AURÉVA Powerhouse is ready for product commands and technical diagnostics.':(data.reason||'The service administrator has not enabled this capability for this installation.');
    } catch(error) {
      state.available=false; card.classList.add('blocked');
      $('statusTitle').textContent='Product Intelligence is unavailable'; $('statusText').textContent=error.message||'Could not check AURÉVA Powerhouse availability.';
    }
  }
  const actionLabels = proposal => {
    const p=proposal;
    switch(p.action){
      case 'snooze_notifications': return `Snooze all AURÉVA notifications for ${p.minutes} minutes`;
      case 'set_distraction_threshold': return `Set distraction intervention threshold to ${p.thresholdMinutes} active minutes`;
      case 'set_distraction_enforcement': return `Set distraction intervention style to “${p.enforcement}”`;
      case 'enable_ad_blocking': return 'Enable ad and tracker blocking';
      case 'enable_adult_protection': return 'Enable adult-site protection';
      case 'enable_wellbeing_reminders': return 'Enable wellbeing reminders';
      default: return 'No settings change proposed';
    }
  };
  async function prepareCommand() {
    const command=$('commandInput').value.trim();
    if(command.length<3) throw new Error('Write a little more about the setting you want to change.');
    $('prepareCommand').disabled=true; $('proposalCard').classList.add('hidden'); message('Preparing a proposal…');
    try {
      const c=await consent();
      const data=await post('/v1/product-intelligence/command',{command,dataConsentVersion:c.dataConsentVersion,dataConsentAt:c.dataConsentAt});
      const proposal=data.proposal;
      state.proposal=proposal;
      $('proposalSummary').textContent=proposal.summary;
      $('proposalReason').textContent=proposal.rationale;
      $('proposalAction').textContent=actionLabels(proposal);
      $('applyProposal').classList.toggle('hidden',!proposal.requiresConfirmation || proposal.action==='none');
      $('proposalCard').classList.remove('hidden');
      message('Proposal prepared. Nothing has changed yet.');
    } finally { $('prepareCommand').disabled=false; }
  }
  async function applyProposal() {
    const p=state.proposal;
    if(!p || p.requiresConfirmation!==true || p.action==='none') throw new Error('There is no actionable proposal to apply.');
    if(!confirm(`${actionLabels(p)}?\n\nAURÉVA will apply this setting locally on this installation.`)) return;
    $('applyProposal').disabled=true;
    try {
      const result=await chrome.runtime.sendMessage({type:'AUREVA_GROQ_PRODUCT_APPLY_PROPOSAL',action:p.action,minutes:p.minutes,thresholdMinutes:p.thresholdMinutes,enforcement:p.enforcement});
      if(!result?.ok) throw new Error(result?.error||'AURÉVA could not apply this setting.');
      message(result.message||'Setting applied.'); $('proposalCard').classList.add('hidden'); state.proposal=null;
    } finally { $('applyProposal').disabled=false; }
  }
  function errorCode(value) {
    const text=String(value||'').toLowerCase();
    if(!text)return 'none';
    if(/429|rate.?limit|quota/.test(text))return 'quota';
    if(/401|403|token|auth/.test(text))return 'authentication';
    if(/consent|sharing/.test(text))return 'consent';
    if(/database|postgres|storage/.test(text))return 'database';
    if(/timeout|timed out|abort/.test(text))return 'provider_timeout';
    if(/ollama|groq|gemini|provider|model/.test(text))return 'provider_unavailable';
    if(/network|fetch|offline|connect/.test(text))return 'network';
    if(/sync|revision|hash/.test(text))return 'sync_conflict';
    return 'unknown';
  }
  async function runDiagnostics() {
    $('runDiagnostics').disabled=true; $('diagnosticCard').classList.add('hidden'); message('Collecting minimal technical status…');
    try {
      const c=await consent();
      let health=null, backendStatus='offline';
      try {
        const response=await globalThis.AurevaAI.request('/health');
        if(response.ok){health=await response.json();backendStatus='online';}
      } catch {}
      const dc=c.state.profile?.dataCollection||{}, ai=c.state.aiCompanion||{};
      const lastSync=Date.parse(String(dc.lastSyncedAt||''));
      const syncAge=Number.isFinite(lastSync)?Math.max(0,Math.round((Date.now()-lastSync)/60000)):null;
      const lastError=dc.lastSyncError||ai.lastError||'';
      const snapshot={
        extensionVersion:chrome.runtime.getManifest().version,
        backendStatus,
        databaseStatus:health?.databaseHealthy===true?'healthy':health?.storage==='postgresql'?'unavailable':'unknown',
        syncStatus:dc.enabled!==true?'disabled':lastError?'failed':dc.lastSyncedAt?'synced':'pending',
        lastSyncAgeMinutes:syncAge,
        pendingSync:Boolean(lastError)||!dc.lastSyncedAt,
        aiStatus:health?.aiConfigured===true?'ready':health?.ok?'unavailable':'unknown',
        lastErrorCode:errorCode(lastError||ai.lastError||'')
      };
      const data=await post('/v1/product-intelligence/diagnose',{snapshot,dataConsentVersion:c.dataConsentVersion,dataConsentAt:c.dataConsentAt});
      const d=data.diagnosis;
      $('diagnosticSummary').textContent=d.summary;
      $('diagnosticSeverity').textContent=d.severity.replace('_',' ').toUpperCase();
      $('diagnosticSeverity').className=`severity ${d.severity}`;
      $('diagnosticCause').textContent=`Likely cause: ${d.likelyCause.replaceAll('_',' ')}. This is an AI-assisted explanation, not a guaranteed diagnosis.`;
      $('diagnosticChecks').replaceChildren(...d.nextChecks.map(item=>{const li=document.createElement('li');li.textContent=item;return li;}));
      $('diagnosticCard').classList.remove('hidden'); message('Technical analysis complete. No settings were changed.');
    } finally { $('runDiagnostics').disabled=false; }
  }
  $('commandInput').addEventListener('input',()=>{$('commandCount').textContent=`${$('commandInput').value.length} / 1000`;});
  $('prepareCommand').addEventListener('click',()=>prepareCommand().catch(error=>message(error.message,true)));
  $('applyProposal').addEventListener('click',()=>applyProposal().catch(error=>message(error.message,true)));
  $('discardProposal').addEventListener('click',()=>{state.proposal=null;$('proposalCard').classList.add('hidden');message('Proposal discarded. No settings were changed.');});
  $('runDiagnostics').addEventListener('click',()=>runDiagnostics().catch(error=>message(error.message,true)));
  loadStatus();
})();
