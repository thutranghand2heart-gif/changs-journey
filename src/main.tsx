import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

document.documentElement.dataset.appVersion = __APP_VERSION__;
createRoot(document.getElementById('root')!).render(<App />);

// V1.4.6 — iOS standalone + viewport-fit=cover: WebKit can report a layout viewport that is shorter than the screen
// by exactly the status-bar height (WebKit bug 237961; seen on the 10/12 iPhone recording as a ~60px empty band under
// the tab bar). Fixed layers then stop short of the bottom edge. Measure the missing strip once the page is stable and
// expose it as --vp-gap; fixed full-height layers and bottom-anchored bars extend/shift by it. 0 everywhere else.
const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const syncViewportGap = () => {
  const r = document.documentElement;
  const portrait = innerHeight > innerWidth;
  const typing = document.activeElement instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  if (typing) return; // the keyboard changes visual metrics; keep the last stable value
  const screenH = Math.max(screen.height, screen.width);
  const gap = standalone && portrait ? screenH - innerHeight : 0;
  const value = gap >= 16 && gap <= 90 ? gap : 0;
  r.style.setProperty('--vp-gap', `${value}px`);
  r.style.setProperty('--app-h', `${innerHeight + value}px`);
  r.dataset.vpGap = String(value);
};
addEventListener('resize', syncViewportGap);
addEventListener('orientationchange', () => setTimeout(syncViewportGap, 300));
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(syncViewportGap, 120); });
syncViewportGap();

// iOS keyboard: keep bottom sheets glued to the visible area (above the keyboard) instead of leaving a dark gap.
const vv = window.visualViewport;
if (vv) {
  const sync = () => {
    const r = document.documentElement;
    r.style.setProperty('--vvh', `${vv.height + (parseFloat(r.style.getPropertyValue('--vp-gap')) || 0) * (innerHeight - vv.height > 120 ? 0 : 1)}px`);
    r.style.setProperty('--vvt', `${vv.offsetTop}px`);
    r.classList.toggle('kb-open', innerHeight - vv.height > 120);
  };
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
  sync();
}

// Service worker: caches the app shell for offline use. Registration result is
// reported truthfully on the Offline Readiness screen, never assumed.
// Updates: the new worker activates immediately; when it takes control of an already
// running app we announce it (user data in IndexedDB is never touched by an update).
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((reg) => {
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
      })
      .catch((e) => console.warn('SW registration failed', e));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) dispatchEvent(new CustomEvent('chang-sw-updated'));
    });
  });
}
