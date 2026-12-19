import { useEffect, useState } from 'react';
import { getSettings, saveSettings, DEFAULT_SETTINGS } from './db/repo';
import { onChange } from './db/idb';
import type { Expense, GlobalSettings, Journey } from './db/schema';
import { AppCtx } from './ui/app-context';
import { UpdateNotice } from './ui/UpdateNotice';
import { AutoTranslate, ContentTxProvider } from './ui/contentTx';
import { TranslatePage } from './features/global/Translate';
import { ArtworkPage } from './features/global/Artwork';
import { StorybookPage } from './features/memories/Storybook';
import { FramesPage } from './features/memories/Frames';
import { forwardNav, go, ToastHost, useLive, useRoute, useStore } from './ui/core';
import * as db from './db/idb';
import { setLang, t } from './lib/i18n';
import { prefersReducedMotion } from './lib/util';
import { GlobalHome } from './features/global/GlobalHome';
import { JourneyCreator } from './features/global/JourneyCreator';
import { Library, EditJourney } from './features/global/Library';
import { TravelWorld } from './features/global/TravelWorld';
import { SettingsPage } from './features/global/Settings';
import { VaultPage } from './features/global/Vault';
import { BackupPage } from './features/global/Backup';
import { OfflinePage } from './features/global/Offline';
import { ImportJourneyPage } from './features/global/ImportJourney';
import { ShareExport, ShareImport, SharedJourney, ShareWelcome } from './features/global/Share';
import { JourneyShell, useJourney } from './features/journey/JourneyShell';
import { JourneyHome } from './features/journey/JourneyHome';
import { JourneyTab } from './features/journey/JourneyTab';
import { MapTab } from './features/journey/MapTab';
import { PoseTab } from './features/journey/PoseTab';
import { WalletTab } from './features/wallet/WalletTab';
import { BudgetPage } from './features/wallet/Budget';
import { TravelDocPage } from './features/wallet/TravelDoc';
import { MemoriesHub, MemoryView } from './features/memories/Memories';
import { MemoryEditorPage } from './features/memories/MemoryEditor';
import { Capsules, EndingPage, ExportPage, PostcardStudio } from './features/memories/Extras';
import { FoodPassport } from './features/extras/Food';
import { ChecklistPage, EmergencyPage, LanguagePage, TransportPage, WeatherPage } from './features/extras/Travel';
import { MusicStudio } from './features/extras/MusicStudio';
import { MagicPage } from './features/extras/Magic';
import { AppearancePage, FeatureLibrary, SearchPage } from './features/extras/Misc';
import { BackgroundEditor } from './features/journey/Background';

export function App() {
  const [settings, setSettings] = useState<GlobalSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [sysReduced, setSysReduced] = useState(prefersReducedMotion('system'));

  useEffect(() => {
    getSettings()
      .then(async (s) => {
        // Share link: ?lang=zh (or en/ko/vi) sets the interface language for a recipient, never over a language the
        // person picked themselves. The parameter is then removed so it does not keep applying. No data in the URL.
        const wanted = new URLSearchParams(location.search).get('lang');
        if (wanted && ['vi', 'zh', 'en', 'ko'].includes(wanted)) {
          if (s.languageSource !== 'user' && s.language !== wanted) s = await saveSettings({ language: wanted as GlobalSettings['language'], languageSource: 'link' });
          history.replaceState(null, '', location.pathname + location.hash);
        }
        setSettings(s); setReady(true);
      })
      .catch((e) => setFatal(String(e?.message ?? e)));
    const off = onChange(() => getSettings().then(setSettings).catch(() => {}));
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const f = () => setSysReduced(mq.matches);
    mq.addEventListener?.('change', f);
    return () => (off(), mq.removeEventListener?.('change', f));
  }, []);
  setLang(settings.language);
  const reduced = settings.reducedMotion === 'on' || (settings.reducedMotion === 'system' && sysReduced);
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduced);
    document.documentElement.lang = settings.language === 'zh' ? 'zh-CN' : settings.language;
  }, [reduced, settings.language]);

  if (fatal)
    return (
      <div className="page theme-global">
        <h1>{t('Không mở được bộ nhớ')}</h1>
        <p className="error">{fatal}</p>
        <p>{t('Ứng dụng cần IndexedDB. Trên iPhone, chế độ Duyệt web riêng tư có thể chặn bộ nhớ — hãy mở trong tab thường hoặc từ Màn hình chính.')}</p>
      </div>
    );
  if (!ready) return <div className="boot" aria-busy="true" />;
  return (
    <AppCtx.Provider value={{ settings, reduced }}>
      <ToastHost>
        <UpdateNotice />
        <ContentTxProvider>
          <AutoTranslate />
          <Router key={settings.language} />
        </ContentTxProvider>
      </ToastHost>
    </AppCtx.Provider>
  );
}

