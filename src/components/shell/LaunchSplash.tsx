import { useEffect, useId, useRef, useState } from 'react';
import type { ThemeMode } from '../../core/types';

export interface LaunchSplashProps {
  ready: boolean;
  theme: ThemeMode;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;

function createCubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;

  return (t: number) => {
    const x = clamp01(t);
    if (x === 0 || x === 1) return x;
    let u = x;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(u) - x;
      if (Math.abs(err) < 1e-5) break;
      const d = sampleDX(u);
      if (Math.abs(d) < 1e-6) break;
      u -= err / d;
    }
    return clamp01(sampleY(clamp01(u)));
  };
}

const easeDeskSnap = createCubicBezier(0.2, 0.96, 0.28, 1.0);

function computeFacetPoints(t4: number, t3: number, t2: number, t1: number) {
  const f = (n: number) => n.toFixed(2);
  const w4 = 20 * clamp01(t4);
  const x4 = 31 + w4;
  const p4 = t4 > 0.004 ? `31,98 ${f(x4)},${f(98 - 0.5 * w4)} ${f(x4)},${f(98 + 0.5 * w4)}` : '';

  const x3 = 31 + 52 * clamp01(t3);
  let p3 = '';
  if (t3 > 0.004) {
    if (x3 <= 51) {
      const dx = x3 - 31;
      p3 = `31,98 ${f(x3)},${f(98 - 1.5 * dx)} ${f(x3)},${f(98 - 0.5 * dx)}`;
    } else {
      const dx = x3 - 51;
      p3 = `31,98 51,68 ${f(x3)},${f(68 - 0.5 * dx)} ${f(x3)},${f(88 - 0.5 * dx)} 51,88`;
    }
  }

  const h2 = 56 * clamp01(t2);
  const p2TopLeftY = 98 - h2;
  let p2 = '';
  let p2CreaseX = 31;
  if (t2 > 0.004) {
    if (h2 <= 40) {
      p2CreaseX = 31 + 0.5 * h2;
      p2 = `31,98 31,${f(p2TopLeftY)} ${f(p2CreaseX)},${f(98 - 0.75 * h2)}`;
    } else {
      p2CreaseX = 51;
      p2 = `31,98 31,${f(p2TopLeftY)} 51,${f(p2TopLeftY + 10)} 51,68`;
    }
  }

  const dy2 = Math.max(0, p2TopLeftY - 42);
  const y0 = 42 + dy2;
  const y3 = 52 + dy2;
  const x1 = Math.min(31 + 60 * clamp01(t1), h2 < 40 ? p2CreaseX : 91);
  let p1 = '';
  if (t1 > 0.004 && x1 > 31.2) {
    if (x1 <= 51) {
      const dx = x1 - 31;
      p1 = `31,${f(y0)} ${f(x1)},${f(y0 - 0.5 * dx)} ${f(x1)},${f(y0 + 0.5 * dx)}`;
    } else {
      p1 = `31,${f(y0)} ${f(x1)},${f(y0 - 0.5 * (x1 - 31))} ${f(x1)},${f(y3 - 0.5 * (x1 - 51))} 51,${f(y3)}`;
    }
  }

  return { p4, p3, p2, p1 };
}

/**
 * Instant Desk Open splash overlay featuring the Pure Facet v2.0 origami unfold.
 */
