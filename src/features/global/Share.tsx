import { FeatureDesignTitle } from '../../ui/design';
import { useEffect, useState } from 'react';
import type { Attachment, Expense, Journey, WalletDoc } from '../../db/schema';
import { putMany } from '../../db/idb';
import { defaultJourneySettings } from '../../db/repo';
import { collectAll, entriesOf } from '../../lib/backupIo';
import { remapAsNew, type Dataset } from '../../lib/backup';
import { componentDesign } from '../../lib/design';
import { useApp } from '../../ui/app-context';
import { getArtwork } from '../../lib/artwork';
import { hasSensitiveShare, makeShare, parseShare, selectShareData, shareSize, SHARE_LIMIT, withVaultItems, type ShareMode, type ShareSelection } from '../../lib/share';
import { onVault, readPrivateDoc, readPrivateMemory, vaultUnlocked } from '../../lib/vault';
import { t } from '../../lib/i18n';
import { downloadBlob } from '../../lib/util';
import { APP_VERSION } from '../../ui/UpdateNotice';
import { Field, go, PageHeader, pickFiles, useBlobUrl, useStore, useToast } from '../../ui/core';
import { useJourney } from '../journey/JourneyShell';
import { Tx } from '../../ui/contentTx';

const DEFAULT: ShareSelection = { design: true, music: false, itinerary: false, memories: false, storybook: false, poses: false, food: false, postcards: false, capsules: false, checklist: false, privateDays: false, vaultIds: [] };
/** "Everything that is not sensitive" — the sensitive groups and vault items always stay a separate, explicit choice. */
const ALL_PLAIN: Partial<ShareSelection> = { design: true, music: true, itinerary: true, memories: true, storybook: true, poses: true, food: true, postcards: true, capsules: true, checklist: true, privateDays: true };

/** Full inventory of what is inside the file, group by group, so nothing leaves the device unseen. */
function Preview({ data, size }: { data: Dataset; size: number }) {
  const st = data.stores;
  const j = st.journeys?.[0];
  const count = (store: keyof typeof st) => (st[store] ?? []).length;
  const kinds = (data.stores.blobs ?? []).reduce((acc: Record<string, number>, row: any) => {
    const kind = String(row.mime ?? '').split('/')[0];
    acc[kind] = (acc[kind] ?? 0) + 1; return acc;
  }, {});
  const rows: [string, number | string][] = [
    [t('Ngày'), count('days')], [t('Hoạt động'), count('activities')], [t('Địa điểm'), count('places')],
    [t('Checklist'), count('checklist')], [t('Kỷ niệm'), count('memories')], [t('Storybook'), count('storypages')],
    [t('Bưu thiếp'), count('postcards')], [t('Pose Book'), count('poses')], [t('Food Passport'), count('food')],
    [t('Hộp thời gian'), count('capsules')], [t('Giấy tờ'), count('docs')], [t('Tệp đính kèm'), count('attachments')],
    [t('Chi phí'), count('expenses')], [t('Bản dịch'), count('translations')],
    [t('Ảnh'), kinds.image ?? 0], [t('Video'), kinds.video ?? 0], [t('Nhạc'), kinds.audio ?? 0], [t('PDF'), kinds.application ?? 0],
  ];
  const fromVault = [...(st.memories ?? []), ...(st.docs ?? [])].filter((row: any) => row.sharedFromVault);
  return <div className="card share-preview" aria-live="polite" data-testid="share-preview">
    <h3>{j?.title}</h3>
    <dl className="share-inventory">{rows.filter(([, n]) => n).map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}</dl>
    {(j?.travelCard || j?.hotel) && <p className="small">✓ {t('Thẻ nhập cảnh')} · {t('Thông tin khách sạn')}</p>}
    {j?.settings?.sharedDesign && <p className="small">✓ {t('Giao diện')} · {t('Cây thông')} · {t('Hiệu ứng mùa')} · {t('Sticker')}</p>}
    {hasSensitiveShare(st) && <details className="small" open>
      <summary>{t('Mục nhạy cảm trong tệp')}</summary>
      <ul>
        {(st.docs ?? []).map(doc => <li key={doc.id}>{doc.title}{(doc as any).sharedFromVault ? ' 🔒' : ''}</li>)}
        {(st.expenses ?? []).map(expense => <li key={expense.id}>{expense.title}</li>)}
        {(st.attachments ?? []).map(att => <li key={att.id}>{att.label}</li>)}
        {(st.memories ?? []).filter((row: any) => row.sharedFromVault).map(row => <li key={row.id}>{row.title} 🔒</li>)}
      </ul>
    </details>}
    {fromVault.length > 0 && <p className="warn-box small">{t('{0} mục từ Két riêng tư sẽ được giải mã và nằm trong tệp (được bảo vệ bằng mật khẩu tệp). Trên máy người nhận, chúng không còn được Két của bạn bảo vệ.', fromVault.length)}</p>}
    <p>{t('{0} tài nguyên · khoảng {1} MB', data.blobs.size, (size / 1024 ** 2).toFixed(2))}</p>
  </div>;
}

