// V1.4.1 regression checks for the problems found on a real iPhone (safe area, layering, navigation, Edit Mode,
// header, tree modes, Music Studio access). Safe-area insets are emulated with iPhone 16 Pro values (59 / 34 px)
// because desktop engines report env(safe-area-inset-*) as 0. Synthetic demo data only.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const origin = process.env.BASE ?? 'http://localhost:4173/';
const browser = process.env.TEST_BROWSER === 'webkit'
  ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE || undefined })
  : await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
const SAFE = ':root{--sys-t:59px!important;--safe-t:59px!important;--safe-b:34px!important}';
const route = (page, hash) => page.goto(new URL('#' + hash, origin).href);
const trip = '/j/demo-journey';
let steps = 0;
const ok = message => { steps++; console.log('✔ ' + message); };

async function open(width, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'vi-VN' });
  await ctx.addInitScript(css => {
    const style = document.createElement('style');
    style.textContent = css;
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style));
  }, SAFE);
  const page = await ctx.newPage();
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
function wav() {
  const buffer = Buffer.alloc(44 + 8000 * 6 * 2);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(16000, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36);
  buffer.writeUInt32LE(buffer.length - 44, 40);
  for (let i = 0; i < 8000 * 6; i++) buffer.writeInt16LE(Math.round(Math.sin(i / 8000 * 2 * Math.PI * 440) * 1200), 44 + i * 2);
  return { name: 'tone.wav', mimeType: 'audio/wav', buffer };
}
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

