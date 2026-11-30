import { DesignPencil, DesignVisual, designStyle, useComponentDesign, FeatureDesignTitle, DesignCards } from '../../ui/design';
import { useEffect, useState } from 'react';
import { LuPlus, LuPencil, LuLock, LuTrash2, LuPlane, LuTrainFront, LuBedDouble, LuUtensils, LuCamera, LuLandmark, LuCoffee, LuSparkles, LuArrowUp, LuArrowDown, LuArrowUpDown, LuClock, LuMapPin } from 'react-icons/lu';
import type { Activity, ActivityStatus, Day } from '../../db/schema';
import { db, deleteActivity, updateJourney } from '../../db/repo';
import { Confirm, Field, go, PageHeader, queryParam, Sheet, useToast } from '../../ui/core';
import { useJourney } from './JourneyShell';
import { fmtDateVi, fmtShort, addDays, tzLabel } from '../../lib/time';
import { uid } from '../../lib/util';
import { ActivitySheet } from './ActivitySheet';
import { t, tr } from '../../lib/i18n';
import { Tx, useCt } from '../../ui/contentTx';
import { PlaceEditor } from './PlaceEditor';

export const STATUS_LABEL: Record<ActivityStatus, string> = { draft: tr('Nháp'), tentative: tr('Dự kiến'), booked: tr('Đã đặt'), completed: tr('Đã xong'), cancelled: tr('Đã hủy') };

export function JourneyTab({ dayId, viewOnly = false }: { dayId?: string; viewOnly?: boolean }) {
  const { journey: j, days } = useJourney();
  const ct = useCt();
  const toast = useToast();
  const dayDesign = useComponentDesign('timeline');
  const [delDay, setDelDay] = useState<Day | null>(null);
  if (dayId) {
    const d = days.find((x) => x.id === dayId);
    if (d) return <DayView key={d.id} day={d} viewOnly={viewOnly} />;
  }
  const addDay = async () => {
    const last = days[days.length - 1];
    const date = last ? addDays(last.date, 1) : j.startDate;
    await db.put('days', { id: uid('d'), journeyId: j.id, index: (last?.index ?? 0) + 1, date, title: t('Ngày {0}', (last?.index ?? 0) + 1), freeDay: false, privateByDefault: false, notes: '' } satisfies Day);
    if (date > j.endDate) await db.put('journeys', { ...j, endDate: date });
    toast(t('Đã thêm ngày'));
  };
  return (
    <div className="page area-journey">
      <PageHeader title={<FeatureDesignTitle target="tab-journey" label={t('journey')} />} sub={t('{0} · {1} ngày', ct('journeys', j, 'title'), days.length)} />
      <div className="day-cards">
        {days.map((d) => (
          <div key={d.id} className={`day-card glass-card design-anchor ${d.freeDay ? 'free' : ''}`} style={designStyle(dayDesign)}>
            <DesignPencil target="timeline" label={t('Thẻ lịch trình')} />
            <button className="day-card-main" onClick={() => go(`/j/${j.id}/journey/${d.id}`)}>
              <div className="day-card-num display"><DesignVisual design={dayDesign} fallback={d.index} /></div>
              <div className="grow">
                <p className="muted xsmall">{fmtDateVi(d.date)}</p>
                <h3 className="display"><Tx s="days" r={d} f="title" /></h3>
                {d.subtitle && <p className="muted small"><Tx s="days" r={d} f="subtitle" /></p>}
              </div>
            </button>
            {!viewOnly && j.seedKey === undefined && days.length > 1 && (
              <button className="icon-btn" aria-label={t('Xóa ngày {0}', d.index)} onClick={() => setDelDay(d)}><LuTrash2 size={16} /></button>
            )}
          </div>
        ))}
      </div>
      {!viewOnly && <button className="btn" onClick={addDay}><LuPlus /> {' '}{t('Thêm ngày')}</button>}
      <Confirm
        open={!!delDay}
        danger
        title={t('Xóa Ngày {0}?', delDay?.index)}
        body={t('Các hoạt động của ngày này sẽ bị xóa. Ảnh, kỷ niệm, chi phí liên kết vẫn được giữ lại.')}
        onConfirm={async () => {
          const acts = (await db.getAll<Activity>('activities', j.id)).filter((a) => a.dayId === delDay!.id);
          for (const a of acts) await deleteActivity(a);
          await db.del('days', delDay!.id);
        }}
        onClose={() => setDelDay(null)}
      />
    </div>
  );
}

