import { FeatureDesignTitle } from '../../ui/design';
import { useEffect, useRef, useState } from 'react';
import { LuEllipsis, LuMusic2, LuPause, LuPlay, LuRepeat, LuRepeat1, LuShuffle, LuSkipBack, LuSkipForward, LuX } from 'react-icons/lu';
import { OFFICIAL_ART } from '../../lib/officialArt';
import type { MusicDesign, MusicPlaylist, MusicTrack } from '../../db/schema';
import { readBlob, saveFileAsBlob, updateJourneySettings } from '../../db/repo';
import { audioMime, displayTrackName, isDefaultPlaylistName, nextTrack } from '../../lib/music';
import { primeMedia, volumeControllable } from '../../lib/mediaUnlock';
import { t } from '../../lib/i18n';
import { uid } from '../../lib/util';
import { isPlaying as boxPlaying, onAudio, startAmbience, stopAmbience } from '../../art/audio';
import { Field, go, PageHeader, pickFiles, Sheet, useBlobUrl, useToast } from '../../ui/core';
import { useJourney } from '../journey/JourneyShell';

type Playback = { journey: string; list: string; track: string; playing: boolean };
let audio: HTMLAudioElement | undefined;
let objectUrl: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let timerAt: number | undefined;
let ramp: ReturnType<typeof setInterval> | undefined;
let state: Playback | undefined;
let generation = 0;
const listeners = new Set<() => void>();
const emit = () => {
  if (state && audio) state = { ...state, playing: !audio.paused };
  listeners.forEach(listener => listener());
};

function player() {
  if (!audio) {
    audio = new Audio();
    audio.addEventListener('play', emit);
    audio.addEventListener('pause', emit);
  }
  return audio;
}

function fadeTo(volume: number, ended?: () => void) {
  clearInterval(ramp);
  const element = player();
  const from = element.volume;
  let step = 0;
  ramp = setInterval(() => {
    step += 1;
    element.volume = from + (volume - from) * step / 12;
    if (step === 12) {
      clearInterval(ramp);
      ended?.();
    }
  }, 50);
}

async function playTrack(journey: string, list: MusicPlaylist, index: number, settings: MusicDesign, onTrack: (track: MusicTrack) => void) {
  const track = list.tracks[index];
  if (!track) return;
  const request = ++generation;
  const element = player();
  const data = await readBlob(track.blobId);
  if (request !== generation) return;
  if (!data || !data.blob.size) throw new Error(t('Không đọc được tệp âm thanh.'));
  clearInterval(ramp);
  stopAmbience();
  // Safari refuses blob: audio without a media type, so an untyped record is re-typed from its file name.
  const typed = data.blob.type ? data.blob : new Blob([data.blob], { type: audioMime({ name: data.rec.name || track.label, type: '' }) || 'audio/mpeg' });
  const newUrl = URL.createObjectURL(typed);
  element.src = newUrl;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = newUrl;
  element.loop = settings.repeat === 'track';
  state = { journey, list: list.id, track: track.blobId, playing: false };
  emit();
  const volume = settings.volume ?? .7;
  const fade = settings.fade && volumeControllable();
  element.volume = fade ? 0 : volume;
  element.onended = () => {
    emit();
    const following = nextTrack(list.tracks, index, 1, settings.repeat === 'playlist', settings.shuffle ? Math.random() : undefined);
    if (following !== undefined) void playTrack(journey, list, following, settings, onTrack).catch(() => undefined);
  };
  await element.play();
  if (fade) fadeTo(volume);
  onTrack(track);
  mediaSession(track, list, {
    play: () => void element.play().catch(() => undefined),
    pause: () => pause(),
    next: () => { const n = nextTrack(list.tracks, index, 1, true, settings.shuffle ? Math.random() : undefined); if (n !== undefined) void playTrack(journey, list, n, settings, onTrack).catch(() => undefined); },
    previous: () => { if (element.currentTime > 3) element.currentTime = 0; else { const n = nextTrack(list.tracks, index, -1, true); if (n !== undefined) void playTrack(journey, list, n, settings, onTrack).catch(() => undefined); } },
  });
}

