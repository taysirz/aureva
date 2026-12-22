'use strict';
const assert = require('node:assert/strict');
const { mergeProgressSummaries } = require('../account-service');

const today = new Date().toISOString().slice(0, 10);
const recentA = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
const recentB = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const summary = ({ growthPoints, activeMinutes, productiveMinutes, activity }) => ({
  format: 'aureva-progress-summary-v1',
  scope: 'progress-summary-only',
  exportedAt: new Date().toISOString(),
  includedStorageKeys: ['aurevaState'],
  storage: { aurevaState: {
    plant: { growthPoints, health: 80, growthDays: 4, plantedAt: recentA, qualifiedDates: [today], milestones: [50] },
    lifeGrowth: { activityLog: activity ? [{ type: 'studying', startedAt: recentA, endedAt: recentB, actualMinutes: 30, points: 5 }] : [] },
    digitalAwareness: { focusSessions: [] },
    browsing: {
      dailyMinutesByCategory: { [`${today}:productive`]: productiveMinutes },
      dailyActiveMinutes: { [today]: activeMinutes },
      dailyNetPoints: { [today]: 3 },
      dailyBrowserPoints: { [today]: 2 },
      pointEvents: []
    }
  } }
});

const first = summary({ growthPoints: 40, activeMinutes: 50, productiveMinutes: 35, activity: true });
const second = summary({ growthPoints: 75, activeMinutes: 65, productiveMinutes: 45, activity: true });
const merged = mergeProgressSummaries(first, second, { sumDaily: true });
const state = merged.storage.aurevaState;
assert.equal(state.plant.growthPoints, 75, 'plant totals use the highest known cumulative value, not a sum');
assert.equal(state.browsing.dailyActiveMinutes[today], 115, 'per-device active minutes add once across device contributions');
assert.equal(state.browsing.dailyMinutesByCategory[`${today}:productive`], 80, 'per-device category minutes add across devices');
assert.equal(state.lifeGrowth.activityLog.length, 1, 'identical activity records are deduplicated');

const capped = mergeProgressSummaries(
  summary({ growthPoints: 1, activeMinutes: 900, productiveMinutes: 900 }),
  summary({ growthPoints: 1, activeMinutes: 900, productiveMinutes: 900 }),
  { sumDaily: true }
);
assert.equal(capped.storage.aurevaState.browsing.dailyActiveMinutes[today], 1440, 'daily minute totals are capped at one day');
assert.equal(capped.storage.aurevaState.browsing.dailyMinutesByCategory[`${today}:productive`], 1440, 'daily category totals are bounded');
assert.throws(() => mergeProgressSummaries({ format: 'bad' }, second), /progress-summary/i, 'invalid data cannot enter the account aggregate');
console.log('AURÉVA account progress aggregation tests passed.');
