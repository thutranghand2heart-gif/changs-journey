import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import type { JourneySettings } from '../../db/schema';
import { useBlobUrl } from '../../ui/core';
import { t } from '../../lib/i18n';

/**
 * V1.3 Chang's Magical Flight — the personal countdown sticker (never a default Santa) flies across the WHOLE viewport:
 * several passes left↔right, a loop, a figure-8, altitude changes, near/far scaling, gold star-dust trail.
 * The artwork itself is never altered: only CSS transforms (position, scale, a slight tilt, and a horizontal mirror
 * so the sleigh faces where it is flying).
 */

// Waypoints in viewport units (x 0..1, y 0..1) with depth z (0 far … 1 near). Off-screen x lets it fly in/out.
type Pt = [number, number, number];
const loop = (cx: number, cy: number, r: number, z: number, n = 8, start = 0, dir = 1): Pt[] =>
  Array.from({ length: n }, (_, i) => { const a = start + dir * (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r, z] as Pt; });
const eight = (cx: number, cy: number, rx: number, ry: number, z: number, n = 14): Pt[] =>
  Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.sin(a) * rx, cy + Math.sin(2 * a) * ry, z + 0.25 * Math.cos(a)] as Pt; });
export const FLIGHT: Pt[] = [
  [-0.45, 0.22, 0.55],
  [0.25, 0.16, 0.6],
  [0.6, 0.26, 0.7],
  ...loop(0.72, 0.36, 0.14, 0.8, 8, -Math.PI / 2, 1), // a full loop on the right
  [0.95, 0.3, 0.75],
  [1.4, 0.4, 0.5], // out to the right
  [1.3, 0.62, 0.35], // turn around off-screen, lower and farther
  [0.7, 0.66, 0.4],
  [0.3, 0.58, 0.55],
  ...eight(0.5, 0.45, 0.32, 0.12, 0.65), // figure-8 in the middle
  [0.15, 0.4, 0.8],
  [-0.4, 0.3, 0.95], // out to the left, close
  [-0.35, 0.12, 0.45], // around, high and far
  [0.4, 0.08, 0.5],
  [0.8, 0.18, 0.65],
  [1.45, 0.24, 0.6], // final exit right
];

function catmull(p0: number, p1: number, p2: number, p3: number, u: number) {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}
/** Position on the path at s ∈ [0, 1] (closed = continuous mode, wraps around). */
export function flightAt(s: number, closed: boolean): Pt {
  const P = FLIGHT;
  const n = closed ? P.length : P.length - 1;
  const f = Math.min(n - 1e-6, Math.max(0, s * n));
  const i = Math.floor(f), u = f - i;
  const at = (k: number) => (closed ? P[(k + P.length) % P.length] : P[Math.min(P.length - 1, Math.max(0, k))]);
  const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
  return [catmull(a[0], b[0], c[0], d[0], u), catmull(a[1], b[1], c[1], d[1], u), catmull(a[2], b[2], c[2], d[2], u)];
}

