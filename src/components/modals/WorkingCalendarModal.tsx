import { useEffect, useState } from 'react';
import type { CalendarConfig, HolidayEntry } from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { ModalShell } from './ModalShell';

const WEEKDAYS = [
  { iso: 1, label: 'Mon' },
  { iso: 2, label: 'Tue' },
  { iso: 3, label: 'Wed' },
  { iso: 4, label: 'Thu' },
  { iso: 5, label: 'Fri' },
  { iso: 6, label: 'Sat' },
  { iso: 7, label: 'Sun' },
];

function makeHolidayId(): string {
  return `hol_${Math.random().toString(36).slice(2, 9)}`;
}

function formatErr(err: unknown, fallback: string): string {
  if (typeof err === 'string' && err.trim()) return err;
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

export function WorkingCalendarModal() {
  const {
    activeModal,
    setActiveModal,
    settings,
    updateSettings,
    recalculateCalendarSla,
  } = useFolio();

  const isOpen = activeModal?.type === 'working_calendar';

  const [timezone, setTimezone] = useState(settings.calendar_config.iana_timezone);
  const [workDays, setWorkDays] = useState<number[]>(settings.calendar_config.work_days);
  const [workStart, setWorkStart] = useState(settings.calendar_config.work_start);
  const [workEnd, setWorkEnd] = useState(settings.calendar_config.work_end);
  const [hasLunch, setHasLunch] = useState(settings.calendar_config.lunch_break !== null);
  const [lunchStart, setLunchStart] = useState(
    settings.calendar_config.lunch_break?.start ?? '12:00'
  );
  const [lunchEnd, setLunchEnd] = useState(
    settings.calendar_config.lunch_break?.end ?? '13:00'
  );
  const [holidays, setHolidays] = useState<HolidayEntry[]>(settings.calendar_config.holidays);

  const [entryLabel, setEntryLabel] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const [entryEndDate, setEntryEndDate] = useState('');
  const [entryStartTime, setEntryStartTime] = useState('');
  const [entryEndTime, setEntryEndTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const cal = settings.calendar_config;
    setTimezone(cal.iana_timezone);
    setWorkDays([...cal.work_days]);
    setWorkStart(cal.work_start);
    setWorkEnd(cal.work_end);
    setHasLunch(cal.lunch_break !== null);
    setLunchStart(cal.lunch_break?.start ?? '12:00');
    setLunchEnd(cal.lunch_break?.end ?? '13:00');
    setHolidays(cal.holidays.map((h) => ({ ...h })));
    setEntryLabel('');
    setEntryDate('');
    setEntryEndDate('');
    setEntryStartTime('');
    setEntryEndTime('');
    setBusy(false);
    setFeedback(null);
  }, [isOpen, settings.calendar_config]);

  if (!isOpen) return null;

  const handleClose = () => setActiveModal(null);

  const toggleWeekday = (iso: number) => {
    setWorkDays((prev) =>
      prev.includes(iso)
        ? prev.filter((d) => d !== iso)
        : [...prev, iso].sort((a, b) => a - b)
    );
  };

  const handleAddHoliday = () => {
    if (!entryDate.trim()) {
      setFeedback('Choose a start date for the holiday or suspension.');
      return;
    }
    const next: HolidayEntry = {
      id: makeHolidayId(),
      date: entryDate.trim(),
      end_date: entryEndDate.trim() || null,
      start_time: entryStartTime.trim() || null,
      end_time: entryEndTime.trim() || null,
      label: entryLabel.trim() || 'Holiday / Suspension',
    };
    setHolidays((prev) => [...prev, next]);
    setEntryLabel('');
    setEntryDate('');
    setEntryEndDate('');
    setEntryStartTime('');
    setEntryEndTime('');
    setFeedback(null);
  };

  const handleRemoveHoliday = (id: string) => {
    setHolidays((prev) => prev.filter((h) => h.id !== id));
  };

  const handleApply = async () => {
    if (workDays.length === 0) {
      setFeedback('Select at least one working weekday.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const nextCalendar: CalendarConfig = {
        iana_timezone: timezone.trim() || settings.calendar_config.iana_timezone,
        work_days: [...workDays].sort((a, b) => a - b),
        work_start: workStart,
        work_end: workEnd,
        lunch_break: hasLunch ? { start: lunchStart, end: lunchEnd } : null,
        holidays,
      };
      await updateSettings('calendar_config', nextCalendar);
      await recalculateCalendarSla(nextCalendar);
      handleClose();
    } catch (err) {
      setFeedback(formatErr(err, 'Failed to apply working calendar.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title="Working Calendar & Holidays"
      subtitle="Configure business hours, lunch break, and holiday or work suspension windows."
      onClose={handleClose}
      width={500}
      footer={
        <>
          <span className="font-mono text-[10.5px] text-[var(--ink-tertiary)] tabular-nums">
            {holidays.length} {holidays.length === 1 ? 'entry' : 'entries'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="h-[30px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleApply()}
              className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-50"
            >
              {busy ? 'Applying...' : 'Apply & Recalculate'}
            </button>
          </div>
        </>
      }
    >
      <label className="flex flex-col gap-1">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
          IANA Timezone
        </span>
        <input
          type="text"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12px] text-[var(--ink-primary)]"
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
          Working Days
        </span>
        <div className="flex flex-wrap gap-1">
          {WEEKDAYS.map((day) => {
            const active = workDays.includes(day.iso);
            return (
              <button
                key={day.iso}
                type="button"
                aria-pressed={active}
                onClick={() => toggleWeekday(day.iso)}
                className={[
                  'h-[28px] px-2.5 rounded-[6px] border text-[11.5px] font-medium transition-colors duration-[110ms]',
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]',
                ].join(' ')}
              >
                {day.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[11.5px] text-[var(--ink-secondary)]">Work Start</span>
          <input
            type="time"
            value={workStart}
            onChange={(e) => setWorkStart(e.target.value)}
            className="h-[30px] px-2 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12px] tabular-nums text-[var(--ink-primary)]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11.5px] text-[var(--ink-secondary)]">Work End</span>
          <input
            type="time"
            value={workEnd}
            onChange={(e) => setWorkEnd(e.target.value)}
            className="h-[30px] px-2 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12px] tabular-nums text-[var(--ink-primary)]"
          />
        </label>
      </div>

      <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
        <label className="flex items-center gap-2 text-[12.5px] text-[var(--ink-primary)] cursor-pointer">
          <input
            type="checkbox"
            checked={hasLunch}
            onChange={(e) => setHasLunch(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent)]"
          />
          <span>Include lunch break ({lunchStart}–{lunchEnd})</span>
        </label>
        {hasLunch && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--ink-secondary)]">Lunch Start</span>
              <input
                type="time"
                value={lunchStart}
                onChange={(e) => setLunchStart(e.target.value)}
                className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[11.5px] tabular-nums text-[var(--ink-primary)]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--ink-secondary)]">Lunch End</span>
              <input
                type="time"
                value={lunchEnd}
                onChange={(e) => setLunchEnd(e.target.value)}
                className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[11.5px] tabular-nums text-[var(--ink-primary)]"
              />
            </label>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
          Holidays &amp; Suspensions
        </span>
        <div className="p-2.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-col gap-2">
          <input
            type="text"
            aria-label="Holiday or suspension label"
            placeholder="Holiday or suspension label (e.g., Rizal Day)"
            value={entryLabel}
            onChange={(e) => setEntryLabel(e.target.value)}
            className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-0.5">
              <span className="text-[10.5px] text-[var(--ink-tertiary)]">Start date</span>
              <input
                type="date"
                aria-label="Start date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] font-mono text-[11.5px] text-[var(--ink-primary)]"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10.5px] text-[var(--ink-tertiary)]">
                End date (optional)
              </span>
              <input
                type="date"
                aria-label="End date"
                value={entryEndDate}
                onChange={(e) => setEntryEndDate(e.target.value)}
                className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] font-mono text-[11.5px] text-[var(--ink-primary)]"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10.5px] text-[var(--ink-tertiary)]">
                Start time (partial-day)
              </span>
              <input
                type="time"
                aria-label="Start time"
                value={entryStartTime}
                onChange={(e) => setEntryStartTime(e.target.value)}
                className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] font-mono text-[11.5px] text-[var(--ink-primary)]"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10.5px] text-[var(--ink-tertiary)]">
                End time (partial-day)
              </span>
              <input
                type="time"
                aria-label="End time"
                value={entryEndTime}
                onChange={(e) => setEntryEndTime(e.target.value)}
                className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] font-mono text-[11.5px] text-[var(--ink-primary)]"
              />
            </label>
          </div>
          <div>
            <button
              type="button"
              onClick={handleAddHoliday}
              className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-primary)]"
            >
              Add Entry
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          {holidays.map((h) => (
            <div
              key={h.id}
              className="px-2.5 py-1.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 text-[12px]"
            >
              <div className="min-w-0">
                <div className="font-medium text-[var(--ink-primary)] truncate">{h.label}</div>
                <div className="font-mono text-[10.5px] tabular-nums text-[var(--ink-tertiary)]">
                  {h.date}
                  {h.end_date ? ` → ${h.end_date}` : ''}
                  {h.start_time && h.end_time ? ` · ${h.start_time}–${h.end_time}` : ' · Full day'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleRemoveHoliday(h.id)}
                className="text-[11px] text-[var(--ink-tertiary)] hover:text-[var(--sla-breach-fg)] shrink-0"
              >
                Remove
              </button>
            </div>
          ))}
          {holidays.length === 0 && (
            <p className="text-[12px] text-[var(--ink-tertiary)]">
              No holidays or suspensions added yet.
            </p>
          )}
        </div>
      </div>

      {feedback && (
        <div className="px-3 py-2 rounded-[7px] border border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[12px] text-[var(--sla-breach-fg)]">
          {feedback}
        </div>
      )}
    </ModalShell>
  );
}
