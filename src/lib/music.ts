import type { MusicTrack } from '../db/schema';

export function nextTrack(
  tracks: readonly MusicTrack[], current: number, direction: number, wrap: boolean, random?: number,
): number | undefined {
  if (!tracks.length) return undefined;
  if (random !== undefined && tracks.length > 1) return (current + 1 + Math.floor(random * (tracks.length - 1))) % tracks.length;
  const next = current + direction;
  if (next >= 0 && next < tracks.length) return next;
  return wrap ? (next + tracks.length) % tracks.length : undefined;
}

export function audioMime(file: Pick<File, 'name' | 'type'>): string {
  const format = file.name.split('.').pop()?.toLowerCase();
  return ({ mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav' } as Record<string, string>)[format ?? '']
    ?? file.type;
}

/** Playlist names the app itself created (stored in Vietnamese). They are shown in the current language; names the
 * user typed are shown exactly as typed. */
export const DEFAULT_PLAYLIST_NAMES = ['Nhạc của tôi'];
export const isDefaultPlaylistName = (name: string) => DEFAULT_PLAYLIST_NAMES.includes(name.trim());

/**
 * Display form of a track title (the stored label is never changed). File names often use "-" or "_" as spaces and
 * "--" as a separator: "song-name--artist" → "song name – artist". Labels that already contain spaces are left alone
 * apart from trimming, so a name the user typed is shown as typed. No artist is ever guessed.
 */
export function displayTrackName(label: string): string {
  const raw = label.trim().replace(/\.(mp3|m4a|aac|wav)$/i, '');
  if (/\s/.test(raw)) return raw;
  return raw
    .replace(/[-_]{2,}/g, ' – ')
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^ – | – $/g, '')
    .trim() || raw;
}
