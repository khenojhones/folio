import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';
import type { CustomFieldDef } from './types';

export function detectLocalIanaTimezone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && typeof resolved === 'string' && resolved.trim().length > 0) {
      return resolved;
    }
  } catch {
    // Fallback below when Intl timezone detection is unavailable
  }
  return 'Asia/Manila';
}

export function nowIsoInTz(tz: string, date: Date = new Date()): string {
  const zoned = new TZDate(date.getTime(), tz);
  return format(zoned, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

export function formatDisplayTimestamp(isoOrEpoch: string | number, tz: string): string {
  const ms = typeof isoOrEpoch === 'number' ? isoOrEpoch : Date.parse(isoOrEpoch);
  if (Number.isNaN(ms)) {
    return '';
  }
  const zoned = new TZDate(ms, tz);
  return format(zoned, 'MMM d, yyyy h:mm a');
}

export function computeSearchableValuesText(
  customValues: Record<string, string | number | null>,
  fields: CustomFieldDef[]
): string {
  const parts: string[] = [];
  for (const field of fields) {
    if (field.archived) {
      continue;
    }
    const val = customValues[field.id];
    if (val === null || val === undefined) {
      continue;
    }
    const str = String(val).trim();
    if (str.length > 0) {
      parts.push(str);
    }
  }
  return parts.join(' ');
}
