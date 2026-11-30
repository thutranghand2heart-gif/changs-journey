import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:4173/';
const start = '/j/demo-journey';
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const options = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const route = (p, hash) => p.goto(BASE + '#' + hash);
const errors = [];
const attach = async (p, trigger, file) => {
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), trigger.click()]);
  await chooser.setFiles(file);
};

const visualTargets = [
  ['', '.tree-art img'],
  ['/journey', '.day-card-main'],
  ['/map', '.place-row b'],
  ['/map', '.place-row'],
  ['/pose', '.pose-card img'],
  ['/pose', '.pose-card'],
  ['/food', '.passport-page'],
  ['/food', '.stamp img'],
  ['/memories/book', '.memory-card img'],
  ['/memories/gallery', '.photo-grid img'],
  ['/memories/keepsakes', '.memory-card img'],
  ['/postcards', '.postcards .postcard-img'],
  ['/music', '.music-artwork img'],
];
// Re-reads when React swapped the node mid-read (a detached node has an empty computed style).
const visualState = async (page, selector) => {
  for (let attempt = 0; ; attempt++) {
    const state = await readVisual(page, selector).catch(error => (attempt < 9 ? null : Promise.reject(error)));
    if (state && (state.color || attempt >= 9)) return state;
    await page.waitForTimeout(150);
  }
};
const readVisual = async (page, selector) => {
  const element = page.locator(selector).first();
  await element.waitFor();
  return element.evaluate(async node => {
    const style = getComputedStyle(node);
    let image = null;
    if (node instanceof HTMLImageElement) {
      await node.decode();
      const bytes = await (await fetch(node.currentSrc)).arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      image = [node.naturalWidth, node.naturalHeight, Array.from(new Uint8Array(digest))];
    }
    return { text: node.textContent.trim(), color: style.color, radius: style.borderRadius, background: style.backgroundColor, border: style.borderTopColor, image };
  });
};