export function MagicalFlight({ blobId, mode, design, economy = false, onEnd }: { blobId?: string; mode: 'once' | 'timed' | 'loop'; design?: JourneySettings['flight']; economy?: boolean; onEnd: () => void }) {
  const { url } = useBlobUrl(blobId);
  const el = useRef<HTMLDivElement | null>(null);
  const cv = useRef<HTMLCanvasElement | null>(null);
  const [aspect, setAspect] = useState(2.7);

  useEffect(() => {
    if (!url) return;
    const node = el.current, c = cv.current;
    if (!node || !c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 24;
    const stamp = sprite.getContext('2d')!;
    const gradient = stamp.createRadialGradient(12, 12, 0, 12, 12, 12);
    gradient.addColorStop(0, '#fff8e0');
    gradient.addColorStop(.4, '#f0d28a');
    gradient.addColorStop(1, '#d5b47700');
    stamp.fillStyle = gradient;
    stamp.fillRect(0, 0, 24, 24);

    let dpr = Math.min(economy ? 1 : 2, devicePixelRatio || 1);
    let W = 0, H = 0, width = 0, height = 0, top = 0, bottom = 0;
    // V1.4.4 safe flight zone: below the status bar and page header, above the tab bar and home indicator.
    // V1.4.5: a custom property holding env() is not resolved by getComputedStyle (it returns the raw "env(...)" text,
    // so the old reading was always 0 on a real iPhone). Measure the resolved length with a probe element instead.
    const inset = (name: string) => {
      const probe = document.createElement('div');
      probe.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;left:0;top:0;width:0;height:var(${name})`;
      document.body.appendChild(probe);
      const v = probe.getBoundingClientRect().height;
      probe.remove();
      return Number.isFinite(v) ? v : 0;
    };
    const fit = () => {
      W = innerWidth; H = innerHeight;
      top = inset('--sys-t') + 64;
      bottom = H - Math.max(inset('--safe-b'), 8) - 100;
      c.width = W * dpr; c.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      width = Math.min(300, Math.max(170, W * .5)) * (design?.size ?? 1);
      height = width / aspect;
      node.style.width = `${width}px`;
      node.style.height = `${height}px`;
    };
    fit();
    addEventListener('resize', fit);

    const duration = mode === 'once' ? 13000 : 26000;
    const speed = design?.speed ?? 1;
    const amount = design?.range ?? 1;
    let elapsed = 0, previousFrame = performance.now(), lastPaint = previousFrame;
    let prev = flightAt(0, mode === 'loop');
    let face = 1, raf = 0, cursor = 0, carry = 0, slowFrames = 0;
    const dust = Array.from({ length: economy ? 64 : 120 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, r: 0 }));

    const frame = (now: number) => {
      const delta = now - previousFrame;
      previousFrame = now;
      if (document.hidden) return;
      elapsed += delta;
      const progress = elapsed * speed / duration;
      if ((mode === 'once' && progress >= 1) || (mode === 'timed' && elapsed >= duration)) { onEnd(); return; }

      // Use a lower canvas resolution if this journey repeatedly misses its frame budget.
      slowFrames = delta > 23 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 24 && dpr > 1) { dpr = 1; fit(); }
      const paintDelta = now - lastPaint;
      if (economy && paintDelta < 30) { raf = requestAnimationFrame(frame); return; }
      const step = Math.min(3, paintDelta / (1000 / 60));
      lastPaint = now;
      const p = flightAt(progress % 1, mode !== 'once');
      const scale = .5 + p[2] * .6;
      const halfW = width * scale / 2, halfH = height * scale / 2;
      // vertical: the path's 0..1 band is mapped into the safe zone, so the sleigh never reaches the Dynamic Island,
      // the page title bar or the tab bar
      // horizontal: enter/leave from the side only at the very start/end of a single pass; otherwise stay on screen
      const edge = mode === 'once' && (progress < .035 || progress > .965);
      const x = edge ? p[0] * W : Math.min(W - halfW * .6, Math.max(halfW * .6, p[0] * W));
      const vx = (p[0] - prev[0]) * W, vy = (p[1] - prev[1]) * H;
      if (Math.abs(vx) > .4) face = vx >= 0 ? 1 : -1;
      const tilt = Math.max(-16, Math.min(16, Math.atan2(vy, Math.abs(vx) + .001) * 180 / Math.PI));
      // the banked sleigh's bounding box is taller than the upright one: clamp with the rotated half-height
      const rad = Math.abs(tilt) * Math.PI / 180;
      const halfBox = halfH * Math.cos(rad) + halfW * Math.sin(rad);
      const yRel = Math.min(1, Math.max(0, .42 + (p[1] - .42) * amount));
      const y = Math.min(bottom - halfBox, Math.max(top + halfBox, top + halfBox + yRel * Math.max(0, bottom - top - 2 * halfBox)));
      node.style.transform = `translate3d(${x - width / 2}px, ${y - height / 2}px, 0) rotate(${tilt * face}deg) scaleX(${face}) scale(${scale})`;
      prev = p;

      carry += step * (economy ? 1 : 2);
      const count = Math.floor(carry);
      carry -= count;
      const w = width * scale, h = height * scale;
      for (let i = 0; i < count; i++) {
        const particle = dust[cursor];
        cursor = (cursor + 1) % dust.length;
        particle.x = x - face * w * .42 + (Math.random() - .5) * 10;
        particle.y = y + h * (.12 + (Math.random() - .5) * .35);
        particle.vx = -face * (.3 + Math.random() * .8);
        particle.vy = .15 + Math.random() * .5;
        particle.life = 1;
        particle.r = (1.5 + Math.random() * 2.8) * scale * 2.2;
      }

      ctx.clearRect(0, 0, W, H);
      for (const particle of dust) {
        if (particle.life <= 0) continue;
        particle.life = Math.max(0, particle.life - .018 * step);
        particle.x += particle.vx * step;
        particle.y += particle.vy * step;
        ctx.globalAlpha = particle.life * .9;
        const r = particle.r;
        ctx.drawImage(sprite, particle.x - r, particle.y - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };
    const visibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        previousFrame = lastPaint = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', fit);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [url, mode, aspect, design?.speed, design?.range, design?.size, economy]);

  if (!url) return null;
  // V1.4.5: the flight is drawn ON a dedicated stage above the content scroller (it was hidden behind opaque cards in
  // V1.4.4) but below the tab bar, sheets and toasts. The stage is clipped to the band between the system safe area and
  // the tab bar, never takes pointer events, and the one "Dừng bay" button is the only interactive part.
  return <>
    {createPortal(<div className="flight-layer flight-stage" data-testid="magical-flight" data-mode={mode} aria-hidden="true">
      <canvas ref={cv} className="flight-dust" />
      <div ref={el} className="flight-sleigh">
        <img src={url} alt="" draggable={false} onLoad={(e: any) => e.target.naturalWidth && setAspect(e.target.naturalWidth / e.target.naturalHeight)} />
      </div>
    </div>, document.body)}
    {createPortal(<button className="btn flight-stop" data-testid="flight-stop" onClick={onEnd}>{t('Dừng bay')}</button>, document.body)}
  </>;
}
