import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeEffects, seasonalTheme } from '../../src/lib/themes';

test('season follows the local month and changes by hemisphere', () => {
  assert.deepEqual([2, 5, 8, 11].map(month => seasonalTheme(month, 'north')), [
    'sakura-dreams', 'summer-blossom', 'autumn-letters', 'christmas-emerald',
  ]);
  assert.deepEqual([2, 5, 8, 11].map(month => seasonalTheme(month, 'south')), [
    'autumn-letters', 'christmas-emerald', 'sakura-dreams', 'summer-blossom',
  ]);
});

test('explicit effects override seasonal defaults independently', () => {
  const overrides = { stars: true, sakura: false };
  assert.equal(activeEffects('sakura-dreams', overrides).stars, true);
  assert.equal(activeEffects('sakura-dreams', overrides).sakura, false);
  assert.equal(activeEffects('summer-blossom', overrides).flamboyant, true);
  assert.equal(activeEffects('celestial-night', overrides).snow, false);
});

import { audioMime, nextTrack } from '../../src/lib/music';

test('playlist navigation wraps only when requested and shuffle avoids the current track', () => {
  const tracks = ['a', 'b', 'c'].map(blobId => ({ blobId, label: blobId }));
  assert.equal(nextTrack(tracks, 2, 1, false), undefined);
  assert.equal(nextTrack(tracks, 2, 1, true), 0);
  assert.equal(nextTrack(tracks, 0, -1, true), 2);
  assert.equal(nextTrack(tracks, 1, 1, false, .99), 0);
  assert.equal(audioMime({ name: 'Bell.M4A', type: '' }), 'audio/mp4');
});

import JSZip from 'jszip';
import { buildDemoBundle } from '../fixtures/demoJourney';
import { remapAsNew, type Dataset } from '../../src/lib/backup';
import { makeShare, parseShare, selectShareData, SHARE_LIMIT } from '../../src/lib/share';

test('share preserves selected design and media, excludes sensitive records, and remaps as a copy', async () => {
  const { journey, days, docs, expenses, activities, places } = buildDemoBundle();
  const image = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const record = { id: 'synthetic-art', journeyId: journey.id, size: image.length, mime: 'image/png', name: 'synthetic.png' };
  journey.settings = { ...journey.settings, treeArt: { dx: 16, placement: 'home', blobId: record.id }, seasonal: { layers: { stars: true } } };
  const source: Dataset = {
    stores: { journeys: [journey], days, docs, expenses, activities, places, blobs: [record] },
    blobs: new Map([[record.id, image]]),
  };
  const design = selectShareData(source, journey, { design: true, music: false, itinerary: true, memories: false, storybook: false, poses: false, food: false, postcards: false }, journey.settings, {});
  assert.equal(design.stores.docs, undefined);
  assert.equal(design.stores.expenses, undefined);
  assert.ok(design.stores.activities!.every(r => !r.documentIds.length && !r.expenseIds.length));
  assert.equal(design.stores.journeys![0].hotel, undefined);
  const raw = await makeShare(design, 'view', '1.4.0', 'test-only password');
  await assert.rejects(parseShare(raw), /NEED_SHARE_PASSWORD/);
  await assert.rejects(parseShare(raw, 'incorrect'));
  const parsed = await parseShare(raw, 'test-only password');
  assert.equal(parsed.mode, 'view');
  assert.deepEqual(parsed.data.stores.journeys![0].settings.treeArt, journey.settings.treeArt);
  assert.deepEqual(parsed.data.blobs.get(record.id), image);
  const fresh = remapAsNew(parsed.data, '');
  assert.notEqual(fresh.stores.journeys![0].id, journey.id);
  assert.ok(fresh.blobs.has(fresh.stores.journeys![0].settings.treeArt.blobId));
});

test('share rejects a compressed archive, unsafe path, and changed data', async () => {
  const zip = new JSZip();
  zip.file('manifest.json', '{}');
  zip.file('data.json', 'a'.repeat(300));
  await assert.rejects(parseShare(await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })));
  zip.file('../outside.json', '{}', { createFolders: false });
  await assert.rejects(parseShare(await zip.generateAsync({ type: 'uint8array', compression: 'STORE' })));
  const { journey } = buildDemoBundle();
  const source: Dataset = { stores: { journeys: [journey] }, blobs: new Map() };
  const shared = selectShareData(source, journey, { design: false, music: false, itinerary: false, memories: false, storybook: false, poses: false, food: false, postcards: false }, journey.settings, {});
  const raw = await makeShare(shared, 'editable', '1.4.0');
  const at = new TextDecoder().decode(raw).indexOf('Winter Lights Demo');
  assert.ok(at > 0);
  raw[at] ^= 1;
  await assert.rejects(parseShare(raw));
});

import type { GlobalSettings } from '../../src/db/schema';
import { componentDesign } from '../../src/lib/design';

test('design cascade preserves defaults and resolves each field from the most specific scope', () => {
  const { journey } = buildDemoBundle();
  const global: GlobalSettings = {
    id: 'global', language: 'vi', reducedMotion: 'system', performanceMode: false, seeded: [], backups: [],
    design: { documents: { opacity: .8, width: 24, label: 'Global label', gap: 5 } },
    themeDesign: { 'christmas-emerald': { documents: { opacity: .6, width: 30 } } },
  };
  journey.settings.components = { documents: { opacity: .4, label: 'Trip label' } };
  journey.settings.componentOverrides = { documents: { opacity: 1 } };
  assert.deepEqual(componentDesign('documents', journey.settings, global), { opacity: 1, width: 30, label: 'Trip label', gap: 5 });
  assert.deepEqual(componentDesign('unconfigured', journey.settings, global), {});
});

