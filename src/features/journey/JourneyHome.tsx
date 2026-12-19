import { createPortal } from 'react-dom';
import { useContext, useEffect, useState } from 'react';
import {
  LuArrowLeft, LuSearch, LuPalette, LuMusic2, LuWallet, LuCopy, LuBookOpen, LuReceipt, LuUtensils, LuLanguages, LuListChecks,
  LuCar, LuCloudSun, LuSparkles, LuLayoutGrid, LuHeart, LuPlane, LuCalendar, LuTrainFront,
  LuPenLine,
} from 'react-icons/lu';
import type { WalletDoc } from '../../db/schema';
import { go, useStore, useToast } from '../../ui/core';
import { useApp } from '../../ui/app-context';
import { useJourney } from './JourneyShell';
import { DesignButton, DesignEditControl, DesignPencil, DesignVisual, designStyle, useComponentDesign } from '../../ui/design';
import { useMusicPlaying } from '../extras/MusicStudio';
import { JourneyTree } from '../../art/TreeArt';
import { ArtIcon, useArtUrl } from '../../ui/art';
import { JourneyCover } from '../../ui/Cover';
import { Snow } from '../../art/Snow';
import { isPlaying, onAudio } from '../../art/audio';
import { smartToday } from '../../lib/today';
import { copyText } from '../../lib/util';
import { fmtShort } from '../../lib/time';
import { fmtRange } from '../../lib/dateRange';
import { officialUrl, type OfficialArtId } from '../../lib/officialArt';
import { resolveTree } from '../../art/TreeArt';
import { updateJourneySettings } from '../../db/repo';
import { tokensFor } from '../../lib/themes';
import { hotelOf } from '../../lib/wallet';
import { LanguageButton } from '../../ui/Language';
import { getLang, t } from '../../lib/i18n';
import { Tx, TxNudge, useCt } from '../../ui/contentTx';
import { BalancedTitle } from '../../ui/BalancedTitle';
import { CountdownSleigh, countdownProgress } from './CountdownSleigh';
import { cityName } from '../../lib/cityNames';

