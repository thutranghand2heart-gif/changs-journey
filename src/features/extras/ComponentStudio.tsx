import { officialForComponent, officialUrl } from '../../lib/officialArt';
import { useEffect, useRef, useState } from 'react';
import { LuImage, LuMaximize2, LuMove, LuPenLine } from 'react-icons/lu';
import type { BlobRecord, ComponentDesign, DesignMap, Journey } from '../../db/schema';
import { db, defaultJourneySettings, readBlob, saveFileAsBlob, saveSettings, updateJourneySettings } from '../../db/repo';
import { componentDesign } from '../../lib/design';
import { t } from '../../lib/i18n';
import { remapAsNew, type Dataset } from '../../lib/backup';
import { entriesOf } from '../../lib/backupIo';
import { makeShare, parseShare, SHARE_LIMIT } from '../../lib/share';
import { APP_VERSION } from '../../ui/UpdateNotice';
import { downloadBlob, uid } from '../../lib/util';
import { useArtwork } from '../../ui/art';
import { useApp } from '../../ui/app-context';
import { Field, pickFiles, queryParam, useToast } from '../../ui/core';
import { DesignVisual, designStyle } from '../../ui/design';
import { useJourney } from '../journey/JourneyShell';

type Scope = 'component' | 'trip' | 'theme' | 'global';

