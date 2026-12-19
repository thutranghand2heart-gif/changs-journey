import JSZip from 'jszip';
import type { BlobRecord, ContentTranslation, Journey, JourneySettings, StoreName } from '../db/schema';
import { FIELD_REGISTRY, LANGS, getField, hashText, txId } from './contentI18n';
import { SCHEMA_VERSION } from '../db/schema';
import { isSealed, openSealed, sealBackup, sha256Hex } from './crypto';
import { readEncryptedBlob, readPrivateDoc, readPrivateMemory, vaultUnlocked } from './vault';
import type { Dataset, Records } from './backup';
import type { ArtAsset } from './artwork';
import { t } from './i18n';
import { todayIn } from './time';

export const SHARE_LIMIT = 150 * 1024 * 1024;
/** v2 (V1.4.10): full-trip share — documents with details, travel card & hotel, checklist, expenses with food prices,
 * videos, private days and items the owner picked from the vault. v1 files are still read. */
const VERSION = 2;
const READS = new Set([1, 2]);
const JSON_LIMIT = 8 * 1024 * 1024;
const FORMAT = 'chang-journey-share';
const ID = /^[A-Za-z0-9_-]{1,120}$/;
const PATH = /^(manifest\.json|data\.json|blobs\/[A-Za-z0-9_-]{1,120}\.bin)$/;
const IMAGE = /^image\/(png|jpeg|webp|gif|avif)$/;
const AUDIO = /^audio\/(mpeg|mp4|aac|wav|x-wav|ogg|webm|flac)$/;
const VIDEO = /^video\/(mp4|quicktime|webm|x-m4v)$/;
const STORES = ['journeys', 'days', 'activities', 'places', 'memories', 'storypages', 'poses', 'food', 'postcards', 'capsules', 'docs', 'attachments', 'expenses', 'checklist', 'blobs', 'translations'] as const;
export type ShareMode = 'view' | 'editable';
export interface ShareSelection {
  design: boolean; music: boolean; itinerary: boolean; memories: boolean; storybook: boolean; poses: boolean; food: boolean; postcards: boolean;
  capsules?: boolean; checklist?: boolean;
  /** itinerary days the owner marked private (free days) */
  privateDays?: boolean;
  /** sensitive groups — need a password and an explicit confirmation */
  identity?: boolean; tickets?: boolean; payments?: boolean;
  /** vault items (private memories / encrypted records) chosen one by one; decrypted with the owner's unlocked vault */
  vaultIds?: string[];
}

/**
 * Decrypts the vault items the owner picked, so they can travel inside a password-sealed share. Nothing is written
 * back: the owner's vault stays encrypted. The vault key itself is never part of the share.
 */
export async function withVaultItems(source: Dataset, journeyId: string, ids: string[]): Promise<Dataset> {
  if (!ids.length) return source;
  if (!vaultUnlocked()) throw new Error(t('Két riêng tư đang khóa.'));
  const wanted = new Set(ids);
  const stores = { ...source.stores } as Records;
  const blobs = new Map(source.blobs);
  const blobRows = new Map<string, BlobRecord>(((stores.blobs ?? []) as BlobRecord[]).map(row => [row.id, row]));
  const plainBlob = async (id?: string) => {
    if (!id) return;
    const row = blobRows.get(id);
    if (!row?.encrypted) return;
    const blob = await readEncryptedBlob(id);
    if (!blob) return;
    blobs.set(id, new Uint8Array(await blob.arrayBuffer()));
    blobRows.set(id, { ...row, encrypted: undefined });
  };
  stores.memories = await Promise.all((stores.memories ?? []).map(async row => {
    if (row.journeyId !== journeyId || !wanted.has(row.id) || row.privacy === 'normal') return row;
    const secret = await readPrivateMemory(row);
    for (const id of row.photoBlobIds ?? []) await plainBlob(id);
    for (const id of row.videoBlobIds ?? []) await plainBlob(id);
    return { ...row, ...secret, privacy: 'normal', encrypted: undefined, sharedFromVault: true };
  }));
  const attachments = new Map(((stores.attachments ?? []) as any[]).map(row => [row.id, row]));
  stores.docs = await Promise.all((stores.docs ?? []).map(async row => {
    if (row.journeyId !== journeyId || !wanted.has(row.id) || (!row.encrypted && row.privacy === 'normal')) return row;
    const secret = await readPrivateDoc(row);
    await plainBlob(row.blobId);
    for (const id of row.attachmentIds ?? []) await plainBlob(attachments.get(id)?.blobId);
    return { ...row, ...secret, details: secret.details ?? '', privacy: 'normal', encrypted: false, sharedFromVault: true };
  }));
  stores.blobs = [...blobRows.values()];
  return { stores, blobs };
}
interface ShareManifest {
  format: string;
  version: number;
  schemaVersion: number;
  appVersion: string;
  mode: ShareMode;
  purpose?: 'preset';
  hashes: Record<string, string>;
}

