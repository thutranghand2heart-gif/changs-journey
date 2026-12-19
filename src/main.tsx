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

// Keep controls inside the *actual* visible part of the fixed containing block.
// Do not extend the sheet or the dock into a strip reported by screen.height.
const vv = window.visualViewport;
if (vv) {
  const sync = () => {
    const r = document.documentElement;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:0;visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
    const fixedBottom = probe.getBoundingClientRect().bottom;
    probe.remove();
    const zoomed = Math.abs(vv.scale - 1) > .02;
    const top = zoomed ? 0 : Math.max(0, vv.offsetTop);
    const bottom = zoomed ? fixedBottom : Math.min(fixedBottom, vv.offsetTop + vv.height);
    const cut = Math.max(0, fixedBottom - bottom);
    r.style.setProperty('--visual-cut', `${cut}px`);
    r.style.setProperty('--visual-top', `${top}px`);
    r.style.setProperty('--vvh', `${Math.max(0, bottom - top)}px`);
    r.style.setProperty('--vvt', `${top}px`);
    const focused = document.activeElement;
    const editing = focused instanceof HTMLElement && (focused.matches('input,textarea,[contenteditable="true"]'));
    r.classList.toggle('kb-open', !zoomed && editing && innerHeight - vv.height > 120);
  };
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
  addEventListener('resize', sync);
  addEventListener('pageshow', sync);
  document.addEventListener('focusin', sync);
  document.addEventListener('focusout', () => setTimeout(sync, 60));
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
