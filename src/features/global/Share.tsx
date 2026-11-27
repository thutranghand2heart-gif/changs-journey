import { useState } from 'react';
import type { Attachment, Expense, FoodEntry, Journey, Memory, Pose, Postcard, StoryPage, WalletDoc } from '../../db/schema';
import { putMany } from '../../db/idb';
import { defaultJourneySettings } from '../../db/repo';
import { collectAll, entriesOf } from '../../lib/backupIo';
import { remapAsNew, type Dataset } from '../../lib/backup';
import { useArtwork } from "../../ui/art";
import { componentDesign } from '../../lib/design';
import { useApp } from '../../ui/app-context';
import { LayerPreview } from "../../ui/LayerEditor";
import { getArtwork } from '../../lib/artwork';
import { hasSensitiveShare, makeShare, parseShare, selectShareData, shareSize, SHARE_LIMIT, type ShareMode, type ShareSelection } from '../../lib/share';
import { t } from '../../lib/i18n';
import { downloadBlob } from '../../lib/util';
import { APP_VERSION } from '../../ui/UpdateNotice';
import { BlobImg, Field, go, PageHeader, pickFiles, useBlobUrl, useStore, useToast } from '../../ui/core';
import { useJourney } from '../journey/JourneyShell';

const DEFAULT: ShareSelection = { design: true, music: false, itinerary: false, memories: false, storybook: false, poses: false, food: false, postcards: false, capsules: false };