export function LaunchSplash({ ready, theme }: LaunchSplashProps) {
  const uid = useId().replace(/:/g, '');
  const isDark = theme === 'dark';
  const [phase, setPhase] = useState<'visible' | 'hiding' | 'gone'>('visible');
  const [showWordmark, setShowWordmark] = useState(false);
  const readyRef = useRef(ready);

  const p1Ref = useRef<SVGPolygonElement | null>(null);
  const p2Ref = useRef<SVGPolygonElement | null>(null);
  const p3Ref = useRef<SVGPolygonElement | null>(null);
  const p4Ref = useRef<SVGPolygonElement | null>(null);
  const cp1Ref = useRef<SVGPolygonElement | null>(null);
  const cp2Ref = useRef<SVGPolygonElement | null>(null);
  const cp3Ref = useRef<SVGPolygonElement | null>(null);
  const cp4Ref = useRef<SVGPolygonElement | null>(null);
  const sheenRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    readyRef.current = ready;
  }, [ready]);

  useEffect(() => {
    if (phase !== 'visible') return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let startTs: number | null = null;

    const syncPoly = (
      el: SVGPolygonElement | null,
      clipEl: SVGPolygonElement | null,
      pts: string,
      opacity = 1
    ) => {
      if (!el) return;
      if (pts) {
        el.setAttribute('points', pts);
        el.setAttribute('visibility', 'visible');
        el.setAttribute('opacity', opacity.toFixed(3));
        clipEl?.setAttribute('points', pts);
      } else {
        el.setAttribute('visibility', 'hidden');
        clipEl?.setAttribute('points', '');
      }
    };

    const tick = (ts: number) => {
      if (startTs === null) startTs = ts;
      const elapsed = ts - startTs;

      if (reduced) {
        const pts = computeFacetPoints(1, 1, 1, 1);
        syncPoly(p4Ref.current, cp4Ref.current, pts.p4, 1);
        syncPoly(p3Ref.current, cp3Ref.current, pts.p3, 1);
        syncPoly(p2Ref.current, cp2Ref.current, pts.p2, 1);
        syncPoly(p1Ref.current, cp1Ref.current, pts.p1, 1);
      } else {
        const t4 = easeDeskSnap(clamp01(elapsed / 145));
        const t3 = easeDeskSnap(clamp01((elapsed - 30) / 230));
        const t2 = easeDeskSnap(clamp01((elapsed - 65) / 185));
        const t1 = easeDeskSnap(clamp01((elapsed - 145) / 195));
        const pts = computeFacetPoints(t4, t3, t2, t1);

        let o = 1;
        let sheenPos = -1;
        if (elapsed >= 295 && elapsed <= 475) {
          sheenPos = easeInOutSine((elapsed - 295) / 180);
        } else if (elapsed > 475 && !readyRef.current) {
          const cycle = ((elapsed - 475) % 1150) / 1150;
          sheenPos = easeInOutSine(clamp01(cycle * 1.18));
          o = 0.94 + 0.06 * Math.sin((elapsed / 1000) * Math.PI * 2.1);
        }

        syncPoly(p4Ref.current, cp4Ref.current, pts.p4, o);
        syncPoly(p3Ref.current, cp3Ref.current, pts.p3, o);
        syncPoly(p2Ref.current, cp2Ref.current, pts.p2, o);
        syncPoly(p1Ref.current, cp1Ref.current, pts.p1, o);

        if (sheenRef.current) {
          if (sheenPos >= 0 && sheenPos <= 1) {
            sheenRef.current.setAttribute('transform', `translate(${lerp(-44, 154, sheenPos).toFixed(2)}, 0)`);
            sheenRef.current.setAttribute('opacity', Math.sin(sheenPos * Math.PI).toFixed(3));
          } else {
            sheenRef.current.setAttribute('opacity', '0');
          }
        }
      }

      if (elapsed > 140) setShowWordmark(true);

      const minMs = reduced ? 160 : 480;
      if (elapsed >= minMs && readyRef.current) {
        setPhase('hiding');
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'hiding') return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setPhase('gone'), reduced ? 80 : 260);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (phase === 'gone') return null;

  const g1 = isDark ? ['#FDF8F0', '#EAE0CE'] : ['#FAF4EA', '#E7DAC6'];
  const g2 = isDark ? ['#9DAAB8', '#6B7888'] : ['#8E9BA9', '#626F7E'];
  const g3 = isDark ? ['#EB9A6D', '#C56439'] : ['#E39162', '#BC5E34'];
  const g4 = isDark ? ['#3C4756', '#262E39'] : ['#2E3844', '#1A2129'];
  const hiding = phase === 'hiding';

  return (
    <div
      data-testid="launch-splash"
      aria-hidden="true"
      className={[
        'no-print fixed inset-x-0 bottom-0 top-[36px] z-[65] bg-[var(--bg-canvas)] flex flex-col items-center justify-center gap-3',
        'transition-all duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
        hiding ? 'opacity-0 scale-[1.032] pointer-events-none' : 'opacity-100 scale-100',
      ].join(' ')}
    >
      <div
        className={[
          'w-[88px] h-[88px] transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
          hiding ? 'scale-[1.06] -translate-y-1' : 'scale-100',
        ].join(' ')}
      >
        <svg className="w-full h-full block overflow-visible" viewBox="0 0 120 120" fill="none">
          <defs>
            <linearGradient id={`${uid}-g1`} x1="31" y1="12" x2="91" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={g1[0]} /><stop offset="100%" stopColor={g1[1]} />
            </linearGradient>
            <linearGradient id={`${uid}-g2`} x1="41" y1="42" x2="41" y2="98" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={g2[0]} /><stop offset="100%" stopColor={g2[1]} />
            </linearGradient>
            <linearGradient id={`${uid}-g3`} x1="83" y1="52" x2="34" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={g3[0]} /><stop offset="100%" stopColor={g3[1]} />
            </linearGradient>
            <linearGradient id={`${uid}-g4`} x1="41" y1="88" x2="41" y2="108" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={g4[0]} /><stop offset="100%" stopColor={g4[1]} />
            </linearGradient>
            <linearGradient id={`${uid}-sheen`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <clipPath id={`${uid}-clip`}>
              <polygon ref={cp4Ref} points="" />
              <polygon ref={cp3Ref} points="" />
              <polygon ref={cp2Ref} points="" />
              <polygon ref={cp1Ref} points="" />
            </clipPath>
          </defs>
          <polygon ref={p4Ref} points="" fill={`url(#${uid}-g4)`} stroke={`url(#${uid}-g4)`} strokeWidth="0.4" strokeLinejoin="round" visibility="hidden" />
          <polygon ref={p3Ref} points="" fill={`url(#${uid}-g3)`} stroke={`url(#${uid}-g3)`} strokeWidth="0.4" strokeLinejoin="round" visibility="hidden" />
          <polygon ref={p2Ref} points="" fill={`url(#${uid}-g2)`} stroke={`url(#${uid}-g2)`} strokeWidth="0.4" strokeLinejoin="round" visibility="hidden" />
          <polygon ref={p1Ref} points="" fill={`url(#${uid}-g1)`} stroke={`url(#${uid}-g1)`} strokeWidth="0.4" strokeLinejoin="round" visibility="hidden" />
          <g clipPath={`url(#${uid}-clip)`} pointerEvents="none">
            <g ref={sheenRef} transform="translate(-44, 0)" opacity="0">
              <rect x="0" y="-20" width="42" height="160" transform="skewX(-26.565)" fill={`url(#${uid}-sheen)`} />
            </g>
          </g>
        </svg>
      </div>

      <span
        className={[
          'font-sans text-[13px] font-bold tracking-[0.26em] pl-[0.26em] text-[var(--ink-primary)] transition-opacity duration-[200ms]',
          showWordmark ? 'opacity-100' : 'opacity-0',
        ].join(' ')}
      >
        FOLIO
      </span>
    </div>
  );
}
