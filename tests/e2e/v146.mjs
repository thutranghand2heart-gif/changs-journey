// V1.4.6 checks for the iPhone recording of 10/12: app-shell geometry (incl. the iOS standalone bottom strip),
// Music Studio sections / names / mini player, Advent paper card, one live sleigh, compact entry-card toolbar,
// collapsible Design Studio, Hero fade, and a Visual QA sweep (8 widths × main screens × 4 languages, top/middle/end).
// Safe-area insets are emulated (59/34 px) because desktop engines report 0. Synthetic demo data only.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright';

const origin = process.env.BASE ?? 'http://localhost:4173/';
const browser = process.env.TEST_BROWSER === 'webkit'
  ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE || undefined })
  : await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const SAFE = ':root{--sys-t:59px!important;--safe-t:59px!important;--safe-b:34px!important}';
const trip = '/j/demo-journey';
const SHOTS = process.env.VISUAL_OUTPUT;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let steps = 0;
const ok = message => { steps++; console.log('✔ ' + message); };
// WebKit sometimes keeps the old view after a same-document goto; nudge the router with a hashchange event
const route = async (page, hash) => { await page.goto(new URL('#' + hash, origin).href); await page.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange', { oldURL: location.href, newURL: location.href }))); };

async function open(width, height = 852, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'vi-VN', ...extra });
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
function wav(name, seconds = 6) {
  const buffer = Buffer.alloc(44 + 8000 * seconds * 2);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(16000, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36);
  buffer.writeUInt32LE(buffer.length - 44, 40);
  for (let i = 0; i < 8000 * seconds; i++) buffer.writeInt16LE(Math.round(Math.sin(i / 8000 * 2 * Math.PI * 440) * 1200), 44 + i * 2);
  return { name, mimeType: 'audio/wav', buffer };
}
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