const seenOpening = new Set<string>();
// Remember the intro across a document reload within the same tab/session.
// Do not modify the traveller's setting or persist it in the trip/export.
function hasSeenOpening(id: string) {
  if (seenOpening.has(id)) return true;
  try { return sessionStorage.getItem('chang-opening-seen:' + id) === '1'; }
  catch { return false; }
}
function rememberOpening(id: string) {
  seenOpening.add(id);
  try { sessionStorage.setItem('chang-opening-seen:' + id, '1'); }
  catch { /* storage may be unavailable; in-memory tracking still works */ }
}
const NUM_VI = ['', 'Một', 'Hai', 'Ba', 'Bốn', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười'];
const pagesTitle = (n: number) => (getLang() === 'vi' ? `${NUM_VI[n] ?? n} trang nhật ký` : t('{0} trang nhật ký', n));

export function JourneyHome({ viewOnly = false }: { viewOnly?: boolean }) {
  const { journey: j, days, activities } = useJourney();
  const docs = useStore<WalletDoc>('docs', j.id);
  const { reduced, settings } = useApp();
  const toast = useToast();
  const s = j.settings;
  const ct = useCt();
  const motionOff = reduced || s.animations === 'off';
  const isXmas = s.theme === 'christmas-emerald';
  const treeArt = useArtUrl('tree', 'thumb');
  const placement = s.treeArt?.placement;
  const { settings: globalSettings } = useApp();
  const officialTree = resolveTree(s.treeArt ?? {}, s.theme, globalSettings?.christmasTree).official;
  const inHero = placement === 'hero' || (!placement && (!!treeArt || !!officialTree));
  const showTree = (isXmas || !!placement) && placement !== 'none';
  const [opening, setOpening] = useState(() => !viewOnly && s.openingAnimation && !hasSeenOpening(j.id) && !motionOff);
  const [ambienceOn, setAmbienceOn] = useState(isPlaying());
  useEffect(() => onAudio(setAmbienceOn), []);
  const musicOn = useMusicPlaying(j.id) || ambienceOn;
  const edit = useContext(DesignEditControl);
  useEffect(() => {
    if (!opening) return;
    rememberOpening(j.id);
    const tm = setTimeout(() => setOpening(false), 2700);
    return () => clearTimeout(tm);
  }, [opening]);

  const today = smartToday(j, days, activities, docs, new Date(), ct);
  const hotel = hotelOf(j, docs);
  const hotelDesign = useComponentDesign('hotel');
  const libraryDesign = useComponentDesign('library');
  const base = `/j/${j.id}`;
  const tk = tokensFor(j);



  return (
    <div className={`jhome ${isXmas ? 'xmas' : 'themed'}`}>
      {showTree ? (
        !inHero && placement !== 'journey' && (
          <div className={`tree-stage ${placement ? 'tree-stage-fit' : ''} tree-layer-${s.treeArt?.layer ?? 'back'} ${placement === 'home' ? 'tree-home' : ''}`} style={s.treeArt?.scale ? { width: `${86 * (s.treeArt?.scale ?? 1)}vw` } : undefined} aria-hidden="true">
            <JourneyTree journey={j} animate={!motionOff} lights={s.decorations} />
          </div>
        )
      ) : null}
      {!s.seasonal && isXmas && s.decorations && !motionOff && <Snow density={settings.performanceMode ? 0.4 : isXmas ? 1 : 0.5} gold={isXmas && !settings.performanceMode} />}

      <div className="jhome-inner">
        <div className="jhome-top">
          <button className="icon-btn glass" aria-label={t('Về danh sách chuyến đi')} onClick={() => go('/')}><LuArrowLeft size={20} /></button>
          <div className="grow" />
          <LanguageButton glass />
          {!viewOnly && <button className="icon-btn glass" aria-label={t('Tìm kiếm')} onClick={() => go(`${base}/search`)}><LuSearch size={20} /></button>}
          <button className={`icon-btn glass ${musicOn ? 'is-live' : ''}`} aria-label={t('Xưởng âm nhạc')} data-testid="open-music" onClick={() => go(`${base}/music`)}><LuMusic2 size={20} />{musicOn && <span className="live-dot" aria-hidden="true" />}</button>
          {!viewOnly && <button className="icon-btn glass" aria-label={t('Giao diện & ảnh nền')} onClick={() => go(`${base}/appearance`)}><LuPalette size={20} /></button>}
          {!viewOnly && <button className={`icon-btn glass ${edit.editing ? 'on' : ''}`} aria-pressed={edit.editing} aria-label={t('Chỉnh thiết kế')} data-testid="design-toggle" onClick={() => edit.setEditing(!edit.editing)}><LuPenLine size={19} /></button>}
        </div>

        <section className={`hero ${showTree && inHero ? 'hero-tree' : ''}`} style={showTree && inHero ? ({ '--tree-w': `${Math.round(52 * (s.treeArt?.scale ?? 1))}%` } as any) : undefined}>
          <div className="hero-text">
            <p className="hero-kicker">{j.subtitle ? <Tx s="journeys" r={j} f="subtitle" /> : j.destinations.join(' · ')}</p>
            <h1 className="hero-title display" style={{ ['--title-scale' as any]: titleScale(ct('journeys', j, 'title') ?? '') }}><BalancedTitle text={ct('journeys', j, 'title')} lang={getLang()} /></h1>
            <p className="hero-dates"><LuCalendar size={14} /> {fmtRange(j.startDate, j.endDate)}</p>
          </div>
          {showTree && inHero && (
            <div className="hero-tree-art" aria-hidden="true">
              <JourneyTree journey={j} animate={!motionOff} lights={s.decorations} />
            </div>
          )}
        </section>

        <section className="countdown-card" aria-label={t('Đếm ngược')}>
          {today.phase === 'before' && (
            <CountdownLine days={today.daysUntil} city={j.destinations[0] ? cityName(j.destinations[0], getLang()) ?? j.destinations[0] : ''} />
          )}
          <CountdownSleigh
            journey={j}
            progress={countdownProgress(j, today.phase, today.daysUntil)}
            leftLabel={today.phase === 'before' ? t('Hôm nay') : ''}
            rightLabel={today.phase === 'before' ? `${fmtShort(j.startDate)} · ${cityName(j.destinations[0] ?? '', getLang()) ?? j.destinations[0] ?? ''}` : t('Đã đến nơi ✨')}
          />
        </section>

        {viewOnly ? <p className="xsmall muted">{t('Chỉ xem')}</p> : <TxNudge journeyId={j.id} />}
        <section className="glass-card today-card" aria-label={t('Hôm nay')}>
          {today.phase === 'after' && <p>{t('Chuyến đi đã khép lại. Những bước chân vẫn còn đây ✨')}</p>}
          {today.phase === 'during' && today.day && (
            <div>
              {today.day.index === 1 && j.destinations[0] && <p className="trip-starts display" data-testid="trip-starts">{t('Chuyến đi {0} bắt đầu hôm nay!', cityName(j.destinations[0], getLang()) ?? j.destinations[0])}</p>}
              <p className="muted small">{t('Hôm nay · Ngày {0}', today.day.index)} · {today.localTime} {' '}{t('(giờ địa phương)')}</p>
              <h3 className="display"><Tx s="days" r={today.day} f="title" /></h3>
              {today.calm ? (
                <p className="calm">{t('Một ngày của riêng bạn. Không có lịch, không có nhắc nhở. 🕯️')}</p>
              ) : (
                <ul className="upcoming">
                  {today.upcoming.map((a) => (
                    <li key={a.id}><button className="link-btn" onClick={() => go(`${base}/journey/${a.dayId}?a=${a.id}`)}>{a.start && <b>{a.approxTime ? '~' : ''}{a.start}</b>} <Tx s="activities" r={a} f="title" /></button></li>
                  ))}
                  {!today.upcoming.length && <li className="muted small">{t('Không còn hoạt động nào cho hôm nay.')}</li>}
                </ul>
              )}
            </div>
          )}
          {today.reminders.length > 0 && (
            <ul className="reminders" aria-label={t('Nhắc nhở trong ứng dụng')}>
              {today.reminders.map((r, i) => (
                <li key={i} className={r.priority ? 'priority' : ''}>
                  {r.priority ? <LuPlane size={14} /> : '•'} {r.link ? <button className="link-btn" onClick={() => go(r.link!)}>{r.text}</button> : r.text}
                </li>
              ))}
            </ul>
          )}
          <p className="muted xsmall">{t('Nhắc nhở chỉ hiển thị khi bạn mở ứng dụng.')}</p>
        </section>

        {!viewOnly && <section className="quick-row" aria-label={t('Truy cập nhanh')}>
          <HomeLink id="documents" path={`${base}/wallet`} label={t('Giấy tờ')} icon={<ArtIcon id="wallet" size={30} fallback={<LuWallet size={22} />} />} essential />
          <HomeLink id="immigration" path={`${base}/travel-doc`} label={t('Thẻ nhập cảnh')} icon={<OfficialSticker id="sticker-immigration" />} essential />
          <HomeLink id="emergency" path={`${base}/emergency`} label={t('Khẩn cấp')} icon={<OfficialSticker id="sticker-emergency" />} essential />
        </section>}

        {!viewOnly && docs.some(doc => doc.privacy === 'normal' && ['flight', 'train'].includes(doc.category)) && (
          <div className="quick-row transport-row">
            {docs.slice().sort((a, b) => (a.flight?.depDate ?? a.train?.date ?? a.createdAt).localeCompare(b.flight?.depDate ?? b.train?.date ?? b.createdAt)).filter(doc => doc.privacy === 'normal' && ['flight', 'train'].includes(doc.category)).slice(0, 3).map(doc => (
              <HomeLink key={doc.id} id={'wallet:' + doc.category} path={`${base}/wallet?d=${encodeURIComponent(doc.id)}`}
                label={doc.category === 'flight' ? flightLabel(doc, j.startDate, j.endDate).name : t('Tàu')}
                sub={doc.category === 'flight' ? flightLabel(doc, j.startDate, j.endDate).code : doc.train?.trainNumber}
                icon={doc.category === 'flight' ? <ArtIcon id="flight" size={30} fallback={<LuPlane size={22} />} /> : <ArtIcon id="train" size={30} fallback={<LuTrainFront size={22} />} />} />
            ))}
          </div>
        )}
        {hotel && (
          <section className="glass-card hotel-card design-anchor" style={designStyle(hotelDesign)}>
            <DesignPencil target="hotel" label={t('Khách sạn')} />
            <p className="muted xsmall hotel-kicker"><DesignVisual design={hotelDesign} fallback={<ArtIcon id="hotel" size={22} fallback={null} />} /> {hotelDesign.label || t('KHÁCH SẠN · thông tin bạn cung cấp')}</p>
            <h3>{hotel.name}</h3>
            {hotel.addressZh && <p className="zh big-zh" lang="zh-CN">{hotel.addressZh}</p>}
            {hotel.addressEn && <p className="small muted">{hotel.addressEn}</p>}
            <div className="row gap-s">
              <button className="btn small" onClick={async () => toast((await copyText(hotel!.addressZh ?? hotel!.addressEn ?? '')) ? t('Đã sao chép địa chỉ') : t('Không sao chép được'), 'ok')}><LuCopy size={14} /> {' '}{t('Sao chép')}</button>
              <button className="btn small" onClick={() => go(`${base}/transport?card=hotel`)}><LuCar size={14} /> {' '}{t('Thẻ taxi')}</button>
            </div>
          </section>
        )}

        <h2 className="section-title display">{pagesTitle(days.length)}</h2>
        <div className="day-strip">
          {days.map((d) => (
            <button key={d.id} className={`day-chip glass-card ${today.day?.id === d.id ? 'is-today' : ''} ${d.freeDay ? 'free' : ''}`} onClick={() => go(`${base}/journey/${d.id}`)}>
              <span className="day-n">{t('Ngày {0}', d.index)}</span>
              <span className="day-date">{fmtShort(d.date)}</span>
              <span className="day-t"><Tx s="days" r={d} f="title" /></span>
            </button>
          ))}
        </div>

        {!viewOnly && <><h2 className="section-title display">{t('Góc nhỏ của Chang')}</h2>
        <div className="feature-grid">
          {[
            [LuHeart, t('Kỷ niệm'), 'memories', 'icon-memory'], [LuReceipt, t('Ngân sách'), 'budget'], [LuUtensils, t('Food Passport'), 'food', 'icon-food'], [LuLanguages, t('Ngôn ngữ'), 'language', 'icon-globe'],
            [LuListChecks, t('Checklist'), 'checklist'], [LuCar, t('Di chuyển'), 'transport', 'icon-train'], [LuCloudSun, t('Thời tiết & trang phục'), 'weather'], [LuSparkles, isXmas ? t('Phép màu Giáng sinh') : t('Phép màu'), 'magic', 'icon-advent'],
            [LuBookOpen, t('Storybook'), 'storybook', 'charm-diary'], [LuPenLine, t('Viết kỷ niệm'), 'memories/new'],
          ].map(([Icon, label, path, art]: any) => (
            <HomeLink key={path} id={`shortcut:${path}`} path={`${base}/${path}`} label={label} icon={<CornerIcon art={art} Icon={Icon} />} />
          ))}
        </div></>}

        <div className="design-anchor"><DesignPencil target="library" label={t('Thư viện tính năng')} /><button className="library-banner" style={designStyle(libraryDesign)} data-testid="home-library" onClick={() => go(`${base}/features`)}>
          <span className="library-ic"><DesignVisual design={libraryDesign} fallback={<LuLayoutGrid size={22} />} /></span>
          <span className="grow">
            <b>{libraryDesign.label || t('Thư viện tính năng')}</b>
            <span className="small muted block">{t('Tất cả công cụ của chuyến đi, chia theo nhóm')}</span>
          </span>
          <span aria-hidden="true">›</span>
        </button></div>
      </div>

      {opening && createPortal(
        <div className={`opening ${motionOff ? 'still' : ''}`} role="dialog" aria-modal="true" aria-label={t('Mở đầu')}>
          <div className="opening-book">
            {isXmas ? <JourneyCover journey={j} /> : <div className="theme-deco static">{tk.deco}</div>}
          </div>
          <p className="opening-title display"><Tx s="journeys" r={j} f="title" /></p>
          <p className="opening-sub">{t('Every step has a story.')}</p>
          <div className="opening-actions">
            <button className="btn ghost small" onClick={() => setOpening(false)}>{t('Bỏ qua')}</button>
            <button className="btn ghost small" onClick={() => (setOpening(false), go(`${base}/wallet`))}>{t('Giấy tờ ngay')}</button>
            <button className="btn ghost small" onClick={() => (setOpening(false), updateJourneySettings(j.id, { openingAnimation: false }), toast(t('Sẽ không hiện phần mở đầu nữa')))}>{t('Không hiện lại')}</button>
          </div>
        </div>, document.body
      )}
    </div>
  );
}

/** “Còn 26 ngày nữa là đến chuyến đi …” / “距离…之旅还有26天” — natural word order per language; the day count
 * is always computed (never stored) and shown large inline. */
function CountdownLine({ days, city }: { days: number; city: string }) {
  const tpl = city ? t('Còn {0} ngày nữa là đến chuyến đi {1}') : t('Còn {0} ngày nữa');
  // keep a place name on one line ("Thượng Hải", "Demo City") so the sentence never breaks inside it
  const [a, b = ''] = tpl.replace('{1}', city.replace(/ /g, '\u00a0')).split('{0}');
  return (
    <p className="countdown" data-testid="countdown-line">
      {a}<b className="big-num">{days}</b>{b}
    </p>
  );
}

/** Hero title size follows the title's visual length (CJK glyphs count double), so a long Vietnamese title takes two
 * balanced lines instead of three while a short Chinese one keeps the large display size (V1.4.4). */
export function titleScale(title: string): number {
  const width = [...title].reduce((sum, ch) => sum + (/[\u3000-\u9fff\uac00-\ud7af]/.test(ch) ? 2 : 1), 0);
  return width <= 14 ? 1 : width <= 20 ? .9 : width <= 26 ? .8 : width <= 34 ? .72 : .64;
}

/** Outbound / return from the record itself (direction, else departure date vs. trip dates); never invented. */
function flightLabel(doc: WalletDoc, start: string, end: string): { name: string; code?: string } {
  const f = doc.flight;
  const mid = start && end ? new Date((Date.parse(start) + Date.parse(end)) / 2).toISOString().slice(0, 10) : '';
  const direction = f?.direction && f.direction !== 'other' ? f.direction : f?.depDate && mid ? (f.depDate <= mid ? 'outbound' : 'return') : undefined;
  const name = direction === 'outbound' ? t('Chuyến bay đi') : direction === 'return' ? t('Chuyến bay về') : t('Chuyến bay');
  return { name, code: f?.flightNumber?.replace(/\s+/g, ' ').trim() || undefined };
}

/** Official sticker used as the default visual; an image the owner set in Design Studio still takes precedence. */
function OfficialSticker({ id }: { id: OfficialArtId }) {
  return <img className="official-sticker" src={officialUrl(id)} alt="" draggable={false} decoding="async" />;
}

/** "Góc nhỏ của Chang": an approved artwork from the owner's collection when one fits, otherwise a gold medallion with a
 * line icon of one size and stroke, so every tile reads as one family (V1.4.4). An image set in Design Studio still wins. */
function CornerIcon({ art, Icon }: { art?: string; Icon: any }) {
  const url = useArtUrl(art ?? '', 'disp');
  if (art && url) return <img src={url} alt="" className="corner-art" draggable={false} decoding="async" />;
  return <span className="corner-medallion" aria-hidden="true"><Icon size={19} strokeWidth={1.75} /></span>;
}

function HomeLink({ id, path, label, icon, essential = false, sub }: { id: string; path: string; label: string; icon: any; essential?: boolean; sub?: string }) {
  const design = useComponentDesign(id);
  return <DesignButton target={id} design={design} className={essential ? 'quick glass-card' : 'feature-tile glass-card'} label={label} sub={sub}
    fallback={icon} onClick={() => go(path)} essential={essential} />;
}
