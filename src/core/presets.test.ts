import { describe, expect, it } from 'vitest';
import { BLUEPRINT_PRESETS, DEFAULT_CALENDAR_CONFIG, createTrackerFromPreset } from './presets';
import { computeSearchableValuesText, formatDisplayTimestamp } from './datetime';

describe('presets & datetime', () => {
  it('defines 4 built-in presets with valid status categories', () => {
    expect(BLUEPRINT_PRESETS.map((p) => p.key)).toEqual(['office_sla', 'software', 'logbook', 'personal']);
    for (const preset of BLUEPRINT_PRESETS) {
      expect(preset.statuses.every((s) => ['backlog', 'active', 'paused', 'done'].includes(s.category))).toBe(true);
    }
  });
  it('defaults lunch break to 12:00-13:00 inside 08:00-17:00', () => {
    expect(DEFAULT_CALENDAR_CONFIG.work_start).toBe('08:00');
    expect(DEFAULT_CALENDAR_CONFIG.work_end).toBe('17:00');
    expect(DEFAULT_CALENDAR_CONFIG.lunch_break).toEqual({ start: '12:00', end: '13:00' });
  });
  it('formats human timestamp as MMM D, YYYY h:mm A', () => {
    expect(formatDisplayTimestamp('2026-12-27T21:15:00+08:00', 'Asia/Manila')).toBe('Dec 27, 2026 9:15 PM');
  });
  it('flattens custom field values only without JSON keys', () => {
    const text = computeSearchableValuesText(
      { fld_applicant: 'Juan Dela Cruz', fld_desk: 'Window 2' },
      [
        { id: 'fld_applicant', label: 'Applicant', type: 'text' },
        { id: 'fld_desk', label: 'Desk', type: 'text' },
      ]
    );
    expect(text).toBe('Juan Dela Cruz Window 2');
    expect(text).not.toContain('fld_applicant');
    expect(text).not.toContain('Applicant');
  });
  it('creates tracker with valid UUID, sla_rules, and next_seq=1', () => {
    const t = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', '2026-12-27T09:00:00+08:00');
    expect(t.id.length).toBeGreaterThan(10);
    expect(t.next_seq).toBe(1);
    expect(t.sla_rules.defaultTier).toBe('3d');
  });
});
