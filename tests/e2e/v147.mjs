// V1.4.7 — app shell & tree composition (iPhone recording 21:48, 10/12).
// 1. Shell geometry with safe areas 0 and non-zero: the scroller starts below the status band with a clear gap,
//    nothing from the scroller is hit inside that band at top/middle/end/fast-scroll on every main screen, the tab bar
//    hugs the bottom, the last content clears it (also with the mini player), sheets stay inside the safe area.
// 2. Short fixed containing block: no controls may move beyond the actual viewport.
// 3. Three tree presets applied only through the live preview on the real Trip Home (Hủy restores, Lưu persists),
//    "Chỉnh tiếp" resumes the same draft; star below the status band, artwork never stretched.
// 4. Display diagnostics readout. Synthetic demo data only; desktop engines, not Safari PWA on an iPhone.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright';

const origin = process.env.BASE ?? 'http://localhost:4173/';
const browser = process.env.TEST_BROWSER === 'webkit'
  ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE || undefined })
  : await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
const trip = '/j/demo-journey';
const SHOTS = process.env.VISUAL_OUTPUT;
const VIDEO = process.env.VIDEO_OUTPUT;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let steps = 0;
const ok = message => { steps++; console.log('✔ ' + message); };
const route = async (page, hash) => {
  const url = new URL('#' + hash, origin).href;
  if (page.url() !== url) await page.goto(url);
  await page.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange', { oldURL: location.href, newURL: location.href })));
};

async function open(width, height, insets, video = false) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'vi-VN', ...(video && VIDEO ? { recordVideo: { dir: VIDEO, size: { width, height } } } : {}) });
  if (insets) await ctx.addInitScript(([t, b]) => {
    const style = document.createElement('style');
    style.textContent = `:root{--sys-t:${t}px!important;--safe-t:${t}px!important;--safe-b:${b}px!important}`;
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style));
  }, insets);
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
const band = page => page.evaluate(() => {
  const root = document.getElementById('root');
  const top = root.getBoundingClientRect().top;
  const hits = [];
  for (let y = 1; y < top; y += 6) for (const fx of [0.08, 0.3, 0.5, 0.7, 0.92]) {
    const el = document.elementFromPoint(innerWidth * fx, y);
    if (el && root.contains(el)) hits.push(`${Math.round(innerWidth * fx)},${y}:${el.tagName}.${String(el.className).slice(0, 30)}`);
  }
  return { top, hits };
});

