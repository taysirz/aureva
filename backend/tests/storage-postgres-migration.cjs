'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('../storage');

class FakePool {
  constructor() { this.installations = new Map(); this.datasets = new Map(); this.snapshots = []; this.nextId = 1; }
  async connect() { return this; }
  release() {}
  async end() {}
  async query(sql, params = []) {
    const q = String(sql).replace(/\s+/g, ' ').trim().toLowerCase();
    const rows = [];
    if (q === 'select 1' || q.startsWith('create table') || q.startsWith('create index') || ['begin','commit','rollback'].includes(q)) return { rows, rowCount:0 };
    if (q.startsWith('select pg_advisory_xact_lock')) return { rows, rowCount:0 };
    if (q === 'select * from aureva_installations') {
      return { rows:[...this.installations.values()].map(r => ({...r})), rowCount:this.installations.size };
    }
    if (q.startsWith('select install_id, count(*)::int as count from aureva_user_snapshots group by install_id')) {
      const counts = new Map(); for (const row of this.snapshots) counts.set(row.install_id, (counts.get(row.install_id)||0)+1);
      return { rows:[...counts].map(([install_id,count])=>({install_id,count})), rowCount:counts.size };
    }
    if (q.startsWith('select install_id, consent_active, consent_at, consent_version from aureva_installations')) {
      const r=this.installations.get(params[0]); return { rows:r?[{install_id:r.install_id,consent_active:r.consent_active,consent_at:r.consent_at,consent_version:r.consent_version}]:[], rowCount:r?1:0 };
    }
    if (q.startsWith('select install_id as "installid", token_hash as "tokenhash"')) {
      const r=this.installations.get(params[0]); return {rows:r?[{installId:r.install_id,tokenHash:r.token_hash,createdAt:r.created_at,updatedAt:r.updated_at,consentActive:r.consent_active,consentAt:r.consent_at,consentVersion:r.consent_version,consentRevokedAt:r.consent_revoked_at}]:[],rowCount:r?1:0};
    }
    if (q.startsWith('insert into aureva_installations')) {
      const [install_id,token_hash,created_at,updated_at,consent_active,consent_at,consent_version,consent_revoked_at]=params;
      this.installations.set(install_id,{install_id,token_hash,created_at:new Date(created_at),updated_at:new Date(updated_at),consent_active,consent_at:consent_at?new Date(consent_at):null,consent_version,consent_revoked_at:consent_revoked_at?new Date(consent_revoked_at):null});
      return { rows:[], rowCount:1 };
    }
    if (q.startsWith('update aureva_installations set updated_at=$2')) {
      const r=this.installations.get(params[0]); if(r)r.updated_at=new Date(params[1]); return {rows:[],rowCount:r?1:0};
    }
    if (q.startsWith('select revision_hash from aureva_user_data')) {
      const r=this.datasets.get(params[0]); return {rows:r?[{revision_hash:r.revision_hash}]:[],rowCount:r?1:0};
    }
    if (q.startsWith('insert into aureva_user_data')) {
      const [install_id,received_at,consent_at,consent_version,format,included_storage_keys,user_data,revision_hash]=params;
      this.datasets.set(install_id,{install_id,received_at:new Date(received_at),consent_at:consent_at?new Date(consent_at):null,consent_version,format,included_storage_keys:JSON.parse(included_storage_keys),user_data:JSON.parse(user_data),revision_hash});
      return {rows:[],rowCount:1};
    }
    if (q.startsWith('update aureva_user_data set received_at=$2')) {
      const r=this.datasets.get(params[0]); if(r){r.received_at=new Date(params[1]);if(params[2])r.consent_at=new Date(params[2]);if(params[3])r.consent_version=params[3];} return {rows:[],rowCount:r?1:0};
    }
    if (q.startsWith('select received_at, revision_hash from aureva_user_snapshots')) {
      const items=this.snapshots.filter(r=>r.install_id===params[0]).sort((a,b)=>b.received_at-a.received_at || b.id-a.id);
      return {rows:items.slice(0,1).map(r=>({received_at:r.received_at,revision_hash:r.revision_hash})),rowCount:Math.min(1,items.length)};
    }
    if (q.startsWith('insert into aureva_user_snapshots')) {
      const [install_id,received_at,consent_at,consent_version,format,included_storage_keys,user_data,revision_hash]=params;
      if (!q.includes('where not exists') || !this.snapshots.some(r=>r.install_id===install_id && r.received_at.getTime()===new Date(received_at).getTime() && r.revision_hash===revision_hash)) {
        this.snapshots.push({id:this.nextId++,install_id,received_at:new Date(received_at),consent_at:consent_at?new Date(consent_at):null,consent_version,format,included_storage_keys:JSON.parse(included_storage_keys),user_data:JSON.parse(user_data),revision_hash});
      }
      return {rows:[],rowCount:1};
    }
    if (q.startsWith('delete from aureva_user_snapshots where install_id=$1 and format<>$2')) {
      const before=this.snapshots.length; this.snapshots=this.snapshots.filter(r=>r.install_id!==params[0] || r.format===params[1]); return {rows:[],rowCount:before-this.snapshots.length};
    }
    if (q.startsWith('delete from aureva_user_snapshots where install_id=$1 and received_at < now()')) {
      const before=this.snapshots.length, cutoff=Date.now()-Number(params[1])*86400000; this.snapshots=this.snapshots.filter(r=>r.install_id!==params[0] || r.received_at.getTime()>=cutoff); return {rows:[],rowCount:before-this.snapshots.length};
    }
    if (q.startsWith('select count(*)::int as count from aureva_user_snapshots where install_id=$1')) {
      const count=this.snapshots.filter(r=>r.install_id===params[0]).length; return {rows:[{count}],rowCount:1};
    }
    if (q.startsWith('select received_at as "receivedat", consent_at as "consentat", consent_version as "consentversion", format, included_storage_keys as "includedstoragekeys", user_data as "userdata" from aureva_user_data')) {
      const r=this.datasets.get(params[0]); return {rows:r?[{receivedAt:r.received_at,consentAt:r.consent_at,consentVersion:r.consent_version,format:r.format,includedStorageKeys:r.included_storage_keys,userData:r.user_data}]:[],rowCount:r?1:0};
    }
    if (q.startsWith('select id::text as id, received_at as "receivedat", format from aureva_user_snapshots')) {
      const items=this.snapshots.filter(r=>r.install_id===params[0]).sort((a,b)=>b.received_at-a.received_at).slice(0,params[1]); return {rows:items.map(r=>({id:String(r.id),receivedAt:r.received_at,format:r.format})),rowCount:items.length};
    }
    if (q.startsWith('select id::text as id, received_at as "receivedat", consent_at as "consentat", consent_version as "consentversion", format, included_storage_keys as "includedstoragekeys", user_data as "userdata" from aureva_user_snapshots')) {
      const r=this.snapshots.find(r=>r.install_id===params[0] && String(r.id)===String(params[1])); return {rows:r?[{id:String(r.id),receivedAt:r.received_at,consentAt:r.consent_at,consentVersion:r.consent_version,format:r.format,includedStorageKeys:r.included_storage_keys,userData:r.user_data}]:[],rowCount:r?1:0};
    }
    if (q.startsWith('select 1')) return {rows:[{ '?column?':1 }],rowCount:1};
    throw new Error(`FakePool does not implement SQL: ${q}`);
  }
}

