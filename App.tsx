import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Activity, Album, ArrowDownToLine, AudioLines, BadgeCheck, Check, ChevronDown, ChevronLeft,
  ChevronRight, CircleHelp, Clock3, Disc3, Ellipsis, Heart, Headphones, Home, ListMusic,
  ListPlus, LoaderCircle, LogOut, Menu, Mic2, MoreHorizontal, Music2, Pause, Play,
  Plus, Radio, Repeat, Repeat1, Search, Settings2, Shuffle, SkipBack, SkipForward,
  SlidersHorizontal, Sparkles, Volume1, Volume2, VolumeX, X, Zap,
} from 'lucide-react';
import { demoTracks, formatTime, type Track } from './data/catalog';
import { getLicensedStream, getProviderStatus, logLicensedPlay, searchLicensedCatalogue, type ProviderStatus } from './lib/provider';

type Page = 'home' | 'search' | 'library' | 'settings' | 'album' | 'artist' | 'playlist' | 'liked' | 'recent';
type Playlist = { id: string; name: string; trackIds: string[]; createdAt: number };
type RepeatMode = 'off' | 'all' | 'one';

const load = <T,>(key: string, fallback: T): T => {
  try { const raw = localStorage.getItem(`sidea:${key}`); return raw ? JSON.parse(raw) as T : fallback; }
  catch { return fallback; }
};
const save = (key: string, value: unknown) => { try { localStorage.setItem(`sidea:${key}`, JSON.stringify(value)); } catch { /* storage can be disabled */ } };
const unique = (tracks: Track[]) => tracks.filter((track, i) => tracks.findIndex((other) => other.id === track.id) === i);
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'S';

function Cover({ track, className = '' }: { track: Track; className?: string }) {
  return <div className={`cover ${className}`}><img src={track.cover} alt={`${track.album} cover`} loading="lazy" onError={(event) => { event.currentTarget.src = '/covers/afterimage.svg'; }} /></div>;
}