function DayView({ day, viewOnly }: { day: Day; viewOnly: boolean }) {
  const { journey: j, activities, places } = useJourney();
  const ct = useCt();
  const acts = activities.filter((a) => a.dayId === day.id);
  const [open, setOpen] = useState<string | null>(queryParam('a'));
  const [editDay, setEditDay] = useState(false);
  const [adding, setAdding] = useState(false);
  const [reorder, setReorder] = useState(false);
  const move = (i: number, dir: -1 | 1) => {
    const list = [...acts];
    const k = i + dir;
    if (k < 0 || k >= list.length) return;
    [list[i], list[k]] = [list[k], list[i]];
    saveDayOrder(day, list);
  };
  const sortByTime = () => saveDayOrder(day, [...acts].sort((a, b) => (a.start ?? '99:99').localeCompare(b.start ?? '99:99')));
  useEffect(() => setOpen(queryParam('a')), [day.id]);
  const act = acts.find((a) => a.id === open);

  return (
    <div className="page area-journey">
      <PageHeader
        title={<span className="display">{t('Ngày {0}', day.index)}: <Tx s="days" r={day} f="title" /></span>}
        sub={`${fmtDateVi(day.date)}${day.subtitle ? ' · ' + ct('days', day, 'subtitle').replace(/^[^·]*·\s*/, '') : ''}`}
        back={`/j/${j.id}/journey`}
        right={!viewOnly && <button className="icon-btn" aria-label={t('Sửa ngày')} onClick={() => setEditDay(true)}><LuPencil size={18} /></button>}
      />
      {day.notes && <p className="glass-card small">📝 <Tx s="days" r={day} f="notes" /></p>}

      {day.freeDay ? (
        <div className="free-day glass-card">
          <p className="display big-quote">{t('Một ngày của riêng mình.')}</p>
          <p className="muted">{t('Không có lịch trình, không nhắc nhở, không gợi ý. Hôm nay hoàn toàn thuộc về bạn.')}</p>
          {acts.length > 0 && <p className="muted small">{t('Bạn đã tự thêm')}{' '}{acts.length} {' '}{t('ghi chú cho ngày này.')}</p>}
          {!viewOnly && <div className="row gap-s wrap">
            <button className="btn small" onClick={() => go(`/j/${j.id}/memories/new?day=${day.id}&private=1`)}><LuLock size={14} /> {' '}{t('Viết nhật ký riêng tư')}</button>
            <button className="btn small ghost" onClick={() => setAdding(true)}><LuPlus size={14} /> {' '}{t('Tự thêm một ghi chú')}</button>
          </div>}
          {acts.length > 0 && <Timeline acts={acts} onOpen={setOpen} placeName={(id) => { const p = places.find((x) => x.id === id); return p ? ct('places', p, 'name') : undefined; }} />}
        </div>
      ) : (
        <>
          {!viewOnly && acts.length > 1 && (
            <div className="row gap-s wrap">
              <button className={`btn small ${reorder ? 'primary' : 'ghost'}`} data-testid="reorder-toggle" onClick={() => setReorder(!reorder)}><LuArrowUpDown size={14} /> {' '}{reorder ? t('Xong') : t('Sắp xếp')}</button>
              {reorder && <button className="btn small ghost" onClick={sortByTime}><LuClock size={14} /> {' '}{t('Sắp theo giờ')}</button>}
            </div>
          )}
          <Timeline acts={acts} reorder={reorder} onMove={move} onOpen={(id) => !reorder && setOpen(id)} placeName={(id) => { const p = places.find((x) => x.id === id); return p ? ct('places', p, 'name') : undefined; }} />
          {!acts.length && <p className="muted center">{t('Chưa có hoạt động.')}</p>}
          {!viewOnly && <button className="btn" onClick={() => setAdding(true)}><LuPlus /> {' '}{t('Thêm hoạt động')}</button>}
        </>
      )}
      {act && <ActivitySheet a={act} viewOnly={viewOnly} onClose={() => setOpen(null)} />}
      {!viewOnly && adding && <ActivityEditor day={day} onClose={() => setAdding(false)} />}
      {!viewOnly && editDay && <DayEditor day={day} onClose={() => setEditDay(false)} />}
    </div>
  );
}