const scrollMemory = new Map<string, number>();
let previousKey = '';
const routeKey = (hash: string) => hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent).join('/');
// Registered before any component listens: the old page is still on screen, so its position is exact.
addEventListener('hashchange', event => {
  const root = document.getElementById('root');
  if (root) scrollMemory.set(routeKey(new URL(event.oldURL).hash), root.scrollTop);
});

function Router() {
  const r = useRoute();
  const key = r.join('/');
  useEffect(() => {
    // The app scrolls inside #root (below the safe area), not the window. Going back (browser/edge swipe or a back
    // arrow that returns to a page seen before) restores where the reader was; any new page starts at the top.
    const root = document.getElementById('root');
    // "back" = the history gesture/back button (go() marks forward moves) or moving up to a parent page
    const back = !forwardNav.current || (previousKey.startsWith(key + '/') && key.length > 0);
    forwardNav.current = false;
    previousKey = key;
    const saved = back ? scrollMemory.get(key) : undefined;
    root?.scrollTo(0, saved ?? 0);
    // the page may still be laying out: retry once it has, unless the reader has already scrolled
    const placed = root?.scrollTop ?? 0;
    let frame = 0;
    if (saved) frame = requestAnimationFrame(() => requestAnimationFrame(() => { if (root && root.scrollTop === placed) root.scrollTo(0, saved); }));
    window.scrollTo(0, 0);
    return () => cancelAnimationFrame(frame);
  }, [key]);
  const [a, b, c, d, e] = r;
  switch (a) {
    case undefined:
      return <GlobalHome />;
    case 'new':
      return <JourneyCreator />;
    case 'library':
      return <Library />;
    case 'world':
      return <TravelWorld />;
    case 'settings':
      return <SettingsPage />;
    case 'vault':
      return <VaultPage />;
    case 'backup':
      return <BackupPage />;
    case 'offline':
      return <OfflinePage />;
    case 'share-import':
      return <ShareImport />;
    case 'welcome':
      return <ShareWelcome />;
    case 'import':
      return <ImportJourneyPage />;
    case 'translate':
      return <TranslatePage />;
    case 'artwork':
      return <ArtworkPage />;
    case 'background':
      return <BackgroundEditor back="/" />;
    case 'j':
      if (!b) return <GlobalHome />;
      return <JourneyShell id={b} tab={c ?? ''}>{data => data.journey.shareMode === 'view' ? <ViewOnlyRoute tab={c} detail={d} /> : <JourneyRoute journeyId={b} c={c} d={d} e={e} />}</JourneyShell>;
    default:
      go('/');
      return null;
  }
}