function valid(condition: unknown): asserts condition {
  if (!condition) throw new Error(t('Tệp chia sẻ không hợp lệ hoặc vượt giới hạn.'));
};

const DESIGN_KEYS = [
  'theme', 'themeColors', 'customColors', 'fontStyle', 'animations', 'openingAnimation', 'decorations', 'backgrounds',
  'rotateBackgrounds', 'coverBlobId', 'countdownStickerBlobId', 'treeArt', 'stickerScale', 'stickerOpacity', 'seasonal', 'flight', 'components', 'componentOverrides',
] as const;

export function selectShareData(
  source: Dataset, journey: Journey, selection: ShareSelection, defaults: JourneySettings, artwork: Record<string, ArtAsset>,
): Dataset {
  const settings = { ...defaults };
  if (selection.design) {
    Object.assign(settings, Object.fromEntries(DESIGN_KEYS.map(key => [key, journey.settings[key]])));
    settings.sharedDesign = true;
    settings.sharedArtwork = Object.fromEntries(Object.values(journey.settings.sharedArtwork ?? artwork).map(asset => {
      const { packFiles: _packFiles, ...display } = asset;
      return [asset.id, display];
    }));
  }
  settings.sharedArtwork ??= {};
  if (selection.music) settings.music = journey.settings.music;
  if (selection.poses) settings.poseAlbums = journey.settings.poseAlbums;
  const rows = (store: StoreName) => (source.stores[store] ?? []).filter(record => record.journeyId === journey.id);

  const stores: Records = {
    journeys: [{
      id: journey.id, title: journey.title, subtitle: selection.design ? journey.subtitle : undefined, coverEmoji: journey.coverEmoji, startDate: journey.startDate,
      endDate: journey.endDate, timeZone: journey.timeZone, currency: journey.currency,
      destinations: selection.itinerary ? journey.destinations : [], notes: selection.itinerary ? journey.notes ?? '' : '', archived: false,
      pinned: false, createdAt: journey.createdAt, updatedAt: journey.updatedAt, settings,
      coverArt: selection.design ? journey.coverArt : undefined,
    }],
    days: selection.itinerary ? rows('days').filter(row => selection.privateDays || !row.privateByDefault) : [],
    checklist: selection.checklist ? rows('checklist') : [],
    poses: selection.poses ? rows('poses').map(row => ({ ...row, activityIds: [], placeId: undefined })) : [],
    memories: rows('memories').filter(row => row.privacy === 'normal' && !row.encrypted && (selection.memories || row.sharedFromVault)),
    storypages: selection.storybook ? rows('storypages') : [],
    food: selection.food ? rows('food').map(row => ({ ...row, price: selection.payments ? row.price : undefined, expenseId: undefined })) : [],
    postcards: selection.postcards ? rows('postcards') : [],
  };
  if (selection.capsules) {
    const today = todayIn(journey.timeZone);
    stores.capsules = rows('capsules').filter(item => typeof item.unlockDate === 'string' && /^\d{4}-\d\d-\d\d$/.test(item.unlockDate) && item.unlockDate <= today);
  }
  const dayIds = new Set(stores.days!.map(row => row.id));
  const poseIds = new Set(stores.poses!.map(row => row.id));
  stores.places = selection.itinerary ? rows('places') : [];
  stores.memories = stores.memories!.map(row => ({ ...row, dayId: dayIds.has(row.dayId) ? row.dayId : undefined }));

  const sourceDocs = rows('docs');
  const chosenDocs = sourceDocs.filter(doc => doc.privacy === 'normal' && !doc.encrypted && (
    doc.sharedFromVault
    || selection.identity && ['immigration', 'other'].includes(doc.category)
    || selection.tickets && ['flight', 'train', 'hotel', 'ticket', 'reservation', 'qr', 'confirmation'].includes(doc.category)
    || selection.payments && doc.category === 'receipt'
  ));
  const chosenIds = new Set(chosenDocs.map(doc => doc.id));
  const sharedExpenseIds = new Set(selection.payments ? rows('expenses').map(row => row.id) : []);
  stores.activities = selection.itinerary ? rows('activities').filter(row => dayIds.has(row.dayId)).map(row => ({
    ...row, documentIds: (row.documentIds ?? []).filter((id: string) => chosenIds.has(id)),
    expenseIds: (row.expenseIds ?? []).filter((id: string) => sharedExpenseIds.has(id)),
    poseIds: row.poseIds.filter((id: string) => poseIds.has(id)),
  })) : [];
  const linkedAttachments = new Set(chosenDocs.flatMap(doc => doc.attachmentIds ?? []));
  const protectedAttachments = new Set(sourceDocs.filter(doc => !chosenIds.has(doc.id)).flatMap(doc => doc.attachmentIds ?? []));
  const chosenAttachments = rows('attachments').filter(att => linkedAttachments.has(att.id) && !protectedAttachments.has(att.id));
  const selectedAttachmentIds = new Set(chosenAttachments.map(att => att.id));
  const protectedBlobs = new Set(sourceDocs.filter(doc => !chosenIds.has(doc.id)).map(doc => doc.blobId));
  const chosenExpenses = selection.payments ? rows('expenses') : [];
  const allowedSensitive = new Set([
    ...chosenAttachments.map(att => att.blobId), ...chosenDocs.map(doc => doc.blobId),
    ...chosenExpenses.flatMap(expense => expense.receiptBlobIds ?? []),
  ].filter(id => id && !protectedBlobs.has(id)));
  const activityIds = new Set(stores.activities!.map(row => row.id));
  if (selection.identity || selection.tickets || selection.payments || chosenDocs.length) {
    stores.docs = chosenDocs.map(doc => ({
      ...doc, attachmentIds: (doc.attachmentIds ?? []).filter((id: string) => selectedAttachmentIds.has(id)),
      dayId: dayIds.has(doc.dayId) ? doc.dayId : undefined,
      activityIds: (doc.activityIds ?? []).filter((id: string) => activityIds.has(id)),
      paymentStatus: selection.payments ? doc.paymentStatus : undefined,
      // V1.4.10: full share — the record travels with its notes (the owner chose this group and confirmed it).
      details: typeof doc.details === 'string' ? doc.details : '',
    }));
    // Travel card & hotel: the entry card and the hotel card read these; only ids of shared records survive.
    const keep = (id?: string) => (id && chosenIds.has(id) ? id : undefined);
    const j0 = stores.journeys![0];
    if (journey.hotel) j0.hotel = journey.hotel;
    j0.hotelDocId = keep(journey.hotelDocId);
    if (journey.travelCard && selection.identity) j0.travelCard = { ...journey.travelCard, outboundId: keep(journey.travelCard.outboundId), returnId: keep(journey.travelCard.returnId), hotelId: keep(journey.travelCard.hotelId) };
    stores.attachments = chosenAttachments;
    stores.expenses = chosenExpenses.map(expense => ({
      ...expense, dayId: dayIds.has(expense.dayId) ? expense.dayId : undefined,
      activityId: activityIds.has(expense.activityId) ? expense.activityId : undefined,
    }));
  }

  const allArtwork = journey.settings.sharedArtwork ?? artwork;
  for (const row of [...stores.storypages!, ...stores.postcards!]) {
    for (const id of [row.bgAssetId, row.templateId, ...(row.layers ?? []).flatMap((layer: any) => [layer.assetId, layer.frameId])]) {
      const asset = allArtwork[id];
      if (asset) {
        const { packFiles: _packFiles, ...display } = asset;
        settings.sharedArtwork[asset.id] = display;
      }
    }
  }
  const media = new Map<string, BlobRecord>((source.stores.blobs as BlobRecord[] ?? [])
    .filter(blob => !blob.encrypted && ((selection.music && AUDIO.test(blob.mime)) || IMAGE.test(blob.mime) ||
      (selection.memories && VIDEO.test(blob.mime)) ||
      (blob.mime === 'application/pdf' && allowedSensitive.has(blob.id))))
    .map(blob => [blob.id, blob]));
  const blocked = new Set(rows('attachments').map(row => row.blobId));
  for (const row of sourceDocs) if (row.blobId) blocked.add(row.blobId);
  for (const row of rows('expenses')) for (const id of row.receiptBlobIds ?? []) blocked.add(id);
  for (const id of allowedSensitive) blocked.delete(id);
  const used = new Set<string>();
  function refs(value: any): any {
    if (Array.isArray(value)) return value.map(refs);
    if (!value || typeof value !== 'object') return value;
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === 'string' && /^(?:blobId|.*BlobId|orig|disp|thumb|mask)$/.test(key)) {
        if (media.has(entry) && !blocked.has(entry)) { used.add(entry); result[key] = entry; }
      } else if (Array.isArray(entry) && /(?:BlobIds|^blobIds|^rotateBackgrounds)$/.test(key)) {
        result[key] = entry.filter(id => {
          if (!media.has(id) || blocked.has(id)) return false;
          used.add(id);
          return true;
        });
      } else result[key] = refs(entry);
    }
    return result;
  }
  const clean = refs(stores) as Records;
  if (clean.attachments) {
    clean.attachments = clean.attachments.filter(att => att.blobId);
    const present = new Set(clean.attachments.map(att => att.id));
    for (const doc of clean.docs ?? []) doc.attachmentIds = doc.attachmentIds.filter((id: string) => present.has(id));
  }
  // V1.4.3: saved translations of the shared text travel with it, so the recipient can switch languages too.
  // Only translations whose source text is exactly what is being shared are included (nothing of excluded or
  // stripped fields can leak through a translation).
  clean.translations = sharedTranslations(source.stores.translations as ContentTranslation[] | undefined, clean, journey.id);
  clean.blobs = [];
  const blobs = new Map<string, Uint8Array>();
  for (const id of used) {
    const bytes = source.blobs.get(id);
    if (!bytes) throw new Error(t('Thiếu tài nguyên trong tệp chia sẻ.'));
    clean.blobs.push({ ...media.get(id), data: undefined, journeyId: journey.id });
    blobs.set(id, bytes);
  }
  return { stores: clean, blobs };
}

