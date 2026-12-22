'use strict';

const FORMAT = 'aureva-progress-summary-v1';
const ACTIVITY_TYPES = new Set(['studying','exercise','reading','hobby','social','hydration','rest','coding','writing','creative','chores','custom']);
const ROOT_KEYS = ['plant','lifeGrowth','digitalAwareness','browsing'];
const PLANT_KEYS = ['growthPoints','health','growthDays','plantedAt','qualifiedDates','milestones'];
const ACTIVITY_KEYS = ['type','startedAt','endedAt','actualMinutes','points'];
const FOCUS_KEYS = ['startedAt','endedAt','plannedMinutes','actualMinutes'];
const BROWSING_KEYS = ['dailyMinutesByCategory','dailyActiveMinutes','dailyNetPoints','dailyBrowserPoints','pointEvents'];
const POINT_KEYS = ['source','category','activityType','createdAt','minutes','points'];

function fail(message) { const error = new Error(message); error.status = 400; throw error; }
function plainObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${name} must be an object.`);
  return value;
}
function exactKeys(value, allowed, name) {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${name} contains an unsupported field: ${key}.`);
}
function finite(value, min, max, name) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) fail(`${name} is outside its allowed range.`);
  return n;
}
function isoOrNull(value, name) {
  if (value === null) return null;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) fail(`${name} must be an ISO date or null.`);
  return new Date(value).toISOString();
}
function recentIsoOrNull(value, name, allowNull = true) {
  if (value === null && allowNull) return null;
  const iso = isoOrNull(value, name);
  const time = Date.parse(iso);
  const now = Date.now();
  if (time < now - 90 * 86400000 || time > now + 86400000) fail(`${name} must be within the last 90 days.`);
  return iso;
}
function recentDay(day, name) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) fail(`${name} is invalid.`);
  const time = Date.parse(`${day}T12:00:00Z`);
  const now = Date.now();
  if (!Number.isFinite(time) || time < now - 90 * 86400000 || time > now + 86400000) fail(`${name} must be within the last 90 days.`);
  return day;
}
function dateMap(value, pattern, maxValue, name) {
  const source = plainObject(value, name);
  const entries = Object.entries(source);
  if (entries.length > 90) fail(`${name} may contain at most 90 days.`);
  const out = {};
  for (const [key, raw] of entries) {
    if (!pattern.test(key)) fail(`${name} contains an invalid date/category key.`);
    const date = key.slice(0,10);
    recentDay(date, `${name}.${key}`);
    const number = finite(raw, 0, maxValue, `${name}.${key}`);
    out[key] = number;
  }
  return out;
}
function recordArray(value, max, keys, name, validate) {
  if (!Array.isArray(value) || value.length > max) fail(`${name} must be an array of at most ${max} records.`);
  return value.map((raw, index) => {
    const item = plainObject(raw, `${name}[${index}]`);
    exactKeys(item, keys, `${name}[${index}]`);
    return validate(item, index);
  });
}
function sanitizeProgressSummary(raw) {
  plainObject(raw, 'Progress summary');
  if (raw.format !== FORMAT || raw.scope !== 'progress-summary-only') fail('Only the minimal AURÉVA progress-summary format is accepted.');
  exactKeys(raw, ['format','scope','exportedAt','includedStorageKeys','storage'], 'Progress summary');
  if (!Array.isArray(raw.includedStorageKeys) || raw.includedStorageKeys.length !== 1 || raw.includedStorageKeys[0] !== 'aurevaState') fail('The progress summary must include only aurevaState.');
  isoOrNull(raw.exportedAt, 'exportedAt');
  const storage = plainObject(raw.storage, 'storage');
  exactKeys(storage, ['aurevaState'], 'storage');
  const state = plainObject(storage.aurevaState, 'storage.aurevaState');
  exactKeys(state, ROOT_KEYS, 'storage.aurevaState');

  const plant = plainObject(state.plant, 'plant');
  exactKeys(plant, PLANT_KEYS, 'plant');
  const cleanPlant = {
    growthPoints: finite(plant.growthPoints, 0, 100000, 'plant.growthPoints'),
    health: finite(plant.health, 0, 100, 'plant.health'),
    growthDays: finite(plant.growthDays, 0, 730, 'plant.growthDays'),
    plantedAt: isoOrNull(plant.plantedAt, 'plant.plantedAt'),
    qualifiedDates: Array.isArray(plant.qualifiedDates) && plant.qualifiedDates.length <= 90 ? plant.qualifiedDates.map((day, i) => {
      return recentDay(day, `plant.qualifiedDates[${i}]`);
    }) : fail('plant.qualifiedDates must contain at most 90 dates.'),
    milestones: Array.isArray(plant.milestones) && plant.milestones.length <= 20 ? plant.milestones.map((n, i) => finite(n, 0, 100000, `plant.milestones[${i}]`)) : fail('plant.milestones must contain at most 20 entries.')
  };

  const lifeGrowth = plainObject(state.lifeGrowth, 'lifeGrowth');
  exactKeys(lifeGrowth, ['activityLog'], 'lifeGrowth');
  const activityLog = recordArray(lifeGrowth.activityLog, 240, ACTIVITY_KEYS, 'lifeGrowth.activityLog', item => {
    if (!ACTIVITY_TYPES.has(item.type)) fail('Activity record contains an unsupported activity type.');
    return {
      type: item.type,
      startedAt: recentIsoOrNull(item.startedAt, 'activity.startedAt'),
      endedAt: recentIsoOrNull(item.endedAt, 'activity.endedAt'),
      actualMinutes: finite(item.actualMinutes, 0, 240, 'activity.actualMinutes'),
      points: finite(item.points, 0, 100, 'activity.points')
    };
  });

  const awareness = plainObject(state.digitalAwareness, 'digitalAwareness');
  exactKeys(awareness, ['focusSessions'], 'digitalAwareness');
  const focusSessions = recordArray(awareness.focusSessions, 180, FOCUS_KEYS, 'digitalAwareness.focusSessions', item => ({
    startedAt: recentIsoOrNull(item.startedAt, 'focus.startedAt'),
    endedAt: recentIsoOrNull(item.endedAt, 'focus.endedAt'),
    plannedMinutes: finite(item.plannedMinutes, 0, 180, 'focus.plannedMinutes'),
    actualMinutes: finite(item.actualMinutes, 0, 180, 'focus.actualMinutes')
  }));

  const browsing = plainObject(state.browsing, 'browsing');
  exactKeys(browsing, BROWSING_KEYS, 'browsing');
  const dailyMinutesByCategory = dateMap(browsing.dailyMinutesByCategory, /^\d{4}-\d{2}-\d{2}:(productive|distracting|neutral)$/, 1440, 'browsing.dailyMinutesByCategory');
  const dailyActiveMinutes = dateMap(browsing.dailyActiveMinutes, /^\d{4}-\d{2}-\d{2}$/, 1440, 'browsing.dailyActiveMinutes');
  const dailyNetPoints = dateMap(browsing.dailyNetPoints, /^\d{4}-\d{2}-\d{2}$/, 100000, 'browsing.dailyNetPoints');
  const dailyBrowserPoints = dateMap(browsing.dailyBrowserPoints, /^\d{4}-\d{2}-\d{2}$/, 100000, 'browsing.dailyBrowserPoints');
  const pointEvents = recordArray(browsing.pointEvents, 300, POINT_KEYS, 'browsing.pointEvents', item => {
    if (!['objective','activity-timer'].includes(item.source)) fail('Only completed activity point events may be synced.');
    if (!ACTIVITY_TYPES.has(item.category) || !ACTIVITY_TYPES.has(item.activityType)) fail('Point event contains an unsupported activity type.');
    return {
      source: item.source,
      category: item.category,
      activityType: item.activityType,
      createdAt: recentIsoOrNull(item.createdAt, 'pointEvent.createdAt', false),
      minutes: finite(item.minutes, 0, 240, 'pointEvent.minutes'),
      points: finite(item.points, 0, 100, 'pointEvent.points')
    };
  });

  return {
    format: FORMAT,
    scope: 'progress-summary-only',
    exportedAt: new Date(raw.exportedAt).toISOString(),
    includedStorageKeys: ['aurevaState'],
    storage: { aurevaState: {
      plant: cleanPlant,
      lifeGrowth: { activityLog },
      digitalAwareness: { focusSessions },
      browsing: { dailyMinutesByCategory, dailyActiveMinutes, dailyNetPoints, dailyBrowserPoints, pointEvents }
    } }
  };
}

module.exports = { FORMAT, sanitizeProgressSummary };