/** Lock screen / Control Center metadata and buttons where the browser offers Media Session. */
function mediaSession(track: MusicTrack, list: MusicPlaylist, actions: { play: () => void; pause: () => void; next: () => void; previous: () => void }) {
  const session = (navigator as any).mediaSession;
  if (!session) return;
  try {
    const Meta = (window as any).MediaMetadata;
    if (Meta) session.metadata = new Meta({ title: displayTrackName(track.label), album: isDefaultPlaylistName(list.name) ? t(list.name.trim()) : list.name, artist: t('Những bước chân của Chang') });
    session.setActionHandler?.('play', actions.play);
    session.setActionHandler?.('pause', actions.pause);
    session.setActionHandler?.('nexttrack', actions.next);
    session.setActionHandler?.('previoustrack', actions.previous);
  } catch { /* optional API */ }
}

function pause(fade?: boolean) {
  ++generation;
  clearTimeout(timer);
  clearInterval(ramp);
  if (audio && fade && !audio.paused) fadeTo(0, () => audio?.pause());
  else audio?.pause();
}

let ambiencePlayer: HTMLAudioElement | undefined;
let ambienceUrl: string | undefined;
let ambienceTrack: string | undefined;

function stopEnvironment() {
  ambiencePlayer?.pause();
  if (ambiencePlayer) ambiencePlayer.removeAttribute('src');
  if (ambienceUrl) URL.revokeObjectURL(ambienceUrl);
  ambienceUrl = undefined;
  ambienceTrack = undefined;
}

const EMPTY: MusicDesign = { playlists: [] };

function usePlayback() {
  const [playback, setPlayback] = useState(state);
  useEffect(() => {
    const update = () => setPlayback(state);
    listeners.add(update);
    return () => { listeners.delete(update); };
  }, []);
  return playback;
}

/** True while this journey's personal music is actually playing (header indicator). */
/**
 * V1.4.5: no "audio/*" wildcard. On iOS a wildcard media type makes Safari offer Photo Library / Take Video before
 * "Choose File"; explicit audio extensions + audio MIME types point the picker at Files. Files with a missing or odd
 * MIME type are still recognised by extension and retyped on import.
 */
export const AUDIO_ACCEPT = '.mp3,.m4a,.aac,.wav,audio/mpeg,audio/mp3,audio/x-m4a,audio/aac,audio/wav,audio/x-wav';

export function useMusicPlaying(journeyId: string) {
  const playback = usePlayback();
  return !!playback && playback.journey === journeyId && playback.playing;
}

export function JourneyMiniPlayer({ journeyId, hide }: { journeyId: string; hide: boolean }) {
  const { journey } = useJourney();
  const playback = usePlayback();
  const [hiddenFor, setHiddenFor] = useState<string | undefined>(undefined);
  if (hide || !playback || playback.journey !== journeyId || hiddenFor === playback.track) return null;
  const list = journey.settings.music?.playlists.find(item => item.id === playback.list);
  const track = list?.tracks.find(item => item.blobId === playback.track);
  if (!track) return null;
  return <MiniBar journeyId={journeyId} title={displayTrackName(track.label)} coverId={list?.coverBlobId} theme={journey.settings.theme} playing={playback.playing}
    onToggle={() => {
      if (playback.playing) pause(journey.settings.music?.fade);
      else { primeMedia(player()); void audio?.play().catch(() => go(`/j/${journeyId}/music`)); }
    }}
    onHide={() => setHiddenFor(playback.track)} />;
}

/** Compact player that floats just above the tab bar (never in the header or the Dynamic Island). "Ẩn" only hides the
 * bar; the music keeps playing — pausing is the play/pause button. */
