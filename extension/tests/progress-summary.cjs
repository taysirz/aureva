'use strict';
const assert = require('node:assert/strict');
globalThis.AurevaServiceConfig = { mode:'hosted', endpoint:'' };
let savedState = null;
globalThis.chrome = {
  storage:{ local:{ get:async()=>savedState ? {aurevaState:structuredClone(savedState)} : {}, set:async(value)=>{ if (value?.aurevaState) savedState=structuredClone(value.aurevaState); } } },
  runtime:{ sendMessage:async message=>{
    assert.equal(message?.type,'AUREVA_DATA_STATE_MUTATION','data-collection mutations must use the background operation pathway');
    const state=savedState || {};
    const value=globalThis.AurevaData.applyStateMutation(state,message.operation,message.payload);
    savedState=state;
    return { ok:true, value };
  } }
};
globalThis.crypto ||= require('node:crypto').webcrypto;
require('../data-collection.js');
const now = Date.now();
const recent = new Date(now - 3 * 86400000).toISOString();
const today = new Date().toISOString().slice(0,10);
const state = {
  profile:{ routineNotes:'PRIVATE ROUTINE NOTE', goalNotes:'PRIVATE GOAL NOTE', dataCollection:{ installToken:'TOP_SECRET' } },
  plant:{ growthPoints:120, health:88, growthDays:6, plantedAt:recent, qualifiedDates:[today], milestones:[50,100] },
  lifeGrowth:{ activityLog:[{type:'studying',label:'PRIVATE BOOK TITLE',startedAt:recent,endedAt:new Date(now-2*86400000).toISOString(),actualMinutes:35,points:8}] },
  digitalAwareness:{ focusSessions:[{startedAt:recent,endedAt:new Date(now-2*86400000).toISOString(),plannedMinutes:25,actualMinutes:24,privateNote:'NO'}] },
  browsing:{
    dailyMinutesByCategory:{[`${today}:productive`]:42,[`${today}:neutral`]:10,[`${today}:distracting`]:4,'2020-01-01:productive':999,'2026-01-01:secret':12},
    dailyActiveMinutes:{[today]:56},dailyNetPoints:{[today]:3},dailyBrowserPoints:{[today]:2},
    pointEvents:[{source:'objective',category:'studying',activityType:'studying',createdAt:recent,minutes:30,points:5,domain:'private.example',label:'PRIVATE LABEL'},{source:'browser',domain:'private.example',createdAt:recent,minutes:10,points:0}]
  },
  wellbeing:{note:'PRIVATE WELLBEING NOTE'},
  digitalProtection:{customBlockedDomains:['private.example']},
  aiCompanion:{history:[{prompt:'PRIVATE AI CHAT'}],memory:{private:'NO'}},
  extraSecret:'TOP_SECRET'
};
const payload = globalThis.AurevaData.buildPayload(state);
const safeLocalExport = globalThis.AurevaData.sanitizeStoredData({ aurevaAccountSession:{ token:'PRIVATE_SESSION_BEARER', email:'member@example.com', expiresAt:'2030-01-01T00:00:00.000Z' } });
assert.equal(Object.hasOwn(safeLocalExport.aurevaAccountSession, 'token'), false, 'local data export must not include the account session bearer token');
assert.equal(safeLocalExport.aurevaAccountSession.email, 'member@example.com', 'non-secret account metadata may remain in a local export');
assert.equal(payload.format, 'aureva-progress-summary-v1');
assert.equal(payload.scope, 'progress-summary-only');
assert.deepEqual(Object.keys(payload.storage), ['aurevaState']);
assert.deepEqual(Object.keys(payload.storage.aurevaState).sort(), ['browsing','digitalAwareness','lifeGrowth','plant']);
const text = JSON.stringify(payload);
for (const secret of ['PRIVATE ROUTINE NOTE','PRIVATE GOAL NOTE','TOP_SECRET','PRIVATE BOOK TITLE','PRIVATE WELLBEING NOTE','private.example','PRIVATE AI CHAT','PRIVATE LABEL']) assert.equal(text.includes(secret), false, `must not sync ${secret}`);
assert.equal(payload.storage.aurevaState.lifeGrowth.activityLog[0].type, 'studying');
assert.equal(payload.storage.aurevaState.lifeGrowth.activityLog[0].actualMinutes, 35);
assert.equal(Object.hasOwn(payload.storage.aurevaState.lifeGrowth.activityLog[0], 'label'), false);
assert.equal(Object.hasOwn(payload.storage.aurevaState.browsing.pointEvents[0], 'domain'), false);
assert.equal(payload.storage.aurevaState.browsing.pointEvents.length, 1, 'raw browser point events are excluded');
assert.equal(Object.hasOwn(payload.storage.aurevaState.browsing.dailyMinutesByCategory, '2020-01-01:productive'), false);
assert.equal(Object.hasOwn(payload.storage.aurevaState.browsing.dailyMinutesByCategory, '2026-01-01:secret'), false);
const legacy = { profile:{ dataCollection:{ everEnabled:true, consentAt:recent, consentVersion:5 } } };
const normalized = globalThis.AurevaData.normalizeCollection(legacy);
assert.equal(normalized.choiceRecordedAt, recent, 'legacy accepted consent is remembered without a new prompt');
assert.equal(normalized.noticeVersion, 5);
(async()=>{
  const keptLocal = await globalThis.AurevaData.configure({enabled:false,consentAccepted:false});
  assert.equal(keptLocal.choice,'keep-local','the explicit local-only choice is remembered');
  const localChoiceAt = savedState.profile.dataCollection.choiceRecordedAt;
  assert.ok(localChoiceAt,'the local-only decision has a timestamp');
  const accepted = await globalThis.AurevaData.configure({enabled:true,consentAccepted:true});
  assert.equal(accepted.choice,'allow-progress-sync');
  const firstConsentAt = savedState.profile.dataCollection.consentAt;
  const choiceAt = savedState.profile.dataCollection.choiceRecordedAt;
  assert.ok(firstConsentAt && choiceAt,'the first opt-in is recorded locally');
  await globalThis.AurevaData.configure({enabled:true,consentAccepted:true});
  assert.equal(savedState.profile.dataCollection.consentAt,firstConsentAt,'reopening Settings and saving again does not create a new consent timestamp');
  assert.equal(savedState.profile.dataCollection.choiceRecordedAt,choiceAt,'the one-time choice timestamp remains stable');
  const afterReload = globalThis.AurevaData.normalizeCollection(structuredClone(savedState));
  assert.equal(afterReload.consentAt,firstConsentAt,'a reload keeps the same accepted consent');
  assert.equal(afterReload.choiceRecordedAt,choiceAt,'a reload does not show another consent prompt');
  console.log('Extension progress-summary privacy and one-time-choice checks passed.');
})().catch(error=>{ console.error(error); process.exitCode=1; });