/** The share writer uses stored ZIP entries. Reject all compression before opening untrusted data. */
function readStoredZip(bytes: Uint8Array): Map<string, Uint8Array> {
  valid(bytes.length >= 22 && bytes.length <= SHARE_LIMIT);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (offset: number) => view.getUint16(offset, true);
  const num = (offset: number) => view.getUint32(offset, true);
  const end = bytes.length - 22;
  valid(num(end) === 0x06054b50 && num(end + 4) === 0 && word(end + 20) === 0);
  const count = word(end + 10);
  const centralStart = num(end + 16);
  valid(count >= 2 && count <= 800 && word(end + 8) === count && centralStart + num(end + 12) === end);
  const files = new Map<string, Uint8Array>();
  const ranges: { start: number; end: number }[] = [];
  const decode = new TextDecoder('utf-8', { fatal: true });
  let central = centralStart;
  for (let i = 0; i < count; i++) {
    valid(central + 46 <= end && num(central) === 0x02014b50);
    valid((word(central + 8) & ~0x0800) === 0 && word(central + 10) === 0);
    const size = num(central + 20);
    const nameLength = word(central + 28);
    const local = num(central + 42);
    const nameAt = central + 46;
    const next = nameAt + nameLength + word(central + 30) + word(central + 32);
    valid(next <= end && size === num(central + 24) && word(central + 34) === 0 && local + 30 <= centralStart);
    const name = decode.decode(bytes.subarray(nameAt, nameAt + nameLength));
    valid(PATH.test(name) && !files.has(name));
    valid(num(local) === 0x04034b50 && word(local + 6) === word(central + 8) && word(local + 8) === 0);
    valid(num(local + 18) === size && num(local + 22) === size && word(local + 26) === nameLength);
    const data = local + 30 + nameLength + word(local + 28);
    valid(data + size <= centralStart && name === decode.decode(bytes.subarray(local + 30, local + 30 + nameLength)));
    valid(name.startsWith('blobs/') || size <= JSON_LIMIT);
    files.set(name, bytes.subarray(data, data + size));
    ranges.push({ start: local, end: data + size });
    central = next;
  }
  valid(central === end);
  ranges.sort((a, b) => a.start - b.start);
  let offset = 0;
  for (const range of ranges) {
    valid(range.start === offset);
    offset = range.end;
  }
  valid(offset === centralStart);
  return files;
}