try {
  const { ctx, page } = await open(393, 852);
  await importDemo(page);

  // 1 · the only scroller starts at the safe area: content can never be drawn under the clock / Dynamic Island
  await page.evaluate(() => document.getElementById('root').scrollTo(0, 500));
  const shell = await page.evaluate(() => {
    const root = document.getElementById('root');
    const style = getComputedStyle(root);
    const probes = [20, 120, 200, 300].map(x => document.elementFromPoint(x, 30));
    return {
      top: root.getBoundingClientRect().top, overflow: style.overflowY, scrolled: root.scrollTop,
      windowScrolls: document.documentElement.scrollHeight > innerHeight + 1,
      underStatus: probes.filter(el => el && root.contains(el) && !el.closest('.toasts, .update-banner')).map(el => el.className || el.tagName),
    };
  });
  assert.equal(shell.top, 59 + 8); // V1.4.7: clear 8px band under the status bar
  assert.equal(shell.overflow, 'auto');
  assert.ok(shell.scrolled > 400, 'content scrolls inside #root');
  assert.equal(shell.windowScrolls, false, 'the window itself never scrolls');
  assert.deepEqual(shell.underStatus, [], 'nothing from the content layer is under the status bar');
  ok('Content scrolls only inside #root, which starts at safe-area-inset-top; decorations may extend above');

  // 2 · header: every control on one row, no floating pill, title right under it
  await page.evaluate(() => document.getElementById('root').scrollTo(0, 0));
  assert.equal(await page.locator('.design-mode-bar').count(), 0, 'no floating Edit pill on Trip Home');
  const controls = await page.locator('.jhome-top > button, .jhome-top .lang-btn').evaluateAll(list => list.map(el => {
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), w: r.width, h: r.height, label: el.getAttribute('aria-label') || el.textContent };
  }));
  assert.ok(controls.length >= 6, 'back, language, search, music, theme, design');
  assert.ok(Math.max(...controls.map(c => c.top)) - Math.min(...controls.map(c => c.top)) <= 4, 'one row');
  assert.ok(controls.every(c => c.w >= 40 && c.h >= 40), 'touch targets ≥ 40 px');
  const top = await rect(page, '.jhome-top');
  const title = await rect(page, '.hero-title');
  assert.ok(top.top >= 59, 'header below the status band');
  assert.ok(title.top - top.bottom < 140, 'no large gap between header and title');
  ok('Trip Home header: six controls in one row under the status band, title close below');

  // 3 · Music Studio: header access, empty state, import → play (real playback) → reload keeps the library
  await page.getByTestId('open-music').click();
  await page.getByTestId('music-player').waitFor();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('music-import-empty').click()]);
  await chooser.setFiles(wav());
  await page.getByRole('button', { name: 'Phát: tone', exact: true }).waitFor();
  assert.ok(!(await page.locator('.music-live').count()), 'no "now playing" before sound starts');
  await page.getByTestId('music-play').click();
  await page.getByRole('button', { name: 'Tạm dừng', exact: true }).waitFor();
  const played = await page.waitForFunction(() => {
    const live = document.querySelector('.music-live');
    return live && live.textContent.length > 0;
  });
  assert.ok(played);
  await page.getByTestId('music-play').click();
  await page.getByRole('button', { name: 'Phát', exact: true }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Phát: tone', exact: true }).waitFor();
  ok('Music Studio: header access, import a WAV, real play/pause, library restored after reload');

  // 3b · official artwork: stickers on Trip Home by default, tree selectable, files served for offline use
  await route(page, trip);
  await page.locator('.quick .official-sticker').first().waitFor();
  const stickers = await page.locator('.quick .official-sticker').evaluateAll(list => list.map(img => ({ src: img.getAttribute('src'), w: img.naturalWidth, ok: img.complete })));
  assert.deepEqual(stickers.map(x => x.src), ['./art/sticker-immigration.webp', './art/sticker-emergency.webp']);
  assert.ok(stickers.every(x => x.ok && x.w > 300), 'stickers decoded');
  await route(page, trip + '/appearance');
  const tree = page.getByTestId('tree-placement');
  await tree.locator('button').filter({ hasNotText: 'Xem thử' }).first().click(); // V1.4.7: preset buttons come first
  await tree.getByRole('radio', { name: /Tree of Wanderlust/ }).click();
  await tree.locator('select').first().selectOption('hero');
  await tree.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.getByText('Đã lưu cây thông.').waitFor();
  await page.reload();
  await route(page, trip);
  const art = page.locator('[data-official="tree-wanderlust"] img').first();
  await art.waitFor();
  const fit = await art.evaluate(img => ({ fit: getComputedStyle(img).objectFit, w: img.naturalWidth, h: img.naturalHeight, box: img.getBoundingClientRect().width / img.getBoundingClientRect().height }));
  assert.equal(fit.fit, 'contain', 'never cropped');
  assert.equal(fit.w, 1003);
  assert.equal(fit.h, 1568);
  const offline = await page.evaluate(async () => {
    const keys = await caches.keys();
    for (const key of keys) if (await (await caches.open(key)).match('./art/tree-wanderlust.webp')) return true;
    return keys.length === 0 ? 'no-sw' : false;
  });
  assert.ok(offline === true || offline === 'no-sw', 'official tree precached for offline use');
  ok('Official artwork: stickers by default, Tree of Wanderlust chosen and kept after reload, contain-fit, precached');

  // 4 · every primary tab scrolls its last content clear of the navigation
  for (const tab of ['', '/journey', '/map', '/pose', '/wallet']) {
    await route(page, trip + tab);
    await page.locator('.tabbar').waitFor();
    await page.waitForTimeout(300);
    await page.evaluate(() => { const r = document.getElementById('root'); r.scrollTo(0, r.scrollHeight); });
    await page.waitForTimeout(200);
    const nav = await rect(page, '.tabbar');
    const last = await page.evaluate(() => {
      const root = document.querySelector('.jhome-inner, .page');
      const items = [...root.querySelectorAll('button, a, p, h2, h3, li, .glass-card, .card')].filter(el => el.getBoundingClientRect().height > 0 && !el.closest('.tabbar'));
      return Math.max(...items.map(el => el.getBoundingClientRect().bottom));
    });
    assert.ok(last <= nav.top + 1, `last content clears the tab bar on "${tab || 'home'}" (${Math.round(last)} > ${Math.round(nav.top)})`);
    const navBg = await page.locator('.tabbar').evaluate(el => getComputedStyle(el).backgroundColor);
    const alpha = Number((navBg.match(/[\d.]+(?=\))/) ?? ['1'])[0]);
    assert.ok(alpha >= .85 || !navBg.includes('/'), 'navigation surface is not see-through: ' + navBg);
  }
  ok('All five tabs scroll their last content above the navigation, which is not see-through');

  // 5 · Edit Mode: focused toolbar replaces the tab bar, pencils never touch it, no layout jump
  await route(page, trip);
  await page.locator('.jhome').waitFor();
  await page.evaluate(() => document.getElementById('root').scrollTo(0, 0));
  const before = await rect(page, '.hero-title');
  await page.getByTestId('design-toggle').click();
  await page.getByTestId('edit-toolbar').waitFor();
  assert.equal(await page.locator('.tabbar').count(), 0, 'tab bar hidden while editing');
  const after = await rect(page, '.hero-title');
  assert.ok(Math.abs(after.top - before.top) <= 1, `entering Edit Mode does not move the page (${before.top} → ${after.top})`);
  await page.evaluate(() => document.getElementById('root').scrollTo(0, 500));
  const toolbar = await rect(page, '.edit-toolbar');
  const pencils = await page.locator('.design-pencil').evaluateAll(list => list.map(el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }));
  assert.ok(pencils.length > 3);
  assert.ok(pencils.every(p => !overlap(p, toolbar) || p.top > toolbar.bottom), 'no pencil on the edit toolbar');
  await page.getByRole('button', { name: 'Chọn thành phần' }).click();
  const picker = page.getByRole('dialog');
  await picker.getByRole('button', { name: /Thanh điều hướng · Ví/ }).waitFor();
  await picker.getByRole('button', { name: /Thanh điều hướng · Ví/ }).click();
  await page.locator('#component-studio select').nth(1).waitFor();
  assert.equal(await page.locator('#component-studio select').nth(1).inputValue(), 'tab-wallet');
  await route(page, trip);
  await page.getByRole('button', { name: 'Xem trước sạch' }).click();
  assert.equal(await page.locator('.design-pencil').count(), 0, 'clean preview hides every pencil');
  await page.getByRole('button', { name: 'Hiện công cụ' }).click();
  assert.ok(await page.locator('.design-pencil').count() > 3);
  await page.getByRole('button', { name: 'Thoát chỉnh thiết kế' }).click();
  await page.locator('.tabbar').waitFor();
  assert.equal(await page.locator('.design-pencil').count(), 0);
  ok('Edit Mode: toolbar instead of tabs, component picker incl. tabs, clean preview, clear exit, no layout jump');

  // 6 · reminder card has no empty divider; countdown keeps the place name together
  const reminders = page.locator('.today-card > .reminders').first();
  if (await reminders.count()) assert.equal(await reminders.evaluate(el => getComputedStyle(el).borderTopWidth), '0px');
  assert.ok((await page.getByTestId('countdown-line').textContent()).includes('Demo City'));
  ok('Reminder card without an empty rule; countdown keeps the destination on one line');
  // 6b · V1.4.4: scroll position comes back when returning to a page; Advent states carry a symbol, not only colour
  await route(page, trip);
  await page.locator('.jhome').waitFor();
  await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById('root').scrollTo(0, 600));
  await page.waitForTimeout(200);
  // click without letting the test runner scroll the banner into view first (that would change the position)
  await page.getByTestId('home-library').evaluate(el => el.click());
  await page.waitForURL(/features/);
  await page.goBack();
  await page.locator('.jhome').waitFor();
  await page.waitForTimeout(400);
  const restored = await page.evaluate(() => document.getElementById('root').scrollTop);
  // scroll anchoring may shift it slightly while images above finish loading; the reader stays at the same place
  assert.ok(restored > 450 && restored < 800, `scroll restored after going back (${restored})`);
  await route(page, trip + '/magic');
  const doors = await page.locator('.advent-door').evaluateAll(list => list.map(el => ({ st: el.dataset.state, sym: !!el.querySelector(`.door-state-${el.dataset.state} svg`) })));
  assert.ok(doors.every(d => d.sym), 'every Advent day shows a state symbol');
  ok('Back navigation restores the reading position; Advent states are readable without colour');

  await ctx.close();

  // 7 · responsive sweep: no horizontal overflow, header fits, at every iPhone width
  for (const width of [320, 375, 390, 393, 402, 414, 428, 430, 440]) {
    const { ctx: c, page: p } = await open(width);
    await importDemo(p);
    for (const tab of ['', '/journey', '/map', '/pose', '/wallet', '/music', '/appearance']) {
      await route(p, trip + tab);
      await p.waitForTimeout(250);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 1, `no horizontal overflow at ${width}px on ${tab || 'home'} (${wide})`);
    }
    await route(p, trip);
    const row = await p.locator('.jhome-top > *').evaluateAll(list => list.map(el => el.getBoundingClientRect().right));
    assert.ok(Math.max(...row) <= width, `header fits at ${width}px`);
    await c.close();
  }
  ok('No horizontal overflow and a fitting header at 320–440 px');

  // 8 · four languages: no overflow, tab labels fully visible, no raw keys, date range localized
  {
    const { ctx: c, page: p } = await open(393);
    await importDemo(p);
    for (const lang of ['zh', 'en', 'ko', 'vi']) {
      await route(p, '/settings');
      await p.locator(`[data-lang="${lang}"]`).first().click();
      for (const tab of ['', '/journey', '/wallet', '/magic', '/music', '/travel-doc', '/features']) {
        await route(p, trip + tab);
        await p.waitForTimeout(250);
        const check = await p.evaluate(() => ({
          wide: document.documentElement.scrollWidth - innerWidth,
          clipped: [...document.querySelectorAll('.tabbar span')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent),
          raw: /\b(tab-|library:|card:)[a-z-]+\b/.test(document.getElementById('root').innerText),
        }));
        assert.ok(check.wide <= 1, `${lang} ${tab}: horizontal overflow`);
        assert.deepEqual(check.clipped, [], `${lang} ${tab}: tab label cut`);
        assert.equal(check.raw, false, `${lang} ${tab}: raw design id visible`);
      }
    }
    await c.close();
  }
  ok('Four languages: no overflow, full tab labels, no raw identifiers on the main screens');

  assert.deepEqual(errors, []);
  console.log(`${steps}/${steps} steps passed; page errors: 0`);
} finally {
  await browser.close();
}
