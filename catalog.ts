export type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover: string;
  audioSrc?: string;
  mood: string;
  year: number;
  genre: string;
  provider?: 'tuned';
  providerId?: string;
  lyrics?: string[];
};

export const demoTracks: Track[] = [
  { id: 'kite-runner', title: 'Kite Runner', artist: 'Milo August', album: 'Small Hours', duration: 20, cover: '/covers/kite-runner.svg', audioSrc: '/audio/kite-runner.mp3', mood: 'Warm, weightless electronic', year: 2026, genre: 'Electronic', lyrics: ['Streetlights blur into gold', 'We take the long way home', 'Nothing here to hold us down', 'Just the quiet of this town'] },
  { id: 'glasshouse', title: 'Glasshouse', artist: 'Nia Sol', album: 'Soft Geometry', duration: 17, cover: '/covers/glasshouse.svg', audioSrc: '/audio/glasshouse.mp3', mood: 'Left-field pop', year: 2026, genre: 'Alternative', lyrics: ['I keep a window open', 'For the parts I never show', 'Every little reflection', 'Has somewhere else to go'] },
  { id: 'last-tram', title: 'Last Tram', artist: 'Juniper Vale', album: 'Night Service', duration: 23, cover: '/covers/last-tram.svg', audioSrc: '/audio/last-tram.mp3', mood: 'Late-night downtempo', year: 2026, genre: 'Downtempo', lyrics: ['One more stop, one more song', 'The city hums and carries on', 'Blue light on the avenue', 'Every road comes back to you'] },
  { id: 'afterimage', title: 'Afterimage', artist: 'Oren Fields', album: 'Afterimage', duration: 27, cover: '/covers/afterimage.svg', audioSrc: '/audio/afterimage.mp3', mood: 'Ambient, slow-blooming', year: 2026, genre: 'Ambient' },
  { id: 'soft-focus', title: 'Soft Focus', artist: 'Milo August', album: 'Small Hours', duration: 21, cover: '/covers/soft-focus.svg', audioSrc: '/audio/soft-focus.mp3', mood: 'Dusty, unhurried beats', year: 2026, genre: 'Chill' },
  { id: 'blue-hour', title: 'Blue Hour', artist: 'Nia Sol', album: 'Soft Geometry', duration: 16, cover: '/covers/blue-hour.svg', audioSrc: '/audio/blue-hour.mp3', mood: 'Deep, glassy house', year: 2026, genre: 'Electronic' },
];

export const formatTime = (seconds: number) => {
  if (!Number.isFinite(seconds)) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
};

export const normalizeRemoteTrack = (item: any): Track | null => {
  const id = item?.TrackId ?? item?.trackId ?? item?.Id ?? item?.id;
  const title = item?.Title ?? item?.title ?? item?.Name ?? item?.name;
  if (id == null || !title) return null;
  const artistValue = item?.ArtistName ?? item?.artistName ?? item?.Artist ?? item?.artist;
  const artist = typeof artistValue === 'string'
    ? artistValue
    : artistValue?.Name ?? artistValue?.name ?? 'Unknown artist';
  const albumValue = item?.AlbumName ?? item?.albumName ?? item?.Album ?? item?.album;
  const album = typeof albumValue === 'string'
    ? albumValue
    : albumValue?.Title ?? albumValue?.Name ?? 'Single';
  const durationRaw = item?.Duration ?? item?.duration ?? item?.DurationSeconds ?? 0;
  const parsedDuration = Number(durationRaw) || 0;
  const duration = parsedDuration > 1000 ? parsedDuration / 1000 : parsedDuration;
  const artwork = item?.ImageUrl ?? item?.imageUrl ?? item?.ArtworkUrl ?? item?.artworkUrl ?? item?.CoverUrl ?? item?.coverUrl;
  return {
    id: `tuned-${id}`,
    providerId: String(id),
    provider: 'tuned',
    title: String(title), artist: String(artist), album: String(album), duration,
    cover: typeof artwork === 'string' && artwork.startsWith('http') ? artwork : '/covers/afterimage.svg',
    mood: 'From the licensed catalogue', year: Number(item?.Year ?? item?.year ?? 0), genre: item?.Genre ?? item?.genre ?? 'Music',
  };
};
