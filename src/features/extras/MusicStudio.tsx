import { FeatureDesignTitle } from '../../ui/design';
import { useEffect, useRef, useState } from 'react';
import { LuMusic2, LuPause, LuPlay, LuX } from 'react-icons/lu';
import type { MusicDesign, MusicPlaylist, MusicTrack } from '../../db/schema';
import { readBlob, saveFileAsBlob, updateJourneySettings } from '../../db/repo';
import { audioMime, nextTrack } from '../../lib/music';
import { t } from '../../lib/i18n';
import { uid } from '../../lib/util';
import { stopAmbience } from '../../art/audio';
import { Field, go, PageHeader, pickFiles, useBlobUrl, useToast } from '../../ui/core';
import { useJourney } from '../journey/JourneyShell';

type Playback = { journey: string; list: string; track: string; playing: boolean };
let audio: HTMLAudioElement | undefined;
let objectUrl: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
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
  const newUrl = URL.createObjectURL(data.blob);
  element.src = newUrl;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = newUrl;
  element.loop = settings.repeat === 'track';
  state = { journey, list: list.id, track: track.blobId, playing: false };
  emit();
  const volume = settings.volume ?? .7;
  element.volume = settings.fade ? 0 : volume;
  element.onended = () => {
    emit();
    const following = nextTrack(list.tracks, index, 1, settings.repeat === 'playlist', settings.shuffle ? Math.random() : undefined);
    if (following !== undefined) void playTrack(journey, list, following, settings, onTrack).catch(() => undefined);
  };
  await element.play();
  if (settings.fade) fadeTo(volume);
  onTrack(track);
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

