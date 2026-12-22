'use strict';
const assert = require('node:assert/strict');
const analytics = require('../dashboard-analytics.js');
const now = new Date(2026, 10, 14, 18, 0, 0);
const days = analytics.lastDayKeys(now, 7);
assert.equal(days.length, 7);
assert.equal(days[6], '2026-11-14');
assert.equal(days[0], '2026-11-08');
const weekly = analytics.buildWeeklySummary({ dailyMinutesByCategory: {
  '2026-11-14:productive': 60,
  '2026-11-14:distracting': 15,
  '2026-11-13:neutral': 10,
  '2026-11-14:bad': 999
} }, now, 7);
assert.equal(weekly.totals.productive, 60);
assert.equal(weekly.totals.distracting, 15);
assert.equal(weekly.totals.neutral, 10);
assert.equal(weekly.totals.total, 85, 'unknown category keys do not leak into chart totals');
const rows = analytics.getActivityRows({
  browsing: { pointEvents: [{ createdAt: '2026-11-14T11:00:00Z', points: 2, label: 'Study browser time' }], dailyMinutesByCategory: { '2026-11-14:productive': 60 } },
  digitalAwareness: { focusSessions: [{ startedAt: '2026-11-14T09:00:00Z', endedAt: '2026-11-14T09:25:00Z', label: 'Morning focus' }] },
  aiCompanion: { history: [{ createdAt: '2026-11-14T10:00:00Z', action: 'nudge', title: 'Take a short break' }] },
  lifeGrowth: { activityLog: [{ createdAt: '2026-11-13T11:00:00Z', type: 'reading', label: 'Read a chapter', points: 5 }], objectiveCompletions: { '2026-11-12': { one: { completedAt: '2026-11-12T11:00:00Z', label: 'Outdoor break' } } } }
});
assert.equal(rows.length, 6, 'life activities, points, objectives, focus sessions, AI decisions and daily browsing appear in searchable history');
assert(rows.some(item => item._kind === 'points'), 'browser point events remain in history');
assert.equal(analytics.filterActivityRows(rows, 'chapter', 'activity').length, 1);
assert.equal(analytics.filterActivityRows(rows, '', 'objective').length, 1);
assert.equal(analytics.filterActivityRows(rows, '', 'focus').length, 1);
assert.equal(analytics.filterActivityRows(rows, '', 'ai').length, 1);
assert.equal(analytics.filterActivityRows(rows, '', 'browsing').length, 1);
const totals = analytics.categoryTotals([{type:'reading',points:2,actualMinutes:10},{type:'reading',points:3,actualMinutes:15},{type:'exercise',points:4,actualMinutes:20}]);
assert.equal(totals[0].count, 2);
assert.equal(totals[0].minutes, 25, 'progress-summary actualMinutes are included in dashboard totals');
console.log('PASS  Dashboard analytics: local-date series, weekly category totals, searchable records and life-activity summaries');
