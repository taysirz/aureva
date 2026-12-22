#!/usr/bin/env node
'use strict';
require('../load-env').loadEnvFile();

const databaseUrl=String(process.env.AUREVA_DATABASE_URL || process.env.DATABASE_URL || '').trim();
if(!databaseUrl){
  console.error('DATABASE_URL (or AUREVA_DATABASE_URL) is not configured. This check is for the deployed PostgreSQL service.');
  process.exit(2);
}

(async()=>{
  const {Pool}=require('pg');
  const pool=new Pool({
    connectionString:databaseUrl,
    max:1,
    connectionTimeoutMillis:10000,
    idleTimeoutMillis:5000,
    ssl:process.env.AUREVA_DATABASE_SSL==='false'?false:(process.env.AUREVA_DATABASE_SSL==='true'?{rejectUnauthorized:false}:undefined)
  });
  try{
    await pool.query('SELECT 1');
    const tables=await pool.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema=current_schema()
        AND table_name = ANY($1::text[])
    `,[['aureva_installations','aureva_user_data','aureva_user_snapshots']]);
    const present=new Set(tables.rows.map(row=>row.table_name));
    const required=['aureva_installations','aureva_user_data','aureva_user_snapshots'];
    const missing=required.filter(name=>!present.has(name));
    if(missing.length) throw new Error(`Missing required AURÉVA tables: ${missing.join(', ')}. Deploy/restart the backend so its safe schema initializer can create them.`);
    const counts=await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM aureva_installations) AS installations,
        (SELECT COUNT(*)::int FROM aureva_user_data) AS current_datasets,
        (SELECT COUNT(*)::int FROM aureva_user_snapshots) AS recovery_snapshots
    `);
    const index=await pool.query(`
      SELECT 1 FROM pg_indexes
      WHERE schemaname=current_schema() AND indexname='aureva_user_snapshots_install_time_idx'
      LIMIT 1
    `);
    if(!index.rows.length) throw new Error('Missing recovery-snapshot index aureva_user_snapshots_install_time_idx. Restart the backend to run its schema initializer.');
    const row=counts.rows[0]||{};
    console.log('PASS  Render PostgreSQL is reachable.');
    console.log(`PASS  Required AURÉVA tables exist: ${required.join(', ')}.`);
    console.log(`INFO  Stored rows: ${Number(row.installations||0)} installations, ${Number(row.current_datasets||0)} current datasets, ${Number(row.recovery_snapshots||0)} recovery snapshots.`);
    console.log('PASS  Recovery-snapshot index exists. No data was modified.');
  }finally{
    await pool.end();
  }
})().catch(error=>{
  console.error(`PostgreSQL verification failed: ${String(error?.message||error).replace(/postgres(?:ql)?:\/\/\S+/gi,'[database URL]').slice(0,500)}`);
  process.exitCode=1;
});
