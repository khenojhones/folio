import { describe, expect, it } from 'vitest';
import {
  computeDueAt,
  computeElapsedWorkMs,
  dailyWorkMs,
  evaluateItemSla,
  normalizeStartToWorkingMinute,
  recalculateActiveItems,
} from './sla-engine';
import type { CalendarConfig, Item, SlaRules } from './types';

const HOUR = 3_600_000;

const baseCalendar: CalendarConfig = {
  iana_timezone: 'Asia/Manila',
  work_days: [1, 2, 3, 4, 5],
  work_start: '08:00',
  work_end: '17:00',
  lunch_break: { start: '12:00', end: '13:00' },
  holidays: [],
};

const baseRules: SlaRules = {
  tiers: [
    { key: '3d', label: 'Simple (3d)', workDays: 3 },
    { key: '7d', label: 'Complex (7d)', workDays: 7 },
    { key: '20d', label: 'Highly Technical (20d)', workDays: 20 },
  ],
  defaultTier: '3d',
  warningPct: 20,
};

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1',
    tracker_id: 'tracker-1',
    code: 'D1-001',
    title: 'Sample Permit',
    status_id: 'review',
    priority: 'normal',
    last_context_note: '',
    custom_values: {},
    searchable_values_text: '',
    points: null,
    sla_tier: '3d',
    sla_started_at: '2026-12-21T08:00:00+08:00',
    sla_due_at: '2026-12-23T17:00:00+08:00',
    sla_paused_at: null,
    sla_pause_intervals: [],
    sla_completed_at: null,
    is_archived: 0,
    deleted_at: null,
    created_at: '2026-12-21T08:00:00+08:00',
    updated_at: '2026-12-21T08:00:00+08:00',
    ...overrides,
  };
}

