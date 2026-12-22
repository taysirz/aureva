'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;

const ROOT = path.resolve(__dirname, '..');
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const initialState = () => ({
  schemaVersion:25,
  profile:{onboardingComplete:true,routineNotes:'',goalNotes:'',tone:'gentle',dailyObjectives:['Study','Move','Rest'],dailyObjectiveMode:'custom',routineBaseline:{primaryType:'',minutesPerDay:null},routineWindow:{enabled:false}},
  plant:{growthPoints:10,health:70,healthModelVersion:2,plantedAt:new Date().toISOString(),growthDays:0,qualifiedDates:[],milestones:[]},
  lifeGrowth:{activityLog:[],goals:[],rewardLedger:[],activeActivity:null,manualPointsByDay:{},activityAwardedByDay:{},objectiveCompletions:{},dailyTimedMinutes:{},dailyTimedMinutesByType:{},progressBonusDates:{},goalBonusDates:{},dailyVarietyBonusCount:{},weeklyProgressBonusDates:{},metricBonusDates:{}},
  digitalAwareness:{selectedDomains:[],focusSessions:[],remindersEnabled:true,reminderMinutes:20,nudgeAfterMinutes:5,activeFocusSession:null,dailyObjectives:[],integrityLocks:[]},
  digitalProtection:{adBlockEnabled:true,adultSiteBlockingEnabled:false,communityFilterListsEnabled:true,aiToolBlockingEnabled:false,aiContentInterruptionEnabled:true,aiToolDomains:[],customBlockedDomains:[],allowlist:['study.example'],gardenGuardEnabled:false,distractionGuardEnabled:true,distractionEnforcement:'block',distractionThresholdMinutes:5,distractionCooldownMinutes:15,temporaryOverrides:{},temporaryAutoBlocks:{},blockedEvents:[]},
  wellbeing:{selfRating:3,remindersEnabled:true,activeUseDate:null,activeUseSecondsToday:0,breakLog:[],checkInLog:[],deferredGrowthRewards:[],pendingBreak:null},
  browsing:{pageSignals:{},tabSignals:{},siteLearning:{},pageCorrections:{},trackingEnabled:true,pointIntervalMinutes:2,trackingProgress:{domain:null,category:null,seconds:0,lastTickAt:null},dailyActiveMinutes:{},dailyBrowserPoints:{},dailyNetPoints:{},dailyMinutesByCategory:{},pointEvents:[],scrollProgressByTab:{},distractionSession:{domain:null,activeMinutes:0,activeSeconds:0,warned:false,redirected:false,lastTickAt:null}}
});