const KIND_ICON: Record<Activity['kind'], (p: { size?: number }) => any> = { flight: LuPlane, transport: LuTrainFront, hotel: LuBedDouble, meal: LuUtensils, photo: LuCamera, sight: LuLandmark, rest: LuCoffee, other: LuSparkles };
export const KIND_LABEL: Record<Activity['kind'], string> = { flight: tr('Chuyến bay'), transport: tr('Di chuyển'), hotel: tr('Khách sạn'), meal: tr('Ăn uống'), photo: tr('Chụp ảnh'), sight: tr('Tham quan'), rest: tr('Nghỉ ngơi'), other: tr('Khác') };

/** Renumber one day's activities in the given order (orders are only compared within a day). */
export async function saveDayOrder(day: Day, list: Activity[]) {
  for (const [i, a] of list.entries()) if (a.order !== day.index * 1000 + i) await db.put('activities', { ...a, order: day.index * 1000 + i }, true);
  db.notify();
}
/** Put an activity with a start time between its neighbours by time; untimed items keep their place. */
export function insertByTime(list: Activity[], a: Activity): Activity[] {
  const rest = list.filter((x) => x.id !== a.id);
  if (!a.start) return [...rest, a];
  const at = rest.findIndex((x) => x.start && x.start > a.start!);
  return at < 0 ? [...rest, a] : [...rest.slice(0, at), a, ...rest.slice(at)];
}

function Timeline({ acts, onOpen, placeName, reorder, onMove }: { acts: Activity[]; onOpen: (id: string) => void; placeName: (id?: string) => string | undefined; reorder?: boolean; onMove?: (i: number, dir: -1 | 1) => void }) {
  const { journey: j } = useJourney();
  return (
    <DesignCards target="card:activity" label={t('Thẻ hoạt động')}>
    <ol className="gold-timeline v13">
      {acts.map((a, i) => {
        const Icon = KIND_ICON[a.kind] ?? LuSparkles;
        // V1.3 hierarchy: part-of-day heading (morning / afternoon / evening) when it changes — display only
        const per = periodOf(a.start);
        const prevPer = i > 0 ? periodOf(acts[i - 1].start) : null;
        const key = isKeyActivity(a);
        const place = a.nameZh || placeName(a.placeId);
        return (
        <li key={a.id} className={`tl-item kind-${a.kind} status-${a.status} ${a.optional ? 'optional' : ''} ${key ? 'key' : ''}`} data-key={key ? '1' : undefined}>
          {per && per !== prevPer && !reorder && <div className="tl-period" aria-hidden="true">{t(PERIOD_LABEL[per])}</div>}
          <span className="tl-dot" aria-hidden="true" />
          {reorder && (
            <span className="tl-move">
              <button className="icon-btn" aria-label={t('Lên trên')} disabled={i === 0} onClick={() => onMove?.(i, -1)}><LuArrowUp size={18} /></button>
              <button className="icon-btn" aria-label={t('Xuống dưới')} disabled={i === acts.length - 1} onClick={() => onMove?.(i, 1)}><LuArrowDown size={18} /></button>
            </span>
          )}
          <button className="tl-card glass-card" onClick={() => onOpen(a.id)}>
            <div className="tl-time">
              <span className="tl-kind" title={t(KIND_LABEL[a.kind])} aria-label={t(KIND_LABEL[a.kind])}><Icon size={15} /></span>
              {a.start ? <b className="tl-clock">{a.approxTime ? '~' : ''}{a.start}{a.end ? `–${a.end}` : ''}</b> : <span className="tl-clock muted">{t('Linh hoạt')}</span>}
              <span className="tl-kind-label">{t(KIND_LABEL[a.kind])}</span>
              {a.timeZone !== j.timeZone && a.timeZoneLabel && <span className="tz-badge">{t(a.timeZoneLabel)}</span>}
              {a.kind === 'flight' && a.timeZone === j.timeZone && <span className="tz-badge">{t(a.timeZoneLabel ?? tzLabel(a.timeZone))}</span>}
            </div>
            <div className="tl-title"><Tx s="activities" r={a} f="title" /></div>
            {place && <div className={`tl-place ${a.nameZh ? 'zh' : ''}`} lang={a.nameZh ? 'zh-CN' : undefined}><LuMapPin size={13} aria-hidden="true" /> {place}</div>}
            <div className="tl-tags">
              <span className={`status-pill s-${a.status}`}>{t(STATUS_LABEL[a.status])}</span>
              {a.optional && <span className="status-pill">{t('Tùy chọn')}</span>}
              {a.unverified && <span className="status-pill warn">{t('Chưa xác minh')}</span>}
            </div>
          </button>
        </li>
        );
      })}
    </ol>
    </DesignCards>
  );
}

