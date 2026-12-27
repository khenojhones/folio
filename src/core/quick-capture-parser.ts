import type { PriorityLevel, SlaRules, TraitFlags } from './types';

export interface ParsedQuickCaptureToken {
  kind: string;
  label: string;
  removable: boolean;
}

export interface ParsedQuickCapture {
  cleanTitle: string;
  slaTier: string | null;
  slaTierIsDefault: boolean;
  backdated: boolean;
  points: number | null;
  priority: PriorityLevel | null;
  tokens: ParsedQuickCaptureToken[];
}

const PRIORITY_SET = new Set<PriorityLevel>(['low', 'normal', 'high', 'urgent']);
const POINTS_PATTERN = /^@(\d+(?:\.\d+)?)pts$/i;

function upsertToken(tokens: ParsedQuickCaptureToken[], next: ParsedQuickCaptureToken): void {
  const idx = tokens.findIndex((t) => t.kind === next.kind);
  if (idx >= 0) {
    tokens[idx] = next;
  } else {
    tokens.push(next);
  }
}

export function parseQuickInput(
  raw: string,
  traits: TraitFlags,
  slaRules: SlaRules
): ParsedQuickCapture {
  const tierKeyByLower = new Map<string, string>();
  if (traits.sla) {
    for (const tier of slaRules.tiers) {
      tierKeyByLower.set(tier.key.toLowerCase(), tier.key);
    }
  }

  let slaTier: string | null = null;
  let slaTierIsDefault = false;
  let backdated = false;
  let points: number | null = null;
  let priority: PriorityLevel | null = null;

  const tokens: ParsedQuickCaptureToken[] = [];
  const titleParts: string[] = [];

  for (const part of raw.trim().split(/\s+/)) {
    if (!part) {
      continue;
    }

    if (part.startsWith('@')) {
      const lowerBody = part.slice(1).toLowerCase();

      if (traits.sla && lowerBody === 'yesterday') {
        backdated = true;
        upsertToken(tokens, { kind: 'backdated', label: '@yesterday', removable: true });
        continue;
      }

      if (traits.sla) {
        const canonicalTier = tierKeyByLower.get(lowerBody);
        if (canonicalTier !== undefined) {
          slaTier = canonicalTier;
          slaTierIsDefault = false;
          upsertToken(tokens, {
            kind: 'sla_tier',
            label: `@${canonicalTier}`,
            removable: true,
          });
          continue;
        }
      }

      if (traits.metrics) {
        const ptsMatch = POINTS_PATTERN.exec(part);
        if (ptsMatch) {
          const parsedPoints = Number(ptsMatch[1]);
          if (Number.isFinite(parsedPoints)) {
            points = parsedPoints;
            upsertToken(tokens, {
              kind: 'points',
              label: `@${parsedPoints}pts`,
              removable: true,
            });
            continue;
          }
        }
      }

      if (PRIORITY_SET.has(lowerBody as PriorityLevel)) {
        const level = lowerBody as PriorityLevel;
        priority = level;
        upsertToken(tokens, {
          kind: 'priority',
          label: `@${level}`,
          removable: true,
        });
        continue;
      }
    }

    titleParts.push(part);
  }

  if (traits.sla && slaTier === null && slaRules.defaultTier) {
    const canonicalDefault =
      tierKeyByLower.get(slaRules.defaultTier.toLowerCase()) ?? slaRules.defaultTier;
    slaTier = canonicalDefault;
    slaTierIsDefault = true;
    upsertToken(tokens, {
      kind: 'sla_tier',
      label: `@${canonicalDefault}`,
      removable: true,
    });
  }

  return {
    cleanTitle: titleParts.join(' '),
    slaTier,
    slaTierIsDefault,
    backdated,
    points,
    priority,
    tokens,
  };
}