/** Vault items the owner can pick one by one (needs the vault unlocked to read and decrypt them). */
function VaultPicker({ journeyId, value, onChange }: { journeyId: string; value: string[]; onChange: (ids: string[]) => void }) {
  const memories = useStore<any>('memories', journeyId).filter(row => row.privacy !== 'normal' || row.encrypted);
  const docs = useStore<any>('docs', journeyId).filter(row => row.encrypted || row.privacy !== 'normal');
  const [open, setOpen] = useState(vaultUnlocked());
  useEffect(() => onVault(() => setOpen(vaultUnlocked())), []);
  const items = [...memories.map(row => ({ id: row.id, label: t('Kỷ niệm riêng tư') })), ...docs.map(row => ({ id: row.id, label: t('Giấy tờ riêng tư') }))];
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) return;
    let alive = true;
    (async () => {
      const out: Record<string, string> = {};
      for (const row of memories) { try { out[row.id] = (await readPrivateMemory(row)).title || t('Không tiêu đề'); } catch { /* locked */ } }
      for (const row of docs) { try { out[row.id] = (await readPrivateDoc(row)).title || t('Không tiêu đề'); } catch { /* locked */ } }
      if (alive) setNames(out);
    })();
    return () => { alive = false; };
  }, [open, memories.length, docs.length]);
  if (!items.length) return null;
  return <fieldset className="card stack-s" data-testid="share-vault">
    <legend>{t('Két riêng tư (chọn từng mục)')}</legend>
    {!open ? <p className="small muted">{t('Mở khóa Két riêng tư để xem và chọn từng mục. Khóa của Két không bao giờ nằm trong tệp.')} <button className="link-btn" onClick={() => go('/vault')}>{t('Mở Két')}</button></p>
      : items.map(item => <label key={item.id}><input type="checkbox" checked={value.includes(item.id)} onChange={(e: any) => onChange(e.target.checked ? [...value, item.id] : value.filter(id => id !== item.id))} /> {names[item.id] ?? '…'} <span className="xsmall muted">· {item.label}</span></label>)}
  </fieldset>;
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
  const options: Record<Exclude<keyof ShareSelection, "identity" | "tickets" | "payments" | "vaultIds">, string> = {
    design: t('Giao diện'), music: t('Nhạc và danh sách phát'), itinerary: t('Hành trình'),
    privateDays: t('Kể cả ngày riêng tư / ngày tự do'), checklist: t('Checklist'),
    memories: t('Memory Book') + ' · ' + t('Gallery') + ' · ' + t('Keepsakes'), storybook: t('Storybook'),
    capsules: t('Hộp thời gian đã đến ngày mở'), poses: t('Pose Book'), food: t('Food Passport'), postcards: t('Bưu thiếp'),
  };
  const vaultIds = selected.vaultIds ?? [];
  const sensitive = Boolean(selected.identity || selected.tickets || selected.payments || vaultIds.length);
  const [vaultConfirmed, setVaultConfirmed] = useState(false);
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
      const withVault = await withVaultItems(source, journey.id, vaultIds);
      setPreview(selectShareData(withVault, { ...journey, settings: design }, selected, defaultJourneySettings(), artwork.assets));
    } catch (error) { toast((error as Error).message); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!preview || (sensitive && (!confirmed || password.length < 12)) || (vaultIds.length && !vaultConfirmed)) return;
    setBusy(true);
    try {
      const data = await makeShare(preview, mode, APP_VERSION, password || undefined);
      downloadBlob(new Blob([data.slice().buffer], { type: 'application/octet-stream' }), 'chang-journey.changshare');
      setPassword('');
    } catch (error) { toast((error as Error).message); }
    finally { setBusy(false); }
  };
  return <div className="page stack">
    <PageHeader title={<FeatureDesignTitle target="library:share" label={t('Chia sẻ cá nhân')} />} back={`/j/${journey.id}/features`} />
    <p className="small">{t('Gửi đường dẫn ứng dụng cùng tệp .changshare. Đây là bản sao chia sẻ, khác với bản sao lưu.')}</p>
    <RecipientLink />
    <p className="small">{t('Mặc định tệp loại trừ ví, thanh toán và két riêng tư. Hãy kiểm tra nội dung đã chọn.')}</p>
    <button className="btn small" data-testid="share-select-all" onClick={() => { setSelected({ ...selected, ...ALL_PLAIN }); setPreview(null); }}>{t('Chọn tất cả nội dung không nhạy cảm')}</button>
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
      {sensitive && <p className="warn-box">{t('Người nhận có thể sao chép nội dung nhạy cảm đã chọn. Cần mật khẩu ít nhất 12 ký tự. Tệp được mã hóa AES-GCM; mật khẩu, khóa Két và khóa bảo mật của bạn không bao giờ nằm trong tệp.')}</p>}
    </fieldset>
    <VaultPicker journeyId={journey.id} value={vaultIds} onChange={ids => { setSelected({ ...selected, vaultIds: ids }); setPreview(null); setVaultConfirmed(false); }} />
    <Field label={t('Chế độ của người nhận')}><select value={mode} onChange={(event: any) => setMode(event.target.value)}>
      <option value="view">{t('Chỉ xem')}</option><option value="editable">{t('Bản sao có thể sửa')}</option>
    </select></Field>
    <p className="small muted">{t('Chỉ xem giới hạn chỉnh sửa trong ứng dụng, không chống sao chép. Mọi thay đổi của người nhận chỉ nằm trên máy họ.')}</p>
    <Field label={t('Mật khẩu tệp chia sẻ (tùy chọn)')}><input type="password" autoComplete="new-password" value={password} maxLength={200} onChange={(event: any) => setPassword(event.target.value)} /></Field>
    <button className="btn" disabled={busy} onClick={prepare}>{t('Xem trước')}</button>
    {preview && <>
      <Preview data={preview} size={shareSize(preview)} />
      {sensitive && <label><input type="checkbox" checked={confirmed} onChange={(event: any) => setConfirmed(event.target.checked)} /> {t('Tôi xác nhận chia sẻ các mục nhạy cảm trong bản xem trước.')}</label>}
      {vaultIds.length > 0 && <label><input type="checkbox" checked={vaultConfirmed} data-testid="share-vault-confirm" onChange={(event: any) => setVaultConfirmed(event.target.checked)} /> {t('Tôi xác nhận giải mã và chia sẻ các mục đã chọn từ Két riêng tư.')}</label>}
      {sensitive && password.length < 12 && <p className="small warn-box">{t('Hãy đặt mật khẩu tệp chia sẻ ít nhất 12 ký tự.')}</p>}
      <button className="btn primary" disabled={busy || (sensitive && (!confirmed || password.length < 12)) || (vaultIds.length > 0 && !vaultConfirmed)} onClick={save}>{t('Xuất tệp .changshare')}</button>
    </>}
  </div>;
}

