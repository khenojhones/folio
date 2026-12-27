import { describe, expect, it } from 'vitest';
import { DEFAULT_SLA_RULES } from './presets';
import { parseQuickInput } from './quick-capture-parser';
import type { TraitFlags } from './types';

const ALL_ON: TraitFlags = {
  pipeline: true,
  sla: true,
  physical: true,
  hierarchy: true,
  metrics: true,
};

const ALL_OFF: TraitFlags = {
  pipeline: false,
  sla: false,
  physical: false,
  hierarchy: false,
  metrics: false,
};

describe('parseQuickInput', () => {
  it('parses @3d/@7d/@20d and @yesterday when sla trait is ON', () => {
    const res = parseQuickInput('Renew permit @7d @yesterday', ALL_ON, DEFAULT_SLA_RULES);
    expect(res.cleanTitle).toBe('Renew permit');
    expect(res.slaTier).toBe('7d');
    expect(res.slaTierIsDefault).toBe(false);
    expect(res.backdated).toBe(true);
    expect(res.tokens.some((t) => t.kind === 'sla_tier' && t.label === '@7d')).toBe(true);
    expect(res.tokens.some((t) => t.kind === 'backdated' && t.label === '@yesterday')).toBe(true);
  });

  it('matches SLA tier keys case-insensitively and preserves canonical key', () => {
    const res = parseQuickInput('Approve clearance @20D @YESTERDAY', ALL_ON, DEFAULT_SLA_RULES);
    expect(res.cleanTitle).toBe('Approve clearance');
    expect(res.slaTier).toBe('20d');
    expect(res.slaTierIsDefault).toBe(false);
    expect(res.backdated).toBe(true);
  });

  it('leaves @3d and @yesterday literally in cleanTitle when sla trait is OFF', () => {
    const res = parseQuickInput('Check @3d report @yesterday', ALL_OFF, DEFAULT_SLA_RULES);
    expect(res.cleanTitle).toBe('Check @3d report @yesterday');
    expect(res.slaTier).toBeNull();
    expect(res.slaTierIsDefault).toBe(false);
    expect(res.backdated).toBe(false);
    expect(res.tokens).toEqual([]);
  });

  it('defaults slaTier to slaRules.defaultTier with removable chip when sla ON and omitted', () => {
    const res = parseQuickInput('Incoming memo', ALL_ON, DEFAULT_SLA_RULES);
    expect(res.cleanTitle).toBe('Incoming memo');
    expect(res.slaTier).toBe('3d');
    expect(res.slaTierIsDefault).toBe(true);
    expect(res.tokens).toContainEqual({
      kind: 'sla_tier',
      label: '@3d',
      removable: true,
    });
  });

  it('parses integer and decimal @Npts when metrics trait is ON', () => {
    const intRes = parseQuickInput('Fix parser @5pts', ALL_ON, DEFAULT_SLA_RULES);
    expect(intRes.cleanTitle).toBe('Fix parser');
    expect(intRes.points).toBe(5);
    expect(intRes.tokens.some((t) => t.kind === 'points' && t.label === '@5pts')).toBe(true);

    const decRes = parseQuickInput('Write docs @2.5PTS', ALL_ON, DEFAULT_SLA_RULES);
    expect(decRes.cleanTitle).toBe('Write docs');
    expect(decRes.points).toBe(2.5);
  });

  it('leaves @5pts literally in cleanTitle when metrics trait is OFF', () => {
    const traits: TraitFlags = { ...ALL_OFF, sla: true };
    const res = parseQuickInput('Task @5pts', traits, DEFAULT_SLA_RULES);
    expect(res.cleanTitle).toBe('Task @5pts');
    expect(res.points).toBeNull();
  });

  it('parses @low, @normal, @high, @urgent into priority regardless of sla/metrics traits', () => {
    for (const level of ['low', 'normal', 'high', 'urgent'] as const) {
      const res = parseQuickInput(`Call office @${level.toUpperCase()}`, ALL_OFF, DEFAULT_SLA_RULES);
      expect(res.cleanTitle).toBe('Call office');
      expect(res.priority).toBe(level);
      expect(res.tokens).toContainEqual({
        kind: 'priority',
        label: `@${level}`,
        removable: true,
      });
    }
  });

  it('does not parse embedded @ tokens inside emails or words', () => {
    const res = parseQuickInput('Email user@low.example @high', ALL_OFF, DEFAULT_SLA_RULES);
    expect(res.cleanTitle).toBe('Email user@low.example');
    expect(res.priority).toBe('high');
  });

  it('collapses duplicate spaces and trims cleanTitle', () => {
    const res = parseQuickInput('   Draft   @3d    letter   @urgent   @5pts   ', ALL_ON, DEFAULT_SLA_RULES);
    expect(res.cleanTitle).toBe('Draft letter');
    expect(res.slaTier).toBe('3d');
    expect(res.slaTierIsDefault).toBe(false);
    expect(res.priority).toBe('urgent');
    expect(res.points).toBe(5);
  });

  it('keeps the last token when repeated tokens of the same kind appear', () => {
    const res = parseQuickInput('Audit @3d @20d @low @high @2pts @8pts', ALL_ON, DEFAULT_SLA_RULES);
    expect(res.cleanTitle).toBe('Audit');
    expect(res.slaTier).toBe('20d');
    expect(res.priority).toBe('high');
    expect(res.points).toBe(8);
    expect(res.tokens.filter((t) => t.kind === 'sla_tier')).toHaveLength(1);
    expect(res.tokens.filter((t) => t.kind === 'priority')).toHaveLength(1);
    expect(res.tokens.filter((t) => t.kind === 'points')).toHaveLength(1);
  });
});