const TX_STORES = new Set(FIELD_REGISTRY.map(entry => entry.store));
export function sharedTranslations(rows: ContentTranslation[] | undefined, stores: Records, journeyId: string): ContentTranslation[] {
  const records = new Map<string, any>();
  for (const store of TX_STORES) for (const row of stores[store] ?? []) if (row?.id) records.set(store + '|' + row.id, row);
  return (rows ?? []).filter(tr => {
    if (!tr || tr.journeyId !== journeyId || !LANGS.includes(tr.lang) || typeof tr.text !== 'string' || !tr.text.trim()) return false;
    const row = records.get(tr.store + '|' + tr.recordId);
    const original = row && getField(row, tr.field);
    return typeof original === 'string' && !!original.trim() && hashText(original.trim()) === tr.srcHash;
  }).map(({ id: _id, ...tr }) => ({ ...tr, id: txId(tr.store, tr.recordId, tr.field, tr.lang), source: tr.source === 'manual' ? 'manual' : 'machine' }) as ContentTranslation);
}

export function shareSize(data: Dataset): number {
  return new TextEncoder().encode(JSON.stringify(data.stores)).byteLength
    + [...data.blobs.values()].reduce((size, blob) => size + blob.byteLength + 500, 0) + 1000;
}

export async function makeShare(data: Dataset, mode: ShareMode, appVersion: string, password?: string, purpose?: 'preset') {
  valid(shareSize(data) <= SHARE_LIMIT - 128 && data.blobs.size < 798);
  validateRows(data.stores);
  valid(!hasSensitiveShare(data.stores) || ((password?.length ?? 0) >= 12 && !purpose));
  const hashes: Record<string, string> = {};
  const zip = new JSZip();
  const payload = new TextEncoder().encode(JSON.stringify(data.stores));
  valid(payload.byteLength <= JSON_LIMIT);
  const add = async (path: string, bytes: Uint8Array) => {
    valid(PATH.test(path));
    zip.file(path, bytes, { createFolders: false });
    hashes[path] = await sha256Hex(bytes);
  };
  await add('data.json', payload);
  for (const [id, bytes] of data.blobs) await add(`blobs/${id}.bin`, bytes);
  const manifest: ShareManifest = { format: FORMAT, version: VERSION, schemaVersion: SCHEMA_VERSION, appVersion, mode, purpose, hashes };
  zip.file('manifest.json', JSON.stringify(manifest));
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
  return password ? sealBackup(password, bytes) : bytes;
}

