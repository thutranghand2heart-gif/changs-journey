import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const base = process.env.BASE ?? 'http://localhost:4173/';
const fixture = 'tests/fixtures/demo-journey.changjourney.json';
const cases = [['baseline', false, false], ['seasonal', true, false], ['flight', false, true], ['combined', true, true]];
const duration = 3500;
const bytes = (await import('node:fs/promises')).readFile;
try {
  for (const [name, seasonal, flying] of cases) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.goto(base + '#/import');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Chọn tệp' }).click()]);
    await chooser.setFiles(fixture);
    await page.getByRole('button', { name: 'Nhập vào máy' }).click();
    await page.locator('.jhome').waitFor();
    await page.evaluate(({ seasonal, png }) => new Promise((resolve, reject) => {
      const request = indexedDB.open('chang-journeys');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['journeys', 'blobs'], 'readwrite');
        const route = tx.objectStore('journeys');
        const get = route.get('demo-journey');
        get.onsuccess = () => {
          const trip = get.result;
          trip.settings = { ...trip.settings, theme: 'christmas-emerald', openingAnimation: false, decorations: seasonal,
            countdownStickerBlobId: 'perf-fixture', seasonal: { density: 1, layers: { snow: true, dust: true, stars: true } } };
          route.put(trip);
        };
        const data = Uint8Array.from(atob(png), value => value.charCodeAt(0));
        tx.objectStore('blobs').put({ id: 'perf-fixture', journeyId: 'demo-journey', mime: 'image/png', name: 'synthetic.png', size: data.length, data: data.buffer });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    }), { seasonal, png: (await bytes('tests/fixtures/ticket.png')).toString('base64') });
    await page.goto(base + '#/j/demo-journey/magic');
    await page.reload();
    await page.getByTestId('flight-loop').waitFor();
    if (seasonal) await page.locator('.seasonal-sky canvas').first().waitFor();
    else assert.equal(await page.locator('.seasonal-sky canvas').count(), 0);
    if (flying) {
      await page.getByTestId('flight-loop').click();
      await page.getByTestId('magical-flight').waitFor();
    }
    await page.waitForTimeout(700);
    const stats = await page.evaluate(ms => new Promise(resolve => {
      const values = [];
      let start, previous;
      function sample(now) {
        start ??= now;
        if (previous !== undefined) values.push(now - previous);
        previous = now;
        if (now - start < ms) return requestAnimationFrame(sample);
        const elapsed = now - start;
        values.sort((a, b) => a - b);
        const quantile = p => +values[Math.ceil(p * values.length) - 1].toFixed(2);
        resolve({ frames: values.length, fps: +(1000 * values.length / elapsed).toFixed(1), medianMs: quantile(.5), p95Ms: quantile(.95) });
      }
      requestAnimationFrame(sample);
    }), duration);
    console.log(JSON.stringify({ scenario: name, viewport: '390x844@2', durationMs: duration, ...stats }));
    await context.close();
  }
} finally { await browser.close(); }
