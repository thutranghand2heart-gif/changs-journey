import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.BASE ?? 'http://localhost:4173/';
const output = process.env.VISUAL_OUTPUT;
if (!output) throw new Error('Set VISUAL_OUTPUT to a directory outside the repository.');
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const options = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'vi-VN' };
const context = await browser.newContext({ ...options, ...(process.env.RECORD_VIDEO ? { recordVideo: { dir: output, size: { width: 390, height: 844 } } } : {}) });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const trip = '/j/demo-journey';
const go = async (path, target = page) => {
  await target.goto(new URL('#' + path, base).href);
  await target.waitForTimeout(400);
};
const shot = async (name, target = page) => {
  if (await target.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) throw new Error('Horizontal overflow: ' + name);
  await target.screenshot({ path: output + '/' + name + '.png', animations: 'allow' });
  console.log(name);
};
const choose = async (target, button, file) => {
  const [input] = await Promise.all([target.waitForEvent('filechooser'), button.click()]);
  await input.setFiles(file);
};
const sticker = await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 250;
  const draw = canvas.getContext('2d');
  draw.strokeStyle = '#e2bb73'; draw.lineWidth = 10; draw.lineCap = 'round';
  draw.beginPath(); draw.moveTo(80, 180); draw.bezierCurveTo(160, 220, 440, 215, 575, 120); draw.stroke();
  draw.fillStyle = '#a73443'; draw.beginPath(); draw.moveTo(86, 120); draw.quadraticCurveTo(285, 160, 468, 89);
  draw.lineTo(552, 48); draw.quadraticCurveTo(525, 157, 444, 177); draw.lineTo(136, 175); draw.closePath(); draw.fill();
  draw.fillStyle = '#f6d184'; draw.font = 'bold 59px Georgia'; draw.fillText('✦', 212, 155);
  return canvas.toDataURL('image/png').split(',')[1];
});
try {
  await go('/');
  await page.getByRole('button', { name: /Nhập hành trình từ tệp/ }).first().click();
  await choose(page, page.getByRole('button', { name: 'Chọn tệp' }), 'tests/fixtures/demo-journey.changjourney.json');
  await page.getByRole('button', { name: 'Nhập vào máy' }).click();
  await page.locator('.jhome').waitFor();
  await page.locator('.opening').waitFor({ state: 'hidden' });
  await go('/');
  await shot('01-global-home');
  await go(trip + '/appearance');
  const stickerSettings = page.getByTestId('sticker-settings');
  await choose(page, stickerSettings.getByTestId('sticker-import'), { name: 'synthetic-sleigh.png', mimeType: 'image/png', buffer: Buffer.from(sticker, 'base64') });
  await stickerSettings.locator('img').waitFor();
  await go(trip);
  await shot('02-trip-home');
  await go(trip + '/appearance');
  const studio = page.locator('#component-studio');
  await studio.scrollIntoViewIfNeeded();
  await shot('03-design-studio');
  const tree = page.getByTestId('tree-placement');
  await tree.getByRole('button', { name: 'Sửa', exact: true }).click();
  await tree.locator('.tree-design-preview').scrollIntoViewIfNeeded();
  await shot('04-tree-studio');
  const resize = tree.getByLabel('Kéo để đổi kích thước');
  const handle = await resize.boundingBox();
  if (handle) {
    await page.mouse.move(handle.x + 12, handle.y + 12);
    await page.mouse.down();
    await page.mouse.move(handle.x + 44, handle.y + 36, { steps: 10 });
    await page.mouse.up();
  }
  await tree.getByRole('button', { name: 'Lưu', exact: true }).click();
  await go(trip);
  await page.getByRole('button', { name: 'Chỉnh thiết kế', exact: true }).click();
  await page.getByLabel('Chỉnh thiết kế: Giấy tờ', { exact: true }).click();
  await studio.getByLabel('Kéo thành phần').waitFor();
  await choose(page, studio.getByRole('button', { name: 'Nhập ảnh', exact: true }), { name: 'synthetic-icon.png', mimeType: 'image/png', buffer: Buffer.from(sticker, 'base64') });
  await studio.locator('.design-sample img').waitFor();
  await studio.locator('.design-sample').scrollIntoViewIfNeeded();
  const dragTarget = await studio.getByLabel('Kéo thành phần').boundingBox();
  if (dragTarget) {
    const x = dragTarget.x + dragTarget.width / 2;
    const y = dragTarget.y + dragTarget.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 12, y - 10, { steps: 8 });
    await page.mouse.up();
  }
  await shot('05-sticker-editor');
  await studio.getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.getByRole('button', { name: 'Thoát chỉnh thiết kế', exact: true }).click();
  for (const [name, label] of [
    ['06-spring', 'Sakura Dreams'], ['07-summer', 'Summer Blossom'],
    ['08-autumn', 'Autumn Letters'], ['09-winter', 'Christmas Emerald'], ['10-celestial-night', 'Celestial Night'],
  ]) {
    await go(trip + '/appearance');
    await page.locator('.theme-chip').filter({ hasText: label }).click();
    await page.locator('.theme-chip.on').filter({ hasText: label }).waitFor();
    await go(trip);
    await shot(name);
    for (const viewport of [{ width: 320, height: 568 }, { width: 430, height: 932 }]) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      if (overflow) throw new Error(`Horizontal overflow: ${name} at ${viewport.width}×${viewport.height}`);
      console.log(`${name}: no horizontal overflow at ${viewport.width}×${viewport.height}`);
    }
    await page.setViewportSize(options.viewport);
  }
  await go(trip + '/music');
  await page.getByLabel('Tên danh sách phát').fill('Synthetic playlist');
  await page.getByRole('button', { name: 'Tạo danh sách phát' }).click();
  await page.getByRole('button', { name: 'Nhập tệp nhạc' }).waitFor();
  await shot('11-music-studio');
  await go(trip + '/share');
  await page.getByLabel('Hành trình', { exact: true }).check();
  await page.getByRole('button', { name: 'Xem trước' }).click();
  const exportButton = page.getByRole('button', { name: 'Xuất tệp .changshare' });
  await exportButton.scrollIntoViewIfNeeded();
  await shot('12-share-export');
  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  const recipient = await browser.newContext(options);
  const receiver = await recipient.newPage();
  receiver.on('pageerror', error => errors.push(error.message));
  await go('/share-import', receiver);
  const sharePath = await download.path();
  await choose(receiver, receiver.getByRole('button', { name: 'Chọn tệp' }), sharePath);
  await receiver.getByRole('button', { name: 'Xem trước' }).click();
  await receiver.getByRole('button', { name: 'Nhập thành bản sao' }).waitFor();
  await shot('13-share-import', receiver);
  await receiver.getByRole('button', { name: 'Nhập thành bản sao' }).click();
  await receiver.getByText('Chỉ xem', { exact: true }).waitFor();
  await shot('14-view-only', receiver);
  for (const [name, path] of [
    ['15-journey', trip + '/journey'], ['16-map', trip + '/map'], ['17-pose', trip + '/pose'],
    ['18-wallet', trip + '/wallet'], ['19-backup-restore', '/backup'], ['20-feature-library', trip + '/features'],
  ]) {
    await go(path);
    await shot(name);
  }
  if (process.env.RECORD_VIDEO) {
    await go(trip + '/magic');
    await page.getByTestId('flight-loop').scrollIntoViewIfNeeded();
    await page.getByTestId('flight-loop').click();
    await page.getByTestId('magical-flight').waitFor();
    const performance = await page.evaluate(() => new Promise(resolve => {
      const durations = [];
      const start = window.performance.now();
      let previous = start;
      const sample = now => {
        durations.push(now - previous);
        previous = now;
        if (now - start < 2500) return requestAnimationFrame(sample);
        durations.sort((a, b) => a - b);
        resolve({ frames: durations.length, medianMs: durations[Math.floor(durations.length / 2)], p95Ms: durations[Math.floor(durations.length * .95)] });
      };
      requestAnimationFrame(sample);
    }));
    console.log('Flight plus seasonal effects, simulated Chromium:', JSON.stringify(performance));
    await page.waitForTimeout(4500);
    await page.getByTestId('flight-stop').click();
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await context.close();
  await browser.close();
}