function ViewOnlyRoute({ tab, detail }: { tab?: string; detail?: string }) {
  const { journey } = useJourney();
  const expenses = useStore<Expense>('expenses', journey.id);
  if (!tab) return <JourneyHome viewOnly />;
  if (tab === 'map') return <MapTab viewOnly />;
  if (tab === 'features') return <FeatureLibrary viewOnly />;
  if (tab === 'music') return <MusicStudio viewOnly />;
  if (tab === 'journey') return <JourneyTab dayId={detail} viewOnly />;
  if (tab === 'postcards') return <PostcardStudio viewOnly />;
  if (tab === 'pose') return <PoseTab viewOnly />;
  if (tab === 'storybook') return <StorybookPage viewOnly />;
  if (tab === 'memories') {
    if (!detail || ['book', 'gallery', 'keepsakes'].includes(detail)) return <MemoriesHub view={detail} viewOnly />;
    return <MemoryView id={detail} viewOnly />;
  }
  if (tab === 'food') return <FoodPassport viewOnly />;
  if (tab === 'capsules') return <Capsules viewOnly />;
  if (tab === 'magic') return <MagicPage viewOnly />;
  if (tab === 'wallet') return <WalletTab viewOnly />;
  // V1.4.10: a full share carries these; the real pages are shown, with their editing controls hidden
  if (tab === 'emergency') return <EmergencyPage />;
  if (tab === 'checklist') return <ChecklistPage />;
  if (tab === 'travel-doc' && (journey.travelCard || journey.hotel)) return <TravelDocPage />;
  if (tab === 'budget' && expenses.length) return <BudgetPage />;
  return <SharedJourney tab={tab} />;
}

function JourneyRoute({ journeyId, c, d, e }: { journeyId: string; c?: string; d?: string; e?: string }) {
  switch (c) {
    case undefined:
      return <JourneyHome />;
    case 'journey':
      return <JourneyTab dayId={d} />;
    case 'map':
      return <MapTab />;
    case 'pose':
      return <PoseTab />;
    case 'wallet':
      return <WalletTab />;
    case 'budget':
      return <BudgetPage />;
    case 'travel-doc':
      return <TravelDocPage />;
    case 'memories':
      if (d === 'new') return <MemoryEditorPage />;
      if (d && ['book', 'gallery', 'keepsakes'].includes(d)) return <MemoriesHub view={d} />;
      if (d && e === 'edit') return <MemoryEditorPage memoryId={d} />;
      if (d) return <MemoryView id={d} />;
      return <MemoriesHub />;
    case 'postcards':
      return <PostcardStudio />;
    case 'storybook':
      return <StorybookPage />;
    case 'frames':
      return <FramesPage />;
    case 'capsules':
      return <Capsules />;
    case 'ending':
      return <EndingPage />;
    case 'export':
      return <ExportPage />;
    case 'food':
      return <FoodPassport />;
    case 'language':
      return <LanguagePage />;
    case 'transport':
      return <TransportPage />;
    case 'weather':
      return <WeatherPage />;
    case 'checklist':
      return <ChecklistPage />;
    case 'emergency':
      return <EmergencyPage />;
    case 'share':
      return <ShareExport />;
    case 'music':
      return <MusicStudio />;
    case 'magic':
      return <MagicPage />;
    case 'features':
      return <FeatureLibrary />;
    case 'search':
      return <SearchPage />;
    case 'backup':
      return <BackupPage designJourneyId={journeyId} />;
    case 'vault':
      return <VaultPage designJourneyId={journeyId} />;
    case 'offline':
      return <OfflinePage designJourneyId={journeyId} />;
    case 'translate':
      return <TranslatePage designJourneyId={journeyId} />;
    case 'artwork':
      return <ArtworkPage designJourneyId={journeyId} />;
    case 'appearance':
      return <AppearancePage />;
    case 'background':
      return <BgRoute />;
    case 'edit':
      return <EditRoute />;
    default:
      return <JourneyHome />;
  }
}

function BgRoute() {
  const id = location.hash.split('/')[2];
  const [j] = useLive(() => db.get<Journey>('journeys', id), [id], undefined as Journey | undefined);
  if (!j) return null;
  return <BackgroundEditor journey={j} back={`/j/${id}/appearance`} />;
}
function EditRoute() {
  const id = location.hash.split('/')[2];
  const [j] = useLive(() => db.get<Journey>('journeys', id), [id], undefined as Journey | undefined);
  if (!j) return null;
  return <EditJourney j={j} onClose={() => go(`/j/${id}/appearance`)} />;
}
