'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('../storage');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aureva-storage-test-'));
  const dbPath = path.join(dir, 'data-store.json');
  const installId = '5f82ab4d-31f6-4db8-8e6a-c7ef4fb3c9ab';
  const store = createStore({ dbPath, publicMode:false, snapshotIntervalHours:168, snapshotRetentionDays:365 });
  try {
    await store.init();
    store.db.installations[installId] = {
      tokenHash:'test-hash', createdAt:new Date().toISOString(), updatedAt:new Date().toISOString(),
      consentActive:true, consentAt:new Date().toISOString(), consentVersion:5, submissions:[], feedback:[]
    };
    await store.persist(installId);

    const first = {
      receivedAt:new Date(Date.now() - 8 * 86400000).toISOString(), consentAt:new Date().toISOString(),
      consentVersion:5, format:'aureva-progress-summary-v1', includedStorageKeys:['aurevaState'],
      userData:{ format:'aureva-progress-summary-v1', storage:{ aurevaState:{ plant:{ growthPoints:10 } } } }
    };
    await store.saveDataset(installId, first);
    assert.equal(store.db.installations[installId].snapshotCount, 1, 'first progress summary creates baseline restore point');

    await store.saveDataset(installId, { ...first, receivedAt:new Date().toISOString() });
    assert.equal(store.db.installations[installId].snapshotCount, 1, 'unchanged progress does not create duplicate recovery points');

    const updated = {
      ...first,
      receivedAt:new Date().toISOString(),
      userData:{ format:'aureva-progress-summary-v1', storage:{ aurevaState:{ plant:{ growthPoints:25 } } } }
    };
    await store.saveDataset(installId, updated);
    assert.equal(store.db.installations[installId].snapshotCount, 2, 'changed progress after the interval creates a new recovery point');
    assert.equal((await store.getLatest(installId)).userData.storage.aurevaState.plant.growthPoints, 25);
    const snapshots = await store.listSnapshots(installId, 10);
    assert.equal(snapshots.length, 2);
    assert.equal((await store.getSnapshot(installId, snapshots[0].id)).userData.storage.aurevaState.plant.growthPoints, 25);
    store.db.installations[installId].snapshots.push({ id:'legacy-full', receivedAt:new Date().toISOString(), format:'aureva-user-dataset-v3', userData:{ storage:{ aurevaState:{ profile:{ routineNotes:'old-private-note' } } } } });
    await store.persist(installId);
    assert.equal(store.db.installations[installId].snapshots.some(item=>item.format==='aureva-user-dataset-v3'), false, 'progress-summary migration removes legacy full-data restore snapshots');

    await store.removeInstallation(installId);
    assert.equal(await store.getLatest(installId), null, 'deleting an installation deletes its local current data');
    assert.equal(fs.existsSync(dbPath), true, 'local store remains valid after deletion');

    const publicStore = createStore({ dbPath:path.join(dir, 'public.json'), publicMode:true });
    await assert.rejects(publicStore.init(), /requires DATABASE_URL/, 'public mode must fail closed without PostgreSQL');
    console.log('Backend local storage checks passed.');
  } finally {
    await store.close();
    fs.rmSync(dir, { recursive:true, force:true });
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
