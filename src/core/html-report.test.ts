import { describe, expect, it } from 'vitest';
import { generateHtmlReport } from './html-report';
import { DEFAULT_CALENDAR_CONFIG, createTrackerFromPreset } from './presets';
import type { CalendarConfig, Item, ItemEvent } from './types';

const CALENDAR: CalendarConfig = {
  ...DEFAULT_CALENDAR_CONFIG,
  iana_timezone: 'Asia/Manila',
};

const NOW_ISO = '2026-12-27T21:15:00+08:00';

describe('generateHtmlReport', () => {
  const tracker = createTrackerFromPreset('office_sla', 'Permits & <Licenses>', 'terracotta', NOW_ISO);

  const item: Item = {
    id: 'item_1',
    tracker_id: tracker.id,
    code: 'D1-001',
    title: '<script>alert("xss")</script> Business Permit',
    status_id: 'review',
    priority: 'high',
    last_context_note: 'Waiting for <b>mayor</b>\'s "stamp" & seal',
    custom_values: {
      fld_applicant: '<img src=x onerror=alert(1)> Maria',
      fld_desk: 'Window 2',
    },
    searchable_values_text: 'Maria Window 2',
    points: 5,
    sla_tier: '3d',
    sla_started_at: '2026-12-21T09:00:00+08:00',
    sla_due_at: '2026-12-24T09:00:00+08:00',
    sla_paused_at: null,
    sla_pause_intervals: [],
    sla_completed_at: null,
    is_archived: 0,
    deleted_at: null,
    created_at: '2026-12-21T09:00:00+08:00',
    updated_at: NOW_ISO,
  };

  const event: ItemEvent = {
    id: 'evt_1',
    item_id: item.id,
    tracker_id: tracker.id,
    event_type: 'created',
    message: 'Created <script>evil()</script> entry',
    actor_name: 'Elena <Admin>',
    payload_json: null,
    created_at: '2026-12-21T09:00:00+08:00',
  };

  it('escapes HTML special characters across all dynamic fields to prevent XSS', () => {
    const html = generateHtmlReport({
      tracker,
      items: [item],
      eventsByItemId: { [item.id]: [event] },
      calendar: CALENDAR,
      includeAudit: true,
      generatedAtIso: NOW_ISO,
      slaLabelsByItemId: { [item.id]: '<b>Overdue</b> 1d' },
    });

    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).not.toContain('<script>evil()</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<Licenses>');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; Business Permit');
    expect(html).toContain('Permits &amp; &lt;Licenses&gt;');
    expect(html).toContain('&lt;b&gt;mayor&lt;/b&gt;&#39;s &quot;stamp&quot; &amp; seal');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; Maria');
    expect(html).toContain('Elena &lt;Admin&gt;');
    expect(html).toContain('&lt;b&gt;Overdue&lt;/b&gt; 1d');
  });

  it('includes Chain of Custody audit log only when includeAudit is true', () => {
    const withoutAudit = generateHtmlReport({
      tracker,
      items: [item],
      eventsByItemId: { [item.id]: [event] },
      calendar: CALENDAR,
      includeAudit: false,
      generatedAtIso: NOW_ISO,
    });
    expect(withoutAudit).not.toContain('Chain of Custody');
    expect(withoutAudit).not.toContain('Created &lt;script&gt;evil()&lt;/script&gt; entry');

    const withAudit = generateHtmlReport({
      tracker,
      items: [item],
      eventsByItemId: { [item.id]: [event] },
      calendar: CALENDAR,
      includeAudit: true,
      generatedAtIso: NOW_ISO,
    });
    expect(withAudit).toContain('Chain of Custody');
    expect(withAudit).toContain('Created &lt;script&gt;evil()&lt;/script&gt; entry');
  });

  it('formats timestamps as MMM D, YYYY h:mm A and embeds zero external assets', () => {
    const html = generateHtmlReport({
      tracker,
      items: [item],
      eventsByItemId: { [item.id]: [event] },
      calendar: CALENDAR,
      includeAudit: true,
      generatedAtIso: NOW_ISO,
    });

    expect(html).toContain('Dec 27, 2026 9:15 PM');
    expect(html).toContain('Dec 21, 2026 9:00 AM');
    expect(html).toContain('Dec 24, 2026 9:00 AM');
    expect(html).toContain('#f1efe9');
    expect(html).toContain('#181715');
    expect(html).not.toMatch(/<link\b/i);
    expect(html).not.toMatch(/<script\b/i);
    expect(html).not.toMatch(/https?:\/\//i);
  });
});