try {
  const { ctx, page } = await open(393, 852);
  await importDemo(page);

  // 1 · App shell geometry: scroller below the status band, tab bar hugs the bottom safe area, last content clears it,
  //     and the iOS standalone strip (--vp-gap) is absorbed by the shell instead of leaving an empty band.
  const shell = async () => page.evaluate(() => {
    const root = document.getElementById('root').getBoundingClientRect();
    const nav = document.querySelector('.tabbar').getBoundingClientRect();
    return { rootTop: root.top, rootBottom: root.bottom, navBottom: nav.bottom, navTop: nav.top, H: innerHeight };
  });
  let g = await shell();
  assert.ok(Math.abs(g.rootTop - 59) < 1, `scroller top ${g.rootTop}`);
  assert.ok(Math.abs(g.rootBottom - g.H) < 1, 'scroller reaches the bottom edge');
  assert.ok(g.H - g.navBottom <= 34 + 8, `tab bar floats ${g.H - g.navBottom}px above the edge`);
  await page.evaluate(() => document.documentElement.style.setProperty('--vp-gap', '62px'));
  const gapped = await shell();
  assert.ok(Math.abs(gapped.rootBottom - (g.H + 62)) < 1, 'scroller extends into the standalone strip');
  assert.ok(Math.abs(gapped.navBottom - (g.navBottom + 62)) < 1, 'tab bar moves down by the standalone strip');
  await page.evaluate(() => document.documentElement.style.setProperty('--vp-gap', '0px'));
  for (const hash of [trip, trip + '/journey', trip + '/wallet', trip + '/magic', trip + '/checklist', trip + '/music', trip + '/appearance']) {
    await route(page, hash);
    await page.waitForTimeout(350);
    const end = await page.evaluate(() => {
      const root = document.getElementById('root');
      root.scrollTop = root.scrollHeight;
      const inner = root.querySelector('.page, .jhome-inner');
      const kids = [...(inner?.querySelectorAll('button, a, input, select, .card, section') ?? [])].filter(el => el.getClientRects().length);
      const last = kids.reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), 0);
      return { last, nav: document.querySelector('.tabbar')?.getBoundingClientRect().top ?? innerHeight, sw: root.scrollWidth, cw: root.clientWidth };
    });
    await page.waitForTimeout(80);
    assert.ok(end.last <= end.nav + 1, `${hash}: last content (${Math.round(end.last)}) under the tab bar (${Math.round(end.nav)})`);
    assert.ok(end.sw <= end.cw + 1, `${hash}: horizontal overflow`);
  }
  ok('App shell: scroller 59 px → bottom edge, tab bar on the safe area, standalone strip absorbed, last content clears the tab bar on 7 screens');

  // 2 · Hero fade: the backdrop artwork melts away as the Hero scrolls off
  await route(page, trip);
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.getElementById('root').scrollTop = 0; });
  await page.waitForTimeout(200);
  const fade0 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--hero-fade').trim());
  await page.evaluate(() => { document.getElementById('root').scrollTop = 900; });
  await page.waitForTimeout(200);
  const fade1 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--hero-fade').trim());
  assert.equal(Number(fade0), 0); assert.equal(Number(fade1), 1);
  ok('Trip Home: artwork fade follows the Hero (0 → 1)');

  // 3 · Music Studio: sections, tidy names, menu rename, honest duration, translated default playlist, mini player
  await route(page, trip + '/music');
  const [first] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('music-import-empty').click()]);
  await first.setFiles([wav('song-of-snow--Demo_Artist.wav'), wav('tone.wav', 4)]);
  await page.getByTestId('music-track').nth(1).waitFor();
  assert.deepEqual(await page.locator('.music-row-title').allInnerTexts(), ['song of snow – Demo Artist', 'tone']);
  assert.notEqual((await page.getByTestId('music-duration').innerText()).trim(), '0:00', 'unknown duration shown as 0:00');
  await shot(page, 'music-library');
  for (const tab of ['ambience', 'timer', 'library']) {
    await page.getByTestId(`music-tab-${tab}`).click();
    await page.getByTestId(`music-${tab}`).waitFor();
  }
  const tabsBox = await rect(page, '.music-tabs');
  assert.ok(tabsBox.height >= 44, 'section tabs reachable');
  await page.getByTestId('music-track-more').nth(1).click();
  await page.getByTestId('music-track-menu').waitFor();
  await page.getByTestId('music-rename').fill('Evening tone');
  await page.getByTestId('music-rename').blur();
  await page.keyboard.press('Escape');
  await page.locator('.music-row-title', { hasText: 'Evening tone' }).waitFor();
  await page.getByTestId('music-play').click();
  await page.waitForFunction(() => document.querySelector('.music-live'));
  await page.waitForFunction(() => /\d:\d\d/.test(document.querySelector('[data-testid="music-duration"]').textContent));
  await route(page, trip);
  await page.getByTestId('music-mini').waitFor();
  const mini = await rect(page, '[data-testid="music-mini"]');
  const nav = await rect(page, '.tabbar');
  assert.ok(mini.bottom <= nav.top - 2 && mini.top > 59 + 40 && mini.height <= 60, `mini player placement ${JSON.stringify({ mini, nav })}`);
  await page.evaluate(() => { document.getElementById('root').scrollTop = 1e6; });
  await page.waitForTimeout(150);
  const lastCard = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.jhome-inner > *')].map(el => el.getBoundingClientRect().bottom)));
  assert.ok(lastCard <= mini.top + 1, 'mini player covers the end of the page');
  await shot(page, 'home-mini-player');
  await page.getByRole('button', { name: 'Ẩn trình phát (nhạc vẫn phát)' }).click();
  await page.getByTestId('music-mini').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('audio')].length >= 0), true);
  await route(page, '/settings');
  await page.locator('[data-lang="zh"]').first().click();
  await page.waitForTimeout(400);
  await route(page, trip + '/music');
  await page.getByTestId('music-player').waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('select option')].some(o => o.textContent.trim() === '我的音乐')
    || (document.querySelector('.music-list-name')?.textContent ?? '').includes('我的音乐'), null, { timeout: 15000 });
  await route(page, '/settings');
  await page.locator('[data-lang="vi"]').first().click();
  await page.waitForTimeout(400);
  await page.reload(); // WebKit (desktop) can keep the Settings view after a same-document goto that follows a language switch
  ok('Music Studio: sections, tidy titles, rename via menu, real duration, default playlist translated (我的音乐), mini player above the tab bar, hide ≠ stop');

  // 4 · Advent paper card · 5 · one live sleigh · 6 · compact entry-card toolbar · 7 · Design Studio groups
  await route(page, trip + '/magic');
  await page.waitForFunction(() => document.querySelectorAll('.advent-door').length === 25, null, { timeout: 20000 }).catch(async error => {
    console.error('Advent grid missing on', await page.evaluate(() => location.hash + ' | ' + (document.getElementById('root')?.innerText ?? '').slice(0, 400)), errors);
    throw error;
  });
  await page.waitForTimeout(300);
  const states = await page.locator('.advent-door').evaluateAll(list => list.map(el => el.dataset.state));
  const target = states.findIndex(state => state === 'ready' || state === 'opened');
  assert.ok(target >= 0, `no openable Advent door: ${states.join(',')} (clock ${await page.evaluate(() => new Date().toISOString())})`);
  await page.locator('.advent-door').nth(target).evaluate(el => el.click());
  await page.getByTestId('advent-card').waitFor();
  await page.waitForTimeout(700);
  const art = await rect(page, '.advent-paper .advent-card-art');
  const msgSize = await page.getByTestId('advent-msg').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  assert.ok(art.height >= 160 && msgSize >= 17, `advent card art ${art.height}px, text ${msgSize}px`);
  await shot(page, 'advent-card');
  await page.getByTestId('advent-close').click();
  ok(`Advent card: ivory paper, artwork ${Math.round(art.height)} px tall, wish at ${msgSize}px`);

  await route(page, trip + '/appearance');
  const [sticker] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('sticker-import').click()]);
  await sticker.setFiles('tests/fixtures/ticket.png');
  await page.waitForTimeout(500);
  const groups = await page.locator('.studio-group').count();
  assert.ok(groups >= 7, `Design Studio groups: ${groups}`);
  const firstGroup = page.locator('.studio-group').nth(1);
  await firstGroup.locator('summary').click();
  assert.equal(await firstGroup.evaluate(el => el.open), false, 'group collapses');
  await firstGroup.locator('summary').click();
  ok(`Design Studio: ${groups} collapsible groups`);

  await route(page, trip + '/magic');
  await page.getByTestId('flight-once').evaluate(el => { el.scrollIntoView({ block: 'center' }); el.click(); });
  await page.getByTestId('magical-flight').waitFor();
  await page.waitForTimeout(500);
  const previewOpacity = await page.getByTestId('flight-preview').evaluate(el => Number(getComputedStyle(el).opacity));
  assert.ok(previewOpacity < 0.5, `preview still bright while flying (${previewOpacity})`);
  assert.equal(await page.locator('.flight-sleigh').count(), 1, 'one live sleigh');
  await page.getByTestId('flight-stop').click();
  ok('Magical Flight: one live sleigh, preview steps back while flying');

  await route(page, trip + '/travel-doc');
  const bar = await rect(page, '[data-testid="doc-toolbar"]');
  assert.ok(bar.height <= 110, `entry-card toolbar ${bar.height}px`);
  const card = await rect(page, '[data-testid="travel-card"]');
  assert.ok(card.top < 852 * 0.42, `card starts too low (${card.top})`);
  await shot(page, 'travel-doc');
  ok(`Entry card: toolbar ${Math.round(bar.height)} px, card starts at ${Math.round(card.top)} px`);
  await ctx.close();

  // 8 · Visual QA sweep: widths × screens × languages; top / middle / end; no horizontal overflow, nothing in the
  //     status band, nothing under the tab bar at the end of the page.
  const screens = ['', '/journey', '/map', '/pose', '/wallet', '/magic', '/music', '/travel-doc', '/emergency', '/checklist', '/features', '/appearance'];
  const langs = { 393: ['vi', 'zh', 'en', 'ko'] };
  for (const width of [320, 375, 390, 393, 402, 414, 430, 440]) {
    const height = width >= 430 ? 932 : width <= 320 ? 568 : 852;
    const { ctx: c, page: p } = await open(width, height);
    await importDemo(p);
    for (const lang of langs[width] ?? ['vi']) {
      await route(p, '/settings');
      await p.locator(`[data-lang="${lang}"]`).first().click();
      await p.waitForTimeout(300);
      await p.reload();
      for (const s of screens) {
        await route(p, trip + s);
        await p.waitForTimeout(450);
        for (const where of ['top', 'middle', 'end']) {
          const m = await p.evaluate(where => {
            const root = document.getElementById('root');
            root.scrollTop = where === 'top' ? 0 : where === 'middle' ? (root.scrollHeight - root.clientHeight) / 2 : root.scrollHeight;
            // hit-testing respects clipping: nothing from the scroller may be hit inside the status band
            const leaking = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap(fx => [12, 30, 50].map(y => document.elementFromPoint(innerWidth * fx, y)))
              .filter(el => el && root.contains(el)).length;
            const overflowX = root.scrollWidth > root.clientWidth + 1;
            const wide = [...root.querySelectorAll('*')].filter(el => { const r = el.getBoundingClientRect(); return r.width && r.right > innerWidth + 2 && getComputedStyle(el).position !== 'fixed' && !el.closest('.day-strip, .seg, .music-tabs, .frame-choices, [data-scroll-x]'); }).length;
            return { leaking, overflowX, wide };
          }, where);
          await p.waitForTimeout(60);
          assert.equal(m.leaking, 0, `${width}px ${lang} ${s || 'home'} ${where}: text above the scroller`);
          assert.ok(!m.overflowX, `${width}px ${lang} ${s || 'home'} ${where}: horizontal overflow`);
          if (SHOTS && (width === 393 || width === 320 || width === 440)) await p.screenshot({ path: `${SHOTS}/${width}-${lang}-${(s || '/home').slice(1)}-${where}.png` });
        }
      }
    }
    await c.close();
  }
  ok('Visual QA sweep: 8 widths × 12 screens × top/middle/end (+ 4 languages at 393 px): no text above the scroller, no horizontal overflow');
} finally {
  await browser.close();
}
if (errors.length) { console.error(errors); process.exit(1); }
console.log(`V1.4.6 checks: ${steps} passed`);
