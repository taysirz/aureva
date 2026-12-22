'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

async function freePort() {
  const server=net.createServer();
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
function waitForExit(child, timeoutMs=5000) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.kill('SIGKILL');reject(new Error('Server process did not exit in time.'));},timeoutMs);
    child.once('exit',(code,signal)=>{clearTimeout(timer);resolve({code,signal});});
    child.once('error',error=>{clearTimeout(timer);reject(error);});
  });
}

(async()=>{
  const backendDir=path.resolve(__dirname,'..');
  const envFile=path.join(backendDir,'.env');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'aureva-server-start-'));
  const port=await freePort();
  let child=null;
  try {
    fs.writeFileSync(envFile,[
      'HOST=127.0.0.1',`PORT=${port}`,'AUREVA_PUBLIC_MODE=false',`AUREVA_DB_PATH=${path.join(temp,'local.json')}`,
      'AI_PROVIDER=local','LOCAL_OLLAMA_URL=http://127.0.0.1:1','AUREVA_ALLOWED_ORIGINS=chrome-extension://*'
    ].join('\n'));
    child=spawn(process.execPath,['server.js'],{cwd:backendDir,stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH || '/usr/bin:/bin'}});
    let output=''; child.stdout.on('data',b=>output+=b.toString()); child.stderr.on('data',b=>output+=b.toString());
    const base=`http://127.0.0.1:${port}`;
    let health=null, lastError=null;
    for(let i=0;i<60;i++){
      if(child.exitCode!==null) break;
      try { const r=await fetch(`${base}/health`,{signal:AbortSignal.timeout(1000)}); health=await r.json(); break; }
      catch(error){lastError=error;await new Promise(resolve=>setTimeout(resolve,100));}
    }
    assert.ok(health,`Local backend did not become ready. ${lastError?.message || ''}\n${output}`);
    assert.equal(health.release,'1.0.0','health response reports the packaged release');
    assert.equal(health.storage,'json','local development runs with the local JSON store');
    assert.equal(health.mode,'development');
    child.kill('SIGTERM');
    const exit=await waitForExit(child);
    assert.equal(exit.code,0,'local server shuts down cleanly');
    child=null;

    const publicPort=await freePort();
    const blocked=spawn(process.execPath,['server.js'],{cwd:backendDir,stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH || '/usr/bin:/bin',HOST:'127.0.0.1',PORT:String(publicPort),AUREVA_PUBLIC_MODE:'true',AUREVA_TOKEN_SECRET:'a'.repeat(64),AUREVA_OWNER_ADMIN_TOKEN:'b'.repeat(64)}});
    let blockedOutput=''; blocked.stdout.on('data',b=>blockedOutput+=b.toString()); blocked.stderr.on('data',b=>blockedOutput+=b.toString());
    const blockedExit=await waitForExit(blocked,5000);
    assert.equal(blockedExit.code,1,'public server refuses to start without DATABASE_URL');
    assert.match(blockedOutput,/requires DATABASE_URL/i,'public startup explains the PostgreSQL requirement');
    console.log('PASS  Server startup: .env is loaded automatically, local health endpoint reports AURÉVA first-release metadata, local shutdown is clean, and public mode refuses startup without PostgreSQL.');
  } finally {
    if(child && child.exitCode===null){child.kill('SIGTERM');await waitForExit(child).catch(()=>{});}
    try { fs.unlinkSync(envFile); } catch {}
    fs.rmSync(temp,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
