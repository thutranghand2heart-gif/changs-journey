// iOS Safari / Home Screen PWA audio rules (WebKit):
// • A media element may only start after play() was called on it during a tap. Code that awaits IndexedDB first
//   loses the tap, so each element is "primed" synchronously at the start of the tap with a silent clip.
// • Web Audio follows the ring/silent switch unless the page declares a playback audio session (Safari 16.4+).
// • HTMLMediaElement.volume is read-only on iPhone: the hardware buttons set the level.
const SILENT = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
const primed = new WeakSet<HTMLMediaElement>();

export function playbackSession() {
  try {
    const session = (navigator as any).audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
  } catch { /* not supported */ }
}

/** Call synchronously inside the click/tap handler, before any await. Safe to call repeatedly. */
export function primeMedia(element: HTMLMediaElement) {
  playbackSession();
  if (primed.has(element) || !element.paused) return;
  primed.add(element);
  if (element.getAttribute('src')) return; // already played once from a tap
  element.src = SILENT;
  const started = element.play();
  started?.then(() => { if (element.src === SILENT) element.pause(); }).catch(() => undefined);
}

let controllable: boolean | undefined;
/** False on iPhone/iPad, where media volume follows the device buttons only. */
export function volumeControllable(): boolean {
  if (controllable === undefined) {
    try {
      const probe = new Audio();
      probe.volume = 0.5;
      controllable = Math.abs(probe.volume - 0.5) < 0.01;
    } catch { controllable = true; }
  }
  return controllable;
}
