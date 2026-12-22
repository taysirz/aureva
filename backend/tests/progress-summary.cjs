'use strict';
const assert = require('node:assert/strict');
const { FORMAT, sanitizeProgressSummary } = require('../progress-summary');
const now = new Date().toISOString();
const day = now.slice(0,10);
const valid = {
  format:FORMAT, scope:'progress-summary-only', exportedAt:now, includedStorageKeys:['aurevaState'],
  storage:{aurevaState:{
    plant:{growthPoints:10,health:90,growthDays:2,plantedAt:now,qualifiedDates:[day],milestones:[10]},
    lifeGrowth:{activityLog:[{type:'reading',startedAt:now,endedAt:now,actualMinutes:20,points:4}]},
    digitalAwareness:{focusSessions:[{startedAt:now,endedAt:now,plannedMinutes:25,actualMinutes:25}]},
    browsing:{dailyMinutesByCategory:{[`${day}:productive`]:40},dailyActiveMinutes:{[day]:40},dailyNetPoints:{[day]:1},dailyBrowserPoints:{[day]:1},pointEvents:[{source:'objective',category:'reading',activityType:'reading',createdAt:now,minutes:20,points:4}]}
  }}
};
const cleaned=sanitizeProgressSummary(valid);
const olderPlantStart=structuredClone(valid); olderPlantStart.storage.aurevaState.plant.plantedAt='2020-01-01T00:00:00.000Z';
assert.equal(sanitizeProgressSummary(olderPlantStart).storage.aurevaState.plant.plantedAt,'2020-01-01T00:00:00.000Z','the original plant start date is a durable milestone and may predate the rolling 90-day activity window');
assert.equal(cleaned.format, FORMAT);
assert.deepEqual(cleaned.includedStorageKeys,['aurevaState']);
assert.equal(cleaned.storage.aurevaState.lifeGrowth.activityLog[0].type,'reading');
const withPrivateNotes=structuredClone(valid);
withPrivateNotes.storage.aurevaState.profile={goalNotes:'private'};
assert.throws(()=>sanitizeProgressSummary(withPrivateNotes), /unsupported field/);
const withDomain=structuredClone(valid);
withDomain.storage.aurevaState.browsing.domain='private.example';
assert.throws(()=>sanitizeProgressSummary(withDomain), /unsupported field/);
const wrongScope=structuredClone(valid); wrongScope.scope='complete-dataset';
assert.throws(()=>sanitizeProgressSummary(wrongScope), /minimal AURÉVA progress-summary/);
const badCategory=structuredClone(valid); badCategory.storage.aurevaState.browsing.dailyMinutesByCategory[`${day}:private.example`]=10;
assert.throws(()=>sanitizeProgressSummary(badCategory), /invalid date\/category/);
const tooOld=structuredClone(valid); tooOld.storage.aurevaState.lifeGrowth.activityLog[0].startedAt='2020-01-01T00:00:00.000Z'; tooOld.storage.aurevaState.lifeGrowth.activityLog[0].endedAt='2020-01-01T00:20:00.000Z';
assert.throws(()=>sanitizeProgressSummary(tooOld), /last 90 days/);
console.log('Backend progress-summary strict-schema checks passed.');