let store = { aurevaState:initialState() };
let messageListener;
let failNextStateWrite = false;
let stateWrites = 0;
let nextStateReadGate = null;
let nextAdRulesFailureGate = null;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function holdNextStateRead() {
  let releaseRead, markStarted;
  const gate={wait:new Promise(resolve=>{releaseRead=resolve;}),started:new Promise(resolve=>{markStarted=resolve;})};
  gate.release=releaseRead; gate.markStarted=markStarted;
  nextStateReadGate=gate;
  return gate;
}
function failNextAdRulesWhenReleased() {
  let release, markStarted;
  const gate={wait:new Promise(resolve=>{release=resolve;}),started:new Promise(resolve=>{markStarted=resolve;})};
  gate.release=release; gate.markStarted=markStarted;
  nextAdRulesFailureGate=gate;
  return gate;
}
const storage = {
  local:{
    get:async keys=>{
      await wait(6);
      const requested = Array.isArray(keys) ? keys : [keys];
      if (requested.includes('aurevaState') && nextStateReadGate) {
        const gate=nextStateReadGate;
        nextStateReadGate=null;
        gate.markStarted();
        await gate.wait;
      }
      const result = {};
      for (const key of requested) if (Object.prototype.hasOwnProperty.call(store,key)) result[key]=clone(store[key]);
      return result;
    },
    set:async changes=>{
      await wait(8);
      if (Object.prototype.hasOwnProperty.call(changes,'aurevaState')) {
        if (failNextStateWrite) { failNextStateWrite=false; throw new Error('simulated storage failure'); }
        stateWrites++;
      }
      store={...store,...clone(changes)};
    },
    clear:async()=>{await wait(8);store={};}
  },
  onChanged:{addListener:()=>{}}
};
const chrome = {
  storage,
  runtime:{
    id:'state-concurrency-test',
    getURL:file=>`chrome-extension://state-concurrency-test/${file}`,
    onInstalled:{addListener:()=>{}},onStartup:{addListener:()=>{}},
    onMessage:{addListener:listener=>{messageListener=listener;}}
  },
  alarms:{create:()=>{},clear:async()=>true,onAlarm:{addListener:()=>{}}},
  tabs:{query:async()=>[],update:async()=>({}),get:async()=>null},
  windows:{getLastFocused:async()=>({focused:true,id:1})},
  idle:{queryState:async()=>'active'},
  declarativeNetRequest:{
    MAX_NUMBER_OF_DYNAMIC_RULES:30000,
    getDynamicRules:async()=>[],
    updateDynamicRules:async()=>{},
    getEnabledRulesets:async()=>['starter_ad_filter'],
    updateEnabledRulesets:async()=>{
      if (!nextAdRulesFailureGate) return;
      const gate=nextAdRulesFailureGate;
      nextAdRulesFailureGate=null;
      gate.markStarted();
      await gate.wait;
      throw new Error('simulated ad-rule update failure');
    }
  }
};
const sandbox = {
  chrome,crypto,URL,TextEncoder,TextDecoder,AbortSignal,setTimeout,clearTimeout,
  console:{log(){},debug(){},warn(){},error(){}},
  AurevaServiceConfig:{mode:'hosted',endpoint:''},
  importScripts:(...files)=>{
    if (files.includes('data-collection.js')) vm.runInContext(fs.readFileSync(path.join(ROOT,'data-collection.js'),'utf8'),sandbox,{filename:'data-collection.js'});
    if (files.includes('growth-engine.js')) sandbox.AurevaGrowth=require(path.join(ROOT,'growth-engine.js'));
    if (files.includes('domain-utils.js')) sandbox.AurevaDomainUtils=require(path.join(ROOT,'domain-utils.js'));
    if (files.includes('filter-list-updater.js')) sandbox.AurevaFilterListUpdater=require(path.join(ROOT,'filter-list-updater.js'));
    if (files.includes('notification-policy.js')) sandbox.AurevaNotificationPolicy=require(path.join(ROOT,'notification-policy.js'));
    if (files.includes('ai-client.js')) sandbox.AurevaAI={cleanEndpoint:value=>new URL(value||'http://127.0.0.1:8787').origin};
    if (files.includes('visual-image-tools.js')) sandbox.AurevaVisualTools={};
  }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT,'background.js'),'utf8'),sandbox,{filename:'background.js',timeout:5000});

function send(message,sender={url:'chrome-extension://state-concurrency-test/popup.html',frameId:0}) {
  return new Promise((resolve,reject)=>{
    let settled=false;
    const reply=value=>{if(!settled){settled=true;resolve(value);}};
    try { messageListener(message,sender,reply); }
    catch(error) { reject(error); }
    const timeout=setTimeout(()=>{if(!settled)reject(new Error(`Message timed out: ${message.type}`));},5000);
    timeout.unref?.();
  });
}

