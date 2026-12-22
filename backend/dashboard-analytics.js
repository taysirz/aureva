// AURÉVA 4.0 — pure helpers for the private user analytics dashboard.
(function (root) {
  'use strict';

  function dateKey(date) {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function lastDayKeys(now = new Date(), count = 7) {
    const size = Math.max(1, Math.min(31, Math.floor(Number(count) || 7)));
    const end = new Date(now);
    end.setHours(12, 0, 0, 0);
    return Array.from({ length: size }, (_, index) => {
      const value = new Date(end);
      value.setDate(end.getDate() - (size - 1 - index));
      return dateKey(value);
    });
  }

  function buildWeeklySummary(browsing = {}, now = new Date(), count = 7) {
    const source = browsing && typeof browsing === 'object' ? browsing : {};
    const minutes = source.dailyMinutesByCategory && typeof source.dailyMinutesByCategory === 'object'
      ? source.dailyMinutesByCategory : {};
    const days = lastDayKeys(now, count).map(key => {
      const productive = Math.max(0, Number(minutes[`${key}:productive`]) || 0);
      const distracting = Math.max(0, Number(minutes[`${key}:distracting`]) || 0);
      const neutral = Math.max(0, Number(minutes[`${key}:neutral`]) || 0);
      const date = new Date(`${key}T12:00:00`);
      return {
        key,
        label: date.toLocaleDateString(undefined, { weekday: 'short' }),
        dateLabel: date.toLocaleDateString(),
        productive,
        distracting,
        neutral,
        total: productive + distracting + neutral
      };
    });
    const totals = days.reduce((result, day) => {
      result.productive += day.productive;
      result.distracting += day.distracting;
      result.neutral += day.neutral;
      result.total += day.total;
      return result;
    }, { productive: 0, distracting: 0, neutral: 0, total: 0 });
    return { days, totals };
  }

  function getActivityRows(state = {}, limit = 1000) {
    const s = state && typeof state === 'object' ? state : {};
    const events = Array.isArray(s.browsing?.pointEvents) ? s.browsing.pointEvents : [];
    const activities = Array.isArray(s.lifeGrowth?.activityLog) ? s.lifeGrowth.activityLog : [];
    const completionMap = s.lifeGrowth?.objectiveCompletions && typeof s.lifeGrowth.objectiveCompletions === 'object'
      ? s.lifeGrowth.objectiveCompletions : {};
    const objectives = Object.values(completionMap).flatMap(day => day && typeof day === 'object' ? Object.values(day) : []);
    const focusSessions = Array.isArray(s.digitalAwareness?.focusSessions) ? s.digitalAwareness.focusSessions : Array.isArray(s.digitalAwareness?.focusHistory) ? s.digitalAwareness.focusHistory : [];
    const aiHistory = Array.isArray(s.aiCompanion?.history) ? s.aiCompanion.history : [];
    const browsingMinutes = Object.entries(s.browsing?.dailyMinutesByCategory || {}).flatMap(([key, value]) => {
      const match = /^(\d{4}-\d{2}-\d{2}):(productive|distracting|neutral)$/.exec(key);
      return match ? [{ label: `${match[2]} browsing`, type: match[2], minutes: Math.max(0, Number(value) || 0), at: `${match[1]}T12:00:00`, _kind: 'browsing' }] : [];
    });
    const timestamp = item => Date.parse(item?.createdAt || item?.endedAt || item?.completedAt || item?.finishedAt || item?.at || item?.startedAt || item?.date || item?.timestamp || 0) || 0;
    return [...activities.map(item => ({ ...item, _kind: 'activity' })),
      ...events.map(item => ({ ...item, _kind: 'points' })),
      ...objectives.map(item => ({ ...item, _kind: 'objective' })),
      ...focusSessions.map(item => ({ ...item, _kind: 'focus' })),
      ...aiHistory.map(item => ({ ...item, _kind: 'ai' })),
      ...browsingMinutes]
      .sort((a, b) => timestamp(b) - timestamp(a)).slice(0, Math.max(1, Math.min(5000, Math.floor(Number(limit) || 1000))));
  }

  function filterActivityRows(rows, query = '', kind = 'all') {
    const q = String(query || '').trim().toLowerCase().slice(0, 160);
    const type = ['all', 'activity', 'points', 'objective', 'focus', 'ai', 'browsing'].includes(kind) ? kind : 'all';
    return (Array.isArray(rows) ? rows : []).filter(item => {
      if (type !== 'all' && item?._kind !== type) return false;
      if (!q) return true;
      const text = [item?.label, item?.title, item?.action, item?.activityType, item?.category, item?.source, item?._kind, item?.reason, item?.summary]
        .map(value => String(value || '')).join(' ').toLowerCase();
      return text.includes(q);
    });
  }

  function categoryTotals(activityLog = []) {
    const totals = new Map();
    for (const item of Array.isArray(activityLog) ? activityLog : []) {
      const type = String(item?.type || item?.activityType || item?.category || 'other').trim().slice(0, 40) || 'other';
      const current = totals.get(type) || { type, count: 0, points: 0, minutes: 0 };
      current.count += 1;
      current.points += Number(item?.points) || 0;
      current.minutes += Math.max(0, Number(item?.durationMinutes ?? item?.minutes ?? item?.actualMinutes) || 0);
      totals.set(type, current);
    }
    return [...totals.values()].sort((a, b) => b.count - a.count || b.points - a.points).slice(0, 8);
  }

  const api = Object.freeze({ dateKey, lastDayKeys, buildWeeklySummary, getActivityRows, filterActivityRows, categoryTotals });
  root.AurevaDashboardAnalytics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