try {
  const sender = await browser.newContext(options);
  const recipient = await browser.newContext(options);
  const a = await sender.newPage(), b = await recipient.newPage();
  for (const p of [a,b]) p.on('pageerror', error => errors.push(error.message));
  await route(a, '/import');
  await attach(a, a.getByRole('button', {name: 'Chọn tệp'}), 'tests/fixtures/demo-journey.changjourney.json');
  await a.getByRole('button', {name: 'Nhập vào máy'}).click();
  await a.locator('.jhome').waitFor();
  await a.evaluate(({ png }) => new Promise((resolve, reject) => {
    const open = indexedDB.open('chang-journeys');
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(['journeys','blobs','storypages','memories','poses','food','postcards','capsules'], 'readwrite');
      const blob = Uint8Array.from(atob(png), c => c.charCodeAt(0));
      const journeyId = 'demo-journey';
      const id = 'fidelity-art';
      const now = '2001-01-01T00:00:00.000Z';
      const layer = { id: 'fidelity-layer', type: 'text', kind: 'text', text: 'Synthetic story page', x: .5, y: .4, w: .65, h: .2, rotation: 0, opacity: 1 };
      tx.objectStore('blobs').put({ id, journeyId, data: blob.buffer, mime: 'image/png', name: 'fixture.png', size: blob.length, createdAt: now });
      tx.objectStore('storypages').put({ id: 'fidelity-story', journeyId, index: 1, bgAssetId: '', layers: [layer], createdAt: now, updatedAt: now });
      tx.objectStore('memories').put({ id: 'fidelity-memory', journeyId, title: 'Synthetic memory', body: 'Fictional entry', photoBlobIds: [id], layout: 'letter', privacy: 'normal', keepsake: true, createdAt: now, updatedAt: now });
      tx.objectStore('poses').put({ id: 'fidelity-pose', journeyId, title: 'Synthetic pose', category: 'portrait', description: 'Fixture', refBlobIds: [id], activityIds: [], builtin: false, favorite: false, album: 'Fictional', notes: '' });
      tx.objectStore('food').put({ id: 'fidelity-food', journeyId, city: 'Fictional', dish: 'Synthetic dish', currency: 'USD', notes: '', photoBlobIds: [id], stamped: true, createdAt: now });
      tx.objectStore('postcards').put({ id: 'fidelity-postcard', journeyId, message: 'Synthetic postcard', blobId: id, createdAt: now });
      tx.objectStore('capsules').put({ id: 'fidelity-capsule', journeyId, title: 'Synthetic capsule', letter: 'Fictional letter', kind: 'capsule', unlockDate: '2000-01-01', openedEarly: false, blobIds: [id], createdAt: now });
      tx.objectStore('capsules').put({ id: 'fidelity-locked', journeyId, title: 'Synthetic locked capsule', letter: 'Exclude', kind: 'capsule', unlockDate: '2099-01-01', openedEarly: true, blobIds: [id], createdAt: now });
      const trips = tx.objectStore('journeys');
      const read = trips.get(journeyId);
      read.onsuccess = () => {
        const trip = read.result;
        const settings = trip.settings;
        settings.openingAnimation = false;
        settings.theme = 'summer-blossom';
        settings.themeColors = { 'summer-blossom': { accent: '#fca17a' } };
        settings.backgrounds.home = { blobId: id, posX: 45, posY: 32, zoom: 1, darken: .4, blur: 0 };
        settings.treeArt = { placement: 'journey', scale: 1.2, dx: 5, opacity: .6, blobId: id };
        settings.countdownStickerBlobId = id;
        settings.flight = { speed: 1.2, range: 1.1, size: 1.1 };
        settings.seasonal = { layers: { snow: true }, effects: { snow: { density: .8, opacity: .8 } } };
        settings.components = { 'tab-home': { label: 'Synthetic home', blobId: id }, 'card:place': { background: '#2a4d7a', border: '#fca17a', radius: 22 }, 'card:pose': { border: '#7ad0fc', radius: 9, opacity: .4 }, 'card:food': { background: '#5a2a7a', opacity: .9 } };
        settings.music = { playlists: [{ id: 'fidelity-list', name: 'Synthetic list', coverBlobId: id, tracks: [] }] };
        trips.put(trip);
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    open.onerror = () => reject(open.error);
  }), { png: readFileSync('tests/fixtures/ticket.png').toString('base64') });
  await a.reload();
  const senderState = new Map();
  for (const [path, selector] of visualTargets) {
    await route(a, start + path);
    senderState.set(path + selector, await visualState(a, selector));
  }
  // card designs really apply on the sender (so the recipient comparison is meaningful)
  assert.equal(senderState.get('/map.place-row').border, 'rgb(252, 161, 122)');
  assert.equal(senderState.get('/map.place-row').radius, '22px');
  assert.equal(senderState.get('/pose.pose-card').radius, '9px');
  assert.equal(senderState.get('/pose.pose-card').border, 'rgb(122, 208, 252)');
  assert.match(senderState.get('/food.passport-page').background, /^color\(srgb 0\.35/);
  await route(a, start + '/share');
  for (const label of ['Nhạc và danh sách phát','Hành trình','Sách nhật ký','Hộp thời gian đã đến ngày mở','Hộ chiếu ẩm thực','Bưu thiếp']) {
    await a.getByLabel(label, {exact: true}).check();
  }
  await a.getByLabel('Pose Book', {exact: true}).check();
  await a.getByLabel(/Sổ kỷ niệm.*Thư viện ảnh/).check();
  await a.getByRole('button',{name:'Xem trước',exact:true}).click();
  const sourceAccent = await a.locator('.journey-root').evaluate(el => getComputedStyle(el).getPropertyValue('--accent').trim());

  for (const mode of ['view','editable']) {
    await a.getByLabel('Chế độ của người nhận').selectOption(mode);
    const [download] = await Promise.all([a.waitForEvent('download'), a.getByRole('button',{name:'Xuất tệp .changshare'}).click()]);
    await route(b, '/share-import');
    await attach(b, b.getByRole('button',{name:'Chọn tệp'}), await download.path());
    await b.getByRole('button',{name:'Xem trước',exact:true}).click();
    await b.getByRole('button',{name:'Nhập thành bản sao'}).click();
    await b.locator('.jhome').waitFor();
    const trip = new URL(b.url()).hash.slice(1);
    assert.notEqual(trip, start);
    assert.equal(await b.locator('.journey-root').evaluate(el => getComputedStyle(el).getPropertyValue('--accent').trim()), sourceAccent);
    await b.locator('.tabbar').getByRole('button',{name:'Synthetic home'}).waitFor();
    await b.locator('.tree-art img[src^="blob:"]').waitFor();
    await b.locator('.bg-layer img[src^="blob:"]').waitFor();
    await b.locator('[data-testid="sleigh-thumb"] img[src^="blob:"]').waitFor();
    const tripId = decodeURIComponent(trip.split('/').at(-1));
    const restored = await b.evaluate(id => new Promise((resolve, reject) => {
      const open = indexedDB.open('chang-journeys');
      open.onsuccess = () => {
        const db = open.result;
        const get = db.transaction('journeys').objectStore('journeys').get(id);
        get.onsuccess = () => { const { settings } = get.result; resolve({ flight: settings.flight, seasonal: settings.seasonal, tree: settings.treeArt }); db.close(); };
        get.onerror = () => reject(get.error);
      };
      open.onerror = () => reject(open.error);
    }), tripId);
    assert.deepEqual(restored.flight, { speed: 1.2, range: 1.1, size: 1.1 });
    assert.deepEqual(restored.seasonal.effects.snow, { density: .8, opacity: .8 });
    assert.equal(restored.tree.dx, 5);
    assert.equal(restored.tree.opacity, .6);
    await route(b, trip + '/magic');
    await b.getByTestId('flight-loop').click();
    await b.getByTestId('magical-flight').waitFor();
    await b.getByTestId('flight-stop').click();
    await b.getByTestId('magical-flight').waitFor({state: 'hidden'});
    for (const [path, selector] of visualTargets) {
      await route(b, trip + path);
      assert.deepEqual(await visualState(b, selector), senderState.get(path + selector), `${mode} ${path} ${selector}`);
    }
    await route(b, trip + '/capsules');
    await b.locator('.list-row').first().waitFor();
    await route(b, trip + '/features');
    await b.locator('.feat-grid').first().waitFor();
    assert.equal(await b.getByRole('button', { name: 'Két riêng tư', exact: true }).count(), mode === 'view' ? 0 : 1);
    assert.equal(await b.locator('.design-pencil').count(), 0);
    await route(b, trip + '/capsules');
    assert.equal(await b.getByText('Synthetic locked capsule',{exact:true}).count(), 0);
    await route(b, trip + '/storybook');
    await b.getByTestId('storybook-skip').click();
    await b.getByTestId('story-thumb').first().waitFor();
    assert.equal(await b.getByTestId('story-add').count() > 0, mode === 'editable');
    await route(b, trip + '/postcards');
    await b.locator('.postcards .postcard-img').first().waitFor();
    if (mode === 'view') await b.getByText('Synthetic postcard',{exact:true}).first().waitFor();
    console.log('✔',mode,'palette, artwork, tree, slider, tabs, music cover, Journey, Pose, Storybook, Memory, Gallery, Keepsakes, Food, Postcards, Time Capsule');
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
