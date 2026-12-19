import { createPortal } from 'react-dom';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { LuHouse, LuBookOpen, LuMap, LuCamera, LuWallet } from 'react-icons/lu';
import type { Activity, Day, Journey, Place, TreeDesign } from '../../db/schema';
import { updateJourneySettings } from '../../db/repo';
import { endTreePreview, useTreePreview } from '../../lib/treePreview';
import * as db from '../../db/idb';
import { go, useLive, useToast } from '../../ui/core';
import { DesignButton, DesignEditControl, DesignEditMode, useComponentDesign } from '../../ui/design';
import { EditToolbar } from './EditToolbar';
import { ArtIcon, JourneyArtwork } from '../../ui/art';
import { JourneyMiniPlayer } from '../extras/MusicStudio';
import { seasonalTheme, themeStyle, tokensFor } from '../../lib/themes';
import { t } from '../../lib/i18n';
import { BgLayer } from './Background';
import { JourneyTree } from '../../art/TreeArt';
import { SeasonalSky } from '../../art/SeasonalSky';
import { Snow } from '../../art/Snow';
import { useApp } from '../../ui/app-context';
import { todayIn } from '../../lib/time';

export interface JourneyData { journey: Journey; days: Day[]; activities: Activity[]; places: Place[] }
const Ctx = createContext<JourneyData | null>(null);
export const useJourney = () => useContext(Ctx)!;

async function load(id: string): Promise<JourneyData | null> {
  const journey = await db.get<Journey>('journeys', id);
  if (!journey) return null;
  const [days, activities, places] = await Promise.all([db.getAll<Day>('days', id), db.getAll<Activity>('activities', id), db.getAll<Place>('places', id)]);
  days.sort((a, b) => a.index - b.index);
  activities.sort((a, b) => a.order - b.order);
  return { journey, days, activities, places };
}

export const TABS = [
  { key: '', label: 'home', icon: LuHouse },
  { key: 'journey', label: 'journey', icon: LuBookOpen },
  { key: 'map', label: 'map', icon: LuMap },
  { key: 'pose', label: 'pose', icon: LuCamera },
  { key: 'wallet', label: 'wallet', icon: LuWallet },
];

const SKY_TABS = ['journey', 'magic', 'map'];
/** V1.4.5 background levels: documents are presented on a plain, effect-free emerald; text-heavy screens get a calm,
 * dimmed backdrop; Trip Home and the playful pages keep the full artwork. */
const PLAIN_TABS = ['travel-doc', 'emergency', 'vault', 'backup', 'export', 'share'];
const SOFT_TABS = ['journey', 'wallet', 'pose', 'music', 'checklist', 'budget', 'weather', 'transport', 'language', 'appearance', 'background', 'edit', 'search', 'features', 'translate', 'offline', 'artwork', 'food', 'capsules'];
/** V1.4.6: on Trip Home the backdrop artwork melts into emerald as the Hero scrolls away (CSS var --hero-fade 0→1). */
function useHeroFade(active: boolean) {
  useEffect(() => {
    const root = document.getElementById('root');
    const html = document.documentElement;
    if (!active || !root) { html.style.setProperty('--hero-fade', '0'); return; }
    let frame = 0;
    const update = () => { frame = 0; html.style.setProperty('--hero-fade', String(Math.min(1, Math.max(0, root.scrollTop / 460)).toFixed(3))); };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    root.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => { root.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); html.style.setProperty('--hero-fade', '0'); };
  }, [active]);
}
/** Floating bar shown while the edited tree is previewed on the real pages. */
function TreePreviewBar({ journeyId, design }: { journeyId: string; design: TreeDesign }) {
  const toast = useToast();
  return createPortal(<div className="tree-preview-bar" role="region" aria-label={t('Đang xem thử cây thông')} data-testid="tree-preview-bar">
    <span className="grow small">{t('Đang xem thử cây thông — cuộn để kiểm tra')}</span>
    <button className="btn small ghost" onClick={() => { go(`/j/${journeyId}/appearance`); }}>{t('Chỉnh tiếp')}</button>
    <button className="btn small ghost" onClick={() => { endTreePreview(); toast(t('Đã hủy, giữ nguyên thiết kế đã lưu.')); }}>{t('Hủy')}</button>
    <button className="btn small primary" data-testid="tree-preview-save" onClick={async () => {
      await updateJourneySettings(journeyId, { treeArt: design });
      endTreePreview();
      toast(t('Đã lưu cây thông.'), 'ok');
    }}>{t('Lưu')}</button>
  </div>, document.body);
}

export const bgLevel = (tab: string) => (PLAIN_TABS.includes(tab) ? 'plain' : SOFT_TABS.includes(tab) ? 'soft' : 'full');

