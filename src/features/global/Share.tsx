import { useState } from 'react';
import type { FoodEntry, Journey, Memory, Pose, Postcard, StoryPage } from '../../db/schema';
import { putMany } from '../../db/idb';
import { defaultJourneySettings } from '../../db/repo';
import { collectAll, entriesOf } from '../../lib/backupIo';
import { remapAsNew, type Dataset } from '../../lib/backup';
import { useArtwork } from "../../ui/art";
import { componentDesign } from '../../lib/design';
import { useApp } from '../../ui/app-context';
import { LayerPreview } from "../../ui/LayerEditor";
import { getArtwork } from '../../lib/artwork';
import { makeShare, parseShare, selectShareData, shareSize, SHARE_LIMIT, type ShareMode, type ShareSelection } from '../../lib/share';
import { t } from '../../lib/i18n';
import { downloadBlob } from '../../lib/util';
import { APP_VERSION } from '../../ui/UpdateNotice';
import { BlobImg, Field, go, PageHeader, pickFiles, useStore, useToast } from '../../ui/core';
import { useJourney } from '../journey/JourneyShell';

const DEFAULT: ShareSelection = { design: true, music: false, itinerary: false, memories: false, storybook: false, poses: false, food: false, postcards: false };

function Preview({ data, size }: { data: Dataset; size: number }) {
  return <div className="card" aria-live="polite">
    <h3>{data.stores.journeys?.[0]?.title}</h3>
    <p>{t('{0} ngày · {1} hoạt động đọc được từ bộ nhớ máy', data.stores.days?.length ?? 0, data.stores.activities?.length ?? 0)}</p>
    <p>{t('{0} tài nguyên · khoảng {1} MB', data.blobs.size, (size / 1024 ** 2).toFixed(2))}</p>
  </div>;
}

export function ShareExport() {
  const { journey } = useJourney();
  const toast = useToast();
  const { settings: global } = useApp();
  const [selected, setSelected] = useState(DEFAULT);
  const [mode, setMode] = useState<ShareMode>('view');
  const [password, setPassword] = useState('');
  const [preview, setPreview] = useState<Dataset | null>(null);
  const [busy, setBusy] = useState(false);
  const options: Record<keyof ShareSelection, string> = {
    design: t('Giao diện'), music: t('Nhạc và danh sách phát'), itinerary: t('Hành trình'),
    memories: t('Memory Book') + ' · ' + t('Gallery') + ' · ' + t('Keepsakes'), storybook: t('Storybook'),
    poses: t('Pose Book'), food: t('Food Passport'), postcards: t('Bưu thiếp'),
  };
  const prepare = async () => {
    setBusy(true);
    try {
      const [source, artwork] = await Promise.all([collectAll(), getArtwork()]);
      const settings = journey.settings;
      const keys = new Set([
        ...Object.keys(global.design ?? {}), ...Object.keys(global.themeDesign?.[settings.theme] ?? {}),
        ...Object.keys(settings.components ?? {}), ...Object.keys(settings.componentOverrides ?? {}),
      ]);
      const design = { ...settings, components: undefined, componentOverrides: Object.fromEntries(
        [...keys].map(key => [key, componentDesign(key, settings, global)]),
      ) };
      setPreview(selectShareData(source, { ...journey, settings: design }, selected, defaultJourneySettings(), artwork.assets));
    } catch (error) { toast((error as Error).message); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const data = await makeShare(preview, mode, APP_VERSION, password || undefined);
      downloadBlob(new Blob([data.slice().buffer], { type: 'application/octet-stream' }), 'chang-journey.changshare');
      setPassword('');
    } catch (error) { toast((error as Error).message); }
    finally { setBusy(false); }
  };
  return <div className="page stack">
    <PageHeader title={t('Chia sẻ cá nhân')} back={`/j/${journey.id}/features`} />
    <p className="small">{t('Gửi đường dẫn ứng dụng cùng tệp .changshare. Đây là bản sao chia sẻ, khác với bản sao lưu.')}</p>
    <p className="small">{t('Tệp bỏ qua ví, thanh toán và két riêng tư. Hãy kiểm tra văn bản và hình ảnh bạn chọn trước khi chia sẻ.')}</p>
    {Object.entries(options).map(([id, label]) => <label key={id}><input type="checkbox" disabled={busy} checked={selected[id as keyof ShareSelection]} onChange={(event: any) => {
      setSelected({ ...selected, [id]: event.target.checked });
      setPreview(null);
    }} /> {label}</label>)}
    <Field label={t('Chế độ của người nhận')}><select value={mode} onChange={(event: any) => setMode(event.target.value)}>
      <option value="view">{t('Chỉ xem')}</option><option value="editable">{t('Bản sao có thể sửa')}</option>
    </select></Field>
    <p className="small muted">{t('Chỉ xem giới hạn chỉnh sửa trong ứng dụng, không chống sao chép. Mọi thay đổi của người nhận chỉ nằm trên máy họ.')}</p>
    <Field label={t('Mật khẩu tệp chia sẻ (tùy chọn)')}><input type="password" autoComplete="new-password" value={password} maxLength={200} onChange={(event: any) => setPassword(event.target.value)} /></Field>
    <button className="btn" disabled={busy} onClick={prepare}>{t('Xem trước')}</button>
    {preview && <>
      <Preview data={preview} size={shareSize(preview)} />
      <button className="btn primary" disabled={busy} onClick={save}>{t('Xuất tệp .changshare')}</button>
    </>}
  </div>;
}

