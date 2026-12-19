// V1.4.10 — full Personal Share. Two independent browser contexts (owner / recipient), synthetic demo data only.
// Desktop engines: not Safari PWA on a real iPhone, not WeChat, not a network in mainland China.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
const scratch = mkdtempSync(join(tmpdir(), 'v1410-'));
const PASS = 'synthetic-share-pass';
let steps = 0;
const ok = message => { steps++; console.log('✔ ' + message); };
const route = async (page, hash) => { await page.goto(new URL('#' + hash, origin).href); await page.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange', { oldURL: location.href, newURL: location.href }))); };
async function open(locale = 'vi-VN') {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, locale, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', error => errors.push(error.message));
  return { ctx, page };
}
const rows = (page, store) => page.evaluate(store => new Promise((resolve, reject) => {
  const req = indexedDB.open('chang-journeys');
  req.onsuccess = () => { const db = req.result; const all = db.transaction(store).objectStore(store).getAll(); all.onsuccess = () => { resolve(all.result); db.close(); }; all.onerror = () => reject(all.error); };
  req.onerror = () => reject(req.error);
}), store);
const strip = row => { const { id, journeyId, shareMode, sharedAt, createdAt, updatedAt, dayId, placeId, activityIds, attachmentIds, documentIds, expenseIds, ...rest } = row; return rest; };
const byKey = (list, key) => [...list].map(strip).sort((a, b) => String(a[key]).localeCompare(String(b[key])));

async function exportShare(s, trip, mode, name) {
  await route(s, trip + '/share');
  await s.getByTestId('share-select-all').click();
  for (const label of ['Hồ sơ nhập cảnh và giấy tờ khác', 'Vé, đặt chỗ và mã QR', 'Chi phí và biên lai']) await s.getByLabel(label).check();
  await s.locator('select').last().selectOption(mode);
  await s.getByLabel('Mật khẩu tệp chia sẻ (tùy chọn)').fill('short');
  await s.getByRole('button', { name: 'Xem trước' }).click();
  await s.getByTestId('share-preview').waitFor();
  const exportBtn = s.getByRole('button', { name: 'Xuất tệp .changshare' });
  assert.ok(await exportBtn.isDisabled(), 'sensitive export allowed without confirmation / long password');
  await s.getByLabel('Mật khẩu tệp chia sẻ (tùy chọn)').fill(PASS);
  await s.getByLabel('Tôi xác nhận chia sẻ các mục nhạy cảm trong bản xem trước.').check();
  const [download] = await Promise.all([s.waitForEvent('download'), exportBtn.click()]);
  const file = join(scratch, name);
  await download.saveAs(file);
  return file;
}
async function importShare(r, file, password) {
  await route(r, '/share-import');
  const [pick] = await Promise.all([r.waitForEvent('filechooser'), r.getByTestId('share-pick').click()]);
  await pick.setFiles(file);
  if (password !== undefined) {
    await r.getByTestId('share-need-password').waitFor();
    await r.getByTestId('share-password').fill(password);
    await r.getByRole('button', { name: /^(Xem trước|预览)$/ }).click();
  }
}

try {
  // owner: demo trip (itinerary, doc, expense, checklist) + sticker; full share with every group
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
  const viewFile = await exportShare(s, trip, 'view', 'full-view.changshare');
  const inventory = await s.getByTestId('share-preview').innerText();
  for (const label of ['Ngày', 'Hoạt động', 'Địa điểm', 'Danh sách chuẩn bị', 'Giấy tờ', 'Chi phí', 'Ảnh', 'Thẻ nhập cảnh', 'Sticker', 'Mục nhạy cảm trong tệp']) assert.ok(inventory.includes(label), `preview misses ${label}`);
  ok('Owner: full share preview lists every group; export stays disabled until the sensitive confirmation and a 12+ character password');

  // recipient in an independent context
  const { ctx: rctx, page: r } = await open('zh-CN');
  await r.goto(new URL('?lang=zh#/welcome', origin).href);
  await r.getByTestId('share-welcome').waitFor();
  await importShare(r, viewFile, PASS);
  await r.getByTestId('share-mode').waitFor();
  await r.getByTestId('share-confirm').click();
  await r.locator('.jhome').waitFor();
  const [ownerJ] = await rows(s, 'journeys');
  const [copyJ] = await rows(r, 'journeys');
  assert.equal(copyJ.shareMode, 'view');
  // the share bakes the owner's effective design in (component overrides, sharedDesign) and remaps blob ids
  for (const key of Object.keys(ownerJ.settings)) {
    if (key === 'countdownStickerBlobId') assert.ok(copyJ.settings[key], 'countdown sticker lost');
    else assert.deepEqual(copyJ.settings[key], ownerJ.settings[key], `design setting ${key} differs`);
  }
  assert.equal(copyJ.settings.sharedDesign, true);
  assert.equal(copyJ.notes ?? '', ownerJ.notes ?? '');
  for (const [store, key] of [['days', 'date'], ['activities', 'title'], ['places', 'name'], ['docs', 'title'], ['expenses', 'title'], ['checklist', 'text']]) {
    const a = await rows(s, store), b = await rows(r, store);
    assert.equal(b.length, a.length, `${store}: ${b.length} of ${a.length}`);
    assert.deepEqual(byKey(b, key), byKey(a, key), `${store} content differs`);
  }
  const ownerArt = (await rows(s, 'blobs')).length, copyArt = (await rows(r, 'blobs')).length;
  assert.ok(copyArt >= 1 && copyArt <= ownerArt, `blobs ${copyArt}/${ownerArt}`);
  const acts = await rows(r, 'activities'), docs = await rows(r, 'docs');
  for (const a of acts) for (const id of a.documentIds ?? []) assert.ok(docs.some(d => d.id === id), 'activity links a missing doc');
  ok('Recipient (separate context): design settings, notes, days, activities, places, documents, expenses and checklist identical to the owner’s');

  // view-only pages show the data without edit controls
  const id = copyJ.id;
  const shots = [];
  for (const tab of ['', '/journey', '/checklist', '/budget', '/wallet', '/emergency']) {
    await route(r, `/j/${id}${tab}`);
    await r.waitForTimeout(400);
    if (SHOTS) { const p = `${SHOTS}/view${(tab || '/home').replace('/', '-')}.png`; await r.screenshot({ path: p }); shots.push(p); }
    const overflow = await r.evaluate(() => { const root = document.getElementById('root'); return root.scrollWidth > root.clientWidth + 1; });
    assert.ok(!overflow, `${tab || 'home'}: horizontal overflow`);
  }
  await route(r, `/j/${id}/checklist`);
  await r.waitForTimeout(300);
  assert.ok(await r.locator('.toggle-row').count() >= 1, 'checklist items missing');
  assert.equal(await r.locator('.check-del').count(), 0, 'delete offered in view-only checklist');
  assert.ok(await r.locator('.toggle-row input').first().isDisabled(), 'checklist editable in view-only');
  await route(r, `/j/${id}/budget`);
  await r.waitForTimeout(300);
  assert.equal(await r.getByRole('button', { name: '添加费用' }).count() + await r.getByRole('button', { name: 'Thêm chi phí' }).count(), 0, 'add expense offered in view-only');
  assert.ok(await r.locator('.list-row').count() >= 1, 'expenses missing on the budget page');
  ok('Chỉ xem: checklist and budget show the shared rows with no add/delete/edit; no horizontal overflow on 6 screens');

  // wrong password and a broken file: error, nothing lost
  await importShare(r, viewFile, 'wrong-password-xyz');
  await r.locator('.toasts').getByText('密码不正确或文件已损坏。之前导入的行程保持不变。').waitFor();
  const junk = join(scratch, 'junk.changshare'); writeFileSync(junk, 'not a share');
  await route(r, '/share-import');
  await r.getByTestId('share-password').fill('');
  const [pick] = await Promise.all([r.waitForEvent('filechooser'), r.getByTestId('share-pick').click()]);
  await pick.setFiles(junk);
  await r.locator('.toasts').getByText('这不是有效的分享文件。之前导入的行程保持不变。').waitFor();
  assert.equal((await rows(r, 'journeys')).length, 1, 'a failed import changed the stored trips');
  ok('Wrong password / invalid file: Chinese error messages, earlier imported copy untouched');

  // editable copy: independent of the view-only copy and of the owner
  const editFile = await exportShare(s, trip, 'editable', 'full-edit.changshare');
  await importShare(r, editFile, PASS);
  await r.getByTestId('share-confirm').click();
  await r.locator('.jhome').waitFor();
  const journeys = await rows(r, 'journeys');
  assert.equal(journeys.length, 2);
  const editable = journeys.find(j => j.shareMode !== 'view');
  await route(r, `/j/${editable.id}/checklist`);
  await r.locator('.toggle-row input').first().waitFor();
  assert.ok(!(await r.locator('.toggle-row input').first().isDisabled()), 'editable copy is read-only');
  await r.locator('.toggle-row input').first().click();
  await r.waitForTimeout(300);
  const ck = await rows(r, 'checklist');
  assert.equal(ck.filter(c => c.journeyId === editable.id && c.done).length, 1);
  assert.equal(ck.filter(c => c.journeyId !== editable.id && c.done).length, 0, 'edit leaked into the view-only copy');
  assert.equal((await rows(s, 'checklist')).filter(c => c.done).length, 0, 'edit reached the owner');
  ok('Bản sao có thể sửa: edits stay in that copy (view-only copy and owner unchanged)');

  // a vault item: chosen one by one, separately confirmed, decrypted only into the sealed file
  await route(s, '/vault');
  const vaultPass = 'synthetic-vault';
  await s.getByLabel('Mật khẩu (ít nhất 6 ký tự)').fill(vaultPass);
  await s.getByLabel('Nhập lại').fill(vaultPass);
  await s.getByRole('button', { name: 'Tạo Két' }).click();
  await s.locator('.toasts').getByText('Đã tạo Két và mở khóa').waitFor();
  const [ownerDoc] = await rows(s, 'docs');
  await route(s, `${trip}/wallet?d=${ownerDoc.id}`);
  await s.getByRole('button', { name: 'Chuyển riêng tư (mã hóa)' }).click();
  await s.locator('.toasts').getByText('Đã mã hóa và chuyển vào riêng tư').waitFor();
  assert.ok((await rows(s, 'docs'))[0].encrypted, 'doc not moved to the vault');
  await route(s, trip + '/share');
  await s.getByTestId('share-select-all').click();
  const vaultBox = s.getByTestId('share-vault');
  await vaultBox.getByText(ownerDoc.title).waitFor();
  await vaultBox.locator('input[type=checkbox]').check();
  await s.getByLabel('Mật khẩu tệp chia sẻ (tùy chọn)').fill(PASS);
  await s.getByRole('button', { name: 'Xem trước' }).click();
  const preview = await s.getByTestId('share-preview').innerText();
  assert.ok(preview.includes(ownerDoc.title + ' 🔒'), 'vault item not listed in the preview');
  assert.match(preview, /1 mục từ Két riêng tư sẽ được giải mã/);
  await s.getByLabel('Tôi xác nhận chia sẻ các mục nhạy cảm trong bản xem trước.').check();
  const exportBtn = s.getByRole('button', { name: 'Xuất tệp .changshare' });
  assert.ok(await exportBtn.isDisabled(), 'vault export without the separate vault confirmation');
  await s.getByTestId('share-vault-confirm').check();
  const [dl] = await Promise.all([s.waitForEvent('download'), exportBtn.click()]);
  const vaultFile = join(scratch, 'vault.changshare');
  await dl.saveAs(vaultFile);
  const bytes = readFileSync(vaultFile).toString('latin1');
  assert.ok(!bytes.includes(ownerDoc.title) && !bytes.includes(vaultPass), 'plaintext in the sealed file');
  assert.ok((await rows(s, 'docs'))[0].encrypted, 'sharing changed the owner’s vault item');
  const { ctx: vctx, page: v } = await open();
  await v.goto(origin);
  await importShare(v, vaultFile, PASS);
  await v.getByTestId('share-confirm').click();
  await v.locator('.jhome').waitFor();
  const [shared] = await rows(v, 'docs');
  assert.equal(shared.title, ownerDoc.title);
  assert.ok(!shared.encrypted && shared.sharedFromVault, 'vault item not readable for the recipient');
  assert.ok(!(await rows(v, 'settings')).some(row => row.vault), 'vault key material imported');
  await vctx.close();
  ok('Két riêng tư: item picked one by one, listed 🔒 in the preview, separate confirmation; file holds no plaintext; recipient reads it; owner’s copy stays encrypted');

  // no keys or verifiers in the recipient's store
  const settings = await rows(r, 'settings');
  assert.ok(!settings.some(row => row.vault), 'vault key material imported');
  ok('No vault key, verifier or global settings travel with the share');
  await sctx.close(); await rctx.close();
} finally {
  await browser.close();
}
if (errors.length) { console.error(errors); process.exit(1); }
console.log(`V1.4.10 checks: ${steps} passed`);