function MiniBar({ journeyId, title, coverId, theme, playing, onToggle, onHide }: { journeyId: string; title: string; coverId?: string; theme: string; playing: boolean; onToggle: () => void; onHide: () => void }) {
  const { url } = useBlobUrl(coverId);
  useEffect(() => { document.body.classList.add('has-mini'); return () => document.body.classList.remove('has-mini'); }, []);
  return <aside className="music-mini" aria-label={t('Trình phát thu gọn')} data-testid="music-mini">
    <button className="music-mini-open" onClick={() => go(`/j/${journeyId}/music`)} aria-label={`${t('Mở trình phát')}: ${title}`}>
      <span className="music-mini-cover">{url ? <img src={url} alt="" /> : <DefaultCover theme={theme} />}</span>
      <span className="music-mini-title">{title}</span>
    </button>
    <button className="icon-btn" aria-label={playing ? t('Tạm dừng nhạc') : t('Tiếp tục phát nhạc')} onClick={onToggle}>{playing ? <LuPause size={18} /> : <LuPlay size={18} />}</button>
    <button className="icon-btn" aria-label={t('Ẩn trình phát (nhạc vẫn phát)')} onClick={onHide}><LuX size={18} /></button>
  </aside>;
}

function formatPosition(seconds: number) {
  const time = Math.floor(Math.max(0, seconds));
  return `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`;
}

