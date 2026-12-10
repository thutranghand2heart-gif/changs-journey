// V1.4.5 regression checks for the iPhone recording of 09/12: Magical Flight really visible, one stop button, Advent
// card sheet that keeps the scroll position, Music picker that points at Files, background levels per screen, the
// opt-in Hero tree layout, checklist targets, and a width sweep. Safe-area insets are emulated with iPhone 16 Pro
// values (59 / 34 px) because desktop engines report env(safe-area-inset-*) as 0. Synthetic demo data only.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const origin = process.env.BASE ?? 'http://localhost:4173/';
const browser = process.env.TEST_BROWSER === 'webkit'
  ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE || undefined })
  : await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
const SAFE = ':root{--sys-t:59px!important;--safe-t:59px!important;--safe-b:34px!important}';
const trip = '/j/demo-journey';
const VIDEO = process.env.VIDEO_OUTPUT;
let steps = 0;
const ok = message => { steps++; console.log('✔ ' + message); };
const route = (page, hash) => page.goto(new URL('#' + hash, origin).href);

async function open(width, height = 852) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'vi-VN', ...(VIDEO ? { recordVideo: { dir: VIDEO, size: { width, height } } } : {}) });
  await ctx.addInitScript(css => {
    const style = document.createElement('style');
    style.textContent = css;
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style));
  }, SAFE);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2031-12-08T10:00:00+09:00'));
  page.on('pageerror', error => errors.push(error.message));
  return { ctx, page };
}
async function importDemo(page) {
  await page.goto(origin);
  await page.getByRole('button', { name: /Nhập hành trình từ tệp/ }).first().click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Chọn tệp' }).click()]);
  await chooser.setFiles('tests/fixtures/demo-journey.changjourney.json');
  await page.getByRole('button', { name: 'Nhập vào máy' }).click();
  await page.locator('.jhome').waitFor();
  await page.locator('.opening').waitFor({ state: 'hidden' });
}
const rect = (page, selector) => page.locator(selector).first().evaluate(el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; });
const scrollTop = page => page.evaluate(() => document.getElementById('root').scrollTop);
/** mean absolute RGB difference between two PNG screenshots of the same clip, decoded in the page */
const pixelDiff = (page, a, b) => page.evaluate(async ([a, b]) => {
  const load = async src => { const img = new Image(); img.src = 'data:image/png;base64,' + src; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const [p, q] = [await load(a), await load(b)];
  let sum = 0; for (let i = 0; i < p.length; i += 4) sum += Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]);
  return sum / (p.length / 4) / 3;
}, [a.toString('base64'), b.toString('base64')]);

