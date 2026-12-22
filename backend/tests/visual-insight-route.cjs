'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');

async function freePort(){
  const server=net.createServer();
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
async function waitForHealth(base, child){
  const deadline=Date.now()+10000;
  while(Date.now()<deadline){
    if(child.exitCode!==null) throw new Error('Test backend exited before startup.');
    try { const response=await fetch(`${base}/health`); if(response.ok)return response.json(); } catch {}
    await new Promise(r=>setTimeout(r,100));
  }
  throw new Error('Test backend did not become healthy in time.');
}
(async()=>{
  const port=await freePort();
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'aureva-gemini-route-'));
  const allowed='123e4567-e89b-12d3-a456-426614174000';
  const mock=path.join(__dirname,'mock-visual-insight-fetch.cjs');
  const nodeOptions=[process.env.NODE_OPTIONS || '', '--require', mock].filter(Boolean).join(' ');
  const child=spawn(process.execPath,['server.js'],{
    cwd:path.resolve(__dirname,'..'),stdio:['ignore','pipe','pipe'],
    env:{...process.env,PORT:String(port),HOST:'127.0.0.1',AUREVA_PUBLIC_MODE:'false',AUREVA_DB_PATH:path.join(temp,'store.json'),
      AUREVA_VISUAL_INSIGHT_ENABLED:'true',GEMINI_ADULT_ONLY:'true',GEMINI_ACCOUNT_OWNER_APPROVED:'true',GEMINI_API_KEY:'test-key-not-used',GEMINI_ALLOWED_INSTALL_IDS:allowed,NODE_OPTIONS:nodeOptions}
  });
  let logs=''; child.stdout.on('data',x=>logs+=x.toString()); child.stderr.on('data',x=>logs+=x.toString());
  const base=`http://127.0.0.1:${port}`;
  try {
    const health=await waitForHealth(base,child);
    assert.equal(health.visualInsight.configured,true);
    const allowedStatus=await fetch(`${base}/v1/visual-insight/status`,{headers:{'X-AUREVA-Install-Id':allowed}}).then(r=>r.json());
    assert.equal(allowedStatus.available,true);
    const deniedStatus=await fetch(`${base}/v1/visual-insight/status`,{headers:{'X-AUREVA-Install-Id':'223e4567-e89b-12d3-a456-426614174000'}}).then(r=>r.json());
    assert.equal(deniedStatus.available,false);
    const rejected=await fetch(`${base}/v1/visual-insight/visual-inspect`,{
      method:'POST',headers:{'Content-Type':'application/json','X-AUREVA-Install-Id':allowed},
      body:JSON.stringify({dataConsentVersion:5,dataConsentAt:new Date().toISOString(),task:'describe',image:{mimeType:'image/svg+xml',data:'PHN2Zz48L3N2Zz4='}})
    });
    assert.equal(rejected.status,415,'Unsupported image types must be rejected before contacting Google');
    const validImage=Buffer.from([137,80,78,71,13,10,26,10,0]).toString('base64');
    const successful=await fetch(`${base}/v1/visual-insight/visual-inspect`,{
      method:'POST',headers:{'Content-Type':'application/json','X-AUREVA-Install-Id':allowed},
      body:JSON.stringify({dataConsentVersion:5,dataConsentAt:new Date().toISOString(),task:'explain-diagram',image:{mimeType:'image/png',data:validImage}})
    });
    assert.equal(successful.status,200,'A valid, approved visual request should receive the mocked Gemini response');
    const successBody=await successful.json();
    assert.equal(successBody.provider,'visual-insight');
    assert.equal(successBody.result,undefined,'Structured visual fields are returned at the top level');
    assert.equal(successBody.contentType,'diagram');
    assert.equal(successBody.storedByProvider,false);
    const deniedRequest=await fetch(`${base}/v1/visual-insight/visual-inspect`,{
      method:'POST',headers:{'Content-Type':'application/json','X-AUREVA-Install-Id':'223e4567-e89b-12d3-a456-426614174000'},
      body:JSON.stringify({dataConsentVersion:5,dataConsentAt:new Date().toISOString(),task:'describe',image:{mimeType:'image/png',data:'iVBORw0KGgoA'}})
    });
    assert.equal(deniedRequest.status,403,'Installations outside the adult allowlist must be blocked');
    console.log('PASS  AURÉVA Visual Insight route smoke test: admin-approved adult allowlist, unapproved installation denial, unsupported MIME rejection, and successful mocked visual-image interaction');
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve=>child.once('exit',resolve));
    fs.rmSync(temp,{recursive:true,force:true});
    if(child.exitCode!==0 && child.signal!=='SIGTERM') console.error(logs.slice(-1000));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