export function ShareImport() {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof parseShare>> | null>(null);
  const [busy, setBusy] = useState(false);
  const inspect = async () => {
    if (!file) return;
    if (file.size > SHARE_LIMIT) { toast(t('Tệp chia sẻ không hợp lệ hoặc vượt giới hạn.')); return; }
    setBusy(true);
    setPreview(null);
    try {
      setPreview(await parseShare(new Uint8Array(await file.arrayBuffer()), password || undefined));
    } catch (error) {
      toast((error as Error).message === 'NEED_SHARE_PASSWORD' ? t('Tệp cần mật khẩu.') : t('Tệp chia sẻ không hợp lệ hoặc mật khẩu không đúng.'));
    } finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const copy = remapAsNew(preview.data, '');
      const journey = copy.stores.journeys![0] as Journey;
      journey.shareMode = preview.mode;
      await putMany(entriesOf(copy), true);
      go(`/j/${journey.id}`);
    } catch (error) { toast((error as Error).message); }
    finally { setBusy(false); }
  };
  return <div className="page theme-global stack">
    <PageHeader title={t('Nhập tệp .changshare')} back="/" />
    <button className="btn" disabled={busy} onClick={async () => {
      const [picked] = await pickFiles('.changshare');
      if (picked) { setFile(picked); setPreview(null); }
    }}>{t('Chọn tệp')}</button>
    {file && <p className="small">{file.name}</p>}
    <Field label={t('Mật khẩu tệp chia sẻ (tùy chọn)')}><input type="password" value={password} maxLength={200} onChange={(event: any) => setPassword(event.target.value)} /></Field>
    <button className="btn" disabled={busy || !file} onClick={inspect}>{t('Xem trước')}</button>
    {preview && <>
      <Preview data={preview.data} size={file?.size ?? 0} />
      <p>{preview.mode === 'view' ? t('Chỉ xem') : t('Bản sao có thể sửa')}</p>
      <button className="btn primary" disabled={busy} onClick={confirm}>{t('Nhập thành bản sao')}</button>
    </>}
  </div>;
}

export function SharedJourney({ tab }: { tab?: string }) {
  const { journey, days, activities, places } = useJourney();
  const memories = useStore<Memory>('memories', journey.id);
  const poses = useStore<Pose>('poses', journey.id);
  const pages = useStore<StoryPage>('storypages', journey.id);
  const food = useStore<FoodEntry>('food', journey.id);
  const postcards = useStore<Postcard>('postcards', journey.id);
  const artwork = useArtwork();
  const base = `/j/${journey.id}`;
  return <div className="page stack">
    <PageHeader title={journey.title} sub={t('Chỉ xem')} back={base} />
    {tab === 'features' && <>
      {!!journey.settings.music?.playlists.length && <button className="btn" onClick={() => go(`${base}/music`)}>{t('Xưởng âm nhạc')}</button>}
      {pages.map(page => <LayerPreview key={page.id} bg={{ assetId: page.bgAssetId, aspect: artwork.assets[page.bgAssetId] ? 1 / artwork.assets[page.bgAssetId].aspect : 1.4 }} layers={page.layers} />)}
      {food.map(item => <article key={item.id} className="card"><h3>{item.dish}</h3><p>{item.place}</p><p>{item.notes}</p>{item.photoBlobIds.map(id => <BlobImg id={id} key={id} className="share-image" />)}</article>)}
      {postcards.map(item => <article key={item.id} className="card">{item.layers ? <LayerPreview bg={{ assetId: item.templateId, aspect: .7 }} layers={item.layers} /> : item.blobId && <BlobImg id={item.blobId} className="share-image" />}<p>{item.message}</p></article>)}
      {memories.map(memory => <article key={memory.id} className="card"><h3>{memory.title}</h3><p>{memory.body}</p>{memory.photoBlobIds.map(id => <BlobImg id={id} key={id} className="share-image" />)}</article>)}
    </>}
    {tab === 'journey' && days.map(day => <article className="card" key={day.id}><h3>{day.title}</h3><p>{day.date}</p>{activities.filter(item => item.dayId === day.id).map(item => <p key={item.id}>{item.start} {item.title}</p>)}</article>)}
    {tab === 'map' && places.map(place => <article className="card" key={place.id}><h3>{place.name}</h3><p>{place.nameZh}</p><p>{place.addressZh}</p></article>)}
    {tab === 'pose' && poses.map(pose => <article className="card" key={pose.id}><h3>{pose.title}</h3><p>{pose.description}</p>{pose.refBlobIds.map(id => <BlobImg id={id} key={id} className="share-image" />)}</article>)}
    {tab === 'wallet' && <p>{t('Tệp chia sẻ không chứa giấy tờ hoặc dữ liệu thanh toán.')}</p>}
  </div>;
}