export function JourneyShell({ id, tab, children }: { id: string; tab: string; children: (d: JourneyData) => ReactNode }) {
  const [saved, loaded, err] = useLive(() => load(id), [id], null as JourneyData | null);
  const { reduced, settings: gs } = useApp();
  const [editing, setEditingState] = useState(false);
  const [clean, setClean] = useState(false);
  const setEditing = (on: boolean) => { setEditingState(on); setClean(false); };
  useHeroFade(tab === "" && loaded);
  const treePreview = useTreePreview(id);
  if (!loaded) return <div className="page center muted">{t('Đang mở nhật ký…')}</div>;
  if (err) return <div className="page"><p className="error">{t('Lỗi bộ nhớ:')}{' '}{err}</p></div>;
  let data = saved;
  if (!data)
    return (
      <div className="page center">
        <p>{t('Không tìm thấy chuyến đi này.')}</p>
        <button className="btn" onClick={() => go('/')}>{t('Về danh sách')}</button>
      </div>
    );
  if (data.journey.settings.seasonal?.hemisphere) {
    const month = Number(todayIn(data.journey.timeZone).slice(5, 7)) - 1;
    const theme = seasonalTheme(month, data.journey.settings.seasonal.hemisphere);
    data = { ...data, journey: { ...data.journey, settings: { ...data.journey.settings, theme } } };
  }
  if (treePreview) data = { ...data, journey: { ...data.journey, settings: { ...data.journey.settings, treeArt: treePreview } } };
  const tk = tokensFor(data.journey);
  const s = data.journey.settings;
  // per-page background; Home may rotate by day
  let bg = s.backgrounds[tab || 'home'];
  if (!tab && s.rotateBackgrounds.length) {
    const d = data.days.find((x) => x.date === todayIn(data.journey.timeZone));
    if (d) bg = { blobId: s.rotateBackgrounds[(d.index - 1) % s.rotateBackgrounds.length], posX: 50, posY: 50, zoom: 1, darken: 0.4, blur: 0, ...(s.backgrounds.home ? { posX: s.backgrounds.home.posX, posY: s.backgrounds.home.posY, darken: s.backgrounds.home.darken, blur: s.backgrounds.home.blur } : {}) };
  }
  const primary = TABS.some((x) => x.key === tab);
  const treeLayer = s.treeArt?.placement === 'journey' && <div className={`tree-stage tree-stage-fit tree-layer-${s.treeArt.layer ?? 'back'}`} style={{ width: `${86 * (s.treeArt.scale ?? 1)}vw` }} aria-hidden="true"><JourneyTree journey={data.journey} animate={!reduced && s.animations === 'full'} lights={s.decorations} /></div>;
  return (
    <Ctx.Provider value={data}>
      <DesignEditControl.Provider value={{ editing, setEditing, clean, setClean }}>
      <DesignEditMode.Provider value={editing && !clean && data.journey.shareMode !== 'view'}>
      <JourneyArtwork.Provider value={s.sharedArtwork ? { id: 'artwork', assets: s.sharedArtwork } : null}>
      <div className={`journey-root theme-${s.theme} font-${s.fontStyle} ${editing ? 'is-editing' : ''}`} style={themeStyle(tk, s.fontStyle)}>
        {/* V1.4.2: decoration layers live outside the content scroller (#root), so they may extend under the status bar
            while text and controls never can. Order: theme background · personal background · tree · effects. */}
        {createPortal(<div className={`journey-backdrop theme-${s.theme}`} data-bg-level={bgLevel(tab)} data-home={tab === '' ? 'true' : undefined} style={themeStyle(tk, s.fontStyle)} aria-hidden="true">
          <div className="journey-bg" />
          {bg && primary && <BgLayer bg={bg} />}
          {s.treeArt?.layer !== 'front' && treeLayer}
          {!s.seasonal && SKY_TABS.includes(tab) && bgLevel(tab) !== 'plain' && s.theme === 'christmas-emerald' && s.decorations && !reduced && !gs.performanceMode && <div className="sky-layer"><Snow density={0.8} /></div>}
          {(s.seasonal || s.theme !== 'christmas-emerald') && tab !== 'wallet' && bgLevel(tab) !== 'plain' && s.decorations && !reduced && s.animations === 'full' && <SeasonalSky settings={s} economy={gs.performanceMode} tab={tab} />}
          {s.treeArt?.layer === 'front' && treeLayer}
        </div>, document.body)}
        {treePreview && <TreePreviewBar journeyId={id} design={treePreview} />}
        <div className="journey-content">
          {children(data)}
        </div>
        {createPortal(<div className={`journey-dock theme-${s.theme} font-${s.fontStyle}`} style={themeStyle(tk, s.fontStyle)}>
          <JourneyMiniPlayer journeyId={id} hide={tab === 'music' || tab === 'wallet' || tab === 'travel-doc'} />
          {editing && data.journey.shareMode !== 'view'
            ? <EditToolbar journeyId={id} />
            : <TabBar id={id} tab={tab} xmas={s.theme === 'christmas-emerald'} />}
        </div>, document.body)}
      </div>
      </JourneyArtwork.Provider>
      </DesignEditMode.Provider>
      </DesignEditControl.Provider>
    </Ctx.Provider>
  );
}

const TAB_ART: Record<string, string> = { '': 'home', journey: 'journey', map: 'map', pose: 'pose', wallet: 'wallet' };
function TabBar({ id, tab, xmas }: { id: string; tab: string; xmas: boolean }) {
  return (
    <nav className={`tabbar ${xmas ? 'tabbar-art' : ''}`} aria-label={t('Điều hướng chuyến đi')}>
      {TABS.map(tabItem => <DesignedTab key={tabItem.key} item={tabItem} active={tab === tabItem.key} id={id} xmas={xmas} />)}
    </nav>
  );
}
function DesignedTab({ item, active, id, xmas }: { item: typeof TABS[number]; active: boolean; id: string; xmas: boolean }) {
  const Icon = item.icon;
  const design = useComponentDesign('tab-' + item.label);
  const fallback = xmas ? <ArtIcon id={TAB_ART[item.key]} active={active} size={38} fallback={<Icon size={21} />} /> : <Icon size={21} />;
  return <DesignButton target={'tab-' + item.label} design={design} className={active ? 'on' : ''} fallback={fallback} label={t(item.label)} active={active} essential
    onClick={() => go(`/j/${id}${item.key ? '/' + item.key : ''}`)} />;
}
