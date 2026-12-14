const CACHE = 'side-a-shell-v1';
const CORE = [
  '/', '/manifest.webmanifest',
  '/covers/kite-runner.svg', '/covers/glasshouse.svg', '/covers/last-tram.svg',
  '/covers/afterimage.svg', '/covers/soft-focus.svg', '/covers/blue-hour.svg',
  '/audio/kite-runner.mp3', '/audio/glasshouse.mp3', '/audio/last-tram.mp3',
  '/audio/afterimage.mp3', '/audio/soft-focus.mp3', '/audio/blue-hour.mp3',
  '/icons/side-a-192.png', '/icons/side-a-512.png',
];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('side-a-') && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      const clone = response.clone(); void caches.open(CACHE).then((cache) => cache.put('/', clone)); return response;
    }).catch(async () => (await caches.match('/')) || Response.error()));
    return;
  }
  event.respondWith((async () => {
    // Audio elements may request byte ranges. Recreate 206 responses from the
    // fully cached demo MP3 so offline seeking keeps working.
    const range = request.headers.get('range');
    if (range && url.pathname.startsWith('/audio/')) {
      const cachedAudio = await caches.match(url.pathname);
      if (cachedAudio) {
        const blob = await cachedAudio.blob();
        const match = /bytes=(\d*)-(\d*)/.exec(range);
        if (match) {
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
          if (start <= end && start < blob.size) {
            return new Response(blob.slice(start, end + 1), {
              status: 206,
              headers: {
                'Content-Type': cachedAudio.headers.get('Content-Type') || 'audio/mpeg',
                'Content-Range': `bytes ${start}-${end}/${blob.size}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': String(end - start + 1),
              },
            });
          }
        }
      }
    }
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) { const clone = response.clone(); void caches.open(CACHE).then((cache) => cache.put(request, clone)); }
    return response;
  })());
});
