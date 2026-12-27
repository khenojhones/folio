import { describe, expect, it } from 'vitest';
import { renderQrSvg } from './qr-svg';

describe('renderQrSvg', () => {
  it('returns deterministic valid SVG markup for the same payload', () => {
    const first = renderQrSvg('D1-044', 128);
    const second = renderQrSvg('D1-044', 128);
    expect(first).toBe(second);
    expect(first.startsWith('<svg')).toBe(true);
    expect(first.endsWith('</svg>')).toBe(true);
    expect(first).toContain('width="128"');
    expect(first).toContain('height="128"');
    expect(first).toContain('shape-rendering="crispEdges"');
    expect(first).toContain('fill="#ffffff"');
    expect(first).toContain('fill="#181715"');
  });

  it('produces distinct SVG markup for different payloads', () => {
    const a = renderQrSvg('D1-044');
    const b = renderQrSvg('D1-045');
    expect(a).not.toBe(b);
  });

  it('includes dark module geometry and quiet zone with zero external asset URLs', () => {
    const svg = renderQrSvg('D1-044');
    const viewBoxMatch = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
    expect(viewBoxMatch).not.toBeNull();
    const size = Number(viewBoxMatch?.[1]);
    expect(size).toBeGreaterThanOrEqual(25);
    expect(svg).toContain('<path d="M');

    const urls = svg.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
    expect(urls.every((u) => u === 'http://www.w3.org/2000/svg')).toBe(true);
  });
});
