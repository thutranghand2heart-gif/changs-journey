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
