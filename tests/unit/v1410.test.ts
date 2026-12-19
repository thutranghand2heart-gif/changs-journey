import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoBundle } from '../fixtures/demoJourney';
import { hasSensitiveShare, makeShare, parseShare, selectShareData } from '../../src/lib/share';
import type { Dataset } from '../../src/lib/backup';

const none = { design: false, music: false, itinerary: false, memories: false, storybook: false, poses: false, food: false, postcards: false };

test('full share: checklist, private days, notes, travel card and hotel travel only when chosen', async () => {
  const { journey, days, activities, places } = buildDemoBundle();
  const flight = { id: 'syn-flight', journeyId: journey.id, title: 'Synthetic flight', category: 'flight', privacy: 'normal', details: 'seat 1A', attachmentIds: [], activityIds: [] };
  const hidden = { ...flight, id: 'syn-hidden', title: 'Not chosen', category: 'receipt' };
  const j = { ...journey, notes: 'trip note', hotel: { name: 'Synthetic Hotel', verified: true }, hotelDocId: 'syn-hidden',
    travelCard: { outboundId: 'syn-flight', returnId: 'syn-hidden', purpose: 'tourism', show: { airportTimes: true, airline: true, hotelContact: true, itinerary: true, documents: true, bookingRefs: false } } };
  const checklist = [{ id: 'syn-ck', journeyId: journey.id, group: 'G', text: 'Pack', done: false, order: 1 }];
  const privateDay = { ...days[0], id: 'syn-private-day', privateByDefault: true };
  const source: Dataset = { stores: { journeys: [j], days: [...days, privateDay], activities, places, docs: [flight, hidden], checklist }, blobs: new Map() };

  const plain = selectShareData(source, j as any, { ...none, itinerary: true, checklist: true }, journey.settings, {});
  assert.equal(plain.stores.checklist!.length, 1);
  assert.ok(!plain.stores.days!.some(d => d.id === 'syn-private-day'), 'private day only on request');
  assert.equal(plain.stores.journeys![0].notes, 'trip note');
  assert.equal(plain.stores.journeys![0].travelCard, undefined, 'no travel card without the identity group');
  assert.equal(hasSensitiveShare(plain.stores), false);

  const full = selectShareData(source, j as any, { ...none, itinerary: true, privateDays: true, identity: true, tickets: true }, journey.settings, {});
  assert.ok(full.stores.days!.some(d => d.id === 'syn-private-day'));
  const shared = full.stores.journeys![0];
  assert.equal(shared.travelCard.outboundId, 'syn-flight');
  assert.equal(shared.travelCard.returnId, undefined, 'ids of records left out are dropped');
  assert.equal(shared.hotelDocId, undefined);
  assert.equal(full.stores.docs!.find(d => d.id === 'syn-flight').details, 'seat 1A');
  assert.ok(hasSensitiveShare(full.stores));
  await assert.rejects(makeShare(full, 'view', '1.4.10'), 'sensitive share needs a password');
  const raw = await makeShare(full, 'view', '1.4.10', 'synthetic-long-pass');
  await assert.rejects(parseShare(raw, 'wrong-password-xx'));
  const back = await parseShare(raw, 'synthetic-long-pass');
  assert.equal(back.data.stores.journeys![0].travelCard.outboundId, 'syn-flight');
  assert.equal(back.data.stores.docs!.length, 1);
});

test('a share never carries the vault key, verifiers or global settings', async () => {
  const { journey } = buildDemoBundle();
  const source: Dataset = { stores: { journeys: [journey], settings: [{ id: 'global', vault: { salt: 'x', verifier: { iv: 'a', data: 'b' }, iterations: 1 } }] }, blobs: new Map() };
  const data = selectShareData(source, journey, { ...none, design: true, itinerary: true }, journey.settings, {});
  const text = JSON.stringify(data.stores);
  assert.equal(data.stores.settings, undefined);
  assert.ok(!/verifier|"salt"|guard|privacy-guard/i.test(text));
});

test('a file from a newer share format asks for an app update instead of failing silently', async () => {
  const { journey } = buildDemoBundle();
  const data = selectShareData({ stores: { journeys: [journey] }, blobs: new Map() }, journey, none, journey.settings, {});
  const raw = await makeShare(data, 'view', '1.4.10');
  // rewrite the manifest version inside the stored zip (same length: 2 → 9)
  const text = Array.from(raw as Uint8Array, (b: number) => String.fromCharCode(b)).join('');
  const at = text.indexOf('"version":2');
  assert.ok(at > 0);
  const tampered = raw.slice(); tampered[at + '"version":'.length] = '9'.charCodeAt(0);
  await assert.rejects(parseShare(tampered), /SHARE_FROM_NEWER_APP|không hợp lệ/);
});
