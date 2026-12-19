import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';

const origin = process.env.BASE ?? 'http://localhost:4173/';
const scratch = mkdtempSync(join(tmpdir(), 'changs-v14-test-'));
const browser = process.env.TEST_BROWSER === 'webkit'
  ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE || undefined })
  : await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
const context = () => browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN' });
const pageFor = async ctx => {
  const page = await ctx.newPage();
  page.on('pageerror', error => errors.push(error.message));
  return page;
};

const choose = async (page, trigger, file) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), trigger.click()]);
  await chooser.setFiles(file);
};
async function importDemo(page) {
  await page.getByRole('button', { name: /Nhập hành trình từ tệp/ }).first().click();
  await choose(page, page.getByRole('button', { name: 'Chọn tệp' }), 'tests/fixtures/demo-journey.changjourney.json');
  await page.getByRole('button', { name: 'Nhập vào máy' }).click();
  await page.locator('.jhome').waitFor();
  await page.locator('.opening').waitFor({ state: 'hidden' });
}
const route = (page, host, hash) => page.goto(new URL('#' + hash, host).href);
const dbRows = (page, store) => page.evaluate(name => new Promise((resolve, reject) => {
  const open = indexedDB.open('chang-journeys');
  open.onsuccess = () => {
    const db = open.result;
    const get = db.transaction(name).objectStore(name).getAll();
    get.onsuccess = () => { resolve(get.result); db.close(); };
    get.onerror = () => reject(get.error);
  };
  open.onerror = () => reject(open.error);
}), store);

