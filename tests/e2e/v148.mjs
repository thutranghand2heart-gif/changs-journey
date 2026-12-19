// V1.4.8 — China personal share & Chinese localisation. Two independent browser contexts (sender / recipient),
// synthetic demo data only. Desktop engines: not WeChat, not Safari PWA on a real phone, not a network in mainland China.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';

const origin = process.env.BASE ?? 'http://localhost:4173/';
const browser = process.env.TEST_BROWSER === 'webkit'
  ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE || undefined })
  : await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
const SHOTS = process.env.VISUAL_OUTPUT;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), 'v148-'));
let steps = 0;
const ok = message => { steps++; console.log('✔ ' + message); };
const route = async (page, hash) => { await page.goto(new URL('#' + hash, origin).href); await page.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange', { oldURL: location.href, newURL: location.href }))); };
async function open(width = 393, height = 852) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'zh-CN', acceptDownloads: true });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2031-01-05T10:00:00+08:00'));
  page.on('pageerror', error => errors.push(error.message));
  return { ctx, page };
}
const rows = (page, store) => page.evaluate(store => new Promise((resolve, reject) => {
  const req = indexedDB.open('chang-journeys');
  req.onsuccess = () => { const db = req.result; const all = db.transaction(store).objectStore(store).getAll(); all.onsuccess = () => { resolve(all.result); db.close(); }; all.onerror = () => reject(all.error); };
  req.onerror = () => reject(req.error);
}), store);
const VI = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;