function checkJson(value: unknown, depth = 0) {
  valid(depth <= 20);
  if (!value || typeof value !== 'object') return;
  for (const [key, nested] of Object.entries(value)) {
    valid(!['__proto__', 'constructor', 'prototype'].includes(key));
    checkJson(nested, depth + 1);
  }
}

export function hasSensitiveShare(stores: Records) {
  const journey = stores.journeys?.[0];
  return ['docs', 'attachments', 'expenses'].some(store => !!stores[store as StoreName]?.length)
    || !!journey?.travelCard || !!journey?.hotel || !!journey?.hotelDocId
    || (stores.memories ?? []).some(row => row?.sharedFromVault);
}

function validateRows(stores: Records) {
  checkJson(stores);
  valid(stores && Object.keys(stores).every(store => STORES.includes(store as typeof STORES[number])));
  valid(stores.journeys?.length === 1);
  const journey: Journey = stores.journeys![0];
  valid(journey && ID.test(journey.id) && typeof journey.title === 'string' && typeof journey.timeZone === 'string');
  valid(/^\d{4}-\d\d-\d\d$/.test(journey.startDate) && /^\d{4}-\d\d-\d\d$/.test(journey.endDate));
  new Intl.DateTimeFormat('en', { timeZone: journey.timeZone });
  valid(Array.isArray(journey.destinations) && journey.destinations.every(item => typeof item === 'string'));
  const settings = journey.settings;
  valid(settings && ['christmas-emerald', 'sakura-dreams', 'summer-blossom', 'autumn-letters', 'celestial-night', 'custom'].includes(settings.theme));
  valid(settings.backgrounds && typeof settings.backgrounds === 'object' && !Array.isArray(settings.backgrounds) && Array.isArray(settings.rotateBackgrounds));
  valid(['storybook', 'modern', 'handwritten'].includes(settings.fontStyle) && ['full', 'reduced', 'off'].includes(settings.animations));
  valid(!settings.music || (Array.isArray(settings.music.playlists) && settings.music.playlists.every(list =>
    list && typeof list.name === 'string' && ID.test(list.id) && Array.isArray(list.tracks) &&
    list.tracks.every(track => track && typeof track.label === 'string' && ID.test(track.blobId)))));
  valid(!settings.flight || Object.entries(settings.flight).every(([key, value]) =>
    key === 'surprise' ? typeof value === 'boolean' : ['speed', 'size', 'range'].includes(key) && typeof value === 'number' && value >= .5 && value <= 1.8));
  valid(!settings.seasonal || (
    (settings.seasonal.density === undefined || settings.seasonal.density >= .25 && settings.seasonal.density <= 2)
    && (settings.seasonal.speed === undefined || settings.seasonal.speed >= .4 && settings.seasonal.speed <= 2)
  ));
  const ids = new Set([journey.id]);
  const sensitive = hasSensitiveShare(stores);
  for (const store of STORES) {
    if (store === 'journeys') continue;
    const rows = stores[store] ?? [];
    valid(Array.isArray(rows) && rows.length <= 2000);
    if (store === 'translations') {
      for (const row of rows) valid(row && row.journeyId === journey.id && typeof row.text === 'string' && row.text.length <= 20000 &&
        TX_STORES.has(row.store) && typeof row.recordId === 'string' && ID.test(row.recordId) && typeof row.field === 'string' &&
        /^[\w.]{1,80}$/.test(row.field) && LANGS.includes(row.lang) && row.id === txId(row.store, row.recordId, row.field, row.lang) &&
        ids.has(row.recordId));
      continue;
    }
    for (const row of rows) {
      valid(row && typeof row.id === 'string' && ID.test(row.id) && row.journeyId === journey.id && !ids.has(row.id) && !row.encrypted);
      ids.add(row.id);
      if (store === 'memories') valid(row.privacy === 'normal' && typeof row.body === 'string' && Array.isArray(row.photoBlobIds));
      if (store === 'docs') valid(row.privacy === 'normal' && typeof row.title === 'string' && typeof row.details === 'string' &&
        Array.isArray(row.attachmentIds) && Array.isArray(row.activityIds));
      if (store === 'attachments') valid(typeof row.label === 'string' && typeof row.blobId === 'string' && ID.test(row.blobId));
      if (store === 'expenses') valid(Array.isArray(row.payments) && Array.isArray(row.receiptBlobIds));
      if (store === 'capsules') valid(typeof row.title === 'string' && typeof row.letter === 'string' && Array.isArray(row.blobIds) &&
        typeof row.unlockDate === 'string' && /^\d{4}-\d\d-\d\d$/.test(row.unlockDate));
      if (store === 'poses') valid(Array.isArray(row.refBlobIds) && Array.isArray(row.activityIds));
      if (store === 'places') valid(typeof row.name === 'string' && Array.isArray(row.aliases));
      if (store === 'food') valid(Array.isArray(row.photoBlobIds) && row.expenseId === undefined && (row.price === undefined || (sensitive && typeof row.price === 'number')));
      if (store === 'activities') valid(Array.isArray(row.documentIds) && Array.isArray(row.expenseIds) && (sensitive || (!row.documentIds.length && !row.expenseIds.length)));
      if (store === 'checklist') valid(typeof row.text === 'string' && typeof row.group === 'string' && typeof row.done === 'boolean');
      if (store === 'storypages' || store === 'postcards' && row.layers !== undefined) {
        valid(Array.isArray(row.layers) && row.layers.every((layer: any) =>
          layer && ['text', 'photo', 'sticker'].includes(layer.kind) &&
          (layer.font === undefined || ['serif', 'script', 'sans', 'cjk'].includes(layer.font))));
      }
    }
  }
  const days = new Set((stores.days ?? []).map(day => day.id));
  const places = new Set((stores.places ?? []).map(place => place.id));
  const docs = new Set((stores.docs ?? []).map(doc => doc.id));
  const expenses = new Set((stores.expenses ?? []).map(row => row.id));
  valid((stores.activities ?? []).every(row =>
    days.has(row.dayId) && (!row.placeId || places.has(row.placeId)) &&
    Array.isArray(row.poseIds) && Array.isArray(row.photoBlobIds) &&
    row.documentIds.every((id: string) => docs.has(id)) && row.expenseIds.every((id: string) => expenses.has(id))));
  // hotel / travel card only inside a sealed (sensitive) share, and only pointing at records that are in the file
  valid(sensitive || (journey.hotel === undefined && journey.travelCard === undefined && !journey.hotelDocId));
  valid(!journey.hotelDocId || docs.has(journey.hotelDocId));
  valid(!journey.travelCard || [journey.travelCard.outboundId, journey.travelCard.returnId, journey.travelCard.hotelId].every(id => !id || docs.has(id)));
  return journey;
}