describe('sla-engine', () => {
  describe('dailyWorkMs', () => {
    it('returns 8h (28_800_000 ms) for 08:00-17:00 with 12:00-13:00 lunch', () => {
      expect(dailyWorkMs(baseCalendar)).toBe(28_800_000);
    });

    it('returns 9h (32_400_000 ms) for 08:00-17:00 with lunch_break: null', () => {
      expect(dailyWorkMs({ ...baseCalendar, lunch_break: null })).toBe(32_400_000);
    });

    it('handles lunch break partially overlapping work hours', () => {
      expect(
        dailyWorkMs({
          ...baseCalendar,
          work_start: '09:00',
          work_end: '13:00',
          lunch_break: { start: '12:00', end: '14:00' },
        })
      ).toBe(3 * HOUR);
    });
  });

  describe('normalizeStartToWorkingMinute', () => {
    it('keeps a timestamp already inside working hours unchanged', () => {
      expect(normalizeStartToWorkingMinute('2026-12-21T10:15:00+08:00', baseCalendar)).toBe(
        '2026-12-21T10:15:00+08:00'
      );
    });

    it('normalizes Saturday after-hours capture to Monday 08:00', () => {
      expect(normalizeStartToWorkingMinute('2026-12-26T15:30:00+08:00', baseCalendar)).toBe(
        '2026-12-28T08:00:00+08:00'
      );
    });

    it('normalizes lunch-break capture to afternoon start', () => {
      expect(normalizeStartToWorkingMinute('2026-12-21T12:30:00+08:00', baseCalendar)).toBe(
        '2026-12-21T13:00:00+08:00'
      );
    });

    it('normalizes exact closing time 17:00 to next working day 08:00', () => {
      expect(normalizeStartToWorkingMinute('2026-12-21T17:00:00+08:00', baseCalendar)).toBe(
        '2026-12-22T08:00:00+08:00'
      );
    });

    it('skips full-day holidays when normalizing', () => {
      const cal: CalendarConfig = {
        ...baseCalendar,
        holidays: [
          {
            id: 'h-rizal',
            date: '2026-12-30',
            end_date: null,
            start_time: null,
            end_time: null,
            label: 'Rizal Day',
          },
        ],
      };
      expect(normalizeStartToWorkingMinute('2026-12-30T09:00:00+08:00', cal)).toBe(
        '2026-12-31T08:00:00+08:00'
      );
    });
  });

  describe('computeDueAt', () => {
    it('computes 3d elapsed working hours: Mon 10:00 + 3d -> Thu 10:00', () => {
      expect(computeDueAt('2026-12-21T10:00:00+08:00', 3, baseCalendar, [])).toBe(
        '2026-12-24T10:00:00+08:00'
      );
    });

    it('skips weekends and full-day Rizal Day holiday (Dec 30)', () => {
      const cal: CalendarConfig = {
        ...baseCalendar,
        holidays: [
          {
            id: 'h-rizal',
            date: '2026-12-30',
            end_date: null,
            start_time: null,
            end_time: null,
            label: 'Rizal Day',
          },
        ],
      };
      // Mon Dec 28 08:00 + 3d: Mon (1), Tue (2), Wed Dec 30 holiday (skip), Thu Dec 31 (3) -> Thu 17:00
      expect(computeDueAt('2026-12-28T08:00:00+08:00', 3, cal, [])).toBe(
        '2026-12-31T17:00:00+08:00'
      );
      // Without holiday: Wed Dec 30 17:00
      expect(computeDueAt('2026-12-28T08:00:00+08:00', 3, baseCalendar, [])).toBe(
        '2026-12-30T17:00:00+08:00'
      );
    });

    it('skips multi-day holiday range inclusive of end_date', () => {
      const cal: CalendarConfig = {
        ...baseCalendar,
        holidays: [
          {
            id: 'h-range',
            date: '2026-12-22',
            end_date: '2026-12-23',
            start_time: null,
            end_time: null,
            label: 'Year-End Break',
          },
        ],
      };
      // Mon 08:00 (8h), Tue-Wed skip, Thu 08:00-17:00 (8h), Fri 08:00-17:00 (8h)
      expect(computeDueAt('2026-12-21T08:00:00+08:00', 3, cal, [])).toBe(
        '2026-12-25T17:00:00+08:00'
      );
    });

    it('excludes only 4 working hours for partial-day typhoon suspension 13:00-17:00', () => {
      const cal: CalendarConfig = {
        ...baseCalendar,
        holidays: [
          {
            id: 'h-typhoon',
            date: '2026-12-22',
            end_date: null,
            start_time: '13:00',
            end_time: '17:00',
            label: 'Typhoon Work Suspension',
          },
        ],
      };
      // Mon 08:00-17:00 (8h), Tue 08:00-12:00 (4h), Wed 08:00-17:00 (8h), Thu 08:00-12:00 (4h) -> Thu 12:00
      expect(computeDueAt('2026-12-21T08:00:00+08:00', 3, cal, [])).toBe(
        '2026-12-24T12:00:00+08:00'
      );
    });

    it('Review Focus #1: counts overlapping pause + retroactive holiday only once', () => {
      const calWithWedHoliday: CalendarConfig = {
        ...baseCalendar,
        holidays: [
          {
            id: 'h-wed',
            date: '2026-12-23',
            end_date: null,
            start_time: null,
            end_time: null,
            label: 'Special Non-Working Holiday',
          },
        ],
      };
      // Pause Tue 09:00 -> Wed 17:00 overlapping Wed full-day holiday.
      // Mon 09:00-17:00 (7h) + Tue 08:00-09:00 (1h) = 8h before pause.
      // Wed is both paused and a holiday -> counted ONCE (0h worked, NOT double-pushed).
      // Remaining 16h: Thu (8h) + Fri (8h) -> Fri 17:00 (NOT Mon next week).
      const dueWithBoth = computeDueAt('2026-12-21T09:00:00+08:00', 3, calWithWedHoliday, [
        { pausedAt: '2026-12-22T09:00:00+08:00', resumedAt: '2026-12-23T17:00:00+08:00' },
      ]);
      const dueWithPauseOnly = computeDueAt('2026-12-21T09:00:00+08:00', 3, baseCalendar, [
        { pausedAt: '2026-12-22T09:00:00+08:00', resumedAt: '2026-12-23T17:00:00+08:00' },
      ]);
      const dueWithFullDayPause = computeDueAt('2026-12-21T08:00:00+08:00', 3, calWithWedHoliday, [
        { pausedAt: '2026-12-22T08:00:00+08:00', resumedAt: '2026-12-23T17:00:00+08:00' },
      ]);

      expect(dueWithBoth).toBe('2026-12-25T17:00:00+08:00');
      expect(dueWithBoth).toBe(dueWithPauseOnly);
      // Full Tue+Wed pause overlapping Wed holiday shifts Mon 08:00 + 3d (Wed 17:00) by exactly 2 working days -> Fri 17:00
      expect(dueWithFullDayPause).toBe('2026-12-25T17:00:00+08:00');
    });

    it('produces identical Manila deadline regardless of input ISO offset for same UTC instant', () => {
      // 2026-12-21T02:00:00Z === 2026-12-21T10:00:00+08:00 === 2026-12-20T21:00:00-05:00
      const fromManila = computeDueAt('2026-12-21T10:00:00+08:00', 3, baseCalendar, []);
      const fromUtc = computeDueAt('2026-12-21T02:00:00Z', 3, baseCalendar, []);
      const fromEst = computeDueAt('2026-12-20T21:00:00-05:00', 3, baseCalendar, []);

      expect(fromManila).toBe('2026-12-24T10:00:00+08:00');
      expect(fromUtc).toBe(fromManila);
      expect(fromEst).toBe(fromManila);
    });
  });

  describe('computeElapsedWorkMs', () => {
    it('measures exact working hours excluding lunch, weekends, holidays, and overlapping pauses', () => {
      const cal: CalendarConfig = {
        ...baseCalendar,
        holidays: [
          {
            id: 'h-wed',
            date: '2026-12-23',
            end_date: null,
            start_time: null,
            end_time: null,
            label: 'Holiday',
          },
        ],
      };
      const elapsed = computeElapsedWorkMs(
        '2026-12-21T08:00:00+08:00',
        '2026-12-24T12:00:00+08:00',
        cal,
        [
          { pausedAt: '2026-12-22T10:00:00+08:00', resumedAt: '2026-12-23T15:00:00+08:00' },
          // Overlapping duplicate pause inside Wed holiday
          { pausedAt: '2026-12-23T08:00:00+08:00', resumedAt: '2026-12-23T17:00:00+08:00' },
        ]
      );
      // Mon: 8h, Tue: 2h (08-10), Wed: 0h, Thu: 4h (08-12) => 14h
      expect(elapsed).toBe(14 * HOUR);
    });

    it('treats open pause interval (resumedAt: null) as ending at toIso', () => {
      const elapsed = computeElapsedWorkMs(
        '2026-12-21T08:00:00+08:00',
        '2026-12-22T17:00:00+08:00',
        baseCalendar,
        [{ pausedAt: '2026-12-21T10:00:00+08:00', resumedAt: null }]
      );
      // Only Mon 08:00-10:00 (2h) counted
      expect(elapsed).toBe(2 * HOUR);
    });

    it('returns 0 when toIso <= fromIso', () => {
      expect(
        computeElapsedWorkMs(
          '2026-12-22T10:00:00+08:00',
          '2026-12-21T10:00:00+08:00',
          baseCalendar,
          []
        )
      ).toBe(0);
    });
  });

  describe('evaluateItemSla', () => {
    it('returns met when sla_completed_at is set', () => {
      const item = makeItem({ sla_completed_at: '2026-12-22T11:00:00+08:00' });
      const snap = evaluateItemSla(item, baseRules, baseCalendar, '2026-12-25T10:00:00+08:00');
      expect(snap.state).toBe('met');
      expect(snap.label).toBe('Met');
      expect(snap.pct).toBe(100);
    });

    it('returns none when sla_tier or sla_started_at is missing', () => {
      const noTier = makeItem({ sla_tier: null });
      const noStart = makeItem({ sla_started_at: null });
      expect(evaluateItemSla(noTier, baseRules, baseCalendar, '2026-12-21T10:00:00+08:00').state).toBe('none');
      expect(evaluateItemSla(noStart, baseRules, baseCalendar, '2026-12-21T10:00:00+08:00').state).toBe('none');
    });

    it('returns paused when sla_paused_at is set', () => {
      const item = makeItem({
        sla_paused_at: '2026-12-21T11:00:00+08:00',
        sla_pause_intervals: [{ pausedAt: '2026-12-21T11:00:00+08:00', resumedAt: null }],
      });
      const snap = evaluateItemSla(item, baseRules, baseCalendar, '2026-12-28T10:00:00+08:00');
      expect(snap.state).toBe('paused');
      expect(snap.label).toBe('Paused');
      expect(snap.remainingWorkMs).toBe(21 * HOUR); // 24h - 3h elapsed
    });

    it('returns ok with concise remaining label', () => {
      const item = makeItem(); // Mon 08:00, 3d (24h)
      // At Mon 12:00 -> 4h elapsed, 20h (2d 4h) left
      const snap = evaluateItemSla(item, baseRules, baseCalendar, '2026-12-21T12:00:00+08:00');
      expect(snap.state).toBe('ok');
      expect(snap.label).toBe('2d 4h left');
      expect(snap.remainingWorkMs).toBe(20 * HOUR);
      expect(snap.pct).toBeCloseTo((4 / 24) * 100, 2);
    });

    it('returns warn when remaining <= max(2h, warningPct% of total)', () => {
      const item = makeItem(); // 24h total, 20% = 4.8h warn threshold
      // Tue 17:00 = 16h elapsed, 8h left -> ok
      expect(evaluateItemSla(item, baseRules, baseCalendar, '2026-12-22T17:00:00+08:00').state).toBe('ok');
      // Wed 13:00 = 20h elapsed, 4h left <= 4.8h -> warn
      const warnSnap = evaluateItemSla(item, baseRules, baseCalendar, '2026-12-23T13:00:00+08:00');
      expect(warnSnap.state).toBe('warn');
      expect(warnSnap.label).toBe('4h left');
    });

    it('uses 2h minimum warn floor when warningPct% is smaller than 2h', () => {
      const tightRules: SlaRules = { ...baseRules, warningPct: 1 }; // 1% of 24h = 14.4m < 2h
      const item = makeItem();
      // Wed 15:00 = 22h elapsed, 2h left <= 2h floor -> warn
      expect(evaluateItemSla(item, tightRules, baseCalendar, '2026-12-23T15:00:00+08:00').state).toBe('warn');
    });

    it('returns breach with concise overdue label and pct clamped to 100', () => {
      const item = makeItem(); // Due Wed 17:00
      // Fri 10:00 -> Thu (8h) + Fri 08-10 (2h) = 10h (1d 2h) over
      const snap = evaluateItemSla(item, baseRules, baseCalendar, '2026-12-25T10:00:00+08:00');
      expect(snap.state).toBe('breach');
      expect(snap.label).toBe('1d 2h over');
      expect(snap.remainingWorkMs).toBe(-10 * HOUR);
      expect(snap.pct).toBe(100);
    });
  });

  describe('recalculateActiveItems', () => {
    it('skips completed, deleted, archived, paused, and unchanged items', () => {
      const calWithHoliday: CalendarConfig = {
        ...baseCalendar,
        holidays: [
          {
            id: 'h-wed',
            date: '2026-12-23',
            end_date: null,
            start_time: null,
            end_time: null,
            label: 'Holiday',
          },
        ],
      };

      const items: Item[] = [
        makeItem({ id: 'active-changed' }),
        makeItem({
          id: 'active-unchanged',
          sla_due_at: '2026-12-24T17:00:00+08:00',
        }),
        makeItem({
          id: 'completed',
          sla_completed_at: '2026-12-22T10:00:00+08:00',
        }),
        makeItem({
          id: 'deleted',
          deleted_at: 1700000000000,
        }),
        makeItem({
          id: 'archived',
          is_archived: 1,
        }),
        makeItem({
          id: 'paused',
          sla_paused_at: '2026-12-21T10:00:00+08:00',
          sla_pause_intervals: [{ pausedAt: '2026-12-21T10:00:00+08:00', resumedAt: null }],
        }),
      ];

      const changes = recalculateActiveItems(
        items,
        { 'tracker-1': baseRules },
        calWithHoliday,
        '2026-12-22T09:00:00+08:00'
      );

      expect(changes).toEqual([
        {
          itemId: 'active-changed',
          oldDueAt: '2026-12-23T17:00:00+08:00',
          newDueAt: '2026-12-24T17:00:00+08:00',
        },
      ]);
    });
  });
});
