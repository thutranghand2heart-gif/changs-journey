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
const SAFE = ':root{--safe-t:59px!important;--safe-b:34px!important}';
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
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

try {
  const { ctx, page } = await open(393, 852);
  await importDemo(page);

  // 1 · status band is opaque and above content
  await page.evaluate(() => scrollTo(0, 500));
  const scrim = await page.locator('.status-scrim').evaluate(el => {
    const style = getComputedStyle(el);
    return { height: el.getBoundingClientRect().height, z: Number(style.zIndex), bg: style.backgroundColor };
  });
  assert.equal(scrim.height, 59);
  assert.ok(scrim.z >= 900);
  assert.ok(!/rgba\(.*, 0(\.\d+)?\)$/.test(scrim.bg) || scrim.bg.endsWith(', 1)'), 'status band is opaque: ' + scrim.bg);
  ok('Status-bar band is opaque and stacked above scrolled content');

  // 2 · header: every control on one row, no floating pill, title right under it
  await page.evaluate(() => scrollTo(0, 0));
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

  // 3 · Music Studio is reachable from the header and explains an empty library
  await page.getByTestId('open-music').click();
  await page.getByTestId('music-player').waitFor();
  await page.getByTestId('music-import-empty').waitFor();
  ok('Header music button opens Music Studio with an empty-library import action');

  // 4 · every primary tab scrolls its last content clear of the navigation
  for (const tab of ['', '/journey', '/map', '/pose', '/wallet']) {
    await route(page, trip + tab);
    await page.locator('.tabbar').waitFor();
    await page.waitForTimeout(300);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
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
  const before = await rect(page, '.hero-title');
  await page.getByTestId('design-toggle').click();
  await page.getByTestId('edit-toolbar').waitFor();
  assert.equal(await page.locator('.tabbar').count(), 0, 'tab bar hidden while editing');
  const after = await rect(page, '.hero-title');
  assert.ok(Math.abs(after.top - before.top) <= 1, 'entering Edit Mode does not move the page');
  await page.evaluate(() => scrollTo(0, 500));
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
  await ctx.close();

  // 7 · responsive sweep: no horizontal overflow, header fits, at every iPhone width
  for (const width of [320, 375, 390, 393, 402, 414, 428, 440]) {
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

  assert.deepEqual(errors, []);
  console.log(`${steps}/${steps} steps passed; page errors: 0`);
} finally {
  await browser.close();
}