export function JourneyMiniPlayer({ journeyId, hide }: { journeyId: string; hide: boolean }) {
  const { journey } = useJourney();
  const playback = usePlayback();
  const [hiddenFor, setHiddenFor] = useState<string | undefined>(undefined);
  if (hide || !playback || playback.journey !== journeyId || hiddenFor === playback.track) return null;
  const list = journey.settings.music?.playlists.find(item => item.id === playback.list);
  const track = list?.tracks.find(item => item.blobId === playback.track);
  if (!track) return null;
  return <aside className="music-mini" aria-label={t('Trình phát thu gọn')}>
    <button className="link-btn music-mini-title" onClick={() => go(`/j/${journeyId}/music`)}>{track.label}</button>
    <button className="icon-btn" aria-label={playback.playing ? t('Tạm dừng nhạc') : t('Tiếp tục phát nhạc')} onClick={() => {
      if (playback.playing) pause(journey.settings.music?.fade);
      else void audio?.play().catch(() => go(`/j/${journeyId}/music`));
    }}>{playback.playing ? <LuPause size={17} /> : <LuPlay size={17} />}</button>
    <button className="icon-btn" aria-label={t('Ẩn trình phát')} onClick={() => setHiddenFor(playback.track)}><LuX size={17} /></button>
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
  const [environmentActive, setEnvironmentActive] = useState(() => ambienceTrack === settings.ambience?.blobId && !!ambiencePlayer && !ambiencePlayer.paused);
  const { url: preparedAmbience } = useBlobUrl(settings.ambience?.blobId);
  const save = (patch: Partial<MusicDesign>) => updateJourneySettings(journey.id, { music: { ...currentSettings.current, ...patch } });
  const replace = (updated: MusicPlaylist) => save({ playlists: settings.playlists.map(item => item.id === updated.id ? updated : item) });
  const playing = playback?.journey === journey.id && playback.list === list?.id && playback.playing;
  const index = list?.tracks.findIndex(track => track.blobId === (playback?.list === list.id ? playback.track : settings.lastBlobId)) ?? -1;

  const play = async (position: number) => {
    if (!list) return;
    try {
      await playTrack(journey.id, list, position, settings, track => { if (!viewOnly) void save({ lastBlobId: track.blobId }); });
    } catch (error) {
      toast((error as Error).name === 'NotAllowedError' ? t('Chạm Phát lần nữa để cho phép âm thanh.') : t('Không đọc được tệp âm thanh.'));
    }
  };

  const toggle = () => {
    if (playing) return pause(settings.fade);
    if (state?.list === list?.id && audio?.src && !audio.ended) {
      clearInterval(ramp);
      const element = audio;
      element.volume = settings.volume ?? .7;
      void element.play().catch(() => toast(t('Chạm Phát lần nữa để cho phép âm thanh.')));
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

  const importTracks = async () => {
    if (!list || busy) return;
    const files = await pickFiles('audio/*,.mp3,.m4a,.aac,.wav', true);
    if (!files.length) return;
    setBusy(true);
    try {
      const tracks: MusicTrack[] = [];
      for (const file of files) {
        const mime = audioMime(file);
        if (!mime.startsWith('audio/') || !player().canPlayType(mime) || file.size > 40 * 1024 ** 2) {
          toast(t('Không hỗ trợ định dạng âm thanh hoặc tệp lớn hơn 40 MB.'));
          continue;
        }
        const blob = await saveFileAsBlob(new Blob([file], { type: mime }), file.name, journey.id);
        tracks.push({ blobId: blob.id, label: file.name });
      }
      if (tracks.length) await replace({ ...list, tracks: [...list.tracks, ...tracks] });
    } catch (error) {
      toast((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const importEnvironment = async () => {
    const [file] = await pickFiles('audio/*,.mp3,.m4a,.aac,.wav');
    if (!file) return;
    const mime = audioMime(file);
    if (!mime.startsWith('audio/') || !player().canPlayType(mime) || file.size > 40 * 1024 ** 2) {
      toast(t('Không hỗ trợ định dạng âm thanh hoặc tệp lớn hơn 40 MB.'));
      return;
    }
    try {
      const blob = await saveFileAsBlob(new Blob([file], { type: mime }), file.name, journey.id);
      stopEnvironment();
      setEnvironmentActive(false);
      await save({ ambience: { blobId: blob.id, label: file.name } });
    } catch (error) { toast((error as Error).message); }
  };

  async function toggleEnvironment() {
    if (environmentActive) {
      stopEnvironment();
      setEnvironmentActive(false);
      return;
    }
    const id = settings.ambience?.blobId;
    if (!id || !preparedAmbience) return;
    const element = ambiencePlayer ??= new Audio();
    try {
      const result = await readBlob(id);
      if (!result || !result.blob.size) throw new Error();
      stopEnvironment();
      ambienceTrack = id;
      ambienceUrl = URL.createObjectURL(result.blob);
      element.src = ambienceUrl;
      element.volume = settings.ambienceVolume ?? .45;
      element.loop = true;
      await element.play();
      setEnvironmentActive(true);
    } catch {
      stopEnvironment();
      setEnvironmentActive(false);
      toast(t('Không đọc được tệp âm thanh.'));
    }
  }

  return <div className="page music-page">
    <PageHeader title={<FeatureDesignTitle target="library:music" label={t('Xưởng âm nhạc')} />} back={`/j/${journey.id}/features`} />
    <div className="stack">
      {!viewOnly && <form className="card stack-s" onSubmit={(event: Event) => {
        event.preventDefault();
        if (!name.trim()) return;
        const added = { id: uid('playlist'), name: name.trim(), tracks: [] };
        void save({ playlists: [...settings.playlists, added], selected: added.id });
        setName('');
      }}>
        <Field label={t('Tên danh sách phát')}><input value={name} maxLength={80} onChange={(event: any) => setName(event.target.value)} /></Field>
        <button className="btn">{t('Tạo danh sách phát')}</button>
      </form>}
      {list && <section className="card stack-s">
        <div className="music-cover-panel">
          <div className="music-artwork">{artworkUrl ? <img src={artworkUrl} alt="" /> : <LuMusic2 size={46} />}</div>
          <div className="music-track-meta">
            <p className="muted small">{list.name}</p>
            <h2 className="display">{list.tracks[index]?.label ?? t('Chưa chọn bài hát')}</h2>
            {!viewOnly && <button className="btn small" onClick={importCover}>{t('Đổi ảnh bìa danh sách phát')}</button>}
          </div>
        </div>
        {playback?.journey === journey.id && playback.list === list.id && position.duration > 0 && <div className="music-time">
          <input type="range" min="0" max={position.duration} step=".1" value={Math.min(position.time, position.duration)}
            disabled={!position.seekable} aria-label={t('Tiến trình phát')} onChange={(event: any) => {
              if (audio && audio.seekable.length) audio.currentTime = Number(event.target.value);
            }} />
          <div><span>{formatPosition(position.time)}</span><span>{formatPosition(position.duration)}</span></div>
        </div>}
        <Field label={t('Danh sách phát')}><select value={(viewOnly ? viewPlaylist ?? settings.selected : settings.selected) ?? ''} onChange={(event: any) => {
          const selected = event.target.value || undefined;
          if (viewOnly) setViewPlaylist(selected);
          else void save({ selected });
        }}>
          <option value="">{t('Theo chủ đề')}</option>
          {settings.playlists.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select></Field>
        {!viewOnly && <><button className="btn small" onClick={() => save({ selected: undefined, byTheme: { ...settings.byTheme, [journey.settings.theme]: list.id } })}>{t('Dùng danh sách này cho chủ đề hiện tại')}</button>
        <button className="btn small" disabled={busy} onClick={importTracks}>{t('Nhập tệp nhạc')}</button>
        {list.tracks.map((track, i) => <div key={track.blobId} className="stack-s">
          <Field label={t('Tên hiển thị')}><input key={track.label} defaultValue={track.label} maxLength={160} onBlur={(event: any) => {
            const label = event.target.value.trim();
            if (label && label !== track.label) void replace({ ...list, tracks: list.tracks.map(item => item === track ? { ...item, label } : item) });
          }} /></Field>
          <div className="row wrap gap-s">
            <button className="btn small" onClick={() => play(i)}>{t('Phát')}</button>
            <button className="btn small" aria-label={t('Di chuyển lên')} disabled={busy || i === 0} onClick={() => {
              const tracks = [...list.tracks];
              [tracks[i - 1], tracks[i]] = [tracks[i], tracks[i - 1]];
              void replace({ ...list, tracks });
            }}>↑</button>
            <button className="btn small ghost" disabled={busy} onClick={() => {
              if (playback?.track === track.blobId) pause();
              void replace({ ...list, tracks: list.tracks.filter(item => item !== track) });
            }}>{t('delete')}</button>
          </div>
        </div>)}</>}
        {viewOnly && <ol>{list.tracks.map(track => <li key={track.blobId}>{track.label}</li>)}</ol>}
        <div className="row wrap gap-s">
          <button className="btn small" disabled={!list.tracks.length} onClick={() => play(nextTrack(list.tracks, Math.max(index, 0), -1, true) ?? 0)}>{t('Bài trước')}</button>
          <button className="btn primary" disabled={!list.tracks.length} onClick={toggle}>{playing ? t('Tạm dừng') : t('Phát')}</button>
          <button className="btn small" disabled={!list.tracks.length} onClick={() => play(nextTrack(list.tracks, index, 1, true) ?? 0)}>{t('Bài tiếp theo')}</button>
        </div>
        {!viewOnly && <><Field label={t('Âm lượng')}><input type="range" min="0" max="1" step=".05" value={settings.volume ?? .7} onChange={(event: any) => {
          const volume = Number(event.target.value);
          if (audio) audio.volume = volume;
          void save({ volume });
        }} /></Field>
        <Field label={t('Lặp')}><select value={settings.repeat ?? 'off'} onChange={(event: any) => {
          if (audio) audio.loop = event.target.value === 'track';
          void save({ repeat: event.target.value });
        }}><option value="off">{t('Tắt')}</option><option value="track">{t('Lặp một bài')}</option><option value="playlist">{t('Lặp danh sách phát')}</option></select></Field>
        <label><input type="checkbox" checked={!!settings.shuffle} onChange={(event: any) => save({ shuffle: event.target.checked })} /> {t('Phát ngẫu nhiên')}</label>
        <label><input type="checkbox" checked={!!settings.fade} onChange={(event: any) => save({ fade: event.target.checked })} /> {t('Tăng giảm âm lượng từ từ')}</label>
        <Field label={t('Tắt nhạc sau (phút)')}><input type="number" min="1" max="180" value={minutes} onChange={(event: any) => setMinutes(Number(event.target.value))} /></Field>
        <div className="row wrap gap-s">
          <button disabled={minutes < 1 || minutes > 180} className="btn small" onClick={() => { clearTimeout(timer); timer = setTimeout(() => pause(settings.fade), minutes * 60_000); toast(t('Đã hẹn giờ tắt nhạc.')); }}>{t('Hẹn giờ')}</button>
          <button className="btn small ghost" onClick={() => clearTimeout(timer)}>{t('Hủy hẹn giờ')}</button>
        </div></>}
      </section>}
      {(!viewOnly || settings.ambience) && <section className="card stack-s">
        <h3>{t('Âm thanh môi trường')}</h3>
        {!viewOnly && <button className="btn" onClick={importEnvironment}>{t('Nhập âm thanh môi trường')}</button>}
        {settings.ambience && <>
          <p>{settings.ambience.label}</p>
          <button className="btn" disabled={!preparedAmbience} onClick={toggleEnvironment}>{environmentActive ? t('Dừng âm thanh môi trường') : t('Phát âm thanh môi trường')}</button>
          {!viewOnly && <Field label={t('Âm lượng môi trường')}><input type="range" min="0" max="1" step=".05" value={settings.ambienceVolume ?? .45} onChange={(event: any) => {
            const volume = Number(event.target.value);
            if (ambiencePlayer && ambienceTrack === settings.ambience?.blobId) ambiencePlayer.volume = volume;
            void save({ ambienceVolume: volume });
          }} /></Field>}
        </>}
      </section>}
    </div>
  </div>;
}