export function ComponentStudio() {
  const { journey } = useJourney();
  const { settings } = useApp();
  const art = useArtwork();
  const toast = useToast();
  const js = journey.settings;
  const [scope, setScope] = useState<Scope>('component');
  const [target, setTarget] = useState('documents');
  const [draft, setDraft] = useState<ComponentDesign | null>(null);
  const officialArt = officialForComponent(target);
  const [history, setHistory] = useState<ComponentDesign[]>([]);
  const [future, setFuture] = useState<ComponentDesign[]>([]);
  function remember(design: ComponentDesign) {
    setHistory(items => [...items.slice(-23), design]);
    setFuture([]);
  }
  function startEditing(design: ComponentDesign) {
    setHistory([]);
    setFuture([]);
    setDraft(design);
  }
  const [presetName, setPresetName] = useState('');
  const [presetId, setPresetId] = useState('');
  const [busy, setBusy] = useState(false);
  const map = (scope === 'component' ? js.componentOverrides : scope === 'trip' ? js.components
    : scope === 'theme' ? settings.themeDesign?.[js.theme] : settings.design) ?? {};
  const preset = settings.designPresets?.find(item => item.id === presetId);

  const targets: Record<string, string> = {
    advent: t('Lịch Advent'), 'snow-globe': t('Quả cầu tuyết'),
    countdown: t('🛷 Nhãn dán đếm ngược'), timeline: t('Thẻ lịch trình'), hotel: t('Khách sạn'), library: t('Thư viện tính năng'),
    'wallet:flight': t('Chuyến bay'), 'wallet:train': t('Tàu'), 'wallet:hotel': t('Khách sạn'), 'wallet:ticket': t('Vé tham quan'), 'wallet:other': t('Tài liệu khác'),
    'wallet:reservation': t('Đặt chỗ'), 'wallet:qr': t('Mã QR'), 'wallet:receipt': t('Biên lai'),
    'wallet:confirmation': t('Xác nhận'), 'wallet:immigration': t('Nhập cảnh'),
    documents: t('Giấy tờ'), immigration: t('Thẻ nhập cảnh'), emergency: t('Khẩn cấp'),
    'tab-home': t('home'), 'tab-journey': t('journey'), 'tab-map': t('map'), 'tab-pose': t('pose'), 'tab-wallet': t('wallet'),
    'shortcut:memories': t('Kỷ niệm'), 'shortcut:budget': t('Ngân sách'), 'shortcut:food': t('Food Passport'), 'shortcut:language': t('Ngôn ngữ'),
    'shortcut:checklist': t('Checklist'), 'shortcut:transport': t('Di chuyển'), 'shortcut:weather': t('Thời tiết & trang phục'), 'shortcut:magic': t('Phép màu'),
    'shortcut:storybook': t('Storybook'), 'shortcut:memories/new': t('Viết kỷ niệm'),
    'library:memories/book': t('Memory Book'), 'library:memories/gallery': t('Gallery'), 'library:storybook': t('Storybook'),
    'library:memories/keepsakes': t('Keepsakes'), 'library:postcards': t('Bưu thiếp'), 'library:food': t('Food Passport'),
    'library:magic': t('Advent · Quả cầu tuyết · Chuyến bay của Chang'), 'library:/vault': t('Két riêng tư'), 'library:/backup': t('Sao lưu & khôi phục'),
    'library:frames': t('Khung ảnh kỷ niệm'), 'library:memories/new': t('Viết kỷ niệm'), 'library:capsules': t('Hộp thời gian'),
    'library:ending': t('Trang kết'), 'library:export': t('Xuất kỷ niệm'), 'library:budget': t('Ngân sách'),
    'library:weather': t('Thời tiết & trang phục'), 'library:checklist': t('Checklist'), 'library:language': t('Trợ lý ngôn ngữ'),
    'library:/translate': t('Dịch nội dung bạn nhập'), 'library:search': t('Tìm kiếm'), 'library:appearance': t('Giao diện & ảnh nền'),
    'library:/artwork': t('Artwork'), 'library:music': t('Xưởng âm nhạc'), 'library:share': t('Chia sẻ cá nhân'),
    'library:/offline': t('Sẵn sàng offline'),
    'library:travel-doc': t('Thẻ nhập cảnh'), 'library:emergency': t('Khẩn cấp'), 'library:transport': t('Di chuyển'),
    'card:activity': t('Thẻ hoạt động'), 'card:place': t('Thẻ địa điểm'), 'card:pose': t('Thẻ tạo dáng'),
    'card:story-page': t('Trang Storybook'), 'card:memory': t('Trang kỷ niệm'), 'card:food': t('Trang hộ chiếu ẩm thực'),
    'card:expense': t('Thẻ chi phí'), 'card:capsule': t('Thẻ hộp thời gian'), 'card:phrase': t('Thẻ câu nói'),
    'card:transport': t('Thẻ di chuyển'), 'card:checklist': t('Nhóm checklist'),
  };

  const write = (components: DesignMap) => {
    if (scope === 'component') return updateJourneySettings(journey.id, { componentOverrides: components });
    if (scope === 'trip') return updateJourneySettings(journey.id, { components });
    if (scope === 'theme') return saveSettings({ themeDesign: { ...settings.themeDesign, [js.theme]: components } });
    return saveSettings({ design: components });
  };
  const change = (patch: Partial<ComponentDesign>) => {
    if (!draft) return;
    remember(draft);
    setDraft({ ...draft, ...patch });
  };
  const importImage = async () => {
    const [file] = await pickFiles('image/png,image/webp,image/jpeg,image/gif');
    if (!file) return;
    try {
      if (file.size > 20 * 1024 ** 2) throw new Error();
      const preview = await createImageBitmap(file);
      preview.close();
      const blob = await saveFileAsBlob(file, file.name);
      change({ blobId: blob.id, official: undefined });
    } catch { toast(t('Không đọc được ảnh.')); }
  };
  const pickAsset = async (assetId: string) => {
    const asset = art.assets[assetId];
    if (!asset) return;
    const id = asset.files.disp ?? asset.files.orig;
    if (await readBlob(id)) change({ blobId: id });
  };
  const exportPreset = async () => {
    if (!preset) return;
    setBusy(true);
    try {
      const createdAt = new Date().toISOString();
      const envelope: Journey = {
        id: 'design-preset', title: preset.name, startDate: '2000-01-01', endDate: '2000-01-01', timeZone: 'UTC',
        currency: 'USD', coverEmoji: '', destinations: [], notes: '', createdAt, updatedAt: createdAt,
        pinned: false, archived: false, settings: { ...defaultJourneySettings(), components: preset.components },
      };
      const data: Dataset = { stores: { journeys: [envelope], blobs: [] }, blobs: new Map() };
      const ids = new Set(Object.values(preset.components).flatMap(style => style.blobId ? [style.blobId] : []));
      for (const id of ids) {
        const resource = await readBlob(id);
        if (!resource || resource.rec.encrypted || !resource.blob.size) throw new Error(t('Thiếu tài nguyên trong tệp chia sẻ.'));
        const record: BlobRecord = { ...resource.rec, journeyId: envelope.id };
        data.stores.blobs!.push({ ...record, data: undefined });
        data.blobs.set(id, new Uint8Array(await resource.blob.arrayBuffer()));
      }
      const bytes = await makeShare(data, 'editable', APP_VERSION, undefined, 'preset');
      downloadBlob(new Blob([bytes.slice().buffer], { type: 'application/octet-stream' }), 'chang-design.changpreset');
    } catch (error) { toast((error as Error).message); }
    finally { setBusy(false); }
  };

  const importPreset = async () => {
    const [file] = await pickFiles('.changpreset');
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > SHARE_LIMIT) throw new Error();
      const { data } = await parseShare(new Uint8Array(await file.arrayBuffer()), undefined, 'preset');
      if (Object.keys(data.stores).some(key => key !== 'blobs' && key !== 'journeys')) throw new Error();
      const fresh = remapAsNew(data, '');
      const imported = fresh.stores.journeys![0] as Journey;
      const components = imported.settings.components ?? {};
      const added = { id: uid('design'), name: imported.title, components };
      delete fresh.stores.journeys;
      for (const blob of fresh.stores.blobs ?? []) blob.journeyId = undefined;
      const saved = { ...settings, designPresets: [...(settings.designPresets ?? []), added] };
      await db.putMany([...entriesOf(fresh), { store: 'settings', value: saved }]);
      setPresetId(added.id);
    } catch { toast(t('Tệp bộ thiết kế không hợp lệ.')); }
    finally { setBusy(false); }
  };

  const requested = queryParam('component');
  useEffect(() => {
    if (!requested || !Object.prototype.hasOwnProperty.call(targets, requested)) return;
    setScope('component');
    setTarget(requested);
    startEditing(js.componentOverrides?.[requested] ?? {});
    const frame = requestAnimationFrame(() => document.getElementById('component-studio')?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [requested, journey.id]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ draft: ComponentDesign; x: number; y: number; span?: number } | null>(null);
  const latest = useRef(draft);
  latest.current = draft;
  const clamp = (value: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, value)));
  const point = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY });
  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const setGestureDraft = (next: ComponentDesign) => {
    latest.current = next;
    setDraft(next);
  };
  const finishGesture = (event: PointerEvent) => {
    if (!pointers.current.delete(event.pointerId)) return;
    const [remaining] = pointers.current.values();
    drag.current = remaining && latest.current ? { ...remaining, draft: latest.current } : null;
  };
  const scaleBy = (design: ComponentDesign, factor: number) => {
    const width = design.width ?? 36, height = design.height ?? 36;
    const safeFactor = Math.max(12 / Math.min(width, height), Math.min(90 / Math.max(width, height), factor));
    return { width: clamp(width * safeFactor, 12, 90), height: clamp(height * safeFactor, 12, 90) };
  };
  const gesture = (resize: false | 'both' | 'width' | 'height') => ({
    onPointerDown: (event: PointerEvent) => {
      const current = latest.current;
      const count = pointers.current.size;
      if (!current || count >= 2 || (count > 0 && (resize || event.pointerType !== 'touch'))) return;
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      pointers.current.set(event.pointerId, point(event));
      drag.current = { ...point(event), draft: current, span: distance() };
      if (!count) remember(current);
    },
    onPointerMove: (event: PointerEvent) => {
      const start = drag.current;
      if (!start || !pointers.current.has(event.pointerId)) return;
      pointers.current.set(event.pointerId, point(event));
      const prior = start.draft;
      if (pointers.current.size === 2) {
        if (start.span && start.span > 2) setGestureDraft({ ...prior, ...scaleBy(prior, distance() / start.span) });
        return;
      }
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      if (!resize) {
        setGestureDraft({ ...prior, x: clamp((prior.x ?? 0) + dx, -20, 20), y: clamp((prior.y ?? 0) + dy, -20, 20) });
        return;
      }
      const oldWidth = prior.width ?? 36, oldHeight = prior.height ?? 36;
      const width = resize === 'height' ? oldWidth : clamp(oldWidth + dx, 12, 90);
      const height = resize === 'width' ? oldHeight : clamp(oldHeight + dy, 12, 90);
      const size = prior.lockRatio ? scaleBy(prior, resize === 'height' ? height / oldHeight : width / oldWidth) : { width, height };
      setGestureDraft({ ...prior, ...size });
    },
    onPointerUp: finishGesture,
    onPointerCancel: finishGesture,
    onLostPointerCapture: finishGesture,
  });

  const numbers = [
    ['width', t('Chiều rộng'), 12, 90], ['height', t('Chiều cao'), 12, 90], ['x', t('Ngang'), -20, 20],
    ['y', t('Dọc'), -20, 20], ['gap', t('Khoảng cách'), 0, 24], ['rotation', t('Góc xoay'), -180, 180],
    ['opacity', t('Độ trong suốt'), .15, 1], ['radius', t('Bo góc'), 0, 32], ['order', t('Thứ tự hiển thị'), -10, 10],
  ] as const;
  const required = target.startsWith('tab-') || target.startsWith('wallet:') || target.startsWith('card:') || ['countdown', 'timeline', 'hotel', 'library', 'library:appearance'].includes(target) || ['documents', 'immigration', 'emergency', 'library:travel-doc', 'library:emergency'].includes(target);
  const sample = draft ?? componentDesign(target, js, settings);

  return <section id="component-studio" className="card stack-s">
    <h4>{t('Tùy chỉnh thành phần')}</h4>
    <Field label={t('Phạm vi áp dụng')}><select value={scope} disabled={!!draft} onChange={(event: any) => setScope(event.target.value)}>
      <option value="component">{t('Ưu tiên thành phần')}</option><option value="trip">{t('Chuyến đi')}</option>
      <option value="theme">{t('Chủ đề')}</option><option value="global">{t('Toàn ứng dụng')}</option>
    </select></Field>
    <Field label={t('Thành phần')}><select disabled={!!draft} value={target} onChange={(event: any) => setTarget(event.target.value)}>
      {Object.entries(targets).map(([id, label]) => <option key={id} value={id}>{id.startsWith('tab-') ? t('Tab: {0}', label) : id.startsWith('library:') ? t('Thư viện: {0}', label) : label}</option>)}
    </select></Field>
    <div className="design-canvas">
      <button type="button" className="design-sample glass-card" style={designStyle(sample)}
        aria-pressed={!!draft} onClick={() => { if (!draft) startEditing(map[target] ?? {}); }}
        {...(draft ? gesture(false) : {})}>
        <DesignVisual design={sample} fallback={<LuImage size={40} />} />
        <span>{sample.label || targets[target]}</span>
      </button>
      {draft && <div className="design-handles" aria-label={t('Công cụ thiết kế')}>
        <button className="btn small" aria-label={t('Kéo thành phần')} {...gesture(false)}><LuMove size={16} /></button>
        <button className="btn small" aria-label={t('Kéo để đổi kích thước')} {...gesture('both')}><LuMaximize2 size={16} /></button>
        <button className="btn small" aria-label={t('Chiều rộng')} {...gesture('width')}>↔</button>
        <button className="btn small" aria-label={t('Chiều cao')} {...gesture('height')}>↕</button>
      </div>}
    </div>
    {!draft ? <button className="btn small" onClick={() => startEditing(map[target] ?? {})}><LuPenLine size={16} /> {t('edit')}</button> : <>
      <div className="row wrap gap-s">
        <button className="btn small" onClick={importImage}>{t('Nhập ảnh')}</button>
        {officialArt && <button className={`btn small official-pick ${draft.official === officialArt.id ? 'on' : ''}`} aria-pressed={draft.official === officialArt.id} onClick={() => change({ official: officialArt.id })}>
          <img src={officialUrl(officialArt.id, 'thumb')} alt="" width={22} height={22} /> {t('Artwork chính thức')}</button>}
        {officialArt && draft.official && draft.blobId && <button className="btn small ghost" onClick={() => change({ official: undefined })}>{t('Dùng lại ảnh của tôi')}</button>}
        <label className="toggle-row"><input type="checkbox" checked={!!draft.lockRatio} onChange={(event: any) => change({ lockRatio: event.target.checked })} /> {t('Khóa tỷ lệ')}</label>
        </div>
      <details className="design-advanced" key={target} open={target.startsWith('card:') || undefined}>
        <summary>{t('Nâng cao')}</summary>
        <div className="stack-s">
      {!!Object.keys(art.assets).length && <Field label={t('Artwork')}><select value="" onChange={(event: any) => void pickAsset(event.target.value)}>
        <option value="">{t('Chọn ảnh từ thư viện')}</option>
        {Object.values(art.assets).map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
      </select></Field>}
      <Field label={t('Tên hiển thị')}><input maxLength={70} value={draft.label ?? ''} onChange={(event: any) => change({ label: event.target.value || undefined })} /></Field>
      {numbers.map(([key, label, min, max]) => <Field key={key} label={label}>
        <input type="number" min={min} max={max} step={key === 'opacity' ? '.05' : '1'} value={draft[key] ?? ''}
          onChange={(event: any) => change({ [key]: event.target.value === '' ? undefined : Math.max(min, Math.min(max, Number(event.target.value))) })} />
      </Field>)}
      <Field label={t('Màu nền')}><input type="color" value={draft.background ?? '#103b31'} onChange={(event: any) => change({ background: event.target.value })} /></Field>
      <Field label={t('Màu viền')}><input type="color" value={draft.border ?? '#d5b477'} onChange={(event: any) => change({ border: event.target.value })} /></Field>
      <label><input type="checkbox" checked={!!draft.glow} onChange={(event: any) => change({ glow: event.target.checked })} /> {t('Ánh sáng')}</label>
      {!required && <label><input type="checkbox" checked={!!draft.hidden} onChange={(event: any) => change({ hidden: event.target.checked })} /> {t('Ẩn mục này')}</label>}
        </div>
      </details>
      <div className="row wrap gap-s">
        <button className="btn small ghost" onClick={() => { remember(draft); setDraft({}); }}>{t('Đặt lại')}</button>
        <button className="btn small ghost" disabled={!history.length} onClick={() => {
          setFuture(items => [...items, draft]);
          setDraft(history.at(-1) ?? {});
          setHistory(items => items.slice(0, -1));
        }}>{t('Hoàn tác')}</button>
        <button className="btn small ghost" disabled={!future.length} onClick={() => {
          setHistory(items => [...items, draft]);
          setDraft(future.at(-1) ?? {});
          setFuture(items => items.slice(0, -1));
        }}>{t('Làm lại')}</button>
        <button className="btn small ghost" onClick={() => setDraft(null)}>{t('cancel')}</button>
        <button className="btn small primary" onClick={async () => { await write({ ...map, [target]: draft }); setDraft(null); }}>{t('save')}</button>
      </div>
    </>}
    {!draft && <>
      <Field label={t('Tên bộ thiết kế')}><input value={presetName} maxLength={80} onChange={(event: any) => setPresetName(event.target.value)} /></Field>
      <button className="btn small" disabled={!presetName.trim() || !Object.keys(map).length} onClick={async () => {
        await saveSettings({ designPresets: [...(settings.designPresets ?? []), { id: uid('design'), name: presetName.trim(), components: map }] });
        setPresetName('');
      }}>{t('Lưu bộ thiết kế trên máy')}</button>
      {!!settings.designPresets?.length && <>
        <Field label={t('Bộ thiết kế đã lưu')}><select value={presetId} onChange={(event: any) => setPresetId(event.target.value)}>
          <option value="">{t('Chọn bộ thiết kế')}</option>
          {settings.designPresets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>
        <button className="btn small" disabled={!preset || busy} onClick={() => preset && write({ ...map, ...preset.components })}>{t('Áp dụng cho phạm vi đã chọn')}</button>
        <button className="btn small" disabled={!preset || busy} onClick={exportPreset}>{t('Xuất bộ thiết kế')}</button>
      </>}
      <button className="btn small" disabled={busy} onClick={importPreset}>{t('Nhập bộ thiết kế')}</button>
    </>}
  </section>;
}