try {
  // 1 · geometry, safe areas non-zero (iPhone-like) and zero (browser tab / older devices)
  const screens = ['', '/journey', '/map', '/pose', '/wallet', '/magic', '/music', '/checklist', '/travel-doc', '/emergency', '/appearance', '/features'];
  for (const [label, insets] of [['59/34', [59, 34]], ['0/0', [0, 0]]]) {
    const { ctx, page } = await open(393, 852, insets);
    await importDemo(page);
    for (const s of screens) {
      await route(page, trip + s);
      await page.waitForTimeout(350);
      for (const where of ['top', 'middle', 'end', 'fast']) {
        await page.evaluate(where => {
          const root = document.getElementById('root');
          const max = root.scrollHeight - root.clientHeight;
          if (where === 'fast') { for (let i = 0; i < 12; i++) root.scrollTop = (i % 2 ? max : 0) * Math.random(); root.scrollTop = max * 0.37; }
          else root.scrollTop = where === 'top' ? 0 : where === 'middle' ? max / 2 : max;
        }, where);
        await page.waitForTimeout(70);
        const b = await band(page);
        assert.ok(Math.abs(b.top - (insets[0] + 8)) < 1, `${label} ${s || 'home'}: scroller top ${b.top}`);
        assert.equal(b.hits.length, 0, `${label} ${s || 'home'} ${where}: content inside the status band ${b.hits.slice(0, 3)}`);
      }
      const end = await page.evaluate(() => {
        const root = document.getElementById('root');
        root.scrollTop = root.scrollHeight;
        const inner = root.querySelector('.page, .jhome-inner');
        const last = Math.max(0, ...[...(inner?.querySelectorAll('button, a, input, select, .card, section') ?? [])].filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect().bottom));
        const nav = document.querySelector('.tabbar');
        return { last, navTop: nav ? nav.getBoundingClientRect().top : innerHeight, navBottom: nav ? nav.getBoundingClientRect().bottom : innerHeight, H: innerHeight };
      });
      await page.waitForTimeout(60);
      assert.ok(end.last <= end.navTop + 1, `${label} ${s || 'home'}: last content under the tab bar`);
      assert.ok(end.H - end.navBottom <= Math.max(insets[1], 6) + 7, `${label} ${s || 'home'}: tab bar floats ${end.H - end.navBottom}px high`);
    }
    // a sheet stays inside the safe area and hides the tab bar
    await route(page, trip + '/magic');
    await page.waitForFunction(() => document.querySelectorAll('.advent-door').length === 25);
    const door = await page.locator('.advent-door').evaluateAll(list => list.findIndex(el => ['ready', 'opened'].includes(el.dataset.state)));
    await page.locator('.advent-door').nth(door).evaluate(el => el.click());
    await page.getByTestId('advent-card').waitFor();
    await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'), null, { timeout: 4000 }).catch(() => {});
    const sheet = await page.evaluate(() => { const r = document.querySelector('[role="dialog"]').getBoundingClientRect(); const c = document.querySelector('[data-testid="advent-close"]').getBoundingClientRect(); return { top: r.top, close: c.bottom }; });
    assert.ok(sheet.top >= insets[0] && sheet.close <= 852 - insets[1], `${label}: sheet outside the safe area ${JSON.stringify(sheet)}`);
    assert.equal(await page.locator('.tabbar').isVisible(), false);
    await page.getByTestId('advent-close').click();
    await ctx.close();
    ok(`Shell ${label}: scroller starts ${insets[0] + 8}px, no content in the status band (12 screens × top/middle/end/fast), tab bar on the bottom safe area, end of page clear, sheet inside the safe area`);
  }

  // 2 · A short fixed containing block must never send controls outside the usable viewport.
  for (const [width, height] of [[320, 568], [393, 852], [440, 956]]) {
    const { ctx, page } = await open(width, height, [59, 34]);
    await importDemo(page);
    for (const h of [height, height - 63]) {
      await page.setViewportSize({ width, height: h });
      await page.evaluate(() => document.documentElement.style.setProperty('--vp-gap', '63px'));
      for (const tab of ['', '/checklist', '/music', '/travel-doc']) {
        await route(page, trip + tab);
        // The introductory dialog intentionally blocks controls while visible.
        // Test the real dock after that dialog has finished, not through it.
        await page.locator('.tabbar').waitFor();
        await page.locator('.opening').waitFor({ state: 'hidden' });
        await page.waitForTimeout(150);
        await page.evaluate(() => {
          const root = document.getElementById('root');
          root.scrollTop = root.scrollHeight;
        });
        // WebKit updates composited scrolling/hit-test state asynchronously.
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const geometry = await page.evaluate(() => {
          const root = document.getElementById('root');
          const nav = document.querySelector('.tabbar');
          const n = nav.getBoundingClientRect();
          const sc = root.getBoundingClientRect();
          const buttons = [...nav.querySelectorAll('button')];
          const bad = buttons.flatMap(button => {
            const b = button.getBoundingClientRect();
            const label = button.lastElementChild?.matches('span') ? button.lastElementChild : null;
            const l = label?.getBoundingClientRect();
            const hit = document.elementFromPoint((b.left+b.right)/2, (b.top+b.bottom)/2);
            const reasons = [];
            if (b.top < n.top || b.bottom > n.bottom + 1 || b.width < 44 || b.height < 44) reasons.push('button bounds');
            if (b.bottom > innerHeight - 34) reasons.push('safe bottom');
            if (!button.contains(hit)) reasons.push('hit intercepted by ' + (hit?.tagName ?? 'null') + '.' + (hit?.getAttribute('class') ?? ''));
            if (!l || l.height < 10 || l.bottom > n.bottom || getComputedStyle(label).display === 'none') reasons.push('label not visible');
            return reasons.length ? [{ label: button.textContent, reasons, button: b.toJSON(), labelBox: l?.toJSON() }] : [];
          });
          return { top: sc.top, bottom: sc.bottom, navTop: n.top, navBottom: n.bottom, H: innerHeight,
            count: buttons.length, bad, outsideHits: [sc.top - 2, sc.bottom + 2].map(y => root.contains(document.elementFromPoint(innerWidth / 2, y))) };
        });
        assert.equal(geometry.count, 5);
        assert.ok(geometry.top >= 67 - 1 && geometry.bottom <= geometry.navTop - 7 &&
          geometry.navBottom <= geometry.H - 34 && geometry.bad.length === 0 &&
          !geometry.outsideHits.some(Boolean), JSON.stringify({ width, h, tab, geometry }));
      }
    }
    await ctx.close();
    ok(`Dock and content stay inside usable viewport: ${width}px, full and shortened viewport; all five labels visible and hit-testable`);
  }

  // 3 · tree presets via live preview on the real Trip Home
  {
    const { ctx, page } = await open(393, 852, [59, 34], true);
    await importDemo(page);
    for (const placement of ['journey', 'fixed', 'hero']) {
      await route(page, trip + '/appearance');
      const presets = page.getByTestId('tree-presets');
      await presets.waitFor();
      const button = page.getByTestId(`tree-preset-${placement}`);
      if (!(await button.count())) continue; // already the active preset
      await button.click();
      await page.getByTestId('tree-preview-bar').waitFor();
      await page.locator('.jhome').waitFor();
      await page.waitForTimeout(500);
      const shape = await page.evaluate(() => {
        const img = document.querySelector('.journey-backdrop .tree-art img, .jhome > .tree-stage .tree-art img, .hero-tree-art .tree-art img, .journey-backdrop .tree-art svg, .jhome .tree-art svg');
        if (!img) return null;
        const r = img.getBoundingClientRect();
        return { top: r.top, ratio: r.width / r.height, hero: !!document.querySelector('.hero-tree-art'), backdrop: !!document.querySelector('.journey-backdrop .tree-stage'), fixed: !!document.querySelector('.jhome > .tree-stage:not(.tree-home)') };
      });
      assert.ok(shape, `${placement}: no tree rendered in the preview`);
      if (placement === 'journey') assert.ok(shape.backdrop, 'immersive preset renders on the backdrop');
      if (placement === 'fixed') assert.ok(shape.fixed, 'fixed preset renders the home stage');
      if (placement === 'hero') assert.ok(shape.hero, 'hero preset renders inside the Hero');
      assert.ok(shape.top >= 59, `${placement}: tree top ${shape.top} inside the status band`);
      if (SHOTS) {
        for (const [i, y] of [0, 420, 900].entries()) { await page.evaluate(y => { document.getElementById('root').scrollTop = y; }, y); await page.waitForTimeout(250); await page.screenshot({ path: `${SHOTS}/preset-${placement}-${i}.png` }); }
      } else {
        for (const y of [0, 200, 420, 700, 900, 0]) { await page.evaluate(y => { document.getElementById('root').scrollTo({ top: y }); }, y); await page.waitForTimeout(180); }
      }
      if (placement === 'journey') {
        // Hủy restores the saved design
        await page.getByRole('button', { name: 'Hủy', exact: true }).click();
        await page.getByTestId('tree-preview-bar').waitFor({ state: 'hidden' });
        assert.equal(await page.locator('.journey-backdrop .tree-stage').count(), 0, 'cancel restored the saved preset');
        continue;
      }
      await page.getByTestId('tree-preview-save').click();
      await page.getByTestId('tree-preview-bar').waitFor({ state: 'hidden' });
      await page.reload();
      await page.locator('.jhome').waitFor();
      await page.waitForTimeout(400);
      if (placement === 'fixed') assert.ok(await page.locator('.jhome > .tree-stage:not(.tree-home)').count(), 'fixed preset persisted');
      if (placement === 'hero') assert.ok(await page.locator('.hero-tree-art').count(), 'hero preset persisted');
    }
    // the editor's live preview shows the draft on the real page and "Chỉnh tiếp" resumes it
    await route(page, trip + '/appearance');
    const tree = page.getByTestId('tree-placement');
    await tree.locator('button').filter({ hasNotText: 'Xem thử' }).first().click();
    await tree.locator('select').first().selectOption('journey');
    await page.getByTestId('tree-live-preview').click();
    await page.getByTestId('tree-preview-bar').waitFor();
    assert.ok(await page.locator('.journey-backdrop .tree-stage').count(), 'live preview shows the draft placement');
    await page.getByRole('button', { name: 'Chỉnh tiếp' }).click();
    await page.getByTestId('tree-placement').waitFor();
    assert.equal(await page.getByTestId('tree-placement').locator('select').first().inputValue(), 'journey', 'draft resumed');
    await ctx.close();
    ok('Tree presets: Immersive / Fixed / Hero shown on the real Trip Home before saving; Hủy restores, Lưu persists, Chỉnh tiếp resumes the draft');
  }

  // 4 · diagnostics readout
  {
    const { ctx, page } = await open(393, 852, [59, 34]);
    await page.goto(new URL('#/settings', origin).href);
    await page.getByTestId('display-diagnostics').locator('summary').click();
    await page.locator('.diag-grid').waitFor();
    const text = await page.locator('.diag-grid').innerText();
    assert.match(text, /fixedBottom/); assert.match(text, /safeTop\s*59/);
    await ctx.close();
    ok('Settings → display measurements show safe areas, viewport and where fixed layers end');
  }
} finally {
  await browser.close();
}
if (errors.length) { console.error(errors); process.exit(1); }
console.log(`V1.4.7 checks: ${steps} passed`);
