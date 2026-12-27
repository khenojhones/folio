import { describe, expect, it } from 'vitest';
import { createTrackerFromPreset } from './presets';
import {
  exportBlueprint,
  instantiateBlueprint,
  parseBlueprint,
} from './blueprint-codec';
import type { Tracker } from './types';

const NOW = '2026-12-27T21:45:00+08:00';

describe('blueprint-codec', () => {
  it('exports only portable blueprint configuration with zero runtime/private data', () => {
    const tracker = createTrackerFromPreset('office_sla', 'Permits Desk', 'terracotta', NOW);
    tracker.next_seq = 44;
    tracker.sort_order = 3;
    tracker.is_archived = 0;
    tracker.deleted_at = null;

    // Simulate accidental runtime properties attached to the object
    const dirtyTracker = {
      ...tracker,
      items: [{ id: 'item-secret', title: 'Confidential Case' }],
      subtasks: [{ id: 'sub-secret', text: 'Sign permit' }],
      itemEvents: [{ id: 'ev-secret', actor_name: 'Maria Santos' }],
      actor_name: 'Maria Santos',
    } as Tracker;

    const exported = exportBlueprint(dirtyTracker, NOW);

    expect(exported.format).toBe('folio-blueprint');
    expect(exported.schemaVersion).toBe(1);
    expect(exported.exportedAt).toBe(NOW);

    expect(exported.blueprint).toEqual({
      name: 'Permits Desk',
      ink: 'terracotta',
      iconKey: tracker.icon_key,
      traits: tracker.traits,
      vocabulary: tracker.vocabulary,
      statuses: tracker.statuses,
      customFields: tracker.custom_fields,
      slaRules: tracker.sla_rules,
    });

    const bpKeys = Object.keys(exported.blueprint).sort();
    expect(bpKeys).toEqual([
      'customFields',
      'iconKey',
      'ink',
      'name',
      'slaRules',
      'statuses',
      'traits',
      'vocabulary',
    ]);

    const serialized = JSON.stringify(exported);
    for (const forbidden of [
      'items',
      'subtasks',
      'itemEvents',
      'next_seq',
      'actor_name',
      'sort_order',
      'is_archived',
      'deleted_at',
      'created_at',
      'updated_at',
      'Confidential Case',
      'Maria Santos',
      tracker.id,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }

    // Mutating exported object does not mutate source tracker
    exported.blueprint.statuses[0].label = 'Mutated';
    expect(tracker.statuses[0].label).not.toBe('Mutated');
  });

  it('parses a valid exported blueprint JSON and strips unexpected extra properties', () => {
    const tracker = createTrackerFromPreset('software', 'Core API', 'indigo', NOW);
    const exported = exportBlueprint(tracker, NOW);
    const tampered = {
      ...exported,
      extraRoot: 'should-be-dropped',
      blueprint: {
        ...exported.blueprint,
        items: [{ title: 'leaked' }],
        actor_name: 'Mallory',
      },
    };

    const result = parseBlueprint(JSON.stringify(tampered));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.blueprint).toEqual(exported);
    expect(JSON.stringify(result.blueprint)).not.toContain('leaked');
    expect(JSON.stringify(result.blueprint)).not.toContain('Mallory');
    expect(JSON.stringify(result.blueprint)).not.toContain('should-be-dropped');
  });

  it('rejects malformed JSON and invalid schema fields', () => {
    const tracker = createTrackerFromPreset('office_sla', 'Permits', 'pine', NOW);
    const valid = exportBlueprint(tracker, NOW);

    expect(parseBlueprint('{not json').ok).toBe(false);
    expect(parseBlueprint('null').ok).toBe(false);
    expect(parseBlueprint('[]').ok).toBe(false);

    expect(parseBlueprint(JSON.stringify({ ...valid, format: 'folio-patch' })).ok).toBe(false);
    expect(parseBlueprint(JSON.stringify({ ...valid, schemaVersion: 2 })).ok).toBe(false);
    expect(parseBlueprint(JSON.stringify({ ...valid, exportedAt: '' })).ok).toBe(false);

    expect(
      parseBlueprint(JSON.stringify({ ...valid, blueprint: { ...valid.blueprint, name: '   ' } })).ok
    ).toBe(false);
    expect(
      parseBlueprint(JSON.stringify({ ...valid, blueprint: { ...valid.blueprint, ink: 'neon' } })).ok
    ).toBe(false);
    expect(
      parseBlueprint(
        JSON.stringify({
          ...valid,
          blueprint: {
            ...valid.blueprint,
            traits: { ...valid.blueprint.traits, sla: 'yes' },
          },
        })
      ).ok
    ).toBe(false);
    expect(
      parseBlueprint(
        JSON.stringify({
          ...valid,
          blueprint: {
            ...valid.blueprint,
            vocabulary: { ...valid.blueprint.vocabulary, codePrefix: 123 },
          },
        })
      ).ok
    ).toBe(false);
    expect(
      parseBlueprint(
        JSON.stringify({
          ...valid,
          blueprint: { ...valid.blueprint, statuses: [] },
        })
      ).ok
    ).toBe(false);
    expect(
      parseBlueprint(
        JSON.stringify({
          ...valid,
          blueprint: {
            ...valid.blueprint,
            statuses: [{ id: 's1', label: 'Bad', color: '#000', category: 'archived' }],
          },
        })
      ).ok
    ).toBe(false);
    expect(
      parseBlueprint(
        JSON.stringify({
          ...valid,
          blueprint: {
            ...valid.blueprint,
            customFields: [{ id: 'f1', label: 'Weird', type: 'checkbox' }],
          },
        })
      ).ok
    ).toBe(false);
    expect(
      parseBlueprint(
        JSON.stringify({
          ...valid,
          blueprint: {
            ...valid.blueprint,
            customFields: [{ id: 'f1', label: 'Pick', type: 'single_select', options: [1, 2] }],
          },
        })
      ).ok
    ).toBe(false);
    expect(
      parseBlueprint(
        JSON.stringify({
          ...valid,
          blueprint: {
            ...valid.blueprint,
            slaRules: {
              tiers: [{ key: '3d', label: 'Bad', workDays: 0 }],
              defaultTier: '3d',
              warningPct: 20,
            },
          },
        })
      ).ok
    ).toBe(false);
    expect(
      parseBlueprint(
        JSON.stringify({
          ...valid,
          blueprint: {
            ...valid.blueprint,
            slaRules: {
              ...valid.blueprint.slaRules,
              warningPct: 120,
            },
          },
        })
      ).ok
    ).toBe(false);
  });

  it('instantiates a fresh tracker with new UUID and reset runtime fields', () => {
    const source = createTrackerFromPreset('software', 'Mobile App', 'plum', NOW);
    const exported = exportBlueprint(source, NOW);
    const later = '2026-12-28T09:00:00+08:00';

    const first = instantiateBlueprint(exported, later);
    const second = instantiateBlueprint(exported, later);

    expect(first.id).not.toBe(source.id);
    expect(first.id).not.toBe(second.id);
    expect(first.name).toBe('Mobile App');
    expect(first.ink).toBe('plum');
    expect(first.icon_key).toBe(source.icon_key);
    expect(first.traits).toEqual(source.traits);
    expect(first.vocabulary).toEqual(source.vocabulary);
    expect(first.statuses).toEqual(source.statuses);
    expect(first.custom_fields).toEqual(source.custom_fields);
    expect(first.sla_rules).toEqual(source.sla_rules);
    expect(first.next_seq).toBe(1);
    expect(first.sort_order).toBe(0);
    expect(first.is_archived).toBe(0);
    expect(first.deleted_at).toBeNull();
    expect(first.created_at).toBe(later);
    expect(first.updated_at).toBe(later);

    // Ensure instantiated arrays/objects are detached from the blueprint
    first.statuses[0].label = 'Changed';
    expect(exported.blueprint.statuses[0].label).not.toBe('Changed');
  });
});
