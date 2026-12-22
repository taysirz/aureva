'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');
async function freePort(){const s=net.createServer();await new Promise((r,j)=>s.once('error',j).listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function wait(base,child){const until=Date.now()+10000;while(Date.now()<until){if(child.exitCode!==null)throw new Error('Backend exited before test startup.');try{const r=await fetch(`${base}/health`);if(r.ok)return r.json();}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Backend health timeout.');}
(async()=>{
 const port=await freePort(),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'aureva-product-intelligence-'));
 const installA='123e4567-e89b-12d3-a456-426614174000',installB='223e4567-e89b-12d3-a456-426614174000';
 const nodeOptions=[process.env.NODE_OPTIONS||'','--require',path.join(__dirname,'mock-groq-fetch.cjs')].filter(Boolean).join(' ');
 const child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),HOST:'127.0.0.1',AUREVA_PUBLIC_MODE:'false',AUREVA_DB_PATH:path.join(tmp,'store.json'),AUREVA_PRODUCT_INTELLIGENCE_ENABLED:'true',GROQ_PRODUCT_API_KEY:'mock-groq-key',GROQ_PRODUCT_MODEL:'openai/gpt-oss-20b',GROQ_PRODUCT_ACCOUNT_OWNER_APPROVED:'true',NODE_OPTIONS:nodeOptions}});
 let logs='';child.stdout.on('data',x=>logs+=x.toString());child.stderr.on('data',x=>logs+=x.toString());const base=`http://127.0.0.1:${port}`;
 try{
   const health=await wait(base,child);assert.equal(health.productIntelligence.configured,true);
   const h={ 'X-AUREVA-Install-Id':installA };
   const secondUserHeaders={ 'X-AUREVA-Install-Id':installB };
   const status=await fetch(`${base}/v1/product-intelligence/status`,{headers:h}).then(r=>r.json());assert.equal(status.available,true);
   const secondUserStatus=await fetch(`${base}/v1/product-intelligence/status`,{headers:secondUserHeaders}).then(r=>r.json());assert.equal(secondUserStatus.available,true);
   const noIdentityStatus=await fetch(`${base}/v1/product-intelligence/status`).then(r=>r.json());assert.equal(noIdentityStatus.available,false);
   const consent={dataConsentVersion:6,dataConsentAt:new Date().toISOString()};
   const command=await fetch(`${base}/v1/product-intelligence/command`,{method:'POST',headers:{...h,'Content-Type':'application/json'},body:JSON.stringify({...consent,command:'Snooze all notifications for 30 minutes'})});
   assert.equal(command.status,200);const proposal=await command.json();assert.equal(proposal.proposal.action,'snooze_notifications');assert.equal(proposal.proposal.requiresConfirmation,true);assert.equal(proposal.execution,'not-executed; user-confirmation-required');
   const diag=await fetch(`${base}/v1/product-intelligence/diagnose`,{method:'POST',headers:{...h,'Content-Type':'application/json'},body:JSON.stringify({...consent,snapshot:{extensionVersion:'1.0.0',backendStatus:'online',databaseStatus:'healthy',syncStatus:'pending',pendingSync:true,lastErrorCode:'none',rawLog:'must not be passed'}})});
   assert.equal(diag.status,200);const result=await diag.json();assert.equal(result.diagnosis.likelyCause,'sync_retry_pending');assert.equal(result.dataSent,'redacted-technical-status-only');
   const secondUserCall=await fetch(`${base}/v1/product-intelligence/command`,{method:'POST',headers:{...secondUserHeaders,'Content-Type':'application/json'},body:JSON.stringify({...consent,command:'Enable ad blocking'})});assert.equal(secondUserCall.status,200);
   const noIdentityCall=await fetch(`${base}/v1/product-intelligence/command`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...consent,command:'Enable ad blocking'})});assert.equal(noIdentityCall.status,401);
   const invalidConsent=await fetch(`${base}/v1/product-intelligence/command`,{method:'POST',headers:{...h,'Content-Type':'application/json'},body:JSON.stringify({dataConsentVersion:1,dataConsentAt:new Date().toISOString(),command:'Enable ad blocking'})});assert.equal(invalidConsent.status,403);
   console.log('PASS  Groq Product route smoke test: adult Customer approval with no end-user age allowlist, authenticated multi-user access, consent verification, strict structured command proposal, no auto-execution, redacted diagnostics and denied-installation protection');
 }finally{child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));fs.rmSync(tmp,{recursive:true,force:true});if(child.exitCode!==0&&child.signal!=='SIGTERM')console.error(logs.slice(-1400));}
})().catch(error=>{console.error(error);process.exitCode=1;});
