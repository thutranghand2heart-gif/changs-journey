import { useApp } from '../../ui/app-context';
import { SeasonalSky } from '../../art/SeasonalSky';
import { useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { endTreePreview, peekTreePreview, startTreePreview } from '../../lib/treePreview';
import type { FoodEntry, Memory, ThemeId, TreeDesign, WalletDoc } from '../../db/schema';
import { saveFileAsBlob, saveSettings, updateJourneySettings } from '../../db/repo';
import { Confirm, Field, go, PageHeader, pickFiles, useBlobUrl, useStore, useToast } from '../../ui/core';
import { useJourney } from '../journey/JourneyShell';
import { search } from '../../lib/search';
import { activeEffects, THEMES, tokensFor } from '../../lib/themes';
import { LanguageList } from '../../ui/Language';
import { t } from '../../lib/i18n';
import { useCt } from '../../ui/contentTx';
import { DesignButton, DesignEditControl, useComponentDesign, FeatureDesignTitle } from '../../ui/design';
import { ComponentStudio } from './ComponentStudio';
import { JourneyTree } from '../../art/TreeArt';
import { ArtIcon, useArtUrl } from '../../ui/art';
import { isOfficialArt, officialName, officialTrees, officialUrl } from '../../lib/officialArt';
import { LuMusic, LuBookHeart, LuImages, LuBookOpen, LuFrame, LuGift, LuPenLine, LuMail, LuHourglass, LuSparkles, LuDownload, LuUtensils, LuReceipt, LuPlane, LuTrainFront, LuCloudSun, LuListChecks, LuLanguages, LuPhone, LuGlobe, LuSearch, LuSnowflake, LuPalette, LuImage, LuLock, LuArchive, LuWifiOff, LuCalendarDays, LuMapPin, LuHeart, LuFileText, LuMove, LuMaximize2 } from 'react-icons/lu';

type Feat = [label: string, path: string, art: string | null, Icon: any];
const SHARED_FEATURES = new Set(['memories/book', 'memories/gallery', 'memories/keepsakes', 'storybook', 'postcards', 'capsules', 'food', 'magic', 'music']);

export function FeatureLibrary({ viewOnly = false }: { viewOnly?: boolean }) {
  const { journey: j } = useJourney();
  const b = `/j/${j.id}`;
  const xmas = j.settings.theme === 'christmas-emerald';
  const groups: [string, Feat[]][] = [
    [t('Kỷ niệm & câu chuyện'), [
      [t('Memory Book'), `${b}/memories/book`, 'memory', LuBookHeart], [t('Gallery'), `${b}/memories/gallery`, 'gallery', LuImages], [t('Storybook'), `${b}/storybook`, 'home', LuBookOpen],
      [t('Khung ảnh kỷ niệm'), `${b}/frames`, null, LuFrame], [t('Keepsakes'), `${b}/memories/keepsakes`, 'keepsakes', LuGift], [t('Viết kỷ niệm'), `${b}/memories/new`, null, LuPenLine],
      [t('Bưu thiếp'), `${b}/postcards`, null, LuMail], [t('Hộp thời gian'), `${b}/capsules`, null, LuHourglass], [t('Trang kết'), `${b}/ending`, null, LuSparkles], [t('Xuất kỷ niệm'), `${b}/export`, null, LuDownload],
    ]],
    [t('Ẩm thực & trải nghiệm'), [[t('Food Passport'), `${b}/food`, 'food', LuUtensils], [t('Ngân sách'), `${b}/budget`, null, LuReceipt]]],
    [t('Hành trang du lịch'), [
      [t('Thẻ nhập cảnh'), `${b}/travel-doc`, 'flight', LuPlane], [t('Di chuyển'), `${b}/transport`, 'train', LuTrainFront], [t('Thời tiết & trang phục'), `${b}/weather`, null, LuCloudSun],
      [t('Checklist'), `${b}/checklist`, null, LuListChecks], [t('Trợ lý ngôn ngữ'), `${b}/language`, null, LuLanguages], [t('Khẩn cấp'), `${b}/emergency`, null, LuPhone],
      [t('Dịch nội dung bạn nhập'), `/translate?j=${j.id}`, null, LuGlobe], [t('Tìm kiếm'), `${b}/search`, null, LuSearch],
    ]],
    [t('Phép màu Giáng sinh'), [[t('Advent · Quả cầu tuyết · Chuyến bay của Chang'), `${b}/magic`, 'advent', LuSnowflake], [t('Giao diện & ảnh nền'), `${b}/appearance`, null, LuPalette], [t('Artwork'), '/artwork', null, LuImage], [t('Xưởng âm nhạc'), `${b}/music`, null, LuMusic]]],
    [t('Riêng tư & bảo vệ'), [[t('Chia sẻ cá nhân'), `${b}/share`, null, LuDownload], [t('Két riêng tư'), '/vault', 'vault', LuLock], [t('Sao lưu & khôi phục'), '/backup', 'backup', LuArchive], [t('Sẵn sàng offline'), `/offline?j=${j.id}`, null, LuWifiOff]]],
  ];
  return (
    <div className="page">
      <PageHeader title={<FeatureDesignTitle target="library" label={t('Thư viện tính năng')} />} back={b} />
      {groups.map(([g, items]) => [g, viewOnly ? items.filter(([, path]) => SHARED_FEATURES.has(path.slice(b.length + 1))) : items] as const)
        .filter(([, items]) => items.length)
        .map(([g, items]) => (
        <section key={g} className="glass-card">
          <h3>{g}</h3>
          <div className="feat-grid">
            {items.map(([l, p, art, Icon]) => (
              <LibraryLink key={p} path={p} id={p.replace(b + '/', '').split('?')[0]} label={l} icon={Icon} art={xmas ? art : null} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function LibraryLink({ path, id, label, icon: Icon, art }: { path: string; id: string; label: string; icon: any; art: string | null }) {
  const { journey } = useJourney();
  const destination = path.startsWith('/j/') ? path : `/j/${journey.id}${path}`;
  const design = useComponentDesign(`library:${id}`);
  const fallback = art ? <span className="feat-ic art"><ArtIcon id={art} size={48} fallback={<Icon size={22} />} /></span> : <span className="feat-ic line" aria-hidden="true"><Icon size={22} strokeWidth={1.6} /></span>;
  return <DesignButton target={`library:${id}`} design={design} className="feat" fallback={fallback} label={label} onClick={() => go(destination)}
    essential={['travel-doc', 'emergency', 'appearance'].includes(id)} />;
}

export function SearchPage() {
  const { journey: j, days, activities, places } = useJourney();
  const food = useStore<FoodEntry>('food', j.id);
  const memories = useStore<Memory>('memories', j.id);
  const docs = useStore<WalletDoc>('docs', j.id);
  const [q, setQ] = useState('');
  const hits = useMemo(() => search({ days, activities, places, food, memories, docs }, q), [q, days, activities, places, food, memories, docs]);
  const open = (h: (typeof hits)[number]) => {
    const b = `/j/${j.id}`;
    if (h.kind === 'activity') go(`${b}/journey/${h.dayId}?a=${h.id}`);
    else if (h.kind === 'day') go(`${b}/journey/${h.id}`);
    else if (h.kind === 'place') go(`${b}/map?p=${h.id}`);
    else if (h.kind === 'food') go(`${b}/food`);
    else if (h.kind === 'memory') go(`${b}/memories/${h.id}`);
    else go(`${b}/wallet?d=${h.id}`);
  };
  const KIND: Record<string, any> = { activity: <LuCalendarDays size={16} />, day: <LuBookOpen size={16} />, place: <LuMapPin size={16} />, food: <LuUtensils size={16} />, memory: <LuHeart size={16} />, document: <LuFileText size={16} /> };
  return (
    <div className="page">
      <PageHeader title={<FeatureDesignTitle target="library:search" label={t('Tìm kiếm')} />} sub={t('Tiếng Việt, chữ Hán, pinyin (có hoặc không dấu)')} back={`/j/${j.id}`} />
      <input className="search-input" autoFocus placeholder={t('Tên địa điểm, chữ Hán hoặc pinyin…')} value={q} onChange={(e: any) => setQ(e.target.value)} aria-label={t('Từ khóa')} />
      <p className="muted xsmall">{t('Nội dung riêng tư và ngày tự do không xuất hiện trong kết quả.')}</p>
      <div className="stack-s">
        {hits.map((h) => (
          <button key={h.kind + h.id} className="list-row glass-card" onClick={() => open(h)}>
            <span className="search-kind" aria-hidden="true">{KIND[h.kind]}</span>
            <span className="grow text-left"><b>{h.title}</b><span className="muted xsmall block">{h.snippet}</span></span>
          </button>
        ))}
        {q && !hits.length && <p className="muted center">{t('Không có kết quả.')}</p>}
      </div>
    </div>
  );
}

export function AppearancePage() {
  const edit = useContext(DesignEditControl);
  const { journey: j } = useJourney();
  const ct = useCt();
  const s = j.settings;
  const set = (patch: Partial<typeof s>) => updateJourneySettings(j.id, patch);
  const [custom, setCustom] = useState(s.customColors ?? { bg: '#1d2b3a', accent: '#e0c38c', card: 'rgba(29,43,58,0.6)', text: '#fdf8f0' });
  return (
    <div className="page">
      <PageHeader title={<FeatureDesignTitle target="library:appearance" label={t('Xưởng thiết kế cá nhân')} />} sub={t('Chỉ áp dụng cho “{0}”', ct('journeys', j, 'title'))} back={`/j/${j.id}`} right={!edit.editing && <button type="button" className="btn small design-mode-toggle" aria-pressed={false} onClick={() => edit.setEditing(true)}><LuPenLine size={15} /> {t('Chỉnh thiết kế')}</button>} />
      <div className="stack studio-groups" data-testid="studio-groups">
        <StudioGroup id="theme" icon="🎨" title={t('Chủ đề & bảng màu')} defaultOpen>
          <Field label={t('Chủ đề')}>
            <div className="theme-picker">
              {(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((k) => (
                <button key={k} className={`theme-chip ${s.theme === k ? 'on' : ''}`} style={{ background: THEMES[k].bg2, color: THEMES[k].text, borderColor: THEMES[k].accent }} onClick={() => set({ theme: k as ThemeId, seasonal: s.seasonal && { ...s.seasonal, hemisphere: undefined } })}>{THEMES[k].deco} {THEMES[k].name}</button>
              ))}
              <button className={`theme-chip ${s.theme === 'custom' ? 'on' : ''}`} onClick={() => set({ theme: 'custom', customColors: custom, seasonal: s.seasonal && { ...s.seasonal, hemisphere: undefined } })}>{t('✨ Tùy chỉnh')}</button>
            </div>
          </Field>
          {s.theme !== 'custom' && <SeasonPalette key={s.theme} />}
          {s.theme === 'custom' && (
            <div className="row gap wrap">
              {(['bg', 'accent', 'text'] as const).map((k) => (
                <Field key={k} label={{ bg: t('Nền'), accent: t('Nhấn'), text: t('Chữ') }[k]}><input type="color" value={custom[k]} onChange={(e: any) => { const c = { ...custom, [k]: e.target.value, card: k === 'bg' ? e.target.value + 'aa' : custom.card }; setCustom(c); set({ customColors: c }); }} /></Field>
              ))}
            </div>
          )}
        </StudioGroup>
        <StudioGroup id="tree" icon="🎄" title={t('Cây thông & artwork')}>
          <TreePlacement />
          <button className="btn small" onClick={() => go('/artwork')}>{t('Artwork (Christmas Collection)')}</button>
        </StudioGroup>
        <StudioGroup id="background" icon="🖼️" title={t('Nền')}>
          <button className="btn" onClick={() => go(`/j/${j.id}/background`)}>{t('🖼️ Ảnh nền cá nhân…')}</button>
          <label className="toggle-row"><input type="checkbox" checked={s.decorations} onChange={(e: any) => set({ decorations: e.target.checked })} /> {' '}{t('Trang trí (tuyết, đèn, hạt vàng)')}</label>
        </StudioGroup>
        <StudioGroup id="season" icon="❄️" title={t('Hiệu ứng mùa')}>
          <SeasonalSettings />
        </StudioGroup>
        <StudioGroup id="components" icon="🧩" title={t('Thẻ nội dung, icon & thành phần')}>
          <ComponentStudio />
          <StickerSettings />
        </StudioGroup>
        <StudioGroup id="type" icon="🔤" title={t('Kiểu chữ & chuyển động')}>
          <Field label={t('Kiểu chữ')}>
            <select value={s.fontStyle} onChange={(e: any) => set({ fontStyle: e.target.value })}><option value="storybook">{t('Storybook (có chân)')}</option><option value="modern">{t('Hiện đại')}</option><option value="handwritten">{t('Viết tay')}</option></select>
          </Field>
          <Field label={t('Hiệu ứng chuyển động')}>
            <select value={s.animations} onChange={(e: any) => set({ animations: e.target.value })}><option value="full">{t('Đầy đủ')}</option><option value="reduced">{t('Nhẹ')}</option><option value="off">{t('Tắt')}</option></select>
          </Field>
          <label className="toggle-row"><input type="checkbox" checked={s.openingAnimation} onChange={(e: any) => set({ openingAnimation: e.target.checked })} /> {' '}{t('Phần mở đầu khi vào chuyến đi')}</label>
          <p className="muted xsmall">{t('Nhạc nền (giai điệu chuông nguyên bản do ứng dụng tự tổng hợp) luôn tắt khi mở ứng dụng và chỉ phát khi bạn bấm nút loa trên Home. Nhạc tự dừng khi đọc phát âm hoặc khi xem giấy tờ.')}</p>
        </StudioGroup>
        <StudioGroup id="language" icon="🌐" title={t('Ngôn ngữ giao diện')}>
          <LanguageList />
          <p className="muted xsmall">{t('Áp dụng cho toàn bộ ứng dụng.')}</p>
        </StudioGroup>
        <button className="btn ghost" onClick={() => go(`/j/${j.id}/edit`)}>{t('✏️ Sửa thông tin chuyến đi')}</button>
      </div>
    </div>
  );
}

/** Collapsible Design Studio group; remembers which groups were open on this device. Automated tests (webdriver) get
 * every group open so each control stays reachable. */
function StudioGroup({ id, icon, title, defaultOpen, children }: { id: string; icon: string; title: string; defaultOpen?: boolean; children: ReactNode }) {
  const key = 'chang.studio.open';
  const read = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch { return {}; } };
  const initial = navigator.webdriver ? true : read()[id] ?? !!defaultOpen;
  return <details className="card studio-group" open={initial} data-group={id} onToggle={(e: any) => {
    try { localStorage.setItem(key, JSON.stringify({ ...read(), [id]: e.currentTarget.open })); } catch { /* private mode */ }
  }}>
    <summary className="studio-summary"><span className="studio-icon" aria-hidden="true">{icon}</span><span className="grow">{title}</span></summary>
    <div className="studio-body stack-s">{children}</div>
  </details>;
}

function SeasonPalette() {
  const { journey } = useJourney();
  const settings = journey.settings;
  const theme = settings.theme;
  if (theme === 'custom') return null;
  const tokens = tokensFor(journey);
  const labels = { bg: t('Nền'), accent: t('Nhấn'), accent2: t('Màu nhấn phụ'), text: t('Chữ'), card: t('Màu thẻ') };
  return <details className="card">
    <summary>{t('Bảng màu chủ đề')}</summary>
    <div className="palette-controls">
      {(Object.keys(labels) as (keyof typeof labels)[]).map(key => (
        <Field key={key} label={labels[key]}><input type="color" value={key === 'bg' ? tokens.bg2 : tokens[key]}
          onChange={(event: any) => updateJourneySettings(journey.id, { themeColors: { ...settings.themeColors, [theme]: {
            ...settings.themeColors?.[theme], [key]: event.target.value,
          } } })} /></Field>
      ))}
    </div>
    <button type="button" className="btn small" onClick={() => {
      const { [theme]: _current, ...remaining } = settings.themeColors ?? {};
      return updateJourneySettings(journey.id, { themeColors: remaining });
    }}>{t('Đặt lại')}</button>
  </details>;
}

function SeasonalSettings() {
  const { journey } = useJourney();
  const config = journey.settings.seasonal;
  const [effect, selectEffect] = useState<'snow' | 'stars' | 'dust' | 'sakura' | 'flamboyant' | 'leaves'>('snow');
  const [preview, setPreview] = useState(false);
  const { reduced } = useApp();
  const layer = config?.effects?.[effect];
  const saveLayer = (patch: Partial<NonNullable<typeof layer>>) => update({ effects: { ...config?.effects, [effect]: { ...layer, ...patch } } });
  const layers = activeEffects(journey.settings.theme, config?.layers);
  const update = (patch: Partial<NonNullable<typeof config>>) => updateJourneySettings(journey.id, { seasonal: { ...config, ...patch } });
  const labels = { snow: t('Tuyết'), stars: t('Sao băng'), dust: t('Bụi sao vàng'), sakura: t('Cánh hoa anh đào'), flamboyant: t('Hoa phượng đỏ'), leaves: t('Lá mùa thu') };
  const ranges = [
    { key: 'density', label: t('Mật độ'), min: .25, max: 2, fallback: 1 },
    { key: 'speed', label: t('Tốc độ'), min: .4, max: 2, fallback: 1 },
    { key: 'size', label: t('Kích thước'), min: .5, max: 2, fallback: 1 },
    { key: 'wind', label: t('Hướng gió'), min: -2, max: 2, fallback: 0 },
    { key: 'opacity', label: t('Độ trong suốt'), min: .1, max: 1, fallback: 1 },
  ] as const;
  return <section className="card stack-s">
    <h4>{t('Hiệu ứng theo mùa')}</h4>
    <Field label={t('Chọn mùa theo ngày')}><select value={config?.hemisphere ?? ''} onChange={(e: any) => update({ hemisphere: e.target.value || undefined })}>
      <option value="">{t('Thủ công')}</option>
      <option value="north">{t('Bán cầu Bắc')}</option>
      <option value="south">{t('Bán cầu Nam')}</option>
    </select></Field>
    {Object.entries(labels).map(([key, label]) => {
      const effect = key as keyof typeof labels;
      return <label className="toggle-row" key={effect}><input type="checkbox" checked={layers[effect]} onChange={(e: any) => update({ layers: { ...config?.layers, [effect]: e.target.checked } })} /> {label}</label>;
    })}
    <Field label={t('Lớp hiệu ứng')}><select value={effect} onChange={(e: any) => selectEffect(e.target.value)}>
      {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></Field>
    <Field label={t('Phạm vi áp dụng')}><select value={layer?.scope ?? 'journey'} onChange={(e: any) => saveLayer({ scope: e.target.value })}>
      <option value="home">{t('home')}</option><option value="tabs">{t('Năm tab chính')}</option><option value="journey">{t('Nền toàn chuyến đi')}</option>
    </select></Field>
    {ranges.map(({ key, label, min, max, fallback }) => <Field key={key} label={label}>
      <input type="range" min={min} max={max} step=".05" value={layer?.[key] ?? (key === 'opacity' ? undefined : config?.[key]) ?? fallback} onChange={(e: any) => saveLayer({ [key]: Number(e.target.value) })} />
    </Field>)}
    <button className="btn small" disabled={reduced} onClick={() => setPreview(!preview)}>{preview ? t('close') : t('Xem trước')}</button>
    {preview && !reduced && <SeasonalSky settings={journey.settings} economy preview />}
  </section>;
}

/** Personal countdown sleigh sticker: imported from the device, stored as the original file in IndexedDB only. */
function StickerSettings() {
  const { journey: j } = useJourney();
  const toast = useToast();
  const id = j.settings.countdownStickerBlobId;
  const { url } = useBlobUrl(id);
  const [del, setDel] = useState(false);
  const pick = async () => {
    const [f] = await pickFiles('image/png,image/webp,image/*');
    if (!f) return;
    const rec = await saveFileAsBlob(f, f.name, j.id); // original bytes, unchanged
    await updateJourneySettings(j.id, { countdownStickerBlobId: rec.id });
    toast(t('Đã lưu nhãn dán trên máy này'));
  };
  return (
    <section className="card" data-testid="sticker-settings">
      <h4>{t('🛷 Nhãn dán đếm ngược')}</h4>
      <p className="muted xsmall">{t('Ảnh PNG nền trong suốt dùng làm nút kéo của thanh đếm ngược. Ảnh giữ nguyên như bạn nhập, chỉ lưu trên máy (có trong bản sao lưu), không tải lên đâu cả.')}</p>
      {url && <div className="sticker-preview"><img src={url} alt="" /></div>}
      <div className="row gap-s wrap">
        <button className="btn small" data-testid="sticker-import" onClick={pick}>{id ? t('Thay ảnh') : t('Nhập ảnh')}</button>
        {id && <button className="btn small ghost" onClick={() => setDel(true)}>{t('Gỡ ảnh')}</button>}
      </div>
      <Field label={t('Kích thước')}><input type="range" min=".5" max="1.4" step=".05" value={j.settings.stickerScale ?? 1} onChange={(e: any) => void updateJourneySettings(j.id, { stickerScale: Number(e.target.value) })} /></Field>
      <Field label={t('Độ trong suốt')}><input type="range" min=".15" max="1" step=".05" value={j.settings.stickerOpacity ?? 1} onChange={(e: any) => void updateJourneySettings(j.id, { stickerOpacity: Number(e.target.value) })} /></Field>
      <button className="btn small ghost" onClick={() => updateJourneySettings(j.id, { stickerScale: undefined, stickerOpacity: undefined })}>{t('Đặt lại')}</button>
      <Confirm open={del} title={t('Gỡ nhãn dán?')} body={t('Thanh đếm ngược sẽ dùng hình mặc định.')} onConfirm={async () => { await updateJourneySettings(j.id, { countdownStickerBlobId: undefined }); }} onClose={() => setDel(false)} />
    </section>
  );
}

/** Which tree artwork this trip shows (V1.4.2). Choosing an official tree never deletes the trip's own image. */
function TreeSource({ draft, onPick }: { draft: TreeDesign; onPick: (patch: Partial<TreeDesign>) => void }) {
  const { settings: global } = useApp();
  const pack = useArtUrl('tree', 'thumb');
  const { url: own } = useBlobUrl(draft.blobId);
  const current = isOfficialArt(draft.official) ? draft.official : draft.official === 'pack' ? 'pack' : draft.blobId ? 'own' : 'default';
  const options: { key: string; label: string; thumb: string | null; patch: Partial<TreeDesign> }[] = [
    ...officialTrees().map(art => ({ key: art.id, label: officialName(art.id), thumb: officialUrl(art.id, 'thumb'), patch: { official: art.id } })),
    { key: 'pack', label: pack ? t('Cây thông trong bộ sưu tập của bạn') : t('Cây thông vẽ sẵn'), thumb: pack, patch: { official: 'pack' } },
    ...(draft.blobId ? [{ key: 'own', label: t('Ảnh bạn đã nhập'), thumb: own, patch: { official: undefined } }] : []),
  ];
  return <div className="stack-s tree-source">
    <p className="small"><b>{t('Artwork cây thông')}</b>{current === 'default' && <span className="muted"> · {t('đang dùng mặc định')}</span>}</p>
    <div className="tree-source-grid" role="radiogroup" aria-label={t('Artwork cây thông')}>
      {options.map(option => <button key={option.key} type="button" role="radio" aria-checked={current === option.key} className={`tree-source-pick ${current === option.key ? 'on' : ''}`} onClick={() => onPick(option.patch)}>
        {option.thumb ? <img src={option.thumb} alt="" draggable={false} /> : <span className="tree-source-ph">🎄</span>}
        <span>{option.label}</span>
      </button>)}
    </div>
    <label className="toggle-row small"><input type="checkbox" checked={global?.christmasTree === 'tree-wanderlust'} onChange={(e: any) => saveSettings({ christmasTree: e.target.checked ? 'tree-wanderlust' : undefined })} /> {t('Dùng Tree of Wanderlust làm cây mặc định cho chủ đề Christmas (chuyến đi chưa chọn cây riêng)')}</label>
  </div>;
}

/**
 * Tree artwork editor (V1.4.1). Draft edits stay in the preview until Lưu; Hủy drops them; Hoàn tác walks back one step at a
 * time; Đặt lại returns to the theme default. The preview shows either the whole artwork or a phone-shaped simulation of the
 * chosen display mode, and can hide its own controls.
 */
function TreePlacement() {
  const { journey: j } = useJourney();
  const toast = useToast();
  // coming back from "Xem thử trên Trang chủ" → "Chỉnh tiếp" resumes the previewed draft
  const [draft, setDraftState] = useState<TreeDesign | null>(() => peekTreePreview(j.id) ?? null);
  const [history, setHistory] = useState<TreeDesign[]>([]);
  const [view, setView] = useState<'whole' | 'screen'>('screen');
  const [bare, setBare] = useState(false);
  const committed = j.settings.treeArt ?? {};
  const gesture = useRef<{ pointers: Map<number, { x: number; y: number }>; start: TreeDesign; dist?: number; origin?: { x: number; y: number } } | null>(null);
  const resize = useRef<{ x: number; y: number; value: TreeDesign } | null>(null);
  const push = (value: TreeDesign) => setHistory(list => [...list.slice(-30), value]);
  const setDraft = (next: TreeDesign | null) => setDraftState(next);
  const update = (patch: Partial<TreeDesign>) => {
    if (!draft) return;
    push(draft);
    setDraft({ ...draft, ...patch });
  };
  const clampPos = (value: number) => Math.max(-70, Math.min(70, Math.round(value)));
  const clampSize = (value: number) => Math.min(1.6, Math.max(.5, Math.round(value * 100) / 100));
  const setWidth = (base: TreeDesign, scale: number) => {
    const w = base.scale ?? 1, h = base.heightScale ?? 1;
    return { ...base, scale: clampSize(scale), heightScale: base.locked === false ? h : clampSize(h * clampSize(scale) / w) };
  };
  const setHeight = (base: TreeDesign, heightScale: number) => {
    const w = base.scale ?? 1, h = base.heightScale ?? 1;
    return { ...base, heightScale: clampSize(heightScale), scale: base.locked === false ? w : clampSize(w * clampSize(heightScale) / h) };
  };
  const image = async () => {
    const [file] = await pickFiles('image/png,image/jpeg,image/webp,image/gif');
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      const blob = await saveFileAsBlob(file, file.name, j.id);
      update({ blobId: blob.id, official: undefined });
    } catch {
      toast(t('Không đọc được ảnh.'));
    }
  };
  const pct = (value: number | undefined, base = 1) => `${Math.round((value ?? base) * 100)}%`;
  const mode = draft?.placement;
  const preview = draft && { ...j, settings: { ...j.settings, treeArt: { ...draft, placement: 'hero' as const } } };
  return (
    <section className="card stack-s" data-testid="tree-placement">
      <h4>{t('🎄 Cây thông trên trang chủ')}</h4>
      {/* V1.4.7: three presets. Nothing changes until the user looks at the result on the real Trip Home and taps Lưu. */}
      {!draft && <div className="tree-presets" data-testid="tree-presets">
        {([
          ['hero', t('Christmas Hero'), t('Cây trong phần đầu Trang chủ, tiêu đề có vùng riêng, cuộn cùng Hero rồi chuyển dần sang nền emerald.')],
          ['fixed', t('Nền Giáng sinh cố định'), t('Cây đứng yên ở Trang chủ khi cuộn, mờ dần sau nội dung để chữ dễ đọc.')],
          ['journey', t('Nền xuyên suốt chuyến đi'), t('Cây hiện mờ trên mọi màn hình của chuyến đi; ẩn ở giấy tờ, QR và thẻ nhập cảnh.')],
        ] as const).map(([placement, title, desc]) => {
          const active = (committed.placement ?? 'hero') === placement;
          return <div key={placement} className={`tree-preset ${active ? 'on' : ''}`} data-preset={placement}>
            <div className="grow"><p className="tree-preset-title">{title}{active && <span className="tree-preset-badge">{t('Đang dùng')}</span>}</p><p className="xsmall muted">{desc}</p></div>
            {!active && <button className="btn small" data-testid={`tree-preset-${placement}`} onClick={() => { startTreePreview(j.id, { ...committed, placement }); go(`/j/${j.id}`); }}>{t('Xem thử')}</button>}
          </div>;
        })}
      </div>}
      {!draft ? <button className="btn small" onClick={() => { setHistory([]); setDraft(committed); }}><LuPenLine size={16} /> {t('edit')}</button> : <>
        <div className="seg tree-view-seg" role="group" aria-label={t('Khung xem trước')}>
          <button className={view === 'screen' ? 'on' : ''} aria-pressed={view === 'screen'} onClick={() => setView('screen')}>{t('Mô phỏng màn hình')}</button>
          <button className={view === 'whole' ? 'on' : ''} aria-pressed={view === 'whole'} onClick={() => setView('whole')}>{t('Toàn bộ artwork')}</button>
          <button className={bare ? 'on' : ''} aria-pressed={bare} onClick={() => setBare(!bare)}>{t('Ẩn công cụ')}</button>
        </div>
        <div className={`tree-design-preview tree-preview-${view} tree-mode-${mode ?? 'default'} ${bare ? 'is-bare' : ''}`}
          style={{ ['--tree-scale' as any]: draft.scale ?? 1 }}
          onPointerDown={(event: PointerEvent) => {
            if ((event.target as HTMLElement).closest('button')) return;
            (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
            const g: NonNullable<typeof gesture.current> = gesture.current ?? { pointers: new Map(), start: draft };
            g.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (g.pointers.size === 1) { push(draft); g.start = draft; g.origin = { x: event.clientX, y: event.clientY }; g.dist = undefined; }
            if (g.pointers.size === 2) { const [a, b] = [...g.pointers.values()]; g.dist = Math.hypot(a.x - b.x, a.y - b.y); g.start = draft; }
            gesture.current = g;
          }}
          onPointerMove={(event: PointerEvent) => {
            const g = gesture.current;
            if (!g || !g.pointers.has(event.pointerId)) return;
            g.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (g.pointers.size >= 2 && g.dist) {
              const [a, b] = [...g.pointers.values()];
              setDraft(setWidth(g.start, (g.start.scale ?? 1) * Math.hypot(a.x - b.x, a.y - b.y) / g.dist));
            } else if (g.origin) {
              setDraft({ ...g.start, dx: clampPos((g.start.dx ?? 0) + (event.clientX - g.origin.x) / 2), dy: clampPos((g.start.dy ?? 0) + (event.clientY - g.origin.y) / 2) });
            }
          }}
          onPointerUp={(event: PointerEvent) => { gesture.current?.pointers.delete(event.pointerId); if (!gesture.current?.pointers.size) gesture.current = null; }}
          onPointerCancel={() => { gesture.current = null; }}>
          <div className="tree-preview-frame">
            {view === 'screen' && <div className="tree-preview-phone-ui" aria-hidden="true"><span /><span /><span /></div>}
            <div className="tree-preview-art" style={{ transform: `scaleX(${draft.scale ?? 1})` }}>
              {mode !== 'none' && preview && <JourneyTree journey={preview} animate={false} lights={false} />}
              {mode === 'none' && <p className="muted small">{t('Đã ẩn artwork')}</p>}
            </div>
            {!bare && <i className="tree-preview-bounds" aria-hidden="true" />}
          </div>
          {!bare && <button className="btn small tree-move" aria-label={t('Kéo cây thông')} onPointerDown={(event: PointerEvent) => {
            event.stopPropagation();
            (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
            push(draft);
            gesture.current = { pointers: new Map([[event.pointerId, { x: event.clientX, y: event.clientY }]]), start: draft, origin: { x: event.clientX, y: event.clientY } };
          }} onPointerMove={(event: PointerEvent) => {
            const g = gesture.current;
            if (!g?.origin) return;
            setDraft({ ...g.start, dx: clampPos((g.start.dx ?? 0) + (event.clientX - g.origin.x) / 2), dy: clampPos((g.start.dy ?? 0) + (event.clientY - g.origin.y) / 2) });
          }} onPointerUp={() => { gesture.current = null; }} onPointerCancel={() => { gesture.current = null; }}><LuMove size={16} /></button>}
          {!bare && <button className="btn small tree-resize" aria-label={t('Kéo để đổi kích thước')} onPointerDown={(event: PointerEvent) => {
            event.stopPropagation();
            (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
            push(draft);
            resize.current = { x: event.clientX, y: event.clientY, value: draft };
          }} onPointerMove={(event: PointerEvent) => {
            const start = resize.current;
            if (!start) return;
            const w = setWidth(start.value, (start.value.scale ?? 1) + (event.clientX - start.x) / 120);
            setDraft(start.value.locked === false ? setHeight(w, (start.value.heightScale ?? 1) + (event.clientY - start.y) / 120) : w);
          }} onPointerUp={() => { resize.current = null; }} onPointerCancel={() => { resize.current = null; }}><LuMaximize2 size={15} /></button>}
        </div>
        <p className="xsmall muted">{t('Kéo một ngón để di chuyển, chụm hai ngón để phóng to/thu nhỏ, kéo tay nắm góc để đổi kích thước.')}</p>
        <TreeSource draft={draft} onPick={patch => update(patch)} />
        <Field label={t('Vị trí hiển thị')}><select value={draft.placement ?? ''} onChange={(e: any) => update({ placement: e.target.value || undefined })}>
          <option value="">{t('Mặc định')}</option>
          <option value="hero">{t('Chỉ phần đầu trang chủ')}</option>
          <option value="journey">{t('Nền cố định toàn chuyến đi')}</option>
          <option value="home">{t('Cuộn cùng nội dung')}</option>
          <option value="none">{t('Ẩn artwork')}</option>
          <option value="fixed">{t('Cố định ở trang chủ')}</option>
        </select></Field>
        <Field label={t('Thứ tự hiển thị')}><select value={draft.layer ?? 'back'} onChange={(e: any) => update({ layer: e.target.value })}>
          <option value="back">{t('Sau hiệu ứng')}</option><option value="front">{t('Trước hiệu ứng')}</option>
        </select></Field>
        <h5 className="tree-group">{t('Kích thước')}</h5>
        <label className="toggle-row"><input type="checkbox" checked={draft.locked !== false} onChange={(e: any) => update({ locked: e.target.checked })} /> {t('Khóa tỷ lệ')}</label>
        <Field label={`${t('Chiều rộng')} · ${pct(draft.scale)}`}><input type="range" min=".5" max="1.6" step=".05" value={draft.scale ?? 1} onChange={(e: any) => { push(draft); setDraft(setWidth(draft, Number(e.target.value))); }} /></Field>
        <Field label={`${t('Chiều cao')} · ${pct(draft.heightScale)}`}><input type="range" min=".5" max="1.6" step=".05" value={draft.heightScale ?? 1} onChange={(e: any) => { push(draft); setDraft(setHeight(draft, Number(e.target.value))); }} /></Field>
        <h5 className="tree-group">{t('Vị trí')}</h5>
        <Field label={`${t('Vị trí ngang')} · ${draft.dx ?? 0}%`}><input type="range" min="-70" max="70" value={draft.dx ?? 0} onChange={(e: any) => update({ dx: Number(e.target.value) })} /></Field>
        <Field label={`${t('Vị trí dọc')} · ${draft.dy ?? 0}%`}><input type="range" min="-70" max="70" value={draft.dy ?? 0} onChange={(e: any) => update({ dy: Number(e.target.value) })} /></Field>
        <Field label={`${t('Độ trong suốt')} · ${pct(draft.opacity)}`}><input type="range" min=".15" max="1" step=".05" value={draft.opacity ?? 1} onChange={(e: any) => update({ opacity: Number(e.target.value) })} /></Field>
        <div className="tree-actions">
          <button className="btn small" onClick={image}>{t('Nhập ảnh của bạn')}</button>
          <button className="btn small ghost" onClick={() => { push(draft); setDraft({}); }}>{t('Đặt lại')}</button>
          <button className="btn small ghost" disabled={!history.length} onClick={() => { setDraft(history[history.length - 1]); setHistory(history.slice(0, -1)); }}>{t('Hoàn tác')}</button>
          <button className="btn small ghost" onClick={() => { endTreePreview(); setDraft(null); }}>{t('cancel')}</button>
          <button className="btn small" data-testid="tree-live-preview" onClick={() => { startTreePreview(j.id, draft); go(`/j/${j.id}`); }}>{t('Xem thử trên Trang chủ')}</button>
          <button className="btn small primary" onClick={async () => {
            await updateJourneySettings(j.id, { treeArt: draft });
            endTreePreview();
            setDraft(null);
            toast(t('Đã lưu cây thông.'), 'ok');
          }}>{t('save')}</button>
        </div>
      </>}
    </section>
  );
}