function App() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const lastMilestoneRef = useRef(false);
  const playGuidRef = useRef('');
  const [page, setPage] = useState<Page>('home');
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => load('volume', 0.78));
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [queue, setQueue] = useState<Track[]>([]);
  const [showQueue, setShowQueue] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [liked, setLiked] = useState<string[]>(() => load('liked', []));
  const [playlists, setPlaylists] = useState<Playlist[]>(() => load('playlists', [
    { id: 'late-checkout', name: 'Late checkout', trackIds: ['last-tram', 'afterimage', 'kite-runner'], createdAt: Date.now() - 86400000 * 3 },
    { id: 'open-windows', name: 'Open windows', trackIds: ['glasshouse', 'blue-hour', 'soft-focus'], createdAt: Date.now() - 86400000 },
  ]));
  const [recent, setRecent] = useState<string[]>(() => load('recent', []));
  const [userName, setUserName] = useState(() => load('userName', 'Listener'));
  const [editName, setEditName] = useState(false);
  const [nameDraft, setNameDraft] = useState(userName);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTab, setSearchTab] = useState<'all' | 'tracks' | 'artists' | 'albums'>('all');
  const [remoteTracks, setRemoteTracks] = useState<Track[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState('');
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);
  const [providerLoading, setProviderLoading] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('');
  const [selectedAlbum, setSelectedAlbum] = useState('');
  const [selectedArtist, setSelectedArtist] = useState('');
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false);
  const [playlistDraft, setPlaylistDraft] = useState('');
  const [trackForPlaylist, setTrackForPlaylist] = useState<Track | null>(null);
  const [toast, setToast] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [ambientMotion, setAmbientMotion] = useState(() => load('ambientMotion', true));

  const allTracks = useMemo(() => unique([...demoTracks, ...remoteTracks]), [remoteTracks]);
  const trackById = useCallback((id: string) => allTracks.find((track) => track.id === id), [allTracks]);
  const likedTracks = useMemo(() => liked.map(trackById).filter(Boolean) as Track[], [liked, trackById]);
  const recentTracks = useMemo(() => recent.map(trackById).filter(Boolean) as Track[], [recent, trackById]);
  const activePlaylist = playlists.find((playlist) => playlist.id === selectedPlaylistId);
  const activeAlbumTracks = useMemo(() => allTracks.filter((track) => track.album === selectedAlbum), [allTracks, selectedAlbum]);
  const activeArtistTracks = useMemo(() => allTracks.filter((track) => track.artist === selectedArtist), [allTracks, selectedArtist]);

  useEffect(() => save('liked', liked), [liked]);
  useEffect(() => save('playlists', playlists), [playlists]);
  useEffect(() => save('recent', recent), [recent]);
  useEffect(() => save('volume', volume), [volume]);
  useEffect(() => save('userName', userName), [userName]);
  useEffect(() => save('ambientMotion', ambientMotion), [ambientMotion]);
  useEffect(() => { if (audioRef.current) audioRef.current.volume = muted ? 0 : volume; }, [volume, muted]);
  useEffect(() => { getProviderStatus().then(setProviderStatus).catch(() => setProviderStatus({ configured: false, provider: 'Tuned Global', missing: [], message: 'Could not reach the local provider bridge.' })); }, []);
  useEffect(() => () => { hlsRef.current?.destroy(); }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2600);
  }, []);

  const providerLog = useCallback((track: Track, type: 'Start' | 'Progress' | 'Skip' | 'End', seconds: number) => {
    if (track.provider !== 'tuned' || !track.providerId) return;
    void logLicensedPlay({ trackId: track.providerId, logPlayType: type, seconds, source: 'Search', sourceId: 0, guid: playGuidRef.current }).catch((error) => console.warn('Provider play log:', error));
  }, []);

  const playTrack = useCallback(async (track: Track, list?: Track[]) => {
    const audio = audioRef.current;
    if (!audio) return;
    setLoadingTrack(true);
    audio.pause();
    hlsRef.current?.destroy();
    hlsRef.current = null;
    audio.removeAttribute('src');
    audio.load();
    setCurrentTime(0);
    setDuration(track.duration || 0);
    setCurrentTrack(track);
    lastMilestoneRef.current = false;
    playGuidRef.current = (globalThis.crypto?.randomUUID?.() || `sidea-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    if (list?.length) setQueue(unique(list));
    else setQueue((previous) => previous.some((item) => item.id === track.id) ? previous : [track, ...previous]);
    setRecent((previous) => [track.id, ...previous.filter((id) => id !== track.id)].slice(0, 30));
    try {
      let source = track.audioSrc;
      if (track.provider === 'tuned' && track.providerId) {
        const result = await getLicensedStream(track.providerId);
        source = result.streamUrl;
        providerLog(track, 'Start', 0);
      }
      if (!source) throw new Error('No playable audio source is available for this track.');
      const isHls = track.provider === 'tuned' && /\.m3u8(?:$|\?)/i.test(source);
      if (isHls && !audio.canPlayType('application/vnd.apple.mpegurl') && Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
        hlsRef.current = hls;
        await new Promise<void>((resolve, reject) => {
          hls.on(Hls.Events.MANIFEST_PARSED, () => resolve());
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (data.fatal) reject(new Error(`HLS playback failed (${data.details}).`));
          });
          hls.loadSource(source);
          hls.attachMedia(audio);
        });
      } else {
        if (isHls && !audio.canPlayType('application/vnd.apple.mpegurl')) {
          throw new Error('This browser cannot play the provider’s HLS stream.');
        }
        audio.src = source;
        audio.load();
      }
      await audio.play();
      setIsPlaying(true);
    } catch (error) {
      hlsRef.current?.destroy();
      hlsRef.current = null;
      setIsPlaying(false);
      notify(error instanceof Error ? error.message : 'Playback could not start.');
    } finally { setLoadingTrack(false); }
  }, [notify, providerLog]);

  const pausePlayback = useCallback(() => {
    audioRef.current?.pause();
    setIsPlaying(false);
  }, []);
  const togglePlayback = useCallback(() => {
    if (!currentTrack) { void playTrack(demoTracks[0], demoTracks); return; }
    if (isPlaying) pausePlayback();
    else if (audioRef.current?.src) { void audioRef.current.play().then(() => setIsPlaying(true)).catch(() => notify('Playback needs a user gesture. Press play again.')); }
    else void playTrack(currentTrack);
  }, [currentTrack, isPlaying, pausePlayback, playTrack, notify]);

  const playNext = useCallback((manual = true) => {
    if (!currentTrack) { void playTrack(queue[0] || demoTracks[0], queue.length ? queue : demoTracks); return; }
    const currentIndex = queue.findIndex((track) => track.id === currentTrack.id);
    let nextIndex = currentIndex + 1;
    if (shuffle && queue.length > 1) {
      const candidates = queue.map((_track, index) => index).filter((index) => index !== currentIndex);
      nextIndex = candidates[Math.floor(Math.random() * candidates.length)];
    }
    if (nextIndex >= queue.length) {
      if (repeatMode === 'all' || manual) nextIndex = 0;
      else { pausePlayback(); setCurrentTime(0); return; }
    }
    if (queue[nextIndex]) {
      if (manual) providerLog(currentTrack, 'Skip', Math.floor(currentTime));
      void playTrack(queue[nextIndex], queue);
    }
  }, [currentTrack, queue, shuffle, repeatMode, pausePlayback, playTrack, providerLog, currentTime]);
  const playPrevious = useCallback(() => {
    if (!currentTrack) return;
    if (currentTime > 3 && audioRef.current) { audioRef.current.currentTime = 0; setCurrentTime(0); return; }
    const index = queue.findIndex((track) => track.id === currentTrack.id);
    const previous = queue[index - 1] || (repeatMode === 'all' ? queue[queue.length - 1] : undefined);
    if (previous) { providerLog(currentTrack, 'Skip', Math.floor(currentTime)); void playTrack(previous, queue); }
    else if (audioRef.current) { audioRef.current.currentTime = 0; }
  }, [currentTrack, currentTime, queue, repeatMode, playTrack, providerLog]);

  const addToQueue = (track: Track) => {
    setQueue((previous) => [...previous.filter((item) => item.id !== track.id), track]);
    notify(`Added “${track.title}” to the queue`);
  };
  const toggleLike = (track: Track) => setLiked((previous) => previous.includes(track.id) ? previous.filter((id) => id !== track.id) : [track.id, ...previous]);
  const createPlaylist = () => {
    const name = playlistDraft.trim();
    if (!name) return;
    const playlist = { id: `playlist-${Date.now()}`, name, trackIds: trackForPlaylist ? [trackForPlaylist.id] : [], createdAt: Date.now() };
    setPlaylists((previous) => [playlist, ...previous]);
    setSelectedPlaylistId(playlist.id);
    setPage('playlist');
    setPlaylistDraft(''); setShowCreatePlaylist(false); setTrackForPlaylist(null);
    notify('Playlist created');
  };
  const addToPlaylist = (playlistId: string, track: Track) => {
    setPlaylists((previous) => previous.map((playlist) => playlist.id === playlistId ? { ...playlist, trackIds: playlist.trackIds.includes(track.id) ? playlist.trackIds : [...playlist.trackIds, track.id] } : playlist));
    setTrackForPlaylist(null);
    notify('Saved to playlist');
  };
  const removeFromPlaylist = (playlistId: string, trackId: string) => setPlaylists((previous) => previous.map((playlist) => playlist.id === playlistId ? { ...playlist, trackIds: playlist.trackIds.filter((id) => id !== trackId) } : playlist));

  useEffect(() => {
    if (!searchQuery.trim()) { setRemoteTracks([]); setRemoteError(''); return; }
    const query = searchQuery.trim();
    if (!providerStatus?.configured) { setRemoteTracks([]); return; }
    setRemoteLoading(true); setRemoteError('');
    const timer = window.setTimeout(() => {
      searchLicensedCatalogue(query).then((tracks) => setRemoteTracks(tracks)).catch((error) => setRemoteError(error.message || 'Catalogue search failed.')).finally(() => setRemoteLoading(false));
    }, 350);
    return () => { window.clearTimeout(timer); };
  }, [searchQuery, providerStatus?.configured]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => {
      setCurrentTime(audio.currentTime);
      setDuration(audio.duration || currentTrack?.duration || 0);
      if (currentTrack?.provider === 'tuned' && !lastMilestoneRef.current && audio.currentTime >= 30) {
        lastMilestoneRef.current = true; providerLog(currentTrack, 'Progress', 30);
      }
    };
    const onEnded = () => {
      if (currentTrack?.provider === 'tuned') providerLog(currentTrack, 'End', Math.floor(audio.duration || currentTime));
      if (repeatMode === 'one') { audio.currentTime = 0; void audio.play(); setIsPlaying(true); }
      else playNext(false);
    };
    const onPause = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);
    const onDuration = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : (currentTrack?.duration || 0));
    audio.addEventListener('timeupdate', onTime); audio.addEventListener('loadedmetadata', onDuration); audio.addEventListener('durationchange', onDuration); audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause); audio.addEventListener('play', onPlay);
    return () => { audio.removeEventListener('timeupdate', onTime); audio.removeEventListener('loadedmetadata', onDuration); audio.removeEventListener('durationchange', onDuration); audio.removeEventListener('ended', onEnded); audio.removeEventListener('pause', onPause); audio.removeEventListener('play', onPlay); };
  }, [currentTrack, currentTime, repeatMode, playNext, providerLog]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) return;
      if (event.code === 'Space') { event.preventDefault(); togglePlayback(); }
      if (event.code === 'ArrowRight' && currentTrack) { event.preventDefault(); if (audioRef.current) audioRef.current.currentTime = Math.min(audioRef.current.duration || 0, audioRef.current.currentTime + 10); }
      if (event.code === 'ArrowLeft' && currentTrack) { event.preventDefault(); if (audioRef.current) audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 10); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlayback, currentTrack]);

  const navigate = (nextPage: Page) => { setPage(nextPage); setMobileNavOpen(false); setShowQueue(false); setShowLyrics(false); };
  const openPlaylist = (id: string) => { setSelectedPlaylistId(id); navigate('playlist'); };
  const openAlbum = (name: string) => { setSelectedAlbum(name); navigate('album'); };
  const openArtist = (name: string) => { setSelectedArtist(name); navigate('artist'); };
  const playList = (tracks: Track[]) => { if (tracks.length) void playTrack(tracks[0], tracks); };
  const title = page === 'home' ? 'Home' : page === 'search' ? 'Search' : page === 'library' ? 'Your library' : page === 'settings' ? 'Settings' : page === 'playlist' ? activePlaylist?.name || 'Playlist' : page === 'album' ? selectedAlbum : page === 'artist' ? selectedArtist : page === 'liked' ? 'Liked tracks' : 'Recently played';
  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const source = unique([...remoteTracks, ...demoTracks]);
    if (!query) return [];
    return source.filter((track) => {
      const match = `${track.title} ${track.artist} ${track.album} ${track.genre}`.toLowerCase().includes(query);
      if (!match) return false;
      if (searchTab === 'artists') return track.artist.toLowerCase().includes(query);
      if (searchTab === 'albums') return track.album.toLowerCase().includes(query);
      return true;
    });
  }, [searchQuery, searchTab, remoteTracks]);

  return (
    <div className={`app-shell ${ambientMotion ? 'ambient-on' : ''}`}>
      <audio ref={audioRef} preload="metadata" />
      <aside className={`sidebar ${mobileNavOpen ? 'mobile-open' : ''}`}>
        <div className="brand-lockup" onClick={() => navigate('home')} role="button" tabIndex={0}>
          <div className="brand-mark"><span></span><span></span><span></span></div>
          <div><div className="brand-name">SIDE A<span>®</span></div><div className="brand-kicker">LISTEN CLOSER</div></div>
        </div>
        <div className="sidebar-rule" />
        <div className="nav-label">YOUR SPACE</div>
        <nav className="primary-nav">
          <button className={page === 'home' ? 'active' : ''} onClick={() => navigate('home')}><Home size={17}/><span>Home</span><span className="nav-active-dot"/></button>
          <button className={page === 'search' ? 'active' : ''} onClick={() => navigate('search')}><Search size={17}/><span>Discover</span></button>
          <button className={['library','liked','recent','playlist','album','artist'].includes(page) ? 'active' : ''} onClick={() => navigate('library')}><LibraryIcon/><span>Your library</span></button>
        </nav>
        <div className="sidebar-section-head"><span className="nav-label">COLLECTIONS</span><button className="icon-button tiny" onClick={() => { setTrackForPlaylist(null); setShowCreatePlaylist(true); }} aria-label="Create playlist"><Plus size={16}/></button></div>
        <div className="collection-list">
          <button className={`collection-link ${page === 'liked' ? 'selected' : ''}`} onClick={() => navigate('liked')}><span className="collection-icon liked-icon"><Heart size={14} fill="currentColor"/></span><span>Liked tracks</span><span className="collection-count">{liked.length || ''}</span></button>
          {playlists.map((playlist, index) => <button key={playlist.id} className={`collection-link ${page === 'playlist' && selectedPlaylistId === playlist.id ? 'selected' : ''}`} onClick={() => openPlaylist(playlist.id)}><span className={`collection-icon playlist-color c${index % 4}`}><ListMusic size={14}/></span><span>{playlist.name}</span><span className="collection-count">{playlist.trackIds.length || ''}</span></button>)}
        </div>
        <div className="sidebar-bottom">
          <div className="profile-card" onClick={() => navigate('settings')} role="button" tabIndex={0}>
            <div className="avatar">{initials(userName)}</div>
            <div className="profile-copy"><strong>{userName}</strong><span>LOCAL LISTENER</span></div>
            <ChevronRight size={15} className="muted-icon"/>
          </div>
          <div className="local-note"><span className="status-dot"/><span>Saved on this device</span></div>
        </div>
      </aside>

      <main className="main-column">
        <header className="topbar">
          <div className="topbar-left"><button className="mobile-menu icon-button" onClick={() => setMobileNavOpen((v) => !v)} aria-label="Open menu"><Menu size={19}/></button><div className="route-label"><span>YOUR SPACE</span><ChevronRight size={12}/><strong>{title}</strong></div></div>
          <div className="topbar-right">
            <button className="top-search" onClick={() => navigate('search')}><Search size={16}/><span>Find a track, artist, album...</span><kbd>⌘ K</kbd></button>
            <button className="avatar avatar-small" onClick={() => navigate('settings')} title="Profile">{initials(userName)}</button>
          </div>
        </header>
        <div className="page-scroll">
          {page === 'home' && <HomePage tracks={demoTracks} recentTracks={recentTracks} onPlay={playTrack} onPlayList={playList} onAlbum={openAlbum} onArtist={openArtist} onQueue={addToQueue} liked={liked} onLike={toggleLike} onAddPlaylist={(track) => setTrackForPlaylist(track)} onDiscover={() => navigate('search')} />}
          {page === 'search' && <SearchPage query={searchQuery} setQuery={setSearchQuery} tab={searchTab} setTab={setSearchTab} results={searchResults} loading={remoteLoading} error={remoteError} hasProvider={Boolean(providerStatus?.configured)} onPlay={playTrack} onQueue={addToQueue} liked={liked} onLike={toggleLike} onAddPlaylist={setTrackForPlaylist} onArtist={openArtist} onAlbum={openAlbum} />}
          {page === 'library' && <LibraryPage likedCount={liked.length} recentCount={recentTracks.length} playlists={playlists} onLiked={() => navigate('liked')} onRecent={() => navigate('recent')} onPlaylist={openPlaylist} onCreate={() => setShowCreatePlaylist(true)} />}
          {page === 'liked' && <TrackCollection title="Your liked tracks" subtitle="The ones worth keeping close." tracks={likedTracks} onPlay={playTrack} onPlayList={playList} onQueue={addToQueue} liked={liked} onLike={toggleLike} onAddPlaylist={setTrackForPlaylist} emptyTitle="Nothing saved yet" emptyCopy="Tap the heart on any track and it will find a home here." />}
          {page === 'recent' && <TrackCollection title="Recently played" subtitle="A little trail of where you've been." tracks={recentTracks} onPlay={playTrack} onPlayList={playList} onQueue={addToQueue} liked={liked} onLike={toggleLike} onAddPlaylist={setTrackForPlaylist} emptyTitle="Your story starts here" emptyCopy="Play something and it will show up here." />}
          {page === 'playlist' && activePlaylist && <PlaylistPage playlist={activePlaylist} tracks={activePlaylist.trackIds.map(trackById).filter(Boolean) as Track[]} onPlay={playTrack} onPlayList={playList} onQueue={addToQueue} liked={liked} onLike={toggleLike} onAddPlaylist={setTrackForPlaylist} onRemove={(id) => removeFromPlaylist(activePlaylist.id, id)} onRename={(name) => setPlaylists((prev) => prev.map((item) => item.id === activePlaylist.id ? { ...item, name } : item))} />}
          {page === 'album' && <AlbumPage album={selectedAlbum} tracks={activeAlbumTracks} onPlay={playTrack} onPlayList={playList} onQueue={addToQueue} liked={liked} onLike={toggleLike} onAddPlaylist={setTrackForPlaylist} onArtist={openArtist} />}
          {page === 'artist' && <ArtistPage artist={selectedArtist} tracks={activeArtistTracks} onPlay={playTrack} onPlayList={playList} onQueue={addToQueue} liked={liked} onLike={toggleLike} onAddPlaylist={setTrackForPlaylist} onAlbum={openAlbum} />}
          {page === 'settings' && <SettingsPage userName={userName} providerStatus={providerStatus} onRefresh={async () => { setProviderLoading(true); try { setProviderStatus(await getProviderStatus()); } catch { notify('Could not reach the local provider bridge.'); } finally { setProviderLoading(false); } }} providerLoading={providerLoading} ambientMotion={ambientMotion} setAmbientMotion={setAmbientMotion} editName={editName} setEditName={setEditName} nameDraft={nameDraft} setNameDraft={setNameDraft} onSaveName={() => { if (nameDraft.trim()) setUserName(nameDraft.trim()); setEditName(false); }} onReset={() => { if (window.confirm('Reset SIDE A on this device? Your playlists, likes and history will be cleared.')) { ['liked','playlists','recent','userName','volume','ambientMotion'].forEach((key) => localStorage.removeItem(`sidea:${key}`)); window.location.reload(); } }} />}
        </div>
      </main>

      <aside className={`right-rail ${showQueue ? 'rail-open' : ''}`}>
        <div className="rail-topline"><span className="eyebrow">IN THE ROOM</span><button className="icon-button tiny" onClick={() => setShowQueue((v) => !v)} aria-label="Close queue"><X size={15}/></button></div>
        {currentTrack ? <NowPlayingRail track={currentTrack} isPlaying={isPlaying} onLyrics={() => setShowLyrics(true)} onArtist={() => openArtist(currentTrack.artist)} /> : <div className="rail-empty"><div className="rail-empty-art"><AudioLines size={28}/></div><div className="eyebrow">NOTHING PLAYING</div><p>Pick a track. Let the room change.</p></div>}
        <div className="rail-divider"/>
        <div className="rail-section-title"><div><span className="eyebrow">UP NEXT</span><h3>Your queue</h3></div><button className="text-button" onClick={() => setShowQueue(true)}>View all</button></div>
        <QueueList queue={queue} currentTrack={currentTrack} onPlay={playTrack} onRemove={(id) => setQueue((prev) => prev.filter((track) => track.id !== id))} />
        <div className="rail-footnote"><span className="tiny-wave"><i/><i/><i/><i/><i/></span><span>GOOD SOUND, NO NOISE.</span></div>
      </aside>

      {showQueue && <div className="drawer-backdrop" onClick={() => setShowQueue(false)}><div className="queue-drawer" onClick={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="eyebrow">LISTENING SESSION</span><h2>Up next</h2></div><button className="icon-button" onClick={() => setShowQueue(false)}><X size={19}/></button></div><QueueList queue={queue} currentTrack={currentTrack} onPlay={(track) => playTrack(track, queue)} onRemove={(id) => setQueue((prev) => prev.filter((track) => track.id !== id))} expanded /></div></div>}
      {showLyrics && <div className="modal-backdrop" onClick={() => setShowLyrics(false)}><div className="lyrics-modal" onClick={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="eyebrow">WORDS & MEANING</span><h2>{currentTrack?.title || 'Lyrics'}</h2><p>{currentTrack?.artist}</p></div><button className="icon-button" onClick={() => setShowLyrics(false)}><X size={19}/></button></div><div className="lyrics-body">{currentTrack?.lyrics?.length ? currentTrack.lyrics.map((line, index) => <p key={line} className={index === Math.min(currentTrack.lyrics!.length - 1, Math.floor((currentTime / Math.max(1, duration)) * currentTrack.lyrics!.length)) ? 'lyric-active' : ''}>{line}</p>) : <div className="lyrics-unavailable"><Mic2 size={26}/><strong>Lyrics aren't available here yet.</strong><span>Licensed lyrics will appear when the music provider supplies them.</span></div>}</div><div className="lyrics-bottom"><span className="status-dot"/> DEMO LYRICS · ORIGINAL TEXT</div></div></div>}
      {showCreatePlaylist && <div className="modal-backdrop" onClick={() => { setShowCreatePlaylist(false); setTrackForPlaylist(null); }}><div className="create-modal" onClick={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="eyebrow">MAKE A COLLECTION</span><h2>New playlist</h2></div><button className="icon-button" onClick={() => { setShowCreatePlaylist(false); setTrackForPlaylist(null); }}><X size={19}/></button></div><label className="field-label" htmlFor="playlist-name">Give it a name</label><input id="playlist-name" className="text-input" autoFocus placeholder="Something that feels like..." value={playlistDraft} onChange={(event) => setPlaylistDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') createPlaylist(); }} maxLength={40}/><div className="modal-actions"><button className="button-secondary" onClick={() => { setShowCreatePlaylist(false); setTrackForPlaylist(null); }}>Cancel</button><button className="button-primary" onClick={createPlaylist} disabled={!playlistDraft.trim()}><Plus size={15}/> Create playlist</button></div></div></div>}
      {trackForPlaylist && !showCreatePlaylist && <div className="modal-backdrop" onClick={() => setTrackForPlaylist(null)}><div className="picker-modal" onClick={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="eyebrow">SAVE THIS TRACK</span><h2>Add to playlist</h2></div><button className="icon-button" onClick={() => setTrackForPlaylist(null)}><X size={19}/></button></div><div className="picker-track"><Cover track={trackForPlaylist}/><div><strong>{trackForPlaylist.title}</strong><span>{trackForPlaylist.artist}</span></div></div><button className="picker-create" onClick={() => { setPlaylistDraft(''); setShowCreatePlaylist(true); }}><Plus size={16}/> Create a new playlist</button>{playlists.map((playlist) => <button className="picker-row" key={playlist.id} onClick={() => addToPlaylist(playlist.id, trackForPlaylist)}><span className="collection-icon playlist-color c1"><ListMusic size={15}/></span><span>{playlist.name}</span><span className="picker-row-count">{playlist.trackIds.length} tracks</span></button>)}</div></div>}
      <PlayerBar track={currentTrack} playing={isPlaying} loading={loadingTrack} time={currentTime} duration={duration} volume={volume} muted={muted} shuffle={shuffle} repeatMode={repeatMode} liked={currentTrack ? liked.includes(currentTrack.id) : false} onToggle={togglePlayback} onNext={() => playNext(true)} onPrevious={playPrevious} onSeek={(value) => { if (audioRef.current) audioRef.current.currentTime = value; setCurrentTime(value); }} onVolume={setVolume} onMute={() => setMuted((v) => !v)} onShuffle={() => setShuffle((v) => !v)} onRepeat={() => setRepeatMode((v) => v === 'off' ? 'all' : v === 'all' ? 'one' : 'off')} onLike={() => currentTrack && toggleLike(currentTrack)} onQueue={() => setShowQueue(true)} onLyrics={() => setShowLyrics(true)} />
      {toast && <div className="toast"><Check size={15}/>{toast}</div>}
      {mobileNavOpen && <div className="mobile-scrim" onClick={() => setMobileNavOpen(false)}/>}
    </div>
  );
}

function LibraryIcon() { return <Album size={17}/>; }

function HomePage({ tracks, recentTracks, onPlay, onPlayList, onAlbum, onArtist, onQueue, liked, onLike, onAddPlaylist, onDiscover }: {
  tracks: Track[]; recentTracks: Track[]; onPlay: (track: Track, list?: Track[]) => void; onPlayList: (tracks: Track[]) => void;
  onAlbum: (name: string) => void; onArtist: (name: string) => void; onQueue: (track: Track) => void; liked: string[]; onLike: (track: Track) => void; onAddPlaylist: (track: Track) => void; onDiscover: () => void;
}) {
  const featured = tracks[0];
  const dateLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();
  return <div className="content-wrap home-content">
    <div className="home-meta"><span className="eyebrow">{dateLabel}</span><span className="meta-divider"/><span className="soft-meta">A little time for yourself.</span></div>
    <section className="hero-panel">
      <div className="hero-text"><div className="hero-tag"><span className="hero-tag-dot"/> THE SIDE A SELECTS · 01</div><h1>Find your<br/><em>other</em> frequency.</h1><p>A good record can change the shape of an ordinary day. Start somewhere unexpected.</p><div className="hero-actions"><button className="button-primary" onClick={() => onPlayList(tracks)}><Play size={15} fill="currentColor"/> Play the edit</button><button className="button-quiet" onClick={onDiscover}>Explore the catalogue <ArrowRightIcon/></button></div><div className="hero-index"><span>01</span><span className="index-line"/><span>06 TRACKS · ORIGINAL DEMOS</span></div></div>
      <div className="hero-art-wrap"><div className="hero-art-shadow"/><img className="hero-art" src={featured.cover} alt="Small Hours cover art"/><div className="hero-art-sticker"><span>SIDE A</span><b>VOL.</b><strong>01</strong></div><div className="hero-art-caption">A SIDE A ORIGINAL<br/><span>NOTHING TO SKIP.</span></div><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/></div>
    </section>
    <section className="section-block"><div className="section-heading"><div><span className="eyebrow">A GOOD PLACE TO START</span><h2>Picked for this moment<span className="heading-period">.</span></h2></div><button className="view-link" onClick={onDiscover}>All tracks <ChevronRight size={15}/></button></div><div className="track-table"><div className="track-table-head"><span>#</span><span>TRACK</span><span>ALBUM</span><span>MOOD</span><span><Clock3 size={13}/></span><span/></div>{tracks.slice(0, 4).map((track, index) => <TrackRow key={track.id} track={track} index={index} playing={false} onPlay={() => onPlay(track, tracks)} onQueue={() => onQueue(track)} liked={liked.includes(track.id)} onLike={() => onLike(track)} onAddPlaylist={() => onAddPlaylist(track)} onAlbum={() => onAlbum(track.album)} onArtist={() => onArtist(track.artist)}/>)}</div></section>
    <section className="section-block lower-section"><div className="section-heading"><div><span className="eyebrow">THE LONG WAY ROUND</span><h2>Stay a little longer<span className="heading-period">.</span></h2></div></div><div className="album-grid">{[
      { album: 'Small Hours', artist: 'Milo August', cover: tracks[0].cover, note: 'DUSK / DOWNTEMPO' },
      { album: 'Soft Geometry', artist: 'Nia Sol', cover: tracks[1].cover, note: 'ALTERNATIVE / ELECTRONIC' },
      { album: 'Night Service', artist: 'Juniper Vale', cover: tracks[2].cover, note: 'AFTER DARK / SLOW' },
      { album: 'Afterimage', artist: 'Oren Fields', cover: tracks[3].cover, note: 'AMBIENT / INSTRUMENTAL' },
    ].map((album) => <button className="album-card" key={album.album} onClick={() => onAlbum(album.album)}><div className="album-art"><img src={album.cover} alt=""/><span className="album-play"><Play size={17} fill="currentColor"/></span></div><span className="album-note">{album.note}</span><strong>{album.album}</strong><span className="album-artist" onClick={(event) => { event.stopPropagation(); onArtist(album.artist); }}>{album.artist}</span></button>)}</div></section>
    {recentTracks.length > 0 && <section className="section-block lower-section"><div className="section-heading"><div><span className="eyebrow">PICK UP WHERE YOU LEFT OFF</span><h2>Back in rotation<span className="heading-period">.</span></h2></div></div><div className="recent-strip">{recentTracks.slice(0, 4).map((track) => <button key={track.id} className="recent-tile" onClick={() => onPlay(track, recentTracks)}><img src={track.cover} alt=""/><span><strong>{track.title}</strong><small>{track.artist}</small></span><Play size={14} fill="currentColor"/></button>)}</div></section>}
    <div className="demo-footnote"><span className="demo-badge">DEMO CATALOGUE</span><span>These six instrumental tracks are original SIDE A demos. Connect a licensed provider to search its commercial catalogue.</span></div>
  </div>;
}

function ArrowRightIcon() { return <ChevronRight size={15}/>; }

function TrackRow({ track, index, playing, onPlay, onQueue, liked, onLike, onAddPlaylist, onAlbum, onArtist, onRemove }: {
  track: Track; index: number; playing: boolean; onPlay: () => void; onQueue: () => void; liked: boolean;
  onLike: () => void; onAddPlaylist: () => void; onAlbum?: () => void; onArtist?: () => void; onRemove?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  return <div className={`track-row ${playing ? 'is-playing' : ''}`}>
    <button className="track-number" onClick={onPlay}>{playing ? <AudioLines size={15}/> : <><span>{String(index + 1).padStart(2, '0')}</span><Play size={13} className="row-play" fill="currentColor"/></>}</button>
    <button className="track-main" onClick={onPlay}><Cover track={track}/><span className="track-titles"><strong>{track.title}</strong><span onClick={(event) => { event.stopPropagation(); onArtist?.(); }}>{track.artist}</span></span></button>
    <button className="track-album" onClick={onAlbum}>{track.album}</button>
    <span className="track-mood">{track.mood}</span>
    <span className="track-duration">{formatTime(track.duration)}</span>
    <div className="track-actions"><button className={`inline-icon ${liked ? 'liked' : ''}`} onClick={onLike} aria-label={liked ? 'Unlike' : 'Like'}><Heart size={15} fill={liked ? 'currentColor' : 'none'}/></button><div className="track-more-wrap"><button className="inline-icon" onClick={() => setMenuOpen((v) => !v)} aria-label="More options"><Ellipsis size={18}/></button>{menuOpen && <><div className="menu-dismiss" onClick={() => setMenuOpen(false)}/><div className="track-menu"><button onClick={() => { onQueue(); setMenuOpen(false); }}><ListPlus size={14}/> Add to queue</button><button onClick={() => { onAddPlaylist(); setMenuOpen(false); }}><Plus size={14}/> Add to playlist</button>{onRemove && <button className="danger-action" onClick={() => { onRemove(); setMenuOpen(false); }}><X size={14}/> Remove from playlist</button>}</div></>}</div></div>
  </div>;
}

function SearchPage({ query, setQuery, tab, setTab, results, loading, error, hasProvider, onPlay, onQueue, liked, onLike, onAddPlaylist, onArtist, onAlbum }: {
  query: string; setQuery: (value: string) => void; tab: 'all' | 'tracks' | 'artists' | 'albums'; setTab: (value: 'all' | 'tracks' | 'artists' | 'albums') => void; results: Track[]; loading: boolean; error: string; hasProvider: boolean; onPlay: (track: Track, list?: Track[]) => void; onQueue: (track: Track) => void; liked: string[]; onLike: (track: Track) => void; onAddPlaylist: (track: Track) => void; onArtist: (name: string) => void; onAlbum: (name: string) => void;
}) {
  const [genre, setGenre] = useState('All moods');
  const moods = ['All moods', 'Electronic', 'Alternative', 'Downtempo', 'Ambient', 'Chill'];
  const filtered = results.filter((track) => genre === 'All moods' || track.genre.toLowerCase() === genre.toLowerCase());
  const artists = [...new Set(results.map((track) => track.artist))];
  const albums = [...new Set(results.map((track) => track.album))];
  return <div className="content-wrap search-content">
    <div className="page-intro"><span className="eyebrow">THE CATALOGUE</span><h1>What are we<br/><em>feeling</em> today?</h1><p>Search a sound, a name, or the thing you can't quite describe.</p></div>
    <div className="big-search"><Search size={21}/><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try an artist, song or album..."/><kbd>ESC</kbd>{query && <button onClick={() => setQuery('')} aria-label="Clear search"><X size={17}/></button>}</div>
    <div className="search-tools"><div className="search-tabs">{(['all','tracks','artists','albums'] as const).map((item) => <button key={item} className={tab === item ? 'selected' : ''} onClick={() => setTab(item)}>{item === 'all' ? 'All results' : item[0].toUpperCase() + item.slice(1)}</button>)}</div>{query && <div className="filter-select"><SlidersHorizontal size={13}/><select value={genre} onChange={(event) => setGenre(event.target.value)}>{moods.map((mood) => <option key={mood}>{mood}</option>)}</select><ChevronDown size={13}/></div>}</div>
    {!query.trim() ? <div className="search-empty"><div className="search-empty-mark"><Search size={29}/></div><div className="eyebrow">START SOMEWHERE</div><h2>Good things are<br/>usually one search away.</h2><p>Try “electronic”, “Milo August”, or “Night Service”.</p><div className="search-suggestions">{['Electronic','Night Service','Milo August'].map((suggestion) => <button key={suggestion} onClick={() => setQuery(suggestion)}>{suggestion}<ArrowRightIcon/></button>)}</div></div> : <>
      <div className="results-heading"><div><span className="eyebrow">SEARCH RESULTS</span><h2>Showing {filtered.length} {filtered.length === 1 ? 'match' : 'matches'} for <em>“{query}”</em></h2></div>{loading && <span className="provider-search-state"><LoaderCircle size={14} className="spin"/> Searching licensed catalogue</span>}</div>
      {error && <div className="inline-warning"><CircleHelp size={15}/><span>{error}</span></div>}
      {hasProvider && <div className="provider-source"><BadgeCheck size={14}/> Live catalogue search is enabled through your Tuned Global connection.</div>}
      {tab === 'artists' ? <div className="artist-results">{artists.map((artist) => <button key={artist} className="artist-result" onClick={() => onArtist(artist)}><div className="artist-avatar"><AudioLines size={22}/></div><span><strong>{artist}</strong><small>ARTIST</small></span><ChevronRight size={17}/></button>)}</div> : tab === 'albums' ? <div className="album-grid search-album-grid">{albums.map((album) => { const track = results.find((t) => t.album === album)!; return <button className="album-card" key={album} onClick={() => onAlbum(album)}><div className="album-art"><img src={track.cover} alt=""/></div><span className="album-note">ALBUM</span><strong>{album}</strong><span className="album-artist">{track.artist}</span></button>; })}</div> : <div className="track-table"><div className="track-table-head"><span>#</span><span>TRACK</span><span>ALBUM</span><span>MOOD</span><span><Clock3 size={13}/></span><span/></div>{filtered.map((track, index) => <TrackRow key={track.id} track={track} index={index} playing={false} onPlay={() => onPlay(track, filtered)} onQueue={() => onQueue(track)} liked={liked.includes(track.id)} onLike={() => onLike(track)} onAddPlaylist={() => onAddPlaylist(track)} onAlbum={() => onAlbum(track.album)} onArtist={() => onArtist(track.artist)}/>)}</div>}
      {filtered.length === 0 && !loading && <div className="no-results"><div className="eyebrow">NO MATCHES, YET</div><h3>Nothing came up for that one.</h3><p>Try another spelling or search by artist or album.</p></div>}
    </>}
    <div className="search-demo-note"><span className="demo-badge">SIDE A DEMOS</span> Results include original demo tracks. Copyrighted catalogue results appear only when a licensed provider account is connected and entitled.</div>
  </div>;
}

function LibraryPage({ likedCount, recentCount, playlists, onLiked, onRecent, onPlaylist, onCreate }: { likedCount: number; recentCount: number; playlists: Playlist[]; onLiked: () => void; onRecent: () => void; onPlaylist: (id: string) => void; onCreate: () => void }) {
  return <div className="content-wrap standard-content"><div className="page-intro compact-intro"><span className="eyebrow">ALL THE THINGS YOU KEEP</span><h1>Your <em>library.</em></h1><p>A home for your favourites, your phases, and the tracks you haven't let go of.</p></div><div className="library-shortcuts"><button className="library-shortcut liked-shortcut" onClick={onLiked}><span className="shortcut-icon"><Heart size={19} fill="currentColor"/></span><span><strong>Liked tracks</strong><small>{likedCount} saved</small></span><ChevronRight size={17}/></button><button className="library-shortcut recent-shortcut" onClick={onRecent}><span className="shortcut-icon"><Clock3 size={19}/></span><span><strong>Recently played</strong><small>{recentCount} in your history</small></span><ChevronRight size={17}/></button></div><div className="section-heading library-section-heading"><div><span className="eyebrow">YOUR COLLECTIONS</span><h2>Playlists<span className="heading-period">.</span></h2></div><button className="button-secondary small-button" onClick={onCreate}><Plus size={14}/> New playlist</button></div>{playlists.length ? <div className="album-grid">{playlists.map((playlist, index) => { const first = demoTracks.find((track) => playlist.trackIds.includes(track.id)) || demoTracks[index % demoTracks.length]; return <button className="album-card" key={playlist.id} onClick={() => onPlaylist(playlist.id)}><div className="album-art playlist-cover"><img src={first.cover} alt=""/><span className="playlist-cover-count">{playlist.trackIds.length} TRACKS</span></div><span className="album-note">PERSONAL COLLECTION</span><strong>{playlist.name}</strong><span className="album-artist">{playlist.trackIds.length} {playlist.trackIds.length === 1 ? 'track' : 'tracks'}</span></button>; })}</div> : <EmptyState title="Your first playlist is waiting." copy="Collect the songs you want to hear together." action="Create a playlist" onClick={onCreate}/>}</div>;
}

function TrackCollection({ title, subtitle, tracks, onPlay, onPlayList, onQueue, liked, onLike, onAddPlaylist, emptyTitle, emptyCopy }: { title: string; subtitle: string; tracks: Track[]; onPlay: (track: Track, list?: Track[]) => void; onPlayList: (tracks: Track[]) => void; onQueue: (track: Track) => void; liked: string[]; onLike: (track: Track) => void; onAddPlaylist: (track: Track) => void; emptyTitle: string; emptyCopy: string }) {
  return <div className="content-wrap standard-content"><div className="collection-hero"><div className="collection-hero-art"><Heart size={31} fill="currentColor"/></div><div><span className="eyebrow">YOUR PERSONAL COLLECTION</span><h1>{title}<span className="heading-period">.</span></h1><p>{subtitle}</p><div className="collection-hero-meta">{tracks.length} {tracks.length === 1 ? 'TRACK' : 'TRACKS'} <span/> SIDE A LIBRARY</div></div></div>{tracks.length ? <><div className="collection-toolbar"><button className="button-primary" onClick={() => onPlayList(tracks)}><Play size={15} fill="currentColor"/> Play all</button><button className="button-secondary" onClick={() => tracks.forEach(onQueue)}><ListPlus size={15}/> Add all to queue</button></div><div className="track-table"><div className="track-table-head"><span>#</span><span>TRACK</span><span>ALBUM</span><span>MOOD</span><span><Clock3 size={13}/></span><span/></div>{tracks.map((track, index) => <TrackRow key={track.id} track={track} index={index} playing={false} onPlay={() => onPlay(track, tracks)} onQueue={() => onQueue(track)} liked={liked.includes(track.id)} onLike={() => onLike(track)} onAddPlaylist={() => onAddPlaylist(track)}/>)}</div></> : <EmptyState title={emptyTitle} copy={emptyCopy}/>}</div>;
}

function PlaylistPage({ playlist, tracks, onPlay, onPlayList, onQueue, liked, onLike, onAddPlaylist, onRemove, onRename }: { playlist: Playlist; tracks: Track[]; onPlay: (track: Track, list?: Track[]) => void; onPlayList: (tracks: Track[]) => void; onQueue: (track: Track) => void; liked: string[]; onLike: (track: Track) => void; onAddPlaylist: (track: Track) => void; onRemove: (id: string) => void; onRename: (name: string) => void }) {
  const [renaming, setRenaming] = useState(false); const [name, setName] = useState(playlist.name);
  return <div className="content-wrap standard-content"><div className="collection-hero playlist-hero"><div className="playlist-hero-art"><img src={(tracks[0] || demoTracks[0]).cover} alt=""/><span><ListMusic size={24}/></span></div><div><span className="eyebrow">PERSONAL PLAYLIST</span>{renaming ? <input className="inline-rename" value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { onRename(name.trim() || playlist.name); setRenaming(false); } if (event.key === 'Escape') setRenaming(false); }} autoFocus/> : <h1>{playlist.name}<span className="heading-period">.</span></h1>}<p>A collection made by you, for you.</p><div className="collection-hero-meta">{tracks.length} TRACKS <span/> CREATED {new Date(playlist.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()}</div></div><button className="rename-button" onClick={() => { if (renaming) { onRename(name.trim() || playlist.name); setRenaming(false); } else setRenaming(true); }}>{renaming ? <Check size={15}/> : <MoreHorizontal size={18}/>}</button></div>{tracks.length ? <><div className="collection-toolbar"><button className="button-primary" onClick={() => onPlayList(tracks)}><Play size={15} fill="currentColor"/> Play playlist</button><button className="button-secondary" onClick={() => tracks.forEach(onQueue)}><ListPlus size={15}/> Add all to queue</button><span className="toolbar-count">{tracks.length} tracks</span></div><div className="track-table"><div className="track-table-head"><span>#</span><span>TRACK</span><span>ALBUM</span><span>MOOD</span><span><Clock3 size={13}/></span><span/></div>{tracks.map((track, index) => <TrackRow key={track.id} track={track} index={index} playing={false} onPlay={() => onPlay(track, tracks)} onQueue={() => onQueue(track)} liked={liked.includes(track.id)} onLike={() => onLike(track)} onAddPlaylist={() => onAddPlaylist(track)} onRemove={() => onRemove(track.id)}/>)}</div></> : <EmptyState title="A blank side. For now." copy="Add tracks to this playlist from Search or the Home page."/>}</div>;
}

function AlbumPage({ album, tracks, onPlay, onPlayList, onQueue, liked, onLike, onAddPlaylist, onArtist }: { album: string; tracks: Track[]; onPlay: (track: Track, list?: Track[]) => void; onPlayList: (tracks: Track[]) => void; onQueue: (track: Track) => void; liked: string[]; onLike: (track: Track) => void; onAddPlaylist: (track: Track) => void; onArtist: (artist: string) => void }) {
  const first = tracks[0] || demoTracks[0];
  return <div className="content-wrap standard-content"><div className="album-detail-hero"><div className="album-detail-cover"><img src={first.cover} alt={`${album} cover`}/></div><div className="album-detail-copy"><span className="eyebrow">ALBUM / SIDE A SELECTS</span><h1>{album}<span className="heading-period">.</span></h1><button className="album-detail-artist" onClick={() => onArtist(first.artist)}>{first.artist} <ChevronRight size={14}/></button><p>{first.genre} · {first.year || '2026'} · {tracks.length} tracks</p><div className="album-detail-actions"><button className="button-primary" onClick={() => onPlayList(tracks.length ? tracks : [first])}><Play size={15} fill="currentColor"/> Play album</button><button className="button-secondary" onClick={() => tracks.forEach(onQueue)}><ListPlus size={15}/> Queue</button></div></div></div><div className="section-heading"><div><span className="eyebrow">THE TRACKLIST</span><h2>On this record<span className="heading-period">.</span></h2></div></div><div className="track-table"><div className="track-table-head"><span>#</span><span>TRACK</span><span>ALBUM</span><span>MOOD</span><span><Clock3 size={13}/></span><span/></div>{tracks.map((track, index) => <TrackRow key={track.id} track={track} index={index} playing={false} onPlay={() => onPlay(track, tracks)} onQueue={() => onQueue(track)} liked={liked.includes(track.id)} onLike={() => onLike(track)} onAddPlaylist={() => onAddPlaylist(track)} onArtist={() => onArtist(track.artist)}/>)}</div></div>;
}

function ArtistPage({ artist, tracks, onPlay, onPlayList, onQueue, liked, onLike, onAddPlaylist, onAlbum }: { artist: string; tracks: Track[]; onPlay: (track: Track, list?: Track[]) => void; onPlayList: (tracks: Track[]) => void; onQueue: (track: Track) => void; liked: string[]; onLike: (track: Track) => void; onAddPlaylist: (track: Track) => void; onAlbum: (album: string) => void }) {
  const all = tracks.length ? tracks : demoTracks.filter((track) => track.artist === artist);
  const first = all[0] || demoTracks[0];
  return <div className="content-wrap standard-content"><div className="artist-hero"><div className="artist-hero-orb"><AudioLines size={43}/></div><div><span className="eyebrow">ARTIST / SIDE A SELECTS</span><h1>{artist}<span className="heading-period">.</span></h1><p>Independent sounds, collected for your listening hours.</p><div className="artist-hero-actions"><button className="button-primary" onClick={() => onPlayList(all)}><Play size={15} fill="currentColor"/> Play tracks</button><button className="button-quiet" onClick={() => onAlbum(first.album)}>View latest record <ChevronRight size={15}/></button></div></div></div><div className="section-heading"><div><span className="eyebrow">THE DISCOGRAPHY</span><h2>Tracks & releases<span className="heading-period">.</span></h2></div></div><div className="track-table"><div className="track-table-head"><span>#</span><span>TRACK</span><span>ALBUM</span><span>MOOD</span><span><Clock3 size={13}/></span><span/></div>{all.map((track, index) => <TrackRow key={track.id} track={track} index={index} playing={false} onPlay={() => onPlay(track, all)} onQueue={() => onQueue(track)} liked={liked.includes(track.id)} onLike={() => onLike(track)} onAddPlaylist={() => onAddPlaylist(track)} onAlbum={() => onAlbum(track.album)}/>)}</div></div>;
}

function SettingsPage({ userName, providerStatus, onRefresh, providerLoading, ambientMotion, setAmbientMotion, editName, setEditName, nameDraft, setNameDraft, onSaveName, onReset }: { userName: string; providerStatus: ProviderStatus | null; onRefresh: () => void; providerLoading: boolean; ambientMotion: boolean; setAmbientMotion: (value: boolean) => void; editName: boolean; setEditName: (value: boolean) => void; nameDraft: string; setNameDraft: (value: string) => void; onSaveName: () => void; onReset: () => void }) {
  return <div className="content-wrap standard-content settings-content"><div className="page-intro compact-intro"><span className="eyebrow">MAKE IT YOURS</span><h1>Settings<span className="heading-period">.</span></h1><p>A few small things to make SIDE A feel like your space.</p></div><section className="settings-section"><div className="settings-section-head"><div><span className="eyebrow">PROFILE</span><h2>Your listening identity</h2></div><div className="settings-icon"><Headphones size={18}/></div></div><div className="settings-row"><div className="settings-avatar">{initials(userName)}</div><div className="settings-row-copy"><strong>Display name</strong><span>This name is saved on this device.</span></div>{editName ? <div className="settings-edit"><input value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} maxLength={32}/><button className="icon-button confirm-icon" onClick={onSaveName}><Check size={16}/></button></div> : <button className="button-secondary small-button" onClick={() => { setNameDraft(userName); setEditName(true); }}>Edit name</button>}</div><div className="settings-row"><div className="settings-symbol"><SlidersHorizontal size={18}/></div><div className="settings-row-copy"><strong>Ambient motion</strong><span>Subtle cover movement and visual texture.</span></div><button className={`switch ${ambientMotion ? 'on' : ''}`} onClick={() => setAmbientMotion(!ambientMotion)} aria-pressed={ambientMotion}><span/></button></div></section><section className="settings-section provider-settings"><div className="settings-section-head"><div><span className="eyebrow">MUSIC CATALOGUE</span><h2>Licensed music provider</h2></div><div className="settings-icon"><Radio size={18}/></div></div><div className="provider-card"><div className="provider-brand-row"><div className="provider-logo">TG</div><div><strong>Tuned Global</strong><span>Catalogue · streaming · reporting</span></div><span className={`connection-pill ${providerStatus?.configured ? 'connected' : 'not-connected'}`}><i/>{providerStatus?.configured ? 'CREDENTIALS FOUND' : 'NOT CONNECTED'}</span></div><p>{providerStatus?.message || 'Checking local provider bridge…'}</p>{providerStatus?.configured ? <div className="provider-success"><BadgeCheck size={15}/> Server credentials detected. Final playback remains subject to your provider subscription, territory and track entitlements.</div> : <div className="provider-setup"><strong>Connect your own provider environment</strong><p>Once Tuned Global issues your Store ID and sandbox credentials, add them to the private <code>.env</code> file on your server. Keep all secrets server-side.</p>{providerStatus?.missing?.length ? <div className="missing-list">Missing: {providerStatus.missing.join(' · ')}</div> : null}<div className="provider-links"><a href="https://docs.tunedglobal.com/api-quick-start-guide" target="_blank" rel="noreferrer">Read the official quickstart <ChevronRight size={13}/></a><a href="https://docs.tunedglobal.com/use-cases/build-a-streaming-service" target="_blank" rel="noreferrer">Streaming service guide <ChevronRight size={13}/></a></div></div>}<button className="button-secondary small-button refresh-provider" onClick={onRefresh} disabled={providerLoading}>{providerLoading ? <LoaderCircle size={14} className="spin"/> : <Activity size={14}/>} Refresh connection</button></div></section><section className="settings-section"><div className="settings-section-head"><div><span className="eyebrow">DEVICE</span><h2>Local data</h2></div><div className="settings-icon"><Disc3 size={18}/></div></div><div className="settings-row"><div className="settings-symbol"><ArrowDownToLine size={18}/></div><div className="settings-row-copy"><strong>Library storage</strong><span>Likes, playlists and recently played are kept in this browser.</span></div><span className="storage-tag">ON DEVICE</span></div><div className="settings-row danger-row"><div className="settings-symbol"><LogOut size={18}/></div><div className="settings-row-copy"><strong>Reset local data</strong><span>Remove saved playlists, likes, history and profile name.</span></div><button className="button-danger small-button" onClick={onReset}>Reset app</button></div></section><div className="settings-disclaimer"><CircleHelp size={15}/><span>SIDE A is a working prototype. Provider access, commercial rights, subscriptions and production user accounts must be configured separately before public launch.</span></div></div>;
}

function NowPlayingRail({ track, isPlaying, onLyrics, onArtist }: { track: Track; isPlaying: boolean; onLyrics: () => void; onArtist: () => void }) {
  return <div className="now-playing-rail"><div className="rail-art-wrap"><img src={track.cover} alt=""/><div className={`rail-art-glow ${isPlaying ? 'glowing' : ''}`}/></div><div className="rail-track-copy"><strong>{track.title}</strong><button onClick={onArtist}>{track.artist}</button><span>{track.album}</span></div><div className="rail-playing-state"><span className={isPlaying ? 'bars active' : 'bars'}><i/><i/><i/><i/></span><span>{isPlaying ? 'NOW PLAYING' : 'PAUSED'}</span></div><button className="lyrics-link" onClick={onLyrics}><Mic2 size={14}/> Open lyrics</button></div>;
}

function QueueList({ queue, currentTrack, onPlay, onRemove, expanded = false }: { queue: Track[]; currentTrack: Track | null; onPlay: (track: Track, list?: Track[]) => void; onRemove: (id: string) => void; expanded?: boolean }) {
  const visible = expanded ? queue : queue.slice(0, 4);
  return <div className={`queue-list ${expanded ? 'queue-list-expanded' : ''}`}>{visible.length ? visible.map((track, index) => <div className={`queue-item ${currentTrack?.id === track.id ? 'queue-current' : ''}`} key={`${track.id}-${index}`}><button className="queue-item-main" onClick={() => onPlay(track, queue)}><Cover track={track}/><span><strong>{track.title}</strong><small>{track.artist}</small></span></button><span className="queue-item-duration">{formatTime(track.duration)}</span><button className="queue-remove" onClick={() => onRemove(track.id)} aria-label="Remove from queue"><X size={13}/></button></div>) : <div className="queue-empty"><ListMusic size={19}/><span>Your queue is clear.</span></div>}</div>;
}

function PlayerBar({ track, playing, loading, time, duration, volume, muted, shuffle, repeatMode, liked, onToggle, onNext, onPrevious, onSeek, onVolume, onMute, onShuffle, onRepeat, onLike, onQueue, onLyrics }: {
  track: Track | null; playing: boolean; loading: boolean; time: number; duration: number; volume: number; muted: boolean; shuffle: boolean; repeatMode: RepeatMode; liked: boolean;
  onToggle: () => void; onNext: () => void; onPrevious: () => void; onSeek: (value: number) => void; onVolume: (value: number) => void; onMute: () => void; onShuffle: () => void; onRepeat: () => void; onLike: () => void; onQueue: () => void; onLyrics: () => void;
}) {
  const progress = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;
  return <footer className="player-bar">
    <div className="player-track-info">{track ? <><Cover track={track} className="player-cover"/><div className="player-copy"><strong>{track.title}</strong><span>{track.artist}</span></div><button className={`player-like ${liked ? 'liked' : ''}`} onClick={onLike} aria-label="Like track"><Heart size={16} fill={liked ? 'currentColor' : 'none'}/></button></> : <><div className="player-cover player-empty-cover"><Music2 size={18}/></div><div className="player-copy"><strong>Choose your next track</strong><span>There's a whole side waiting.</span></div></>}</div>
    <div className="player-controls"><div className="control-buttons"><button className={`control-subtle ${shuffle ? 'control-active' : ''}`} onClick={onShuffle} aria-label="Shuffle"><Shuffle size={16}/></button><button className="control-subtle" onClick={onPrevious} aria-label="Previous"><SkipBack size={18} fill="currentColor"/></button><button className="main-play" onClick={onToggle} disabled={loading}>{loading ? <LoaderCircle size={18} className="spin"/> : playing ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor"/>}</button><button className="control-subtle" onClick={onNext} aria-label="Next"><SkipForward size={18} fill="currentColor"/></button><button className={`control-subtle repeat-control ${repeatMode !== 'off' ? 'control-active' : ''}`} onClick={onRepeat} aria-label="Repeat">{repeatMode === 'one' ? <Repeat1 size={16}/> : <Repeat size={16}/>}</button></div><div className="progress-row"><span>{formatTime(time)}</span><input aria-label="Seek track" type="range" min="0" max={Math.max(1, duration)} step="0.1" value={Math.min(time, duration || 0)} onChange={(event) => onSeek(Number(event.target.value))} style={{ '--progress': `${progress}%` } as React.CSSProperties} disabled={!track}/><span>{formatTime(duration)}</span></div></div>
    <div className="player-extras"><button className="control-subtle" onClick={onLyrics} aria-label="Lyrics"><Mic2 size={17}/></button><button className="control-subtle" onClick={onQueue} aria-label="Queue"><ListMusic size={17}/></button><div className="volume-control"><button className="control-subtle" onClick={onMute} aria-label="Mute">{muted || volume === 0 ? <VolumeX size={17}/> : volume < .45 ? <Volume1 size={17}/> : <Volume2 size={17}/>}</button><input aria-label="Volume" type="range" min="0" max="1" step="0.01" value={muted ? 0 : volume} onChange={(event) => onVolume(Number(event.target.value))} style={{ '--progress': `${(muted ? 0 : volume) * 100}%` } as React.CSSProperties}/></div></div>
  </footer>;
}

function EmptyState({ title, copy, action, onClick }: { title: string; copy: string; action?: string; onClick?: () => void }) {
  return <div className="empty-state"><div className="empty-state-icon"><Music2 size={23}/></div><h3>{title}</h3><p>{copy}</p>{action && onClick && <button className="button-primary" onClick={onClick}><Plus size={15}/>{action}</button>}</div>;
}

export default App;