export function ShareImport() {
  const toast = useToast();
  const [current, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof parseShare>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [needPassword, setNeedPassword] = useState(false);
  const inspect = async (picked?: File) => {
    const file = picked ?? current;
    if (!file) return;
    if (file.size > SHARE_LIMIT) { toast(t('Tệp chia sẻ không hợp lệ hoặc vượt giới hạn.')); return; }
    setBusy(true);
    setPreview(null);
    try {
      setPreview(await parseShare(new Uint8Array(await file.arrayBuffer()), password || undefined));
    } catch (error) {
      const message = (error as Error).message;
      if (message === 'NEED_SHARE_PASSWORD') { setNeedPassword(true); toast(t('Hãy nhập mật khẩu người chia sẻ đã gửi cho bạn.')); }
      else if (message === 'SHARE_FROM_NEWER_APP') toast(t('Tệp được tạo bằng phiên bản ứng dụng mới hơn. Hãy đóng hẳn ứng dụng, mở lại để cập nhật rồi nhập lại.'));
      else toast(password ? t('Mật khẩu không đúng hoặc tệp đã bị hỏng. Các chuyến đi đã nhập trước đó vẫn giữ nguyên.') : t('Đây không phải tệp chia sẻ hợp lệ. Các chuyến đi đã nhập trước đó vẫn giữ nguyên.'));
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
    <p className="small muted">{t('Chọn tệp .changshare người chia sẻ đã gửi cho bạn (ví dụ đã lưu từ WeChat vào ứng dụng Tệp).')}</p>
    {/* no file-type filter: messengers often hand files over without a type, and the file is checked when it is read */}
    <button className="btn primary" disabled={busy} data-testid="share-pick" onClick={async () => {
      const [picked] = await pickFiles('');
      if (picked) { setFile(picked); setPreview(null); setNeedPassword(false); await inspect(picked); }
    }}>{t('Chọn tệp')}</button>
    {current && <p className="small">{current.name}</p>}
    {needPassword && <p className="note-box" data-testid="share-need-password">{t('Hãy nhập mật khẩu người chia sẻ đã gửi cho bạn.')}</p>}
    <Field label={t('Mật khẩu tệp chia sẻ (tùy chọn)')}><input type="password" value={password} maxLength={200} data-testid="share-password" onChange={(event: any) => setPassword(event.target.value)} /></Field>
    <button className="btn" disabled={busy || !current} onClick={() => inspect()}>{t('Xem trước')}</button>
    {preview && <>
      <Preview data={preview.data} size={current?.size ?? 0} />
      <p className={preview.mode === 'view' ? 'note-box' : 'small'} data-testid="share-mode">{preview.mode === 'view'
        ? t('Đang ở chế độ chỉ xem, hành trình gốc sẽ không bị thay đổi.')
        : t('Bản sao có thể sửa: mọi thay đổi chỉ nằm trên máy của bạn, không ảnh hưởng tới hành trình gốc.')}</p>
      <button className="btn primary" disabled={busy} data-testid="share-confirm" onClick={confirm}>{t('Bắt đầu hành trình')}</button>
    </>}
  </div>;
}

/**
 * Welcome for someone who received the app link (…/?lang=zh#/welcome). The link carries no trip data: the trip
 * arrives as a .changshare file. This page explains, in the reader's language, how to open the link outside the
 * WeChat browser, add the app to the home screen, import the file and use it offline.
 */
export function ShareWelcome() {
  const journeys = useStore<Journey>('journeys');
  const shared = journeys.filter(j => j.shareMode && !j.archived);
  return <div className="page theme-global stack share-welcome" data-testid="share-welcome">
    <header className="welcome-hero">
      <p className="welcome-kicker">{t('Những bước chân của Chang')}</p>
      {/* the trip's own (translated) title once a trip has been received; nothing about the trip is built into the app */}
      <h1 className="display">{shared[0] ? <Tx s="journeys" r={shared[0]} f="title" /> : t('appName')}</h1>
      <p className="welcome-slogan">{t('Mỗi bước chân đều có một câu chuyện.')}</p>
    </header>
    <section className="card stack-s welcome-letter">
      <p className="display">{t('Chào mừng bạn đến với thế giới du lịch của Chang.')}</p>
      <p>{t('Đây không chỉ là một kế hoạch du lịch, mà còn là một hành trình đáng trân trọng. Mong rằng giữa mùa đông Thượng Hải, chúng ta sẽ để lại những kỷ niệm đẹp của riêng mình.')}</p>
    </section>
    {shared.length > 0
      ? <button className="btn primary welcome-start" data-testid="welcome-open" onClick={() => go(`/j/${shared[0].id}`)}>{t('Bắt đầu hành trình')}</button>
      : <button className="btn primary welcome-start" data-testid="welcome-import" onClick={() => go('/share-import')}>{t('Nhập tệp hành trình')}</button>}
    {shared.length > 0 && <button className="btn" onClick={() => go('/share-import')}>{t('Nhập tệp hành trình')}</button>}
    <details className="card welcome-guide" open={!shared.length}>
      <summary>{t('Mở từ WeChat')}</summary>
      <ol className="small">
        <li>{t('Trong WeChat, chạm “···” ở góc trên bên phải.')}</li>
        <li>{t('Chọn “Mở trong trình duyệt”: Safari trên iPhone, Chrome hoặc trình duyệt của máy trên Android.')}</li>
        <li>{t('Trình duyệt trong WeChat không giữ dữ liệu ổn định và không thêm được vào màn hình chính.')}</li>
      </ol>
    </details>
    <details className="card welcome-guide">
      <summary>{t('Thêm vào màn hình chính')}</summary>
      <ol className="small">
        <li>{t('iPhone (Safari): chạm nút Chia sẻ → “Thêm vào Màn hình chính”.')}</li>
        <li>{t('Android (Chrome): chạm “⋮” → “Thêm vào màn hình chính” hoặc “Cài đặt ứng dụng”.')}</li>
        <li>{t('Sau đó luôn mở ứng dụng bằng biểu tượng trên màn hình chính, rồi mới nhập tệp — dữ liệu của trình duyệt và của biểu tượng được lưu riêng.')}</li>
      </ol>
    </details>
    <details className="card welcome-guide">
      <summary>{t('Nhận tệp hành trình')}</summary>
      <ol className="small">
        <li>{t('iPhone: trong WeChat, mở tệp .changshare → “···” → “Mở bằng ứng dụng khác” → “Lưu vào Tệp”.')}</li>
        <li>{t('Android: tải tệp trong WeChat; tệp nằm trong thư mục Download/WeiXin hoặc trong mục Tệp của WeChat.')}</li>
        <li>{t('Mở ứng dụng → “Nhập tệp hành trình” → chọn tệp. Nếu tệp có mật khẩu, nhập mật khẩu người chia sẻ đã gửi.')}</li>
      </ol>
    </details>
    <details className="card welcome-guide">
      <summary>{t('Dùng khi không có mạng')}</summary>
      <ol className="small">
        <li>{t('Mở ứng dụng một lần khi có mạng ổn định, rồi mở từng trang chính một lần.')}</li>
        <li>{t('Sau khi nhập, hành trình, ảnh, nhạc và thiết kế được lưu trên máy và mở được khi không có mạng.')}</li>
        <li>{t('Dẫn đường, thời tiết và bản đồ trực tuyến vẫn cần mạng.')}</li>
      </ol>
    </details>
    <p className="xsmall muted">{t('Đường dẫn này không chứa dữ liệu chuyến đi. Dữ liệu chỉ nằm trong tệp bạn nhập và được lưu trên máy của bạn.')}</p>
  </div>;
}

export function SharedJourney({ tab }: { tab?: string }) {
  const { journey } = useJourney();
  const docs = useStore<WalletDoc>('docs', journey.id);
  const attachments = useStore<Attachment>('attachments', journey.id);
  const expenses = useStore<Expense>('expenses', journey.id);
  const base = `/j/${journey.id}`;
  return <div className="page stack">
    <PageHeader title={journey.title} sub={t('Chỉ xem')} back={base} />
    {tab === 'wallet' && (docs.length || expenses.length ? <>
      {docs.map(doc => <article className="card stack-s" key={doc.id}><h3>{doc.title}</h3>
        {attachments.filter(att => doc.attachmentIds?.includes(att.id)).map(att => <SharedAttachment key={att.id} att={att} />)}
      </article>)}
      {expenses.map(expense => <article className="card" key={expense.id}><h3>{expense.title}</h3><p>{expense.payments.map(payment => payment.amount + ' ' + expense.currency).join(' · ')}</p></article>)}
    </> : <p>{t('Tệp chia sẻ không chứa giấy tờ hoặc dữ liệu thanh toán.')}</p>)}
    {tab !== 'wallet' && <p className="note-box" data-testid="shared-not-included">{t('Phần này chứa thông tin cá nhân của người chia sẻ nên không nằm trong tệp chia sẻ.')}</p>}
  </div>;
}

function SharedAttachment({ att }: { att: Attachment }) {
  const { url, mime } = useBlobUrl(att.blobId);
  if (!url) return <span>{att.label}</span>;
  return mime?.startsWith('image/') ? <img className="share-image" src={url} alt={att.label} />
    : <a href={url} download={att.fileName}>{att.label}</a>;
}

/** The link to send with the file: app address + interface language + welcome page. It never contains trip data. */
function RecipientLink() {
  const toast = useToast();
  const [lang, setLangChoice] = useState<'zh' | 'en' | 'ko' | 'vi'>('zh');
  const link = `${location.origin}${location.pathname}?lang=${lang}#/welcome`;
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast(t('Đã sao chép'), 'ok'); }
    catch { toast(t('Không sao chép được — hãy nhấn giữ để chọn')); }
  };
  const guide = lang === 'zh' ? ZH_GUIDE.replace('{link}', link) : link;
  return <section className="card stack-s" data-testid="recipient-link">
    <h3>{t('Đường dẫn cho người nhận')}</h3>
    <div className="seg seg-compact" role="group" aria-label={t('Ngôn ngữ của người nhận')}>
      {(['zh', 'en', 'ko', 'vi'] as const).map(l => <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLangChoice(l)}>{({ zh: '中文', en: 'EN', ko: '한국어', vi: 'VI' } as const)[l]}</button>)}
    </div>
    <code className="share-link" data-testid="recipient-url">{link}</code>
    <div className="row wrap gap-s">
      <button className="btn small" onClick={() => copy(link)}>{t('Sao chép đường dẫn')}</button>
      {lang === 'zh' && <button className="btn small primary" onClick={() => copy(guide)}>{t('Sao chép lời nhắn tiếng Trung')}</button>}
    </div>
    <p className="xsmall muted">{t('Đường dẫn chỉ mở ứng dụng bằng ngôn ngữ đã chọn. Hành trình nằm trong tệp .changshare bạn gửi kèm; nếu đặt mật khẩu, hãy gửi mật khẩu theo một kênh khác.')}</p>
  </section>;
}

/** Ready-to-paste message for a recipient in mainland China (shown to and copied by the sharer). */
const ZH_GUIDE = `你好！这是我为上海之行准备的旅行日记 App「Chang 的旅行足迹」。

1. 先打开链接：{link}
   如果在微信里打开，请点右上角「···」→「在浏览器中打开」（iPhone 用 Safari，安卓用 Chrome 或手机自带浏览器）。
2. 添加到主屏幕：iPhone 点「分享」→「添加到主屏幕」；安卓点「⋮」→「添加到主屏幕」或「安装应用」。之后请从主屏幕图标打开。
3. 导入行程：把我发的 .changshare 文件保存到手机（iPhone：在微信里打开文件 →「···」→「用其他应用打开」→「存储到文件」）。然后在 App 里点「导入旅行文件」选择它。如果需要密码，我会另外发给你。
4. 离线使用：联网时把 App 打开一次并浏览各个页面，之后没有网络也能查看行程、照片和音乐。

每一步，都有一个故事。`;