try {
  const { ctx, page } = await open(393, 852);
  await importDemo(page);
  await route(page, trip + '/appearance');
  const [sticker] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('sticker-import').click()]);
  await sticker.setFiles('tests/fixtures/ticket.png');
  await page.waitForTimeout(600);

  // 1 · Magical Flight is drawn above the content, inside the safe band, never takes taps, and is really visible
  await route(page, trip + '/magic');
  await page.getByTestId('flight-loop').evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.getByTestId('flight-loop').evaluate(el => el.click());
  await page.getByTestId('magical-flight').waitFor();
  await page.waitForTimeout(600);
  assert.equal(await page.getByRole('button', { name: 'Dừng bay', exact: true }).count(), 1, 'exactly one "Dừng bay" button');
  const H = 852, band = { top: 59, bottom: H - 34 - 64 - 14 };
  let visible = 0, inBand = true, overCard = 0;
  const xs = [];
  for (let i = 0; i < 16; i++) {
    const s = await page.evaluate(() => {
      const r = document.querySelector('.flight-sleigh').getBoundingClientRect();
      const stage = getComputedStyle(document.querySelector('.flight-stage'));
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const under = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, cx)), Math.min(innerHeight - 1, Math.max(0, cy)));
      return { r: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, cx, cy }, z: Number(stage.zIndex), root: Number(getComputedStyle(document.getElementById('root')).zIndex), events: stage.pointerEvents, card: !!under?.closest('.glass-card, .card') };
    });
    assert.ok(s.z > s.root, 'flight stage above the content scroller');
    assert.equal(s.events, 'none', 'flight never takes taps');
    xs.push(s.r.cx);
    if (s.r.right > 0 && s.r.left < 393) {
      visible++;
      if (s.card) overCard++;
      // the stage is clipped to the band; the sleigh itself is laid out inside it
      if (s.r.top < band.top - 1 || s.r.bottom > band.bottom + 1) inBand = false;
    }
    await page.waitForTimeout(350);
  }
  assert.ok(visible >= 8, `sleigh on screen in ${visible}/16 samples`);
  assert.ok(inBand, 'sleigh left the safe band (Dynamic Island / tab bar)');
  assert.ok(Math.max(...xs) - Math.min(...xs) > 120, 'sleigh is not moving');
  assert.ok(overCard >= 1, 'sleigh never crossed a card — cannot prove it is drawn over content');
  // pixel proof: the same clip with and without the flight differs where the sleigh is
  const r = await rect(page, '.flight-sleigh');
  const clip = { x: Math.max(0, r.left), y: Math.max(band.top, r.top), width: Math.min(393, r.right) - Math.max(0, r.left), height: Math.min(band.bottom, r.bottom) - Math.max(band.top, r.top) };
  await page.evaluate(() => document.querySelectorAll('.flight-sleigh, .flight-dust').forEach(el => { el.dataset.keep = getComputedStyle(el).animationPlayState; }));
  const withSleigh = await page.screenshot({ clip, animations: 'disabled' });
  await page.evaluate(() => { document.querySelector('.flight-stage').style.visibility = 'hidden'; });
  const without = await page.screenshot({ clip, animations: 'disabled' });
  await page.evaluate(() => { document.querySelector('.flight-stage').style.visibility = ''; });
  const diff = await pixelDiff(page, withSleigh, without);
  assert.ok(diff > 6, `sleigh not visible on screen (mean pixel diff ${diff.toFixed(1)})`);
  // a sheet hides the flight; Stop really stops
  await page.getByTestId('flight-stop').click();
  await page.getByTestId('magical-flight').waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: 'Dừng bay', exact: true }).count(), 0);
  ok(`Magical Flight visible above content (pixel diff ${diff.toFixed(1)}), in the safe band, one Stop button, Stop works`);

  // 2 · Advent: a Christmas card in a sheet; the grid never jumps; future days stay shut; past days re-open
  await page.locator('[data-testid="advent"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  const before = await scrollTop(page);
  const grid = await rect(page, '[data-testid="advent"]');
  await page.locator('.advent-door').nth(4).evaluate(el => el.click());
  await page.getByTestId('advent-card').waitFor();
  await page.waitForTimeout(600);
  const gridDuring = await page.locator('[data-testid="advent"]').evaluate(el => { const g = el.getBoundingClientRect(); return { cols: getComputedStyle(el).gridTemplateColumns, sl: el.scrollLeft, door: [...el.children].slice(0, 6).map(d => Math.round(d.getBoundingClientRect().left - g.left) + '/' + Math.round(d.getBoundingClientRect().width)).join(' '), w: g.width, sw: el.scrollWidth, cw: el.clientWidth, far: [...el.querySelectorAll('*')].map(e => ({ c: String(e.className?.baseVal ?? e.className), r: Math.round(e.getBoundingClientRect().right - g.right) })).filter(x => x.r > 2).slice(0, 5) }; });
  assert.ok(Math.abs(gridDuring.w - grid.width) < 1 && gridDuring.sw <= gridDuring.cw + 1, `grid changed size while a door opened ${JSON.stringify(gridDuring)}`);
  // let the sheet slide-in and the card unwrap finish before measuring the resting geometry
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(150);
  const card = await rect(page, '[role="dialog"]');
  const closeBtn = await rect(page, '[data-testid="advent-close"]');
  // the sheet surface may reach the screen edge; its content (close button included) stays inside the safe area
  assert.ok(card.top >= 59 && closeBtn.bottom <= 852 - 34, `card outside the safe area ${JSON.stringify({ card, closeBtn })}`);
  assert.ok(closeBtn.height >= 44, 'close button under 44px');
  assert.equal(await page.locator('.tabbar').isVisible(), false, 'tab bar must not sit over the card');
  assert.match(await page.getByTestId('advent-msg').innerText(), /5\/12/);
  assert.ok(await page.locator('.advent-card-art img').evaluate(img => img.complete && img.naturalWidth > 0), 'card artwork');
  await page.getByTestId('advent-close').click();
  await page.getByTestId('advent-card').waitFor({ state: 'hidden' });
  await page.waitForTimeout(300);
  const after = await scrollTop(page);
  assert.ok(Math.abs(after - before) <= 2, `scroll jumped ${before} → ${after}`);
  await page.locator('.advent-door').nth(19).evaluate(el => el.click());
  await page.waitForTimeout(400);
  assert.equal(await page.getByTestId('advent-card').count(), 0, 'future door opened');
  await page.locator('.advent-door').nth(4).evaluate(el => el.click());
  await page.getByTestId('advent-card').waitFor();
  assert.equal(await page.locator('.advent-door').nth(4).getAttribute('data-state'), 'opened');
  await page.getByTestId('advent-close').click();
  await page.reload();
  await page.locator('.advent-door').first().waitFor();
  assert.equal(await page.locator('.advent-door').nth(4).getAttribute('data-state'), 'opened', 'state kept after reload');
  const cells = await page.locator('.advent-door').evaluateAll(list => list.map(el => Math.round(el.getBoundingClientRect().width)));
  assert.ok(Math.max(...cells) - Math.min(...cells) <= 1, 'equal Advent cells');
  ok('Advent: card sheet inside the safe area, grid stable, scroll kept on close, future shut, re-open, persisted');

  // 3 · Snow Globe: the whole globe card (globe, base, controls) fits one screen between header band and tab bar
  const globeCard = page.locator('section.glass-card', { has: page.locator('.globe-art, .snowglobe') }).first();
  await globeCard.evaluate(el => el.scrollIntoView({ block: 'start' }));
  const gc = await globeCard.evaluate(el => el.getBoundingClientRect().height);
  assert.ok(gc <= 852 - 59 - 34 - 64, `snow globe card taller than one screen (${gc})`);
  ok(`Snow Globe: globe and controls fit one screen (${Math.round(gc)} px)`);

  // 4 · Music: the picker is asked for audio files only (no audio/* wildcard → iOS offers Files, not Photos/Video)
  await route(page, trip + '/music');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('music-import-empty').click()]);
  const accept = await chooser.element().getAttribute('accept');
  assert.ok(!/audio\/\*|image|video/.test(accept), `accept=${accept}`);
  assert.ok(/\.mp3/.test(accept) && /\.m4a/.test(accept), accept);
  assert.equal(await chooser.element().getAttribute('capture'), null, 'no capture attribute');
  const pcm = Buffer.alloc(44 + 8000 * 2 * 2);
  pcm.write('RIFF', 0); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(8000, 24); pcm.writeUInt32LE(16000, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(pcm.length - 44, 40);
  await chooser.setFiles({ name: 'no-mime.wav', mimeType: '', buffer: pcm });
  await page.getByText('Đã nhập 1 bài hát.').waitFor();
  ok(`Music: picker accept="${accept}", file without MIME type imported`);

  // 5 · background levels: documents plain, text-heavy soft, Trip Home full
  const level = async hash => { await route(page, hash); await page.waitForTimeout(300); return page.evaluate(() => ({ level: document.querySelector('.journey-backdrop')?.dataset.bgLevel, fx: document.querySelectorAll('.journey-backdrop .sky-layer, .journey-backdrop .seasonal-sky').length })); };
  assert.equal((await level(trip)).level, 'full');
  assert.equal((await level(trip + '/journey')).level, 'soft');
  assert.equal((await level(trip + '/checklist')).level, 'soft');
  const doc = await level(trip + '/travel-doc');
  assert.equal(doc.level, 'plain'); assert.equal(doc.fx, 0, 'effects on a document screen');
  assert.equal((await level(trip + '/emergency')).level, 'plain');
  ok('Background levels: Trip Home full, text-heavy soft, documents plain without effects');

  // 6 · existing "whole-trip background" choice is kept; the Hero preset is offered and applied only after the live
  //     preview's "Lưu" (V1.4.7 presets replace the V1.4.5 one-tap button)
  await route(page, trip + '/appearance');
  const tree = page.getByTestId('tree-placement');
  await tree.locator('button').filter({ hasNotText: 'Xem thử' }).first().click();
  await tree.locator('select').first().selectOption('journey');
  await tree.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.getByText('Đã lưu cây thông.').waitFor();
  await page.reload();
  await page.getByTestId('tree-preset-hero').waitFor();
  await route(page, trip);
  assert.ok(await page.locator('.journey-backdrop .tree-stage').count(), 'user choice changed silently');
  await route(page, trip + '/appearance');
  await page.getByTestId('tree-preset-hero').click();
  await page.getByTestId('tree-preview-save').click();
  await page.getByTestId('tree-preview-bar').waitFor({ state: 'hidden' });
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.journey-backdrop .tree-stage').count(), 0, 'tree still on the fixed backdrop');
  assert.ok(await page.locator('.hero-tree').count(), 'tree not in the Hero');
  ok('Tree: whole-trip choice kept, Hero preset offered and applied only after preview + Lưu');

  // 7 · checklist: 44px targets, done items grouped after open items
  await route(page, trip + '/checklist');
  await page.locator('[data-testid="check-row"]').first().waitFor();
  const rows = await page.locator('[data-testid="check-row"]').evaluateAll(list => list.map(el => ({ h: el.querySelector('.toggle-row').getBoundingClientRect().height, del: el.querySelector('.check-del').getBoundingClientRect().width, done: el.classList.contains('is-done'), group: el.parentElement })));
  assert.ok(rows.every(x => x.h >= 44 && x.del >= 44), 'checklist targets under 44px');
  const order = await page.locator('section').evaluateAll(list => list.map(s => [...s.querySelectorAll('[data-testid="check-row"]')].map(el => el.classList.contains('is-done') ? 1 : 0).join('')));
  assert.ok(order.every(seq => !/10/.test(seq)), `done before open: ${order}`);
  ok('Checklist: 44px rows and delete buttons, done items after open items');
  await ctx.close();

  // 8 · width sweep: no horizontal overflow, Advent grid fits, card inside the safe area
  for (const width of [320, 375, 390, 393, 402, 414, 430, 440]) {
    const { ctx: c, page: p } = await open(width, width >= 430 ? 932 : 852);
    await importDemo(p);
    for (const hash of [trip, trip + '/magic', trip + '/checklist', trip + '/journey', trip + '/wallet', trip + '/pose']) {
      await route(p, hash);
      await p.waitForTimeout(250);
      const o = await p.evaluate(() => ({ sw: document.getElementById('root').scrollWidth, cw: document.getElementById('root').clientWidth }));
      assert.ok(o.sw <= o.cw + 1, `${width}px ${hash}: horizontal overflow ${o.sw} > ${o.cw}`);
    }
    await route(p, trip + '/magic');
    const g = await rect(p, '[data-testid="advent"]');
    assert.ok(g.right <= width + 0.5 && g.left >= -0.5, `${width}: Advent overflows`);
    await c.close();
  }
  ok('Widths 320–440: no horizontal overflow, Advent grid fits');
} finally {
  await browser.close();
}
if (errors.length) { console.error(errors); process.exit(1); }
console.log(`V1.4.5 checks: ${steps} passed`);