(async()=>{
  const beforeIndependent = stateWrites;
  const readGate=holdNextStateRead();
  const profilePromise=send({type:'AUREVA_SAVE_PROFILE',profile:{routineNotes:'concurrent profile patch',goalNotes:'',tone:'gentle',dailyObjectives:['Study','Move','Rest'],dailyObjectiveMode:'custom',routineBaseline:{primaryType:'',minutesPerDay:null},routineWindow:{enabled:false}}});
  await readGate.started;
  const trackingPromise=send({type:'AUREVA_SAVE_TRACKING_SETTINGS',enabled:false,pointIntervalMinutes:3});
  readGate.release();
  const [profileReply,trackingReply]=await Promise.all([profilePromise,trackingPromise]);
  assert.equal(profileReply.ok,true);
  assert.equal(trackingReply.ok,true);
  assert.equal(trackingReply.enabled,false);
  assert.equal(trackingReply.pointIntervalMinutes,3);
  assert.equal(trackingReply.state.browsing.pointIntervalMinutes,3,'Tracking response fields remain compatible.');
  assert.equal(store.aurevaState.profile.routineNotes,'concurrent profile patch');
  assert.equal(store.aurevaState.browsing.trackingEnabled,false);
  assert.ok(stateWrites >= beforeIndependent+2,'Each serialized mutation must persist before resolving.');

  const beforePoints=store.aurevaState.plant.growthPoints;
  const distinctObjectiveReplies=await Promise.all([
    send({type:'AUREVA_COMPLETE_OBJECTIVE',key:'parallel-a',activityType:'studying',label:'Study A'}),
    send({type:'AUREVA_COMPLETE_OBJECTIVE',key:'parallel-b',activityType:'studying',label:'Study B'})
  ]);
  assert(distinctObjectiveReplies.every(reply=>reply.ok));
  const earned=distinctObjectiveReplies.reduce((sum,reply)=>sum+(Number(reply.completion?.points)||0),0);
  assert.equal(store.aurevaState.plant.growthPoints,beforePoints+earned,'Concurrent point increments must both reach the latest points balance.');
  assert.ok(store.aurevaState.lifeGrowth.objectiveCompletions[sandbox.localDateKey()]['parallel-a']);
  const objectiveEvent=store.aurevaState.browsing.pointEvents.find(event=>event.source==='objective'&&event.label==='Study A');
  assert.equal(objectiveEvent?.provenance,'self-reported-objective','Objective rewards disclose their user-confirmed origin.');
  assert.equal(store.aurevaState.lifeGrowth.objectiveCompletions[sandbox.localDateKey()]['parallel-a']?.provenance,'self-reported-objective','Objective history retains its point provenance.');

  const beforeDuplicatePoints=store.aurevaState.plant.growthPoints;
  const duplicateReplies=await Promise.all([
    send({type:'AUREVA_COMPLETE_OBJECTIVE',key:'parallel-duplicate',activityType:'exercise',label:'One completion'}),
    send({type:'AUREVA_COMPLETE_OBJECTIVE',key:'parallel-duplicate',activityType:'exercise',label:'One completion'})
  ]);
  assert(duplicateReplies.every(reply=>reply.ok));
  assert.equal(duplicateReplies.filter(reply=>reply.alreadyComplete).length,1,'Only one concurrent completion may award the same objective.');
  assert.equal(store.aurevaState.plant.growthPoints-beforeDuplicatePoints,Math.max(...duplicateReplies.map(reply=>Number(reply.completion?.points)||0)));

  const [protectionA,protectionB]=await Promise.all([
    send({type:'AUREVA_SAVE_PROTECTION',protection:{customBlockedDomains:['block-one.example']}}),
    send({type:'AUREVA_SAVE_PROTECTION',protection:{aiToolBlockingEnabled:true}})
  ]);
  assert(protectionA.ok && protectionB.ok);
  assert.deepEqual(store.aurevaState.digitalProtection.customBlockedDomains,['block-one.example']);
  assert.equal(store.aurevaState.digitalProtection.aiToolBlockingEnabled,true,'Overlapping settings patches must preserve fields committed by the other patch.');

  failNextStateWrite=true;
  const failed=await send({type:'AUREVA_NOTIFICATION_DISMISSED',kind:'reminder'});
  assert.equal(failed.ok,false);
  assert.match(failed.error,/simulated storage failure/);
  const afterFailure=await send({type:'AUREVA_SAVE_TRACKING_SETTINGS',enabled:true,pointIntervalMinutes:5});
  assert.equal(afterFailure.ok,true,'A rejected storage write must not poison the transaction queue.');
  assert.equal(store.aurevaState.browsing.pointIntervalMinutes,5);

  const adFailureGate=failNextAdRulesWhenReleased();
  const failedAdPreference=send({type:'AUREVA_SET_AD_BLOCKING',enabled:false});
  await adFailureGate.started;
  const newerAdPreference=await send({type:'AUREVA_SET_AD_BLOCKING',enabled:true});
  assert.equal(newerAdPreference.ok,true);
  adFailureGate.release();
  const staleAdFailure=await failedAdPreference;
  assert.equal(staleAdFailure.ok,false);
  assert.equal(store.aurevaState.digitalProtection.adBlockEnabled,true,'A late rollback must not undo a newer same-setting change.');

  const denied=await send({type:'AUREVA_DATA_STATE_MUTATION',operation:'configure',payload:{enabled:false,consentAccepted:false}},{url:'https://example.test/',tab:{id:5},frameId:0});
  assert.equal(denied.ok,false,'Web pages cannot submit background-owned collection mutations.');
  const invalid=await send({type:'AUREVA_DATA_STATE_MUTATION',operation:'unrestricted_patch',payload:{aurevaState:{plant:{growthPoints:999999}}}});
  assert.equal(invalid.ok,false,'No generic state patch operation is exposed.');

  const dataContext={
    chrome:{storage, runtime:{sendMessage:message=>send(message,{url:'chrome-extension://state-concurrency-test/popup.html',frameId:0})}},
    crypto,URL,TextEncoder,TextDecoder,console,AurevaServiceConfig:{mode:'hosted',endpoint:''}
  };
  vm.createContext(dataContext);
  vm.runInContext(fs.readFileSync(path.join(ROOT,'data-collection.js'),'utf8'),dataContext,{filename:'external-data-collection.js',timeout:5000});
  const beforeCrossContext=stateWrites;
  const crossContextResult=await dataContext.AurevaData.configure({enabled:false,consentAccepted:false});
  assert.equal(crossContextResult.choice,'keep-local');
  assert.equal(store.aurevaState.profile.dataCollection.choice,'keep-local','UI-context data collection writes must be committed by the background operation handler.');
  assert.equal(stateWrites,beforeCrossContext+1,'One cross-context operation must perform one centrally serialized state write.');

  const resetDenied=await send({type:'AUREVA_RESET_LOCAL_DATA'},{url:'https://example.test/',tab:{id:5},frameId:0});
  assert.equal(resetDenied.ok,false,'Web pages cannot clear extension storage through the background reset operation.');
  store.aurevaState.digitalAwareness.activeFocusSession={strict:true,endsAt:new Date(Date.now()+60000).toISOString()};
  const resetLocked=await send({type:'AUREVA_RESET_LOCAL_DATA'});
  assert.equal(resetLocked.ok,false);
  assert.equal(resetLocked.locked,true,'A strict Focus lock is revalidated by the background before reset.');
  store.aurevaState.digitalAwareness.activeFocusSession=null;
  store.otherLocalKey='remove on reset';
  const beforeReset=stateWrites;
  const reset=await send({type:'AUREVA_RESET_LOCAL_DATA'});
  assert.equal(reset.ok,true);
  assert.equal(stateWrites,beforeReset+1,'Reset persists the new default state before resolving.');
  assert.equal(Object.keys(store).length,1,'The background reset removes prior local storage keys.');
  assert.equal(store.aurevaState.plant.growthPoints,0,'Reset returns the persisted state to its fresh-install defaults.');
  assert.equal(store.aurevaState.schemaVersion,25);

  console.log('PASS  State transactions: independent updates, additive point awards, objective deduplication, patch merging, queue recovery, sender validation, response compatibility, cross-context writes and background-owned reset');
})().catch(error=>{console.error(error);process.exitCode=1;});