try {
  // sender: demo trip + countdown sticker + itinerary + music → view-only share file
  const { ctx: sctx, page: s } = await open();
  await s.goto(origin);
  await s.getByRole('button', { name: /Nhập hành trình từ tệp/ }).first().click();
  const [file] = await Promise.all([s.waitForEvent('filechooser'), s.getByRole('button', { name: 'Chọn tệp' }).click()]);
  await file.setFiles('tests/fixtures/demo-journey.changjourney.json');
  await s.getByRole('button', { name: 'Nhập vào máy' }).click();
  await s.locator('.jhome').waitFor();
  const trip = new URL(s.url()).hash.slice(1);
  await route(s, trip + '/appearance');
  const [sticker] = await Promise.all([s.waitForEvent('filechooser'), s.getByTestId('sticker-import').click()]);
  await sticker.setFiles('tests/fixtures/ticket.png');
  await s.waitForTimeout(500);
  await route(s, trip + '/share');
  const url = await s.getByTestId('recipient-url').innerText();
  assert.match(url, /\?lang=zh#\/welcome$/, url);
  assert.ok(!/demo|journey|Winter/i.test(url.split('?')[1]), 'trip data in the link');
  await s.getByLabel('Hành trình', { exact: true }).check();
  await s.getByRole('button', { name: 'Xem trước' }).click();
  const [download] = await Promise.all([s.waitForEvent('download'), s.getByRole('button', { name: 'Xuất tệp .changshare' }).click()]);
  const shareFile = join(scratch, 'view.changshare');
  await download.saveAs(shareFile);
  // a link never overrides a language the sender picked
  await route(s, '/settings');
  await s.locator('[data-lang="vi"]').first().click();
  await s.waitForFunction(() => new Promise(resolve => { const req = indexedDB.open('chang-journeys'); req.onsuccess = () => { const g = req.result.transaction('settings').objectStore('settings').get('global'); g.onsuccess = () => resolve(g.result?.languageSource === 'user'); }; }));
  await s.goto(new URL('?lang=zh#/', origin).href);
  await s.waitForTimeout(500);
  assert.equal(await s.evaluate(() => document.documentElement.lang), 'vi');
  ok('Sender: link is app address + ?lang=zh#/welcome with no trip data; the link never overrides the sender’s own language');

  // recipient opens the link: Chinese by default, welcome page, then imports the file
  const { ctx: rctx, page: r } = await open();
  await r.goto(new URL('?lang=zh#/welcome', origin).href);
  await r.getByTestId('share-welcome').waitFor();
  assert.equal(await r.evaluate(() => document.documentElement.lang), 'zh-CN');
  assert.equal(await r.evaluate(() => location.search), '', 'language parameter removed after use');
  const welcome = await r.getByTestId('share-welcome').innerText();
  for (const text of ['Chang 的旅行足迹', '每一步，都有一个故事。', '欢迎来到 Chang 的旅行世界。', '导入旅行文件', '从微信打开', '添加到主屏幕']) assert.ok(welcome.includes(text), `welcome misses ${text}`);
  assert.ok(!VI.test(welcome), 'Vietnamese on the Chinese welcome page');
  if (SHOTS) await r.screenshot({ path: `${SHOTS}/zh-welcome.png`, fullPage: false });
  await r.getByTestId('welcome-import').click();
  const [pick] = await Promise.all([r.waitForEvent('filechooser'), r.getByTestId('share-pick').click()]);
  assert.equal(await pick.element().getAttribute('accept'), '', 'no type filter on the share picker');
  await pick.setFiles(shareFile);
  await r.getByTestId('share-mode').waitFor();
  assert.equal(await r.getByTestId('share-mode').innerText(), '当前为仅查看模式，不会修改原始行程。');
  await r.getByRole('button', { name: '开启旅程' }).click();
  await r.locator('.jhome').waitFor();
  const tabs = await r.locator('.tabbar button').allInnerTexts();
  assert.deepEqual(tabs.map(x => x.trim()), ['首页', '行程', '地图', '拍照姿势', '旅行钱包']);
  await r.locator('[data-testid="sleigh-thumb"] img').waitFor();
  assert.match(await r.getByTestId('countdown-line').innerText(), /^距离.+之旅还有\s*\d+\s*天$/);
  const [copy] = await rows(r, 'journeys');
  assert.equal(copy.shareMode, 'view');
  assert.equal((await rows(r, 'days')).length, (await rows(s, 'days')).filter(day => !day.privateByDefault).length, 'every non-private day shared (private days stay home)');
  assert.equal((await rows(r, 'docs')).length, 0, 'documents excluded by default');
  assert.equal((await rows(r, 'expenses')).length, 0, 'expenses excluded by default');
  if (SHOTS) await r.screenshot({ path: `${SHOTS}/zh-home.png` });
  await route(r, '/welcome');
  await r.getByTestId('welcome-open').waitFor();
  ok('Recipient: link opens in Chinese, welcome → import (any file type) → 仅查看 notice → 开启旅程; tabs 首页/行程/地图/拍照姿势/旅行钱包; sticker, countdown, all days; no documents or expenses');

  // view-only: no edit controls on the trip
  await route(r, `/j/${copy.id}/journey`);
  await r.waitForTimeout(400);
  assert.equal(await r.getByRole('button', { name: '编辑设计', exact: true }).count(), 0, 'design editing offered in view-only');
  ok('仅查看: no design editing on the shared trip');

  // Chinese screens: no Vietnamese in the app chrome, dates in Chinese format, no horizontal overflow
  for (const width of [320, 393, 440]) {
    await r.setViewportSize({ width, height: width >= 430 ? 932 : width <= 320 ? 568 : 852 });
    for (const tab of ['', '/journey', '/map', '/pose', '/wallet', '/magic', '/music', '/features', '/travel-doc', '/emergency']) {
      await route(r, `/j/${copy.id}${tab}`);
      await r.waitForTimeout(350);
      const m = await r.evaluate(() => {
        const chrome = [...document.querySelectorAll('.tabbar, .page-head, .jhome-head, h1, h2, h3, button, label, summary')].map(el => el.textContent ?? '').join(' ');
        const root = document.getElementById('root');
        return { chrome, overflow: root.scrollWidth > root.clientWidth + 1 };
      });
      const leftovers = (m.chrome.match(new RegExp(VI.source + '\\S*', 'gi')) ?? []).filter(w => !/Winter|Demo/.test(w));
      assert.equal(leftovers.length, 0, `${width}px ${tab || 'home'}: Vietnamese in the Chinese interface: ${leftovers.slice(0, 5)}`);
      assert.ok(!m.overflow, `${width}px ${tab || 'home'}: horizontal overflow`);
      if (SHOTS && width === 393) await r.screenshot({ path: `${SHOTS}/zh-${(tab || '/home').slice(1)}.png` });
    }
  }
  ok('Chinese interface on 10 screens × 320/393/440 px: no Vietnamese in buttons/headers/tabs, no horizontal overflow');

  // password-protected share: the recipient is asked for the sharer's password in Chinese
  await route(s, trip + '/share');
  await s.getByLabel('Mật khẩu tệp chia sẻ (tùy chọn)').fill('test-only-share-pass');
  await s.getByRole('button', { name: 'Xem trước' }).click();
  const [locked] = await Promise.all([s.waitForEvent('download'), s.getByRole('button', { name: 'Xuất tệp .changshare' }).click()]);
  const lockedFile = join(scratch, 'locked.changshare');
  await locked.saveAs(lockedFile);
  await route(r, '/share-import');
  const [pick2] = await Promise.all([r.waitForEvent('filechooser'), r.getByTestId('share-pick').click()]);
  await pick2.setFiles(lockedFile);
  await r.getByTestId('share-need-password').waitFor();
  assert.equal(await r.getByTestId('share-need-password').innerText(), '请输入分享者提供的密码。');
  await r.getByTestId('share-password').fill('test-only-share-pass');
  await r.getByRole('button', { name: '预览', exact: true }).click();
  await r.getByTestId('share-mode').waitFor();
  ok('Password-protected share: Chinese prompt “请输入分享者提供的密码。”, opens with the right password');

  // dates and units in Chinese
  await route(r, `/j/${copy.id}/journey`);
  await r.waitForTimeout(300);
  const journeyText = await r.locator('#root').innerText();
  assert.match(journeyText, /\d+月\d+日/, 'Chinese month/day format');
  assert.ok(!/\b\d{1,2}\/\d{1,2}\/\d{4}\b/.test(journeyText), 'Vietnamese d/m/yyyy dates in Chinese');
  ok('Dates in Chinese format (X月X日)');
  await sctx.close(); await rctx.close();
} finally {
  await browser.close();
}
if (errors.length) { console.error(errors); process.exit(1); }
console.log(`V1.4.8 checks: ${steps} passed`);