function Preview({ data, size }: { data: Dataset; size: number }) {
  return <div className="card" aria-live="polite">
    <h3>{data.stores.journeys?.[0]?.title}</h3>
    <p>{t('{0} ngày · {1} hoạt động đọc được từ bộ nhớ máy', data.stores.days?.length ?? 0, data.stores.activities?.length ?? 0)}</p>
    {hasSensitiveShare(data.stores) && <ul>
      {(data.stores.docs ?? []).map(doc => <li key={doc.id}>{doc.title}</li>)}
      {(data.stores.expenses ?? []).map(expense => <li key={expense.id}>{expense.title}</li>)}
      {(data.stores.attachments ?? []).map(att => <li key={att.id}>{att.label}</li>)}
    </ul>}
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
  const [confirmed, setConfirmed] = useState(false);
  const options: Record<Exclude<keyof ShareSelection, "identity" | "tickets" | "payments">, string> = {
    design: t('Giao diện'), music: t('Nhạc và danh sách phát'), itinerary: t('Hành trình'),
    memories: t('Memory Book') + ' · ' + t('Gallery') + ' · ' + t('Keepsakes'), storybook: t('Storybook'),
    capsules: t('Hộp thời gian đã đến ngày mở'), poses: t('Pose Book'), food: t('Food Passport'), postcards: t('Bưu thiếp'),
  };
  const sensitive = Boolean(selected.identity || selected.tickets || selected.payments);
  const prepare = async () => {
    setConfirmed(false);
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
    if (!preview || (sensitive && (!confirmed || password.length < 12))) return;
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
    <p className="small">{t('Mặc định tệp loại trừ ví, thanh toán và két riêng tư. Hãy kiểm tra nội dung đã chọn.')}</p>
    {Object.entries(options).map(([id, label]) => <label key={id}><input type="checkbox" disabled={busy} checked={selected[id as keyof ShareSelection]} onChange={(event: any) => {
      setSelected({ ...selected, [id]: event.target.checked });
      setPreview(null);
    }} /> {label}</label>)}
    <fieldset className="card stack-s">
      <legend>{t('Dữ liệu nhạy cảm tùy chọn')}</legend>
      {([
        ['identity', t('Hồ sơ nhập cảnh và giấy tờ khác')],
        ['tickets', t('Vé, đặt chỗ và mã QR')],
        ['payments', t('Chi phí và biên lai')],
      ] as const).map(([id, label]) => <label key={id}><input type="checkbox" disabled={busy} checked={!!selected[id]} onChange={(event: any) => {
        setSelected({ ...selected, [id]: event.target.checked }); setPreview(null); setConfirmed(false);
      }} /> {label}</label>)}
      {sensitive && <p className="warn-box">{t('Người nhận có thể sao chép nội dung nhạy cảm đã chọn. Cần mật khẩu ít nhất 12 ký tự. Két riêng tư luôn được loại trừ.')}</p>}
    </fieldset>
    <Field label={t('Chế độ của người nhận')}><select value={mode} onChange={(event: any) => setMode(event.target.value)}>
      <option value="view">{t('Chỉ xem')}</option><option value="editable">{t('Bản sao có thể sửa')}</option>
    </select></Field>
    <p className="small muted">{t('Chỉ xem giới hạn chỉnh sửa trong ứng dụng, không chống sao chép. Mọi thay đổi của người nhận chỉ nằm trên máy họ.')}</p>
    <Field label={t('Mật khẩu tệp chia sẻ (tùy chọn)')}><input type="password" autoComplete="new-password" value={password} maxLength={200} onChange={(event: any) => setPassword(event.target.value)} /></Field>
    <button className="btn" disabled={busy} onClick={prepare}>{t('Xem trước')}</button>
    {preview && <>
      <Preview data={preview} size={shareSize(preview)} />
      {sensitive && <label><input type="checkbox" checked={confirmed} onChange={(event: any) => setConfirmed(event.target.checked)} /> {t('Tôi xác nhận chia sẻ các mục nhạy cảm trong bản xem trước.')}</label>}
      <button className="btn primary" disabled={busy || (sensitive && (!confirmed || password.length < 12))} onClick={save}>{t('Xuất tệp .changshare')}</button>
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

export function SharedJourney({ tab, detail }: { tab?: string; detail?: string }) {
  const { journey, days, activities, places } = useJourney();
  const memories = useStore<Memory>('memories', journey.id);
  const poses = useStore<Pose>('poses', journey.id);
  const pages = useStore<StoryPage>('storypages', journey.id);
  const food = useStore<FoodEntry>('food', journey.id);
  const postcards = useStore<Postcard>('postcards', journey.id);
  const docs = useStore<WalletDoc>('docs', journey.id);
  const attachments = useStore<Attachment>('attachments', journey.id);
  const expenses = useStore<Expense>('expenses', journey.id);
  const artwork = useArtwork();
  const base = `/j/${journey.id}`;
  return <div className="page stack">
    <PageHeader title={journey.title} sub={t('Chỉ xem')} back={base} />
    {tab === 'features' && <>
      <div className="seg">
        <button onClick={() => go(`${base}/storybook`)}>{t('Storybook')}</button>
        <button onClick={() => go(`${base}/memories/book`)}>{t('Memory Book')}</button>
        <button onClick={() => go(`${base}/memories/gallery`)}>{t('Gallery')}</button>
        <button onClick={() => go(`${base}/memories/keepsakes`)}>{t('Keepsakes')}</button>
        <button onClick={() => go(`${base}/food`)}>{t('Food Passport')}</button>
        <button onClick={() => go(`${base}/postcards`)}>{t('Bưu thiếp')}</button>
        <button onClick={() => go(`${base}/capsules`)}>{t('Hộp thời gian')}</button>
      </div>
      {journey.settings.countdownStickerBlobId && <button className="btn" onClick={() => go(`${base}/magic`)}>{t('Chuyến bay kỳ diệu của Chang')}</button>}
      {!!(journey.settings.music?.playlists.length || journey.settings.music?.ambience) && <button className="btn" onClick={() => go(`${base}/music`)}>{t('Xưởng âm nhạc')}</button>}
      {pages.map(page => <LayerPreview key={page.id} bg={{ assetId: page.bgAssetId, aspect: artwork.assets[page.bgAssetId] ? 1 / artwork.assets[page.bgAssetId].aspect : 1.4 }} layers={page.layers} />)}
      {food.map(item => <article key={item.id} className="card"><h3>{item.dish}</h3><p>{item.place}</p><p>{item.notes}</p>{item.photoBlobIds.map(id => <BlobImg id={id} key={id} className="share-image" />)}</article>)}
      {postcards.map(item => <article key={item.id} className="card">{item.layers ? <LayerPreview bg={{ assetId: item.templateId, aspect: .7 }} layers={item.layers} /> : item.blobId && <BlobImg id={item.blobId} className="share-image" />}<p>{item.message}</p></article>)}
      {memories.map(memory => <article key={memory.id} className="card"><h3>{memory.title}</h3><p>{memory.body}</p>{memory.photoBlobIds.map(id => <BlobImg id={id} key={id} className="share-image" />)}</article>)}
    </>}
    {tab === 'journey' && days.filter(day => !detail || detail === day.id).map(day => (
      <article className="card stack-s" key={day.id}>
        <h3>{day.title}</h3><p>{day.date} {day.subtitle}</p>{day.notes && <p>{day.notes}</p>}
        {activities.filter(item => item.dayId === day.id).map(item => <div className="card" key={item.id}>
          <b>{item.start} {item.title}</b>
          {item.nameZh && <p lang="zh">{item.nameZh} {item.pinyin}</p>}
          {item.descriptionVi && <p>{item.descriptionVi}</p>}
          {item.notes && <p>{item.notes}</p>}
          {item.photoBlobIds.map(id => <BlobImg id={id} key={id} className="share-image" />)}
        </div>)}
      </article>
    ))}
    {tab === 'map' && places.map(place => <article className="card" key={place.id}><h3>{place.name}</h3><p>{place.nameZh}</p><p>{place.addressZh}</p></article>)}
    {tab === 'pose' && poses.map(pose => <article className="card" key={pose.id}><h3>{pose.title}</h3><p>{pose.description}</p>{[pose.notes, pose.hands, pose.body, pose.camera, pose.framing, pose.lighting].filter(Boolean).map((text, i) => <p key={i}>{text}</p>)}{pose.refBlobIds.map(id => <BlobImg id={id} key={id} className="share-image" />)}</article>)}
    {tab === 'wallet' && (docs.length || expenses.length ? <>
      {docs.map(doc => <article className="card stack-s" key={doc.id}><h3>{doc.title}</h3>
        {attachments.filter(att => doc.attachmentIds?.includes(att.id)).map(att => <SharedAttachment key={att.id} att={att} />)}
      </article>)}
      {expenses.map(expense => <article className="card" key={expense.id}><h3>{expense.title}</h3><p>{expense.payments.map(payment => payment.amount + ' ' + expense.currency).join(' · ')}</p></article>)}
    </> : <p>{t('Tệp chia sẻ không chứa giấy tờ hoặc dữ liệu thanh toán.')}</p>)}
  </div>;
}

function SharedAttachment({ att }: { att: Attachment }) {
  const { url, mime } = useBlobUrl(att.blobId);
  if (!url) return <span>{att.label}</span>;
  return mime?.startsWith('image/') ? <img className="share-image" src={url} alt={att.label} />
    : <a href={url} download={att.fileName}>{att.label}</a>;
}