export async function parseShare(raw: Uint8Array, password?: string, purpose?: 'preset'): Promise<{ data: Dataset; mode: ShareMode }> {
  valid(raw.length <= SHARE_LIMIT);
  if (isSealed(raw) && !password) throw new Error('NEED_SHARE_PASSWORD');
  const bytes = isSealed(raw) ? await openSealed(password!, raw) : raw;
  const files = readStoredZip(bytes);
  const decode = new TextDecoder('utf-8', { fatal: true });
  const manifestBytes = files.get('manifest.json');
  valid(manifestBytes);
  const manifest = JSON.parse(decode.decode(manifestBytes)) as ShareManifest;
  valid(manifest?.format === FORMAT && READS.has(manifest.version) && manifest.purpose === purpose);
  if (manifest.version > VERSION || manifest.schemaVersion > SCHEMA_VERSION) throw new Error('SHARE_FROM_NEWER_APP');
  valid(manifest.schemaVersion === SCHEMA_VERSION);
  valid(typeof manifest.appVersion === 'string' && (manifest.mode === 'view' || manifest.mode === 'editable'));
  valid(manifest.hashes && Object.keys(manifest.hashes).length === files.size - 1);
  for (const [path, data] of files) if (path !== 'manifest.json') valid(await sha256Hex(data) === manifest.hashes[path]);
  const json = files.get('data.json');
  valid(json);
  const stores = JSON.parse(decode.decode(json)) as Records;
  validateRows(stores);
  const sensitive = hasSensitiveShare(stores);
  valid(!sensitive || (isSealed(raw) && !purpose));
  const pdfRefs = new Set([
    ...(stores.attachments ?? []).map(row => row.blobId),
    ...(stores.docs ?? []).map(row => row.blobId),
    ...(stores.expenses ?? []).flatMap(row => row.receiptBlobIds),
  ]);
  const blobs = new Map<string, Uint8Array>();
  for (const row of stores.blobs ?? []) {
    const blob = files.get(`blobs/${row.id}.bin`);
    valid(blob && blob.byteLength && blob.byteLength === row.size && (IMAGE.test(row.mime) || AUDIO.test(row.mime) || VIDEO.test(row.mime) ||
      (sensitive && pdfRefs.has(row.id) && row.mime === 'application/pdf' && new TextDecoder().decode(blob.subarray(0, 5)) === '%PDF-')));
    blobs.set(row.id, blob);
  }
  valid(blobs.size === files.size - 2);
  return { data: { stores, blobs }, mode: manifest.mode };
}