export function MusicStudio({ viewOnly = false }: { viewOnly?: boolean }) {
  const { journey } = useJourney();
  const toast = useToast();
  const settings = journey.settings.music ?? EMPTY;
  const currentSettings = useRef(settings);
  currentSettings.current = settings;
  const [viewPlaylist, setViewPlaylist] = useState<string | undefined>(undefined);
  const list = settings.playlists.find(item => item.id === (viewOnly && viewPlaylist ? viewPlaylist : settings.selected))
    ?? settings.playlists.find(item => item.id === settings.byTheme?.[journey.settings.theme])
    ?? settings.playlists[0];
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState(15);
  const [panel, setPanel] = useState<'library' | 'ambience' | 'timer'>('library');
  const [menu, setMenu] = useState<string | undefined>(undefined);
  const [timerEnds, setTimerEnds] = useState<number | undefined>(() => timerAt && timerAt > Date.now() ? timerAt : undefined);
  const playback = usePlayback();
  const { url: artworkUrl } = useBlobUrl(list?.coverBlobId);
  const [position, setPosition] = useState({ time: 0, duration: 0, seekable: false });
  useEffect(() => {
    const element = player();
    const update = () => setPosition({
      time: element.currentTime || 0, duration: Number.isFinite(element.duration) ? element.duration : 0,
      seekable: element.seekable.length > 0,
    });
    const events = ['loadedmetadata', 'durationchange', 'progress', 'timeupdate', 'emptied'] as const;
    for (const event of events) element.addEventListener(event, update);
    update();
    return () => { for (const event of events) element.removeEventListener(event, update); };
  }, []);
  const [busy, setBusy] = useState(false);
  const [musicBox, setMusicBox] = useState(boxPlaying());
  useEffect(() => onAudio(setMusicBox), []);
  const [environmentActive, setEnvironmentActive] = useState(() => ambienceTrack === settings.ambience?.blobId && !!ambiencePlayer && !ambiencePlayer.paused);
  const save = (patch: Partial<MusicDesign>) => updateJourneySettings(journey.id, { music: { ...currentSettings.current, ...patch } });
  const replace = (updated: MusicPlaylist) => save({ playlists: settings.playlists.map(item => item.id === updated.id ? updated : item) });
  const playing = playback?.journey === journey.id && playback.list === list?.id && playback.playing;
  const index = list?.tracks.findIndex(track => track.blobId === (playback?.list === list.id ? playback.track : settings.lastBlobId)) ?? -1;

  const play = async (position: number, listOverride?: MusicPlaylist) => {
    const target = listOverride ?? list;
    if (!target) return;
    primeMedia(player()); // before any await: keeps the tap's permission to play on iPhone
    try {
      await playTrack(journey.id, target, position, currentSettings.current, track => { if (!viewOnly) void save({ lastBlobId: track.blobId }); });
    } catch (error) {
      toast((error as Error).name === 'NotAllowedError' ? t('iPhone cần một lần chạm vào nút Phát để bật âm thanh. Hãy chạm Phát lần nữa.') : t('Không đọc được tệp âm thanh.'), 'warn');
    }
  };

  const toggle = () => {
    if (playing) return pause(settings.fade);
    primeMedia(player());
    if (state?.list === list?.id && audio?.src && !audio.ended && state?.track) {
      clearInterval(ramp);
      const element = audio;
      if (volumeControllable()) element.volume = settings.volume ?? .7;
      void element.play().catch(() => toast(t('iPhone cần một lần chạm vào nút Phát để bật âm thanh. Hãy chạm Phát lần nữa.'), 'warn'));
      return;
    }
    void play(Math.max(index, 0));
  };

  async function importCover() {
    if (!list) return;
    const [file] = await pickFiles('image/png,image/jpeg,image/webp');
    if (!file) return;
    try {
      if (file.size > 20 * 1024 ** 2) throw new Error();
      const preview = await createImageBitmap(file);
      preview.close();
      const record = await saveFileAsBlob(file, file.name, journey.id);
      await replace({ ...list, coverBlobId: record.id });
    } catch {
      toast(t('Không đọc được ảnh.'));
    }
  }

  /** Imports into the shown playlist, creating "Nhạc của tôi" first when the library is empty. Reports only what was really stored. */
  const importTracks = async () => {
    if (busy) return;
    const files = await pickFiles(AUDIO_ACCEPT, true);
    if (!files.length) return;
    setBusy(true);
    try {
      const tracks: MusicTrack[] = [];
      let rejected = 0;
      for (const file of files) {
        const mime = audioMime(file);
        if (!mime.startsWith('audio/') || !player().canPlayType(mime) || file.size > 40 * 1024 ** 2) { rejected++; continue; }
        const record = await saveFileAsBlob(new Blob([file], { type: mime }), file.name, journey.id);
        const stored = await readBlob(record.id);
        if (!stored || stored.blob.size !== file.size) { rejected++; continue; }
        tracks.push({ blobId: record.id, label: file.name.replace(/\.(mp3|m4a|aac|wav)$/i, ''), duration: await probeDuration(stored.blob) });
      }
      if (tracks.length) {
        const current = currentSettings.current;
        const target = current.playlists.find(item => item.id === list?.id);
        if (target) await save({ playlists: current.playlists.map(item => item.id === target.id ? { ...item, tracks: [...item.tracks, ...tracks] } : item) });
        else {
          const created: MusicPlaylist = { id: uid('playlist'), name: t('Nhạc của tôi'), tracks };
          await save({ playlists: [...current.playlists, created], selected: created.id });
        }
        toast(t('Đã nhập {0} bài hát.', tracks.length), 'ok');
      }
      if (rejected) toast(t('Không hỗ trợ định dạng âm thanh hoặc tệp lớn hơn 40 MB.') + ` (${rejected})`, 'warn');
    } catch (error) {
      toast((error as Error).message, 'warn');
    } finally {
      setBusy(false);
    }
  };

  const importEnvironment = async () => {
    const [file] = await pickFiles(AUDIO_ACCEPT);
    if (!file) return;
    const mime = audioMime(file);
    if (!mime.startsWith('audio/') || !player().canPlayType(mime) || file.size > 40 * 1024 ** 2) {
      toast(t('Không hỗ trợ định dạng âm thanh hoặc tệp lớn hơn 40 MB.'), 'warn');
      return;
    }
    try {
      const blob = await saveFileAsBlob(new Blob([file], { type: mime }), file.name, journey.id);
      stopEnvironment();
      setEnvironmentActive(false);
      await save({ ambience: { blobId: blob.id, label: file.name.replace(/\.(mp3|m4a|aac|wav)$/i, '') } });
      toast(t('Đã lưu âm thanh môi trường.'), 'ok');
    } catch (error) { toast((error as Error).message, 'warn'); }
  };

  async function toggleEnvironment() {
    if (environmentActive) {
      stopEnvironment();
      setEnvironmentActive(false);
      return;
    }
    const id = settings.ambience?.blobId;
    if (!id) return;
    const element = ambiencePlayer ??= new Audio();
    primeMedia(element);
    try {
      const result = await readBlob(id);
      if (!result || !result.blob.size) throw new Error();
      stopEnvironment();
      ambienceTrack = id;
      const typed = result.blob.type ? result.blob : new Blob([result.blob], { type: audioMime({ name: result.rec.name, type: '' }) || 'audio/mpeg' });
      ambienceUrl = URL.createObjectURL(typed);
      element.src = ambienceUrl;
      if (volumeControllable()) element.volume = settings.ambienceVolume ?? .45;
      element.loop = true;
      await element.play();
      setEnvironmentActive(true);
    } catch (error) {
      stopEnvironment();
      setEnvironmentActive(false);
      toast((error as Error).name === 'NotAllowedError' ? t('iPhone cần một lần chạm vào nút Phát để bật âm thanh. Hãy chạm Phát lần nữa.') : t('Không đọc được tệp âm thanh.'), 'warn');
    }
  }

  const tracks = list?.tracks ?? [];
  const menuIndex = tracks.findIndex(track => track.blobId === menu);
  const menuTrack = menuIndex >= 0 ? tracks[menuIndex] : undefined;
  const current = index >= 0 ? tracks[index] : undefined;
  const canVolume = volumeControllable();
  const repeat = settings.repeat ?? 'off';
  const cycleRepeat = () => {
    const next = repeat === 'off' ? 'playlist' : repeat === 'playlist' ? 'track' : 'off';
    if (audio) audio.loop = next === 'track';
    void save({ repeat: next });
  };

  const listName = (item?: MusicPlaylist) => item ? (isDefaultPlaylistName(item.name) ? t(item.name.trim()) : item.name) : t('Thư viện nhạc');
  const known = playback?.list === list?.id && position.duration > 0 ? position.duration : current?.duration;
  const durationLabel = known ? formatPosition(known) : '–:––';
  const moveTrack = (i: number, delta: number) => {
    const next = [...tracks]; const j = i + delta;
    if (!list || j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]]; void replace({ ...list, tracks: next });
  };

  return <div className="page music-page">
    <PageHeader title={<FeatureDesignTitle target="library:music" label={t('Xưởng âm nhạc')} />} back={`/j/${journey.id}`} />
    <div className="stack">
      {/* 1 · Now playing — always first */}
      <section className="card music-player" aria-label={t('Trình phát nhạc')} data-testid="music-player">
        <div className="music-cover-panel">
          <div className="music-artwork">{artworkUrl ? <img src={artworkUrl} alt="" /> : <DefaultCover theme={journey.settings.theme} />}</div>
          <div className="music-track-meta">
            <p className="music-list-name">{listName(list)}</p>
            <h2 className="display music-now" data-testid="music-now">{current ? displayTrackName(current.label) : (tracks.length ? t('Chưa chọn bài hát') : t('Thư viện nhạc đang trống'))}</h2>
            {playing ? <p className="xsmall music-live">♪ {t('Đang phát')}</p> : current && <p className="xsmall muted">{t('Tạm dừng')}</p>}
          </div>
        </div>
        {tracks.length > 0 && <div className="music-time">
          <input type="range" min="0" max={position.duration || 1} step=".1" value={Math.min(position.time, position.duration || 0)}
            disabled={!(playback?.list === list?.id && position.seekable)} aria-label={t('Tiến trình phát')} onChange={(event: any) => {
              if (audio && audio.seekable.length) audio.currentTime = Number(event.target.value);
            }} />
          <div><span>{formatPosition(playback?.list === list?.id ? position.time : 0)}</span><span data-testid="music-duration">{durationLabel}</span></div>
        </div>}
        {tracks.length > 0 ? <div className="music-transport">
          <button className={`icon-btn ${settings.shuffle ? 'on' : ''}`} aria-pressed={!!settings.shuffle} aria-label={t('Phát ngẫu nhiên')} disabled={viewOnly} onClick={() => save({ shuffle: !settings.shuffle })}><LuShuffle size={20} /></button>
          <button className="icon-btn" aria-label={t('Bài trước')} onClick={() => play(nextTrack(tracks, Math.max(index, 0), -1, true) ?? 0)}><LuSkipBack size={24} /></button>
          <button className="music-play" aria-label={playing ? t('Tạm dừng') : t('Phát')} data-testid="music-play" onClick={toggle}>{playing ? <LuPause size={30} /> : <LuPlay size={30} />}</button>
          <button className="icon-btn" aria-label={t('Bài tiếp theo')} onClick={() => play(nextTrack(tracks, index, 1, true, settings.shuffle ? Math.random() : undefined) ?? 0)}><LuSkipForward size={24} /></button>
          <button className={`icon-btn ${repeat !== 'off' ? 'on' : ''}`} aria-label={`${t('Lặp')}: ${repeat === 'track' ? t('Lặp một bài') : repeat === 'playlist' ? t('Lặp danh sách phát') : t('Tắt')}`} disabled={viewOnly} onClick={cycleRepeat}>{repeat === 'track' ? <LuRepeat1 size={20} /> : <LuRepeat size={20} />}</button>
        </div> : <div className="music-empty stack-s">
          <p className="muted small">{t('Chưa có bài hát nào. Nhập tệp MP3, M4A, AAC hoặc WAV từ app Tệp.')}</p>
          {!viewOnly && <button className="btn primary" disabled={busy} onClick={importTracks} data-testid="music-import-empty">{t('Nhập nhạc')}</button>}
        </div>}
        {!viewOnly && tracks.length > 0 && (canVolume
          ? <Field label={`${t('Âm lượng')} · ${Math.round((settings.volume ?? .7) * 100)}%`}><input type="range" min="0" max="1" step=".05" value={settings.volume ?? .7} onChange={(event: any) => {
              const volume = Number(event.target.value);
              if (audio) audio.volume = volume;
              void save({ volume });
            }} /></Field>
          : <p className="xsmall muted">{t('Trên iPhone, âm lượng nhạc được chỉnh bằng nút âm lượng của máy.')}</p>)}
      </section>

      {/* 2 · Sections — one at a time, so nothing hides at the bottom of a long page */}
      <div className="music-tabs" role="tablist" aria-label={t('Xưởng âm nhạc')}>
        {([['library', t('Danh sách phát')], ['ambience', t('Âm thanh nền')], ['timer', t('Hẹn giờ')]] as const)
          .filter(([key]) => key !== 'timer' || (!viewOnly && tracks.length > 0))
          .filter(([key]) => key !== 'ambience' || !viewOnly || !!settings.ambience)
          .map(([key, label]) => <button key={key} role="tab" aria-selected={panel === key} data-testid={`music-tab-${key}`} className={panel === key ? 'on' : ''} onClick={() => setPanel(key)}>{label}</button>)}
      </div>

      {panel === 'library' && (list || !viewOnly) && <section className="card stack-s" aria-label={t('Danh sách phát')} data-testid="music-library">
        {settings.playlists.length > 0 && <Field label={t('Danh sách phát')}><select value={(viewOnly ? viewPlaylist ?? settings.selected : settings.selected) ?? ''} onChange={(event: any) => {
          const selected = event.target.value || undefined;
          if (viewOnly) setViewPlaylist(selected);
          else void save({ selected });
        }}>
          <option value="">{t('Theo chủ đề')}</option>
          {settings.playlists.map(item => <option value={item.id} key={item.id}>{listName(item)}</option>)}
        </select></Field>}
        <ol className="music-list">
          {tracks.map((track, i) => <li key={track.blobId} className={i === index ? 'on' : ''} data-testid="music-track">
            <button className="music-row" onClick={() => play(i)} aria-label={`${t('Phát')}: ${displayTrackName(track.label)}`}>
              <span className="music-row-n">{i === index && playing ? '♪' : i + 1}</span>
              <span className="grow music-row-title">{displayTrackName(track.label)}</span>
              <span className="xsmall muted music-row-time">{track.duration ? formatPosition(track.duration) : ''}</span>
            </button>
            {!viewOnly && <button className="icon-btn music-row-more" aria-label={`${t('Tùy chọn')}: ${displayTrackName(track.label)}`} data-testid="music-track-more" onClick={() => setMenu(track.blobId)}><LuEllipsis size={20} /></button>}
          </li>)}
        </ol>
        {!viewOnly && <div className="music-actions">
          {tracks.length > 0 && <button className="btn small primary" disabled={busy} onClick={importTracks}>{busy ? t('Đang nhập…') : t('Nhập nhạc')}</button>}
          {list && <button className="btn small" onClick={importCover}>{t('Đổi ảnh bìa danh sách phát')}</button>}
          {list && <button className="btn small ghost" onClick={() => save({ selected: undefined, byTheme: { ...settings.byTheme, [journey.settings.theme]: list.id } })}>{t('Dùng danh sách này cho chủ đề hiện tại')}</button>}
        </div>}
        {!viewOnly && list && <details className="music-rename">
          <summary className="small">{t('Đổi tên danh sách phát')}</summary>
          <Field label={t('Tên danh sách phát')}><input key={list.id + list.name} defaultValue={listName(list)} maxLength={80} onBlur={(event: any) => {
            const value = event.target.value.trim();
            if (value && value !== listName(list)) void replace({ ...list, name: value });
          }} /></Field>
        </details>}
        {!viewOnly && <form className="row gap-s music-new" onSubmit={(event: Event) => {
          event.preventDefault();
          if (!name.trim()) return;
          const added = { id: uid('playlist'), name: name.trim(), tracks: [] };
          void save({ playlists: [...settings.playlists, added], selected: added.id });
          setName('');
        }}>
          <input className="grow" value={name} maxLength={80} placeholder={t('Tên danh sách phát mới')} aria-label={t('Tên danh sách phát')} onChange={(event: any) => setName(event.target.value)} />
          <button className="btn small" disabled={!name.trim()}>{t('Tạo danh sách phát')}</button>
        </form>}
      </section>}

      {panel === 'ambience' && <section className="card stack-s" data-testid="music-ambience">
        <p className="xsmall muted">{t('Phát riêng, song song với nhạc khi iPhone cho phép.')}</p>
        {settings.ambience && <div className="music-amb-row">
          <p className="grow music-amb-name">{displayTrackName(settings.ambience.label)}</p>
          <button className={`btn small ${environmentActive ? 'primary' : ''}`} onClick={toggleEnvironment}>{environmentActive ? t('Dừng âm thanh môi trường') : t('Phát âm thanh môi trường')}</button>
        </div>}
        {settings.ambience && !viewOnly && canVolume && <Field label={`${t('Âm lượng môi trường')} · ${Math.round((settings.ambienceVolume ?? .45) * 100)}%`}><input type="range" min="0" max="1" step=".05" value={settings.ambienceVolume ?? .45} onChange={(event: any) => {
          const volume = Number(event.target.value);
          if (ambiencePlayer && ambienceTrack === settings.ambience?.blobId) ambiencePlayer.volume = volume;
          void save({ ambienceVolume: volume });
        }} /></Field>}
        {!viewOnly && <button className="btn small" onClick={importEnvironment}>{settings.ambience ? t('Thay âm thanh môi trường') : t('Nhập âm thanh môi trường')}</button>}
        <label className="row gap-s music-box"><input type="checkbox" checked={musicBox} onChange={async (event: any) => {
          if (!event.target.checked) return stopAmbience();
          try { await startAmbience(); } catch (error) { toast((error as Error).message, 'warn'); }
        }} /> {t('Hộp nhạc Giáng sinh có sẵn (tạo bằng âm thanh tổng hợp)')}</label>
      </section>}

      {panel === 'timer' && !viewOnly && tracks.length > 0 && <section className="card stack-s" data-testid="music-timer">
        {timerEnds && <p className="music-timer-left">{t('Tắt nhạc lúc')} {new Date(timerEnds).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</p>}
        {canVolume && <label className="row gap-s"><input type="checkbox" checked={!!settings.fade} onChange={(event: any) => save({ fade: event.target.checked })} /> {t('Tăng giảm âm lượng từ từ')}</label>}
        <Field label={t('Tắt nhạc sau (phút)')}><input type="number" min="1" max="180" value={minutes} onChange={(event: any) => setMinutes(Number(event.target.value))} /></Field>
        <div className="row wrap gap-s">
          <button disabled={minutes < 1 || minutes > 180} className="btn small primary" onClick={() => {
            clearTimeout(timer); timerAt = Date.now() + minutes * 60_000; setTimerEnds(timerAt);
            timer = setTimeout(() => { timerAt = undefined; pause(settings.fade); }, minutes * 60_000);
            toast(t('Đã hẹn giờ tắt nhạc.'));
          }}>{t('Hẹn giờ')}</button>
          <button className="btn small ghost" disabled={!timerEnds} onClick={() => { clearTimeout(timer); timerAt = undefined; setTimerEnds(undefined); }}>{t('Hủy hẹn giờ')}</button>
        </div>
      </section>}
    </div>

    <Sheet open={!!menuTrack} onClose={() => setMenu(undefined)} title={menuTrack ? displayTrackName(menuTrack.label) : ''}>
      {menuTrack && list && <div className="stack-s" data-testid="music-track-menu">
        <Field label={t('Tên hiển thị')}><input key={menuTrack.blobId + menuTrack.label} defaultValue={menuTrack.label} maxLength={160} data-testid="music-rename" onBlur={(event: any) => {
          const label = event.target.value.trim();
          if (label && label !== menuTrack.label) void replace({ ...list, tracks: tracks.map(item => item.blobId === menuTrack.blobId ? { ...item, label } : item) });
        }} /></Field>
        <div className="music-menu-row">
          <button className="btn" disabled={busy || menuIndex <= 0} onClick={() => moveTrack(menuIndex, -1)}>↑ {t('Di chuyển lên')}</button>
          <button className="btn" disabled={busy || menuIndex >= tracks.length - 1} onClick={() => moveTrack(menuIndex, 1)}>↓ {t('Di chuyển xuống')}</button>
        </div>
        <button className="btn danger" onClick={() => {
          if (!confirm(t('Gỡ bài này khỏi danh sách phát?'))) return;
          if (playback?.track === menuTrack.blobId) pause();
          void replace({ ...list, tracks: tracks.filter(item => item.blobId !== menuTrack.blobId) });
          setMenu(undefined);
        }}>{t('Gỡ khỏi danh sách phát')}</button>
      </div>}
    </Sheet>
  </div>;
}

/** Default cover: the approved Christmas tree artwork for the Christmas theme, a themed vector note for the others. */
function DefaultCover({ theme }: { theme: string }) {
  if (theme === 'christmas') return <img src={OFFICIAL_ART['tree-wanderlust'].files.thumb} alt="" className="music-default-art" />;
  return <span className={`music-default-cover cover-${theme}`}><LuMusic2 size={44} /></span>;
}

/** Reads the track length once at import (best effort; 0 when the browser cannot tell). */
function probeDuration(blob: Blob): Promise<number | undefined> {
  return new Promise(resolve => {
    const probe = new Audio();
    const url = URL.createObjectURL(blob);
    const done = (value?: number) => { clearTimeout(limit); URL.revokeObjectURL(url); probe.removeAttribute('src'); resolve(value && Number.isFinite(value) ? Math.round(value) : undefined); };
    const limit = setTimeout(() => done(), 4000);
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => done(probe.duration);
    probe.onerror = () => done();
    probe.src = url;
  });
}