(async () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aureva-pg-migration-test-'));
  const dbPath=path.join(dir,'data-store.json');
  const installId='b8ad3d61-5cc9-4a65-b682-9a68e7f41d70';
  const now=Date.now();
  const oldSubmission=(points,daysAgo)=>({receivedAt:new Date(now-daysAgo*86400000).toISOString(),consentAt:new Date(now-180*86400000).toISOString(),consentVersion:4,format:'aureva-user-dataset-v3',includedStorageKeys:['aurevaState'],userData:{format:'aureva-user-dataset-v3',storage:{aurevaState:{plant:{growthPoints:points,privateOldNote:'legacy private data'}}}}});
  const legacy={installations:{[installId]:{
    tokenHash:'legacy-token-hash',createdAt:new Date(now-200*86400000).toISOString(),updatedAt:new Date(now-2*86400000).toISOString(),
    consentActive:false,consentAt:new Date(now-180*86400000).toISOString(),consentVersion:4,consentRevokedAt:new Date(now-10*86400000).toISOString(),
    submissions:[oldSubmission(10,14),oldSubmission(20,2)],
    snapshots:[{...oldSubmission(5,30),id:'old-snapshot-1',revisionHash:'legacy-hash'}],feedback:[]
  }},feedback:[]};
  fs.writeFileSync(dbPath,JSON.stringify(legacy));
  const pool=new FakePool();
  const store=createStore({dbPath,databaseUrl:'postgres://fake/dg',publicMode:true,snapshotIntervalHours:168,snapshotRetentionDays:365,PoolClass:class extends FakePool { constructor(){return pool;} }});
  try {
    await store.init();
    assert.equal(store.backend,'postgresql');
    const installation=await store.getInstallation(installId);
    assert.equal(installation.consentActive,false,'revoked consent remains revoked during migration');
    assert.equal(installation.tokenHash,'legacy-token-hash');
    const latest=await store.getLatest(installId);
    assert.equal(latest.userData.storage.aurevaState.plant.growthPoints,20,'latest previously uploaded data is preserved');
    const snapshots=await store.listSnapshots(installId,10);
    assert.ok(snapshots.length>=2,'older legacy snapshot/history is imported');
    assert.ok(fs.readdirSync(dir).some(name=>name.startsWith('data-store.json.pre-postgres-') && name.endsWith('.bak')),'original JSON store is retained as a dated migration backup');
    await assert.rejects(
      store.saveDataset(installId,{receivedAt:new Date().toISOString(),consentAt:new Date().toISOString(),consentVersion:5,format:'aureva-progress-summary-v1',includedStorageKeys:['aurevaState'],userData:{format:'aureva-progress-summary-v1',scope:'progress-summary-only',exportedAt:new Date().toISOString(),includedStorageKeys:['aurevaState'],storage:{aurevaState:{}}}}),
      /consent is no longer active/,
      'ordinary public writes remain blocked after revoked consent; only the migration path preserves historical records'
    );
    console.log('PASS  PostgreSQL migration: missing installation rows are created safely, latest JSON data and legacy snapshots are imported, revoked consent remains revoked, source backup is retained, and normal writes still require active consent');
  } finally {
    await store.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
