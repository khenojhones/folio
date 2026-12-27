import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';
import type { CalendarConfig, Item, PauseInterval, SlaRules } from './types';

export type SlaState = 'ok' | 'warn' | 'breach' | 'paused' | 'met' | 'none';

export interface SlaSnapshot {
  state: SlaState;
  label: string;
  pct: number;
  remainingWorkMs: number;
  dueAtIso: string | null;
}

interface Interval {
  start: number;
  end: number;
}

interface CalendarDay {
  year: number;
  monthIndex: number;
  day: number;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const MIN_WARN_MS = 2 * HOUR_MS;
const MAX_SCAN_DAYS = 3660;

function parseTimeParts(hhmm: string): { hours: number; minutes: number } {
  const [hStr, mStr] = hhmm.split(':');
  const hours = Number(hStr);
  const minutes = Number(mStr);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 24 ||
    minutes < 0 ||
    minutes > 59 ||
    (hours === 24 && minutes > 0)
  ) {
    throw new Error(`Invalid HH:mm time string: ${hhmm}`);
  }
  return { hours, minutes };
}

function parseTimeToMinutes(hhmm: string): number {
  const { hours, minutes } = parseTimeParts(hhmm);
  return hours * 60 + minutes;
}

function parseIsoMs(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid ISO-8601 timestamp: ${iso}`);
  }
  return ms;
}

function formatIsoInTz(ms: number, tz: string): string {
  return format(new TZDate(ms, tz), "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function calendarDayFromMs(ms: number, tz: string): CalendarDay {
  const d = new TZDate(ms, tz);
  return {
    year: d.getFullYear(),
    monthIndex: d.getMonth(),
    day: d.getDate(),
  };
}

function advanceCalendarDay(d: CalendarDay, deltaDays: number): CalendarDay {
  const next = new Date(Date.UTC(d.year, d.monthIndex, d.day + deltaDays));
  return {
    year: next.getUTCFullYear(),
    monthIndex: next.getUTCMonth(),
    day: next.getUTCDate(),
  };
}

function compareCalendarDays(a: CalendarDay, b: CalendarDay): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.monthIndex !== b.monthIndex) return a.monthIndex - b.monthIndex;
  return a.day - b.day;
}

function dateKeyFromDay(d: CalendarDay): string {
  const y = String(d.year).padStart(4, '0');
  const m = String(d.monthIndex + 1).padStart(2, '0');
  const day = String(d.day).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoWeekdayForDay(d: CalendarDay, tz: string): number {
  const dayOfWeek = new TZDate(d.year, d.monthIndex, d.day, 12, 0, 0, 0, tz).getDay();
  return dayOfWeek === 0 ? 7 : dayOfWeek;
}

function zonedTimeMs(d: CalendarDay, hhmm: string, tz: string): number {
  const { hours, minutes } = parseTimeParts(hhmm);
  return new TZDate(d.year, d.monthIndex, d.day, hours, minutes, 0, 0, tz).getTime();
}

function mergeIntervals(intervals: Interval[]): Interval[] {
  const valid = intervals.filter(
    (iv) => !Number.isNaN(iv.start) && !Number.isNaN(iv.end) && iv.start < iv.end
  );
  if (valid.length <= 1) {
    return valid.map((iv) => ({ start: iv.start, end: iv.end }));
  }
  valid.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Interval[] = [{ start: valid[0].start, end: valid[0].end }];
  for (let i = 1; i < valid.length; i++) {
    const curr = valid[i];
    const prev = merged[merged.length - 1];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ start: curr.start, end: curr.end });
    }
  }
  return merged;
}

function subtractIntervals(base: Interval[], excluded: Interval[]): Interval[] {
  if (base.length === 0 || excluded.length === 0) {
    return base;
  }
  const mergedExcluded = mergeIntervals(excluded);
  const result: Interval[] = [];

  for (const seg of base) {
    let cursor = seg.start;
    for (const ex of mergedExcluded) {
      if (ex.end <= cursor) {
        continue;
      }
      if (ex.start >= seg.end) {
        break;
      }
      if (ex.start > cursor) {
        result.push({ start: cursor, end: ex.start });
      }
      cursor = Math.max(cursor, ex.end);
      if (cursor >= seg.end) {
        break;
      }
    }
    if (cursor < seg.end) {
      result.push({ start: cursor, end: seg.end });
    }
  }

  return result;
}

function buildMergedPauses(pauseIntervals: PauseInterval[], openEndMs: number): Interval[] {
  const raw: Interval[] = [];
  for (const p of pauseIntervals) {
    const start = parseIsoMs(p.pausedAt);
    const end = p.resumedAt === null ? openEndMs : parseIsoMs(p.resumedAt);
    if (start < end) {
      raw.push({ start, end });
    }
  }
  return mergeIntervals(raw);
}

function getWorkingSegmentsForDay(
  day: CalendarDay,
  calendar: CalendarConfig,
  mergedPauses: Interval[]
): Interval[] {
  const tz = calendar.iana_timezone;
  if (!calendar.work_days.includes(isoWeekdayForDay(day, tz))) {
    return [];
  }

  const dayStart = zonedTimeMs(day, calendar.work_start, tz);
  const dayEnd = zonedTimeMs(day, calendar.work_end, tz);
  if (dayEnd <= dayStart) {
    return [];
  }

  const dateKey = dateKeyFromDay(day);
  const exclusions: Interval[] = [];

  if (calendar.lunch_break) {
    const lunchStart = zonedTimeMs(day, calendar.lunch_break.start, tz);
    const lunchEnd = zonedTimeMs(day, calendar.lunch_break.end, tz);
    if (lunchEnd > lunchStart) {
      exclusions.push({ start: lunchStart, end: lunchEnd });
    }
  }

  for (const holiday of calendar.holidays) {
    const endDate = holiday.end_date ?? holiday.date;
    if (dateKey < holiday.date || dateKey > endDate) {
      continue;
    }
    if (holiday.start_time !== null && holiday.end_time !== null) {
      const hStart = zonedTimeMs(day, holiday.start_time, tz);
      const hEnd = zonedTimeMs(day, holiday.end_time, tz);
      if (hEnd > hStart) {
        exclusions.push({ start: hStart, end: hEnd });
      }
    } else {
      exclusions.push({ start: dayStart, end: dayEnd });
    }
  }

  for (const pause of mergedPauses) {
    if (pause.end <= dayStart) {
      continue;
    }
    if (pause.start >= dayEnd) {
      break;
    }
    exclusions.push(pause);
  }

  return subtractIntervals([{ start: dayStart, end: dayEnd }], exclusions);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatDurationLabel(absMs: number, dailyMs: number, suffix: 'left' | 'over'): string {
  if (dailyMs <= 0) {
    return `0h ${suffix}`;
  }
  const roundedMinutes = Math.round(absMs / MINUTE_MS);
  const totalMinutes = absMs > 0 && roundedMinutes === 0 ? 1 : roundedMinutes;
  const dayMinutes = Math.round(dailyMs / MINUTE_MS);

  const days = Math.floor(totalMinutes / dayMinutes);
  const remAfterDays = totalMinutes % dayMinutes;
  const hours = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h ${suffix}` : `${days}d ${suffix}`;
  }
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m ${suffix}` : `${hours}h ${suffix}`;
  }
  return `${mins}m ${suffix}`;
}

export function dailyWorkMs(calendar: CalendarConfig): number {
  const startMin = parseTimeToMinutes(calendar.work_start);
  const endMin = parseTimeToMinutes(calendar.work_end);
  if (endMin <= startMin) {
    return 0;
  }
  const excluded: Interval[] = [];
  if (calendar.lunch_break) {
    const lunchStart = parseTimeToMinutes(calendar.lunch_break.start);
    const lunchEnd = parseTimeToMinutes(calendar.lunch_break.end);
    if (lunchEnd > lunchStart) {
      excluded.push({ start: lunchStart, end: lunchEnd });
    }
  }
  const segments = subtractIntervals([{ start: startMin, end: endMin }], excluded);
  return segments.reduce((sum, seg) => sum + (seg.end - seg.start) * MINUTE_MS, 0);
}

export function normalizeStartToWorkingMinute(startIso: string, calendar: CalendarConfig): string {
  const startMs = parseIsoMs(startIso);
  const tz = calendar.iana_timezone;
  let day = calendarDayFromMs(startMs, tz);

  for (let i = 0; i < MAX_SCAN_DAYS; i++) {
    const segments = getWorkingSegmentsForDay(day, calendar, []);
    for (const seg of segments) {
      if (seg.end > startMs) {
        return formatIsoInTz(Math.max(seg.start, startMs), tz);
      }
    }
    day = advanceCalendarDay(day, 1);
  }

  throw new Error('Could not find a working minute within 10 years for the given calendar config');
}

export function computeDueAt(
  startIso: string,
  workDays: number,
  calendar: CalendarConfig,
  pauseIntervals: PauseInterval[]
): string {
  const daily = dailyWorkMs(calendar);
  const tz = calendar.iana_timezone;
  if (daily <= 0 || workDays <= 0) {
    return normalizeStartToWorkingMinute(startIso, calendar);
  }

  const startMs = parseIsoMs(startIso);
  const mergedPauses = buildMergedPauses(pauseIntervals, Number.POSITIVE_INFINITY);
  const openPause = mergedPauses.find((p) => !Number.isFinite(p.end));

  let remainingMs = workDays * daily;
  let day = calendarDayFromMs(startMs, tz);

  for (let i = 0; i < MAX_SCAN_DAYS; i++) {
    const dayStartMs = zonedTimeMs(day, calendar.work_start, tz);
    if (openPause && dayStartMs >= openPause.start) {
      throw new Error('Cannot compute a finite SLA due date while a pause interval is open');
    }

    const segments = getWorkingSegmentsForDay(day, calendar, mergedPauses);
    for (const seg of segments) {
      if (seg.end <= startMs) {
        continue;
      }
      const effectiveStart = Math.max(seg.start, startMs);
      const segDuration = seg.end - effectiveStart;
      if (remainingMs <= segDuration) {
        return formatIsoInTz(effectiveStart + remainingMs, tz);
      }
      remainingMs -= segDuration;
    }

    day = advanceCalendarDay(day, 1);
  }

  throw new Error('Could not compute SLA due date within 10 years for the given calendar config');
}

export function computeElapsedWorkMs(
  fromIso: string,
  toIso: string,
  calendar: CalendarConfig,
  pauseIntervals: PauseInterval[]
): number {
  const fromMs = parseIsoMs(fromIso);
  const toMs = parseIsoMs(toIso);
  if (toMs <= fromMs) {
    return 0;
  }

  const tz = calendar.iana_timezone;
  const mergedPauses = buildMergedPauses(pauseIntervals, toMs);
  let day = calendarDayFromMs(fromMs, tz);
  const endDay = calendarDayFromMs(toMs, tz);
  let elapsedMs = 0;

  while (compareCalendarDays(day, endDay) <= 0) {
    const segments = getWorkingSegmentsForDay(day, calendar, mergedPauses);
    for (const seg of segments) {
      const clippedStart = Math.max(seg.start, fromMs);
      const clippedEnd = Math.min(seg.end, toMs);
      if (clippedEnd > clippedStart) {
        elapsedMs += clippedEnd - clippedStart;
      }
    }
    day = advanceCalendarDay(day, 1);
  }

  return elapsedMs;
}

export function evaluateItemSla(
  item: Item,
  rules: SlaRules,
  calendar: CalendarConfig,
  nowIso: string
): SlaSnapshot {
  if (item.sla_completed_at) {
    return {
      state: 'met',
      label: 'Met',
      pct: 100,
      remainingWorkMs: 0,
      dueAtIso: item.sla_due_at,
    };
  }

  if (!item.sla_tier || !item.sla_started_at) {
    return {
      state: 'none',
      label: '',
      pct: 0,
      remainingWorkMs: 0,
      dueAtIso: item.sla_due_at,
    };
  }

  const tier = rules.tiers.find((t) => t.key === item.sla_tier);
  if (!tier) {
    return {
      state: 'none',
      label: '',
      pct: 0,
      remainingWorkMs: 0,
      dueAtIso: item.sla_due_at,
    };
  }

  const daily = dailyWorkMs(calendar);
  const totalWorkMs = tier.workDays * daily;

  if (item.sla_paused_at) {
    const elapsedAtPause = computeElapsedWorkMs(
      item.sla_started_at,
      item.sla_paused_at,
      calendar,
      item.sla_pause_intervals
    );
    const remainingWorkMs = totalWorkMs - elapsedAtPause;
    const pct = totalWorkMs > 0 ? clamp((elapsedAtPause / totalWorkMs) * 100, 0, 100) : 100;
    return {
      state: 'paused',
      label: 'Paused',
      pct,
      remainingWorkMs,
      dueAtIso: item.sla_due_at,
    };
  }

  const elapsedWorkMs = computeElapsedWorkMs(
    item.sla_started_at,
    nowIso,
    calendar,
    item.sla_pause_intervals
  );
  const remainingWorkMs = totalWorkMs - elapsedWorkMs;
  const pct = totalWorkMs > 0 ? clamp((elapsedWorkMs / totalWorkMs) * 100, 0, 100) : 100;
  const warnThresholdMs = Math.max(MIN_WARN_MS, (rules.warningPct / 100) * totalWorkMs);

  if (remainingWorkMs < 0) {
    return {
      state: 'breach',
      label: formatDurationLabel(-remainingWorkMs, daily, 'over'),
      pct,
      remainingWorkMs,
      dueAtIso: item.sla_due_at,
    };
  }

  if (remainingWorkMs <= warnThresholdMs) {
    return {
      state: 'warn',
      label: remainingWorkMs === 0 ? 'Due now' : formatDurationLabel(remainingWorkMs, daily, 'left'),
      pct,
      remainingWorkMs,
      dueAtIso: item.sla_due_at,
    };
  }

  return {
    state: 'ok',
    label: formatDurationLabel(remainingWorkMs, daily, 'left'),
    pct,
    remainingWorkMs,
    dueAtIso: item.sla_due_at,
  };
}

export function recalculateActiveItems(
  items: Item[],
  rulesByTracker: Record<string, SlaRules>,
  calendar: CalendarConfig,
  _nowIso: string
): Array<{ itemId: string; oldDueAt: string | null; newDueAt: string }> {
  const changes: Array<{ itemId: string; oldDueAt: string | null; newDueAt: string }> = [];

  for (const item of items) {
    if (
      item.deleted_at !== null ||
      item.is_archived === 1 ||
      item.sla_completed_at !== null ||
      item.sla_paused_at !== null ||
      !item.sla_tier ||
      !item.sla_started_at
    ) {
      continue;
    }

    if (item.sla_pause_intervals.some((p) => p.resumedAt === null)) {
      continue;
    }

    const rules = rulesByTracker[item.tracker_id];
    if (!rules) {
      continue;
    }

    const tier = rules.tiers.find((t) => t.key === item.sla_tier);
    if (!tier) {
      continue;
    }

    const newDueAt = computeDueAt(
      item.sla_started_at,
      tier.workDays,
      calendar,
      item.sla_pause_intervals
    );

    if (item.sla_due_at !== newDueAt) {
      changes.push({
        itemId: item.id,
        oldDueAt: item.sla_due_at,
        newDueAt,
      });
    }
  }

  return changes;
}