type Period = 'morning' | 'afternoon' | 'evening';
const PERIOD_LABEL: Record<Period, string> = { morning: tr('Buổi sáng'), afternoon: tr('Buổi chiều'), evening: tr('Buổi tối') };
function periodOf(start?: string): Period | null {
  if (!start) return null;
  const h = Number(start.slice(0, 2));
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
}
/** Key moments get a visual accent only (data is never changed): flights, hotel, booked photo shoots and timed transfers. */
export function isKeyActivity(a: Activity): boolean {
  return a.kind === 'flight' || a.kind === 'hotel' || (a.kind === 'photo' && !!a.start) || (a.kind === 'transport' && !!a.start);
}

function DayEditor({ day, onClose }: { day: Day; onClose: () => void }) {
  const { journey: j, days } = useJourney();
  const saveDay = async () => {
    await db.put('days', { ...day, ...f });
    if (f.date !== day.date) {
      // keep "Ngày 1, 2, 3…" in date order and widen the trip dates if needed
      const all = days.map((d) => (d.id === day.id ? { ...d, ...f } : d)).sort((a, b) => a.date.localeCompare(b.date) || a.index - b.index);
      for (const [i, d] of all.entries()) if (d.index !== i + 1) await db.put('days', { ...d, index: i + 1 });
      const start = all[0]?.date, end = all[all.length - 1]?.date;
      if (start && end && (start < j.startDate || end > j.endDate)) await updateJourney(j.id, { startDate: start < j.startDate ? start : j.startDate, endDate: end > j.endDate ? end : j.endDate });
    }
    onClose();
  };
  const [f, setF] = useState({ title: day.title, subtitle: day.subtitle ?? '', notes: day.notes, freeDay: day.freeDay, date: day.date });
  return (
    <Sheet open onClose={onClose} title={t('Sửa Ngày {0}', day.index)}>
      <div className="stack">
        <Field label={t('Tiêu đề')}><input value={f.title} onChange={(e: any) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={t('Phụ đề')}><input value={f.subtitle} onChange={(e: any) => setF({ ...f, subtitle: e.target.value })} /></Field>
        <Field label={t('Ghi chú')}><textarea rows={3} value={f.notes} onChange={(e: any) => setF({ ...f, notes: e.target.value })} /></Field>
        <label className="toggle-row"><input type="checkbox" checked={f.freeDay} onChange={(e: any) => setF({ ...f, freeDay: e.target.checked })} /> {' '}{t('Ngày tự do (không nhắc nhở)')}</label>
        <Field label={t('Ngày tháng')} hint={t('Các hoạt động của ngày này đi theo ngày mới.')}><input type="date" value={f.date} onChange={(e: any) => e.target.value && setF({ ...f, date: e.target.value })} /></Field>
        <button className="btn primary" onClick={saveDay}>{t('Lưu')}</button>
      </div>
    </Sheet>
  );
}

export function ActivityEditor({ day, a, onClose }: { day: Day; a?: Activity; onClose: () => void }) {
  const { journey: j, activities, places, days } = useJourney();
  const toast = useToast();
  const [editPlace, setEditPlace] = useState(false);
  const [f, setF] = useState<Activity>(
    a ?? {
      id: uid('a'), journeyId: j.id, dayId: day.id, order: (Math.max(0, ...activities.map((x) => x.order)) + 1), title: '', timeZone: j.timeZone, timeZoneLabel: tzLabel(j.timeZone), notes: '',
      status: 'draft', kind: 'sight', poseIds: [], documentIds: [], expenseIds: [], photoBlobIds: [],
    },
  );
  const set = (k: keyof Activity) => (e: any) => setF({ ...f, [k]: e.target.value || undefined });
  const [newPlace, setNewPlace] = useState({ name: '', nameZh: '', addressZh: '' });
  const [confirmDel, setConfirmDel] = useState(false);
  return (
    <Sheet open onClose={onClose} title={a ? t('Sửa hoạt động') : t('Hoạt động mới')} full>
      <div className="stack">
        <Field label={t('Tên hoạt động')}><input value={f.title} onChange={(e: any) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={t('Ngày')}>
          <select data-testid="act-day" value={f.dayId} onChange={(e: any) => setF({ ...f, dayId: e.target.value })}>
            {days.map((d) => <option key={d.id} value={d.id}>{t('Ngày {0}', d.index)} · {fmtShort(d.date)}</option>)}
          </select>
        </Field>
        <div className="row gap">
          <Field label={t('Bắt đầu')}><input type="time" value={f.start ?? ''} onChange={set('start')} /></Field>
          <Field label={t('Kết thúc')}><input type="time" value={f.end ?? ''} onChange={set('end')} /></Field>
        </div>
        <label className="toggle-row"><input type="checkbox" checked={!!f.approxTime} onChange={(e: any) => setF({ ...f, approxTime: e.target.checked })} /> {' '}{t('Giờ ước chừng (“khoảng”)')}</label>
        <Field label={t('Múi giờ của hoạt động')}>
          <select value={f.timeZone} onChange={(e: any) => setF({ ...f, timeZone: e.target.value, timeZoneLabel: tzLabel(e.target.value) })}>
            {[j.timeZone, 'Asia/Seoul', 'Asia/Shanghai', 'Asia/Ho_Chi_Minh', 'Asia/Tokyo', 'UTC'].filter((v, i, s) => s.indexOf(v) === i).map((z) => <option key={z} value={z}>{t(tzLabel(z))}</option>)}
          </select>
        </Field>
        <div className="row gap">
          <Field label={t('Loại')}>
            <select value={f.kind} onChange={set('kind')}>
              {[['sight', t('Tham quan')], ['transport', t('Di chuyển')], ['flight', t('Chuyến bay')], ['meal', t('Ăn uống')], ['rest', t('Nghỉ')], ['hotel', t('Khách sạn')], ['photo', t('Chụp ảnh')], ['other', t('Khác')]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label={t('Trạng thái')}>
            <select value={f.status} onChange={set('status')}>{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>
          </Field>
        </div>
        <Field label={t('Tên tiếng Trung')}><input value={f.nameZh ?? ''} onChange={set('nameZh')} lang="zh-CN" /></Field>
        <Field label={t('Pinyin')}><input value={f.pinyin ?? ''} onChange={set('pinyin')} /></Field>
        <Field label={t('Mô tả (tiếng Việt)')}><textarea rows={2} value={f.descriptionVi ?? ''} onChange={set('descriptionVi')} /></Field>
        <Field label={t('Địa điểm')}>
          <select value={f.placeId ?? ''} onChange={set('placeId')}>
            <option value="">{t('— Không —')}</option>
            {places.map((p) => <option key={p.id} value={p.id}>{p.name}{p.nameZh ? ` · ${p.nameZh}` : ''}</option>)}
          </select>
        </Field>
        {f.placeId && places.find((p) => p.id === f.placeId) && (
          <button className="btn small ghost" onClick={() => setEditPlace(true)}><LuPencil size={14} /> {' '}{t('Sửa thông tin địa điểm này (tên, địa chỉ…)')}</button>
        )}
        {editPlace && <PlaceEditor place={places.find((p) => p.id === f.placeId)!} onClose={() => setEditPlace(false)} />}
        {!f.placeId && (
          <details className="card">
            <summary>{t('+ Tạo địa điểm mới')}</summary>
            <div className="stack">
              <input placeholder={t('Tên')} value={newPlace.name} onChange={(e: any) => setNewPlace({ ...newPlace, name: e.target.value })} />
              <input placeholder={t('Tên tiếng Trung')} value={newPlace.nameZh} onChange={(e: any) => setNewPlace({ ...newPlace, nameZh: e.target.value })} />
              <input placeholder={t('Địa chỉ tiếng Trung (giản thể)')} value={newPlace.addressZh} onChange={(e: any) => setNewPlace({ ...newPlace, addressZh: e.target.value })} />
              <button
                type="button"
                className="btn small"
                disabled={!newPlace.name.trim()}
                onClick={async () => {
                  // avoid duplicates: reuse a place whose name / Chinese name / alias already matches
                  const hit = places.find((p) => [p.name, p.nameZh, ...p.aliases].some((n) => n && (n === newPlace.name.trim() || n === newPlace.nameZh.trim())));
                  if (hit) {
                    setF({ ...f, placeId: hit.id });
                    return toast(t('Dùng địa điểm sẵn có: {0}', hit.name));
                  }
                  const id = uid('pl');
                  await db.put('places', { id, journeyId: j.id, name: newPlace.name.trim(), nameZh: newPlace.nameZh || undefined, addressZh: newPlace.addressZh || undefined, aliases: [], city: j.destinations[0] ?? '', wishlist: false, notes: '' });
                  setF({ ...f, placeId: id });
                }}
              >
                {t('Tạo & gắn')}</button>
            </div>
          </details>
        )}
        <Field label={t('Ghi chú')}><textarea rows={3} value={f.notes} onChange={(e: any) => setF({ ...f, notes: e.target.value })} /></Field>
        <div className="row gap">
          {a && <button className="btn danger ghost" onClick={() => setConfirmDel(true)}>{t('Xóa')}</button>}
          <button className="btn primary" disabled={!f.title.trim()} onClick={async () => {
            await db.put('activities', f);
            // when the time or the day changed, put it in time order on that day (other items keep their order)
            if (!a || a.start !== f.start || a.dayId !== f.dayId) {
              const target = days.find((d) => d.id === f.dayId);
              if (target) await saveDayOrder(target, insertByTime(activities.filter((x) => x.dayId === f.dayId && x.id !== f.id), f));
            }
            toast(t('Đã lưu hoạt động'));
            onClose();
          }}>{t('Lưu')}</button>
        </div>
      </div>
      <Confirm open={confirmDel} danger title={t('Xóa hoạt động?')} body={t('Ảnh, biên lai, chi phí và kỷ niệm liên kết sẽ được giữ lại (chỉ bỏ liên kết).')} onConfirm={async () => (await deleteActivity(f), onClose())} onClose={() => setConfirmDel(false)} />
    </Sheet>
  );
}
