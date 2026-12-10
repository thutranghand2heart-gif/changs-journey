import { syncViewport } from './lib/viewport';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

document.documentElement.dataset.appVersion = __APP_VERSION__;
createRoot(document.getElementById('root')!).render(<App />);

// App shell: measure where fixed layers really end (see src/lib/viewport.ts for the root cause).
addEventListener('resize', syncViewport);
addEventListener('orientationchange', () => setTimeout(syncViewport, 300));
addEventListener('pageshow', () => setTimeout(syncViewport, 60));
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(syncViewport, 120); });
if (document.body) syncViewport(); else addEventListener('DOMContentLoaded', syncViewport);
setTimeout(syncViewport, 400);

// iOS keyboard: keep bottom sheets glued to the visible area (above the keyboard) instead of leaving a dark gap.
const vv = window.visualViewport;
if (vv) {
  const sync = () => {
    const r = document.documentElement;
    const gap = parseFloat(r.style.getPropertyValue('--vp-gap')) || 0;
    const physical = Math.max(screen.height, screen.width);
    // extend sheets into the measured strip only when the keyboard is closed and the result still fits the screen
    const extra = gap > 0 && innerHeight - vv.height <= 120 && vv.height + gap <= physical + 1 ? gap : 0;
    r.style.setProperty('--vvh', `${vv.height + extra}px`);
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