function testAudio() {
  const buffer = Buffer.alloc(44 + 8000 * 8 * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(16000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(buffer.length - 44, 40);
  return { name: 'synthetic-silence.wav', mimeType: 'audio/wav', buffer };
}

try {
  const sender = await context();
  const p = await pageFor(sender);
  await p.goto(origin);
  await importDemo(p);
  const tripPath = '/j/demo-journey';
  await p.getByRole('button', { name: 'Chỉnh thiết kế', exact: true }).click();
  const targets = [
    ['map', ['tab-map', 'card:place']], ['wallet', 'tab-wallet'], ['budget', ['library:budget', 'card:expense']],
    ['storybook', 'card:story-page'], ['food', 'card:food'], ['capsules', 'card:capsule'],
    ['language', 'card:phrase'], ['transport', 'card:transport'], ['checklist', 'card:checklist'], ['memories/book', 'card:memory'],
    ['travel-doc', 'library:travel-doc'], ['emergency', 'library:emergency'],
    ['music', 'library:music'], ['features', 'library'], ['frames', 'library:frames'],
    ['magic', ['advent', 'snow-globe']], ['backup', 'library:/backup'],
    ['vault', 'library:/vault'], ['offline', 'library:/offline'],
  ];
  for (const [path, target] of targets) {
    await route(p, origin, tripPath + '/' + path);
    if (path === 'storybook') await p.getByTestId('storybook-skip').click();
    for (const key of [target].flat()) {
      await p.locator(`[data-design-target="${key}"] .design-pencil`).first().waitFor();
    }
  }
  await p.locator('[data-design-target="library:/offline"] .design-pencil').click();
  await p.locator('#component-studio select').nth(1).waitFor();
  assert.equal(await p.locator('#component-studio select').nth(1).inputValue(), 'library:/offline');
  // A sub-component list (Map place cards) opens its own target and the saved colours re-tint every card
  await route(p, origin, tripPath + '/map');
  await p.locator('[data-design-target="card:place"] > .design-pencil').click();
  await p.locator('#component-studio select').nth(1).waitFor();
  assert.equal(await p.locator('#component-studio select').nth(1).inputValue(), 'card:place');
  await p.locator('#component-studio').getByLabel('Màu nền').fill('#7a1f2b');
  await p.locator('#component-studio').getByLabel('Màu viền').fill('#f0c060');
  await p.locator('#component-studio').getByRole('button', { name: 'Lưu', exact: true }).click();
  await route(p, origin, tripPath + '/map');
  const placeCards = p.locator('[data-design-target="card:place"]');
  await placeCards.locator('.place-row').first().waitFor();
  assert.equal(await placeCards.evaluate(el => el.style.getPropertyValue('--card')), '#7a1f2b');
  const tinted = await placeCards.locator('.place-row').first().evaluate(el => getComputedStyle(el).borderTopColor);
  assert.equal(tinted, 'rgb(240, 192, 96)');
  await p.getByRole('button', { name: 'Thoát chỉnh thiết kế', exact: true }).click();
  assert.equal(await p.locator('[data-design-target="card:place"] > .design-pencil').count(), 0);
  console.log('✔ Specialized page design targets open the matching editor');
  await route(p, origin, tripPath);
  await route(p, origin, tripPath + '/appearance');
  await p.getByRole('button', { name: '🌺 Summer Blossom', exact: true }).click();
  await p.locator('.seasonal-flamboyant .flamboyant-canopy i').first().waitFor();
  await p.getByLabel('Sao băng', { exact: true }).click();
  await p.locator('.seasonal-sky canvas').waitFor();
  const tree = p.getByTestId('tree-placement');
  await tree.getByRole('button', { name: 'Sửa', exact: true }).click();
  await tree.getByLabel('Vị trí hiển thị').selectOption('journey');
  const handle = tree.getByLabel('Kéo cây thông');
  const rect = await handle.boundingBox();
  assert.ok(rect);
  await handle.scrollIntoViewIfNeeded();
  const position = await handle.boundingBox();
  assert.ok(position);
  await p.mouse.move(position.x + rect.width / 2, position.y + position.height / 2);
  await p.mouse.down();
  await p.mouse.move(position.x + position.width / 2 + 30, position.y + position.height / 2 + 24, { steps: 6 });
  await p.mouse.up();
  await tree.getByLabel('Chiều rộng').focus();
  await p.keyboard.press('ArrowRight');
  await tree.getByRole('button', { name: 'Lưu', exact: true }).click();
  await tree.getByRole('button', { name: 'Sửa', exact: true }).waitFor();
  let [journey] = await dbRows(p, 'journeys');
  assert.ok(journey.settings.treeArt.dx > 0 && journey.settings.treeArt.dy > 0);
  assert.ok(journey.settings.treeArt.scale > 1);
  assert.equal(journey.settings.treeArt.placement, 'journey');

  for (const placement of ['hero', 'home', 'journey', 'none']) {
    await route(p, origin, tripPath + '/appearance');
    await tree.getByRole('button', { name: 'Sửa', exact: true }).click();
    await tree.getByLabel('Vị trí hiển thị').selectOption(placement);
    await tree.getByRole('button', { name: 'Lưu', exact: true }).click();
    await tree.getByRole('button', { name: 'Sửa', exact: true }).waitFor();
    await route(p, origin, tripPath);
    if (placement === 'none') {
      await p.locator('.jhome').waitFor();
      assert.equal(await p.locator('.tree-stage, .hero-tree-art').count(), 0, 'hidden artwork renders nothing');
      await route(p, origin, tripPath + '/map');
      assert.equal(await p.locator('.tree-stage').count(), 0);
      continue;
    }
    const target = placement === 'hero' ? '.hero-tree-art' : placement === 'home' ? '.tree-stage.tree-home' : '.tree-stage';
    await p.locator(target).waitFor();
    if (placement === 'home') {
      // scrolls with the content (not pinned): its page position moves when the window scrolls
      await p.evaluate(() => document.getElementById('root').scrollTo(0, 0)); // a restored scroll position must not shrink the move
      await p.waitForTimeout(100);
      const before = await p.locator(target).evaluate(el => el.getBoundingClientRect().top);
      await p.evaluate(() => document.getElementById('root').scrollTo(0, 300));
      await p.waitForTimeout(100);
      const after = await p.locator(target).evaluate(el => el.getBoundingClientRect().top);
      assert.ok(before - after > 200, 'scroll-with-content tree moves with the page');
      await p.evaluate(() => document.getElementById('root').scrollTo(0, 0));
    }
    if (placement === 'journey') {
      await p.evaluate(() => document.getElementById('root').scrollTo(0, 0)); // a restored scroll position must not shrink the move
      await p.waitForTimeout(100);
      const before = await p.locator(target).evaluate(el => el.getBoundingClientRect().top);
      await p.evaluate(() => document.getElementById('root').scrollTo(0, 300));
      await p.waitForTimeout(100);
      assert.equal(await p.locator(target).evaluate(el => el.getBoundingClientRect().top), before, 'fixed backdrop stays put');
      await p.evaluate(() => document.getElementById('root').scrollTo(0, 0));
    }
    if (placement !== 'hero') {
      assert.equal(await p.locator(target).evaluate(el => getComputedStyle(el).position), placement === 'home' ? 'absolute' : 'fixed');
      assert.equal(await p.locator(target).evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    }
    await route(p, origin, tripPath + '/map');
    assert.equal(await p.locator('.tree-stage').count(), placement === 'journey' ? 1 : 0);
  }
  await route(p, origin, tripPath + '/appearance');
  console.log('✔ Four distinct tree modes (top, fixed backdrop, scroll with content, hidden) and non-interactive decoration');

  const sticker = p.getByTestId('sticker-settings');
  await choose(p, sticker.getByTestId('sticker-import'), 'tests/fixtures/ticket.png');
  await sticker.locator('img').waitFor();
  await sticker.getByLabel('Độ trong suốt').focus();
  await p.keyboard.press('ArrowLeft');
  await route(p, origin, tripPath);
  await p.locator('.sleigh-countdown img').waitFor();
  assert.equal(await p.locator('.countdown-card').evaluate(card => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(--card)';
    card.appendChild(probe);
    const match = getComputedStyle(card).backgroundColor === getComputedStyle(probe).backgroundColor;
    probe.remove();
    return match;
  }), true, 'countdown uses the current seasonal card surface');
  assert.equal(await p.locator('.sleigh-countdown img').evaluate(img => img.style.opacity), '0.95');
  console.log('✔ Tree pointer edits, sticker, and mixed seasonal effects');

  if (process.env.TEST_BROWSER !== 'webkit') {
    await route(p, origin, tripPath + '/appearance');
    const studio = p.locator('#component-studio');
    const sample = studio.locator('.design-sample');
    await sample.click();
    await sample.scrollIntoViewIfNeeded();
    const box = await sample.boundingBox();
    assert.ok(box);
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    const cdp = await sender.newCDPSession(p);
    const points = span => [{ id: 1, x: x - span, y }, { id: 2, x: x + span, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(12) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(24) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    const width = studio.locator('input[type="number"]').first();
    await studio.locator('summary').click();
    assert.equal(await width.inputValue(), '72');
    await studio.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
    assert.equal(await width.inputValue(), '');
    await studio.getByRole('button', { name: 'Làm lại', exact: true }).click();
    assert.equal(await width.inputValue(), '72');
    await studio.getByRole('button', { name: 'Lưu', exact: true }).click();
    await studio.locator('.design-handles').waitFor({ state: 'hidden' });
    assert.equal((await dbRows(p, 'journeys'))[0].settings.componentOverrides.documents.width, 72);
    console.log('✔ Two-finger pinch, undo, redo and durable component sizing');
  }

  await route(p, origin, tripPath + '/music');
  await p.getByLabel('Tên danh sách phát').fill('Synthetic playlist');
  await p.getByRole('button', { name: 'Tạo danh sách phát' }).click();
  await choose(p, p.getByRole('button', { name: 'Đổi ảnh bìa danh sách phát' }), 'tests/fixtures/ticket.png');
  await p.locator('.music-artwork img').waitFor();
  // empty library shows an explicit import button inside the player card
  await choose(p, p.getByTestId('music-import-empty'), testAudio());
  await p.getByRole('button', { name: 'Phát: synthetic silence', exact: true }).waitFor();
  assert.equal((await dbRows(p, 'journeys'))[0].settings.music.playlists.find(list => list.name === 'Synthetic playlist').tracks.length, 1);
  await p.getByTestId('music-play').click();
  await p.getByRole('button', { name: 'Tạm dừng', exact: true }).waitFor();
  await p.getByLabel('Tiến trình phát', { exact: true }).waitFor();
  await route(p, origin, tripPath + '/map');
  await p.getByRole('button', { name: 'Tạm dừng nhạc', exact: true }).waitFor();
  await p.getByRole('button', { name: 'Ẩn trình phát (nhạc vẫn phát)', exact: true }).click();
  assert.equal(await p.locator('.music-mini').count(), 0);
  await route(p, origin, tripPath + '/music');
  await p.getByRole('button', { name: 'Tạm dừng', exact: true }).click();
  await p.getByTestId('music-tab-ambience').click(); // V1.4.6: ambience lives in its own section
  await choose(p, p.getByRole('button', { name: 'Nhập âm thanh môi trường' }), testAudio());
  await p.getByRole('button', { name: 'Phát âm thanh môi trường', exact: true }).click();
  await p.getByRole('button', { name: 'Dừng âm thanh môi trường', exact: true }).waitFor();
  await route(p, origin, tripPath + '/map');
  await route(p, origin, tripPath + '/music');
  await p.getByTestId('music-tab-ambience').click();
  await p.getByRole('button', { name: 'Dừng âm thanh môi trường', exact: true }).click();
  await p.getByTestId('music-tab-library').click();
  console.log('✔ Ambient audio import and independent playback across navigation');
  if (process.env.TEST_AUDIO_DIR) {
    for (const name of ['synth.mp3', 'synth.m4a']) {
      await choose(p, p.getByRole('button', { name: 'Nhập nhạc', exact: true }), join(process.env.TEST_AUDIO_DIR, name));
      await p.getByRole('button', { name: 'Phát: synth', exact: true }).nth(name.endsWith('mp3') ? 0 : 1).click();
      await p.getByRole('button', { name: 'Tạm dừng', exact: true }).waitFor();
      await p.getByRole('button', { name: 'Tạm dừng', exact: true }).click();
    }
    console.log('✔ Locally generated MP3 and M4A/AAC import and playback');
  }
  console.log('✔ WAV import, playlist and playback across app navigation');

  await route(p, origin, tripPath + '/share');
  await p.getByLabel('Nhạc và danh sách phát').check();
  await p.getByLabel('Hành trình', { exact: true }).check();
  await p.getByRole('button', { name: 'Xem trước' }).click();
  const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Xuất tệp .changshare' }).click()]);
  const share = join(scratch, 'synthetic.changshare');
  await download.saveAs(share);

  const recipient = await context();
  const q = await pageFor(recipient);
  await route(q, origin, '/share-import');
  await choose(q, q.getByRole('button', { name: 'Chọn tệp' }), share);
  await q.getByRole('button', { name: 'Xem trước' }).click();
  await q.getByRole('button', { name: 'Bắt đầu hành trình' }).click();
  await q.getByRole('heading', { name: 'Winter Lights Demo' }).waitFor();
  const [copy] = await dbRows(q, 'journeys');
  [journey] = await dbRows(p, 'journeys');
  assert.notEqual(copy.id, journey.id);
  assert.equal(copy.shareMode, 'view');
  assert.deepEqual(copy.settings.treeArt, journey.settings.treeArt);
  assert.deepEqual(copy.settings.seasonal, journey.settings.seasonal);
  assert.equal(copy.settings.music.playlists[0].tracks[0].label, 'synthetic-silence');
  assert.notEqual(copy.settings.countdownStickerBlobId, journey.settings.countdownStickerBlobId);
  assert.equal((await dbRows(q, 'docs')).length, 0);
  assert.equal((await dbRows(q, 'expenses')).length, 0);
  await q.evaluate(() => navigator.serviceWorker.ready.then(() => null));
  await q.close();
  await recipient.setOffline(true);
  const reopened = await pageFor(recipient);
  await route(reopened, origin, '/j/' + copy.id);
  await reopened.getByRole('heading', { name: 'Winter Lights Demo' }).waitFor();
  console.log('✔ Share imported in a separate context and reopened offline');

  await route(p, origin, tripPath + '/share');
  await p.getByLabel('Chế độ của người nhận').selectOption('editable');
  await p.getByRole('button', { name: 'Xem trước' }).click();
  const [editableDownload] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Xuất tệp .changshare' }).click()]);
  const editableFile = join(scratch, 'editable.changshare');
  await editableDownload.saveAs(editableFile);
  await recipient.setOffline(false);
  await route(reopened, origin, '/share-import');
  await choose(reopened, reopened.getByRole('button', { name: 'Chọn tệp' }), editableFile);
  await reopened.getByRole('button', { name: 'Xem trước' }).click();
  await reopened.getByTestId('share-mode').filter({ hasText: 'Bản sao có thể sửa' }).waitFor(); // V1.4.8: explained mode notice
  await reopened.getByRole('button', { name: 'Bắt đầu hành trình' }).click();
  await reopened.getByRole('button', { name: 'Chỉnh thiết kế', exact: true }).waitFor();
  const recipientTrips = await dbRows(reopened, 'journeys');
  assert.equal(recipientTrips.length, 2);
  assert.ok(recipientTrips.some(item => item.shareMode === 'editable' && item.id !== copy.id));
  console.log('✔ Editable Copy can coexist with View Only in the same independent recipient');

  await route(p, origin, tripPath + '/share');
  await p.getByLabel('Chế độ của người nhận').selectOption('view');
  await p.getByLabel('Vé, đặt chỗ và mã QR').check();
  await p.getByRole('button', { name: 'Xem trước' }).click();
  await p.getByText('Demo flight', { exact: true }).waitFor();
  const sensitiveExport = p.getByRole('button', { name: 'Xuất tệp .changshare' });
  assert.ok(await sensitiveExport.isDisabled());
  const secret = 'test-only-passphrase';
  await p.getByLabel('Mật khẩu tệp chia sẻ (tùy chọn)').fill(secret);
  assert.ok(await sensitiveExport.isDisabled());
  await p.getByLabel('Tôi xác nhận chia sẻ các mục nhạy cảm trong bản xem trước.').check();
  const [encryptedDownload] = await Promise.all([p.waitForEvent('download'), sensitiveExport.click()]);
  const encryptedFile = join(scratch, 'sensitive.changshare');
  await encryptedDownload.saveAs(encryptedFile);
  await route(reopened, origin, '/share-import');
  await choose(reopened, reopened.getByRole('button', { name: 'Chọn tệp' }), encryptedFile);
  await reopened.getByLabel('Mật khẩu tệp chia sẻ (tùy chọn)').fill('wrong-test-password');
  await reopened.getByRole('button', { name: 'Xem trước' }).click();
  await reopened.getByText('Mật khẩu không đúng hoặc tệp đã bị hỏng. Các chuyến đi đã nhập trước đó vẫn giữ nguyên.', { exact: true }).waitFor();
  assert.equal((await dbRows(reopened, 'journeys')).length, 2);
  await reopened.getByLabel('Mật khẩu tệp chia sẻ (tùy chọn)').fill(secret);
  await reopened.getByRole('button', { name: 'Xem trước' }).click();
  await reopened.getByRole('button', { name: 'Bắt đầu hành trình' }).click();
  await reopened.getByText('Chỉ xem', { exact: true }).waitFor();
  await reopened.locator('.tabbar').getByRole('button', { name: 'Ví', exact: true }).click();
  // View Only Wallet uses the original Wallet layout, read-only
  await reopened.locator('.area-wallet[data-wallet-mode="view"]').waitFor();
  const viewCard = reopened.locator('.doc-card', { hasText: 'Demo flight' });
  await viewCard.waitFor();
  assert.equal(await reopened.getByRole('button', { name: 'Thêm giấy tờ' }).count(), 0);
  assert.equal(await reopened.getByRole('button', { name: 'Liên kết với hồ sơ hiện có' }).count(), 0);
  await viewCard.locator('.doc-main').click();
  const record = reopened.getByTestId('wallet-record-view');
  await record.waitFor();
  assert.equal(await record.locator('input, select, textarea').count(), 0);
  assert.equal(await reopened.getByRole('button', { name: 'Xóa hồ sơ' }).count(), 0);
  assert.equal(await reopened.getByRole('button', { name: 'Xóa tệp' }).count(), 0);
  assert.equal(await reopened.getByRole('button', { name: 'Lưu', exact: true }).count(), 0);
  assert.equal((await dbRows(reopened, 'expenses')).length, 0);
  console.log('✔ Sensitive ticket opt-in requires confirmation and password; a wrong attempt leaves the recipient intact');

  await route(p, origin, '/backup');
  await p.getByLabel('Mã hóa toàn bộ tệp sao lưu (khuyên dùng)').click();
  await p.getByRole('button', { name: 'Tạo bản sao lưu', exact: true }).click();
  const [backupDownload] = await Promise.all([
    p.waitForEvent('download'), p.getByRole('button', { name: /Lưu ra ngoài/ }).click(),
  ]);
  const backupFile = join(scratch, 'synthetic.changbackup');
  await backupDownload.saveAs(backupFile);
  await p.keyboard.press('Escape');
  await choose(p, p.getByRole('button', { name: 'Chọn tệp sao lưu…' }), backupFile);
  await p.getByRole('button', { name: 'Thành chuyến mới' }).click();
  await p.getByText('Đã khôi phục “Winter Lights Demo” thành chuyến đi mới').waitFor();
  const restored = (await dbRows(p, 'journeys')).find(item => item.id !== journey.id);
  assert.ok(restored);
  assert.equal(restored.settings.music.playlists[0].tracks[0].label, 'synthetic-silence');
  assert.notEqual(restored.settings.music.playlists[0].tracks[0].blobId, journey.settings.music.playlists[0].tracks[0].blobId);
  assert.deepEqual(restored.settings.treeArt, journey.settings.treeArt);
  console.log('✔ Backup preview and restore as a new trip with design and music');

  if (process.env.OLD_DIST && process.env.SITE && process.env.UPG_BASE) {
    const site = join(process.env.SITE, 'changs-journey');
    const deploy = dir => {
      rmSync(site, { recursive: true, force: true });
      mkdirSync(site, { recursive: true });
      cpSync(dir, site, { recursive: true });
    };
    deploy(process.env.OLD_DIST);
    const updateContext = await context();
    const before = await pageFor(updateContext);
    await before.goto(process.env.UPG_BASE);
    await importDemo(before);
    const oldVersion = await before.locator('html').getAttribute('data-app-version');
    const oldRows = await dbRows(before, 'journeys');
    const oldActivities = await dbRows(before, 'activities');
    await before.evaluate(() => navigator.serviceWorker.ready.then(() => null));
    await before.waitForFunction(() => !!navigator.serviceWorker.controller);
    const updateDeployment = async dir => {
      deploy(dir);
      await before.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        const changed = new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
        await registration.update();
        await changed;
      });
      await before.reload();
    };
    await updateDeployment('dist');
    assert.match(await before.locator('html').getAttribute('data-app-version'), /^1\.4\.\d/);
    assert.deepEqual(await dbRows(before, 'journeys'), oldRows);
    assert.deepEqual(await dbRows(before, 'activities'), oldActivities);
    console.log(`✔ ${oldVersion} → V1.4 service worker upgrade preserved IndexedDB records`);
    await updateDeployment(process.env.OLD_DIST);
    assert.equal(await before.locator('html').getAttribute('data-app-version'), oldVersion);
    assert.deepEqual(await dbRows(before, 'journeys'), oldRows);
    assert.deepEqual(await dbRows(before, 'activities'), oldActivities);
    console.log(`✔ Service worker rollback to ${oldVersion} preserved IndexedDB records`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  rmSync(scratch, { recursive: true, force: true });
}
