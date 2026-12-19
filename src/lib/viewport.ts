/**
 * V1.4.7 — app-shell viewport measurement.
 *
 * Root cause (iPhone recordings 10/12): in an iOS home-screen web app with viewport-fit=cover, WebKit can lay out
 * `position: fixed` boxes against a containing block that ends short of the physical screen (WebKit bug 237961).
 * V1.4.6 compared screen.height with window.innerHeight, but on the device innerHeight already reported the full
 * height while the fixed containing block was still short, so the gap read as 0 and nothing moved.
 *
 * Here the containing block is measured directly: a zero-height `position: fixed; bottom: 0` probe reports where
 * fixed layers really end. The difference to the physical screen is diagnostic only. Do not move controls into this potentially clipped strip.
 */
export interface ViewportSample {
  standalone: boolean;
  screenW: number;
  screenH: number;
  innerW: number;
  innerH: number;
  fixedBottom: number; // where a `bottom: 0` fixed box ends, in CSS px from the top
  typing: boolean;
}

/** Missing strip at the bottom of the fixed containing block, or 0 when nothing is missing or the reading is unsafe. */
export function viewportGap(s: ViewportSample): number {
  if (!s.standalone || s.typing) return 0;
  const portrait = s.innerH >= s.innerW;
  if (!portrait) return 0;
  const physical = Math.max(s.screenH, s.screenW); // iOS reports portrait height in screen.height
  const gap = Math.round(physical - s.fixedBottom);
  return gap >= 8 && gap <= 120 ? gap : 0;
}

export function sampleViewport(): ViewportSample {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:0;visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  const fixedBottom = probe.getBoundingClientRect().bottom;
  probe.remove();
  const active = document.activeElement;
  return {
    standalone: matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    screenW: screen.width,
    screenH: screen.height,
    innerW: innerWidth,
    innerH: innerHeight,
    fixedBottom,
    typing: active instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName),
  };
}

let last = 0;
export function syncViewport() {
  const sample = sampleViewport();
  if (sample.typing) return; // the keyboard changes visual metrics; keep the last stable value
  const gap = viewportGap(sample);
  last = gap;
  const r = document.documentElement;
  r.style.setProperty('--vp-gap', `${gap}px`);
  r.dataset.vpGap = String(gap);
}

/** Readout for Settings → Display diagnostics, so the real iPhone numbers can be checked instead of guessed. */
export function viewportReport() {
  const s = sampleViewport();
  const css = (name: string) => {
    const probe = document.createElement('div');
    probe.style.cssText = `position:fixed;visibility:hidden;height:var(${name})`;
    document.body.appendChild(probe);
    const v = probe.getBoundingClientRect().height;
    probe.remove();
    return Math.round(v);
  };
  const box = (sel: string) => { const el = document.querySelector(sel); if (!el) return '–'; const b = el.getBoundingClientRect(); return `${Math.round(b.top)}–${Math.round(b.bottom)}`; };
  return {
    standalone: s.standalone,
    screen: `${s.screenW}×${s.screenH}`,
    inner: `${s.innerW}×${s.innerH}`,
    visual: window.visualViewport ? `${Math.round(window.visualViewport.width)}×${Math.round(window.visualViewport.height)}` : '–',
    client: `${document.documentElement.clientWidth}×${document.documentElement.clientHeight}`,
    fixedBottom: Math.round(s.fixedBottom),
    safeTop: css('--sys-t'),
    safeBottom: css('--safe-b'),
    gap: last,
    scroller: box('#root'),
    tabbar: box('.tabbar'),
  };
}