test('preset and personal share packages cannot be imported interchangeably', async () => {
  const { journey } = buildDemoBundle();
  const source: Dataset = { stores: { journeys: [journey] }, blobs: new Map() };
  const copy = selectShareData(source, journey, { design: false, music: false, itinerary: false, memories: false, storybook: false, poses: false, food: false, postcards: false }, journey.settings, {});
  const raw = await makeShare(copy, 'editable', '1.4.0-dev.1', undefined, 'preset');
  await assert.rejects(parseShare(raw));
  const imported = await parseShare(raw, undefined, 'preset');
  assert.equal(imported.data.stores.journeys![0].title, journey.title);
});

test('sensitive share is opt-in, excludes private records and requires encryption', async () => {
  const { journey } = buildDemoBundle();
  const identity = { id: 'fake-id', journeyId: journey.id, title: 'Synthetic identity', category: 'immigration', privacy: 'normal', details: 'Local note', attachmentIds: [], activityIds: [] };
  const ticket = { ...identity, id: 'fake-ticket', title: 'Synthetic ticket', category: 'flight' };
  const privateItem = { ...identity, id: 'not-shared', privacy: 'private', encrypted: true };
  const source: Dataset = { stores: { journeys: [journey], docs: [identity, ticket, privateItem], settings: [{ id: 'global', vault: { verifier: 'excluded' } }] }, blobs: new Map() };
  const selection = { design: false, music: false, itinerary: false, memories: false, storybook: false, poses: false, food: false, postcards: false };
  const fallback = journey.settings;
  assert.equal(selectShareData(source, journey, selection, fallback, {}).stores.docs, undefined);
  const data = selectShareData(source, journey, { ...selection, identity: true }, fallback, {});
  assert.deepEqual(data.stores.docs?.map(doc => doc.id), ['fake-id']);
  // V1.4.10 full share: a record the owner chose travels with its notes (inside the password-sealed file)
  assert.equal(data.stores.docs?.[0].details, 'Local note');
  assert.equal(data.stores.settings, undefined);
  await assert.rejects(makeShare(data, 'view', '1.4.0-dev.2'));
  await assert.rejects(makeShare(data, 'view', '1.4.0-dev.2', 'short'));
  const raw = await makeShare(data, 'view', '1.4.0-dev.2', 'synthetic-test-password');
  await assert.rejects(parseShare(raw, 'wrong-test-password'));
  assert.equal((await parseShare(raw, 'synthetic-test-password')).data.stores.docs?.[0].id, 'fake-id');
});

test('share rejects bytes above its limit before decoding', async () => {
  await assert.rejects(parseShare(new Uint8Array(SHARE_LIMIT + 1)));
});

test('season palettes retain custom and per-season colors without replacing other themes', async () => {
  const { THEMES, tokensFor, themeStyle } = await import('../../src/lib/themes');
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map(offset => {
      const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    });
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const contrast = (a: string, b: string) => {
    const l = luminance(a), r = luminance(b);
    return (Math.max(l, r) + .05) / (Math.min(l, r) + .05);
  };
  for (const theme of Object.values(THEMES)) {
    assert.ok(contrast(theme.text, theme.bg2) >= 4.5, theme.name);
    assert.ok(contrast(theme.text, theme.card) >= 4.5, theme.name);
    assert.ok(contrast(theme.button, theme.buttonInk) >= 4.5, theme.name);
  }
  const { journey } = buildDemoBundle();
  journey.settings.theme = 'sakura-dreams';
  journey.settings.themeColors = { 'sakura-dreams': { accent: '#111111' } };
  const sakura = tokensFor(journey);
  assert.equal(sakura.button, '#111111');
  assert.equal(sakura.buttonInk, '#ffffff');
  assert.equal(themeStyle(sakura, 'storybook')['--modal-surface'], sakura.modal);
  journey.settings.theme = 'autumn-letters';
  assert.equal(tokensFor(journey), THEMES['autumn-letters']);
  journey.settings.theme = 'custom';
  journey.settings.customColors = { bg: '#222233', accent: '#aaaaaa', text: '#ffffff', card: 'rgba(19,19,28,0.7)' };
  assert.equal(tokensFor(journey).bg, '#222233');
  assert.equal(tokensFor(journey).glass, 'rgba(19,19,28,0.7)');
});

test('time capsule opt-in includes only capsules past their date and keeps personal design isolated', async () => {
  const { journey } = buildDemoBundle();
  const settings: GlobalSettings = { id: 'global', language: 'en', reducedMotion: 'system', performanceMode: false, backups: [], seeded: [], design: { documents: { label: 'Recipient-only setting' } } };
  const source: Dataset = { stores: { journeys: [journey], capsules: [
    { id: 'ready', journeyId: journey.id, unlockDate: '2000-01-01', title: 'Fixture', letter: 'Ready', blobIds: [] },
    { id: 'locked', journeyId: journey.id, unlockDate: '2099-01-01', title: 'Fixture', letter: 'Locked', blobIds: [], openedEarly: true },
  ] }, blobs: new Map() };
  const selection = { design: true, music: false, itinerary: false, memories: false, storybook: false, poses: false, food: false, postcards: false };
  assert.equal(selectShareData(source, journey, selection, journey.settings, {}).stores.capsules, undefined);
  const exported = selectShareData(source, journey, { ...selection, capsules: true }, journey.settings, {});
  const { data } = await parseShare(await makeShare(exported, 'view', '1.4.0-dev.3'));
  assert.deepEqual(data.stores.capsules?.map(c => c.id), ['ready']);
  assert.deepEqual(componentDesign('documents', data.stores.journeys?.[0].settings, settings), {});
});
