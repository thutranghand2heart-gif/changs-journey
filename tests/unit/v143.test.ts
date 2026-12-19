import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoBundle } from '../fixtures/demoJourney';
import { remapAsNew, type Dataset } from '../../src/lib/backup';
import { makeShare, parseShare, selectShareData } from '../../src/lib/share';
import { buildTxMap, displayText, hashText, txId } from '../../src/lib/contentI18n';
import type { ContentTranslation } from '../../src/db/schema';

const tx = (journeyId: string, store: any, rec: any, field: string, lang: any, text: string): ContentTranslation =>
  ({ id: txId(store, rec.id, field, lang), journeyId, store, recordId: rec.id, field, lang, text, srcHash: hashText(String(rec[field]).trim()), srcLang: 'vi', source: 'manual', at: '2031-01-01T00:00:00Z' } as any);

test('Personal Share carries saved translations of shared text only, and the copy shows them', async () => {
  const { journey, days, docs, expenses, activities, places } = buildDemoBundle();
  const day = days[0], act = activities[0], doc = docs[0];
  journey.notes = 'private owner note';
  const translations = [
    tx(journey.id, 'days', day, 'title', 'zh', '演示第一天'),
    tx(journey.id, 'activities', act, 'title', 'zh', '演示活动'),
    tx(journey.id, 'activities', act, 'title', 'ko', '데모 일정'),
    tx(journey.id, 'docs', doc, 'title', 'zh', '不应分享的票'),           // docs not shared
    tx(journey.id, 'journeys', journey, 'notes', 'zh', '私人笔记'),         // V1.4.10: trip notes travel with the itinerary
    { ...tx(journey.id, 'days', day, 'title', 'en', 'stale'), srcHash: 'old' }, // translation of an older text
  ];
  const source: Dataset = { stores: { journeys: [journey], days, docs, expenses, activities, places, translations }, blobs: new Map() };
  const shared = selectShareData(source, journey, { design: false, music: false, itinerary: true, memories: false, storybook: false, poses: false, food: false, postcards: false }, journey.settings, {});
  assert.deepEqual(shared.stores.translations!.map(row => row.text).sort(), ['데모 일정', '私人笔记', '演示活动', '演示第一天'].sort());

  const parsed = await parseShare(await makeShare(shared, 'view', '1.4.3', 'test-only password'), 'test-only password');
  const copy = remapAsNew(parsed.data, '');
  const map = buildTxMap(copy.stores.translations as ContentTranslation[]);
  const newDay = copy.stores.days!.find(row => row.title === day.title);
  const newAct = copy.stores.activities!.find(row => row.title === act.title);
  assert.notEqual(newDay.id, day.id);
  assert.equal(displayText(map, 'days', newDay, 'title', 'zh').text, '演示第一天');
  assert.equal(displayText(map, 'activities', newAct, 'title', 'ko').text, '데모 일정');
  assert.equal(displayText(map, 'days', newDay, 'title', 'en').text, day.title, 'no invented or stale translation');
});

test('a share with a translation of a record that is not in the file is rejected', async () => {
  const { journey, days } = buildDemoBundle();
  const source: Dataset = { stores: { journeys: [journey], days }, blobs: new Map() };
  const shared = selectShareData(source, journey, { design: false, music: false, itinerary: true, memories: false, storybook: false, poses: false, food: false, postcards: false }, journey.settings, {});
  shared.stores.translations = [tx(journey.id, 'days', { id: 'missing-day', title: 'x' }, 'title', 'zh', '伪造')];
  await assert.rejects(makeShare(shared, 'view', '1.4.3'));
});
