const CACHE_NAME = 'walkman-v193';
const SHELL_ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './css/mediago/styles.css',
  './js/media-go.js',
  './css/ps3/styles.css',
  './js/ps3-theme.js',
  './js/ps3-experience.js',
  './sounds/ps3/click.mp3',
  './css/shared/base.css',
  './css/classic/styles.css',
  './css/z1/player.css',
  './css/shared/player-extras.css',
  './css/modern/styles.css',
  './css/shared/header.css',
  './css/z1/app.css',
  './css/shared/desktop-navigation.css',
  './css/shared/effects.css',
  './css/shared/updates.css',
  './css/music/styles.css',
  './css/shared/track-actions.css',
  './css/music/artwork.css',
  './css/shared/folders.css',
  './css/ericsony/styles.css',
  './css/walkmanhires/styles.css',
  './css/shared/beat-glow.css',
  './css/shared/player-artwork.css',
  './css/shared/library-split.css',

  './js/utils.js',
  './js/visual-performance.js',
  './css/shared/visual-performance.css',
  './js/i18n.js',
  './js/servers.js',
  './js/local.js',
  './js/audio.js',
  './js/open-bass-core.js',
  './js/open-bass-worklet.js',
  './js/visualizer.js',
  './js/sony-visualizer.js?v=gate-rectangles-3',
  './js/effects.js',
  './js/dynamic-albums.js',
  './artwork/catalog.json',
  './vendor/hls.js/hls.light.min.js',
  './js/lyrics.js',
  './js/queue.js',
  './js/favorites.js',
  './js/ui.js',
  './vendor/js-sha256/sha256.min.js',
  './js/sensme.js',
  './css/shared/sensme.css',
  './images/sensme/music_sensme_dance.png',
  './images/sensme/music_sensme_daytime.png',
  './images/sensme/music_sensme_emotional.png',
  './images/sensme/music_sensme_energetic.png',
  './images/sensme/music_sensme_evening.png',
  './images/sensme/music_sensme_extreme.png',
  './images/sensme/music_sensme_lounge.png',
  './images/sensme/music_sensme_mellow.png',
  './images/sensme/music_sensme_midnight.png',
  './images/sensme/music_sensme_morning.png',
  './images/sensme/music_sensme_night.png',
  './images/sensme/music_sensme_relax.png',
  './images/sensme/music_sensme_upbeat.png',
  './images/sensme/portal_nav_item_sensme.jpg',

  './js/home-grid.js',
  './js/library-split.js',
  './js/music-theme.js',
  './js/walkman-hires.js',
  './js/walkman-hires-cassette.js',
  './js/folders.js',
  './js/app.js',
  './js/updates.js',
  './version.json',
  './manifest.json',
  './icons/Walkman.png',
  './images/default-album-cover.webp',
  './images/default-album-cover-small.webp',
  'https://unpkg.com/colorthief@3/dist/umd/color-thief.global.js',
  'https://fonts.googleapis.com/icon?family=Material+Icons'
];

// Theme artwork is fetched only when its CSS is used. Cache it after first
// use, so switching back to a visited theme also works offline.
const ON_DEMAND_IMAGES = [
  './images/default-album-cover.png',
  ...['artists', 'songs', 'albums', 'playlists', 'favorites'].flatMap(name =>
    ['.png', '.webp', '-small.webp'].map(extension => `./images/z1/${name}-variant${extension}`)),
  ...['folders', 'songs', 'albums', 'artists', 'playlists', 'favorites'].flatMap(name =>
    ['.png', '.webp', '-small.webp'].map(extension => `./images/music-previews/${name}${extension}`))
];

const CACHE_OPEN_PROMISE = caches.open(CACHE_NAME);

// Cache app resources only. Media-server responses and authenticated requests
// always go straight to the network, regardless of the server's URL layout.
const APP_BASE = new URL(self.registration.scope);
const INDEX_URL = new URL('./index.html', APP_BASE).href;
const APP_PATHS = new Set([...SHELL_ASSETS, ...ON_DEMAND_IMAGES].map(path => new URL(path, APP_BASE))
  .filter(url => url.origin === APP_BASE.origin).map(url => url.pathname));
APP_PATHS.add(new URL('./config.js', APP_BASE).pathname);
const APP_IMAGE_PATHS = new Set([...APP_PATHS].filter(path => /\.(?:png|webp)$/i.test(path)));
const PUBLIC_EXTERNAL_URLS = new Set(SHELL_ASSETS.map(path => new URL(path, APP_BASE))
  .filter(url => url.origin !== APP_BASE.origin).map(url => url.href));
PUBLIC_EXTERNAL_URLS.add('https://cdnjs.cloudflare.com/ajax/libs/jsmediatags/3.9.5/jsmediatags.min.js');

function isPrivateRequest(request, url) {
  const sensitive = new Set(['token', 'access_token', 'auth_token', 'authtoken', 'auth', 'authorization', 'api_key', 'apikey', 'x-plex-token']);
  return request.cache === 'no-store' || [...url.searchParams.keys()].some(key => sensitive.has(key.toLowerCase())) ||
    ['Authorization', 'X-Emby-Token', 'X-Emby-Authorization', 'X-Plex-Token'].some(header => request.headers.has(header));
}

function isAppAsset(url) {
  if (url.origin !== APP_BASE.origin || !url.pathname.startsWith(APP_BASE.pathname)) return false;
  const path = url.pathname.slice(APP_BASE.pathname.length);
  return APP_PATHS.has(url.pathname) ||
    /^vendor\/sony-visualizer\/(?:visualizer\.(?:js|wasm|data)|visualizer-file\.js|manifest\.json)$/.test(path) ||
    /^(?:icons|backgrounds)\/[^/]+\.(?:png|jpe?g|webp|svg|ico)$/i.test(path);
}

function isPublicExternalAsset(url) {
  return PUBLIC_EXTERNAL_URLS.has(url.href) ||
    (url.origin === 'https://fonts.gstatic.com' && /^\/s\/materialicons\/[^?#]+\.(?:woff2?|ttf)$/.test(url.pathname));
}

function saveResponse(event, request, response) {
  const control = response.headers.get('Cache-Control') || '';
  if (response.status === 200 && !response.redirected && !/\b(?:private|no-store)\b/i.test(control)) {
    const copy = response.clone();
    event.waitUntil(CACHE_OPEN_PROMISE.then(cache => cache.put(request, copy)).catch(() => {}));
  }
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil(CACHE_OPEN_PROMISE.then(cache => cache.addAll(
    SHELL_ASSETS.map(path => new Request(new URL(path, APP_BASE).href, { cache: 'reload' }))
  )));
});

// A new release stays waiting until the user chooses Update.
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'ACTIVATE_UPDATE') {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('walkman-') && key !== CACHE_NAME).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (isPrivateRequest(request, url)) return;

  if (request.mode === 'navigate') {
    if (url.origin !== APP_BASE.origin ||
        ![APP_BASE.pathname, APP_BASE.pathname.replace(/\/$/, ''), new URL(INDEX_URL).pathname].includes(url.pathname)) return;
    event.respondWith(fetch(request, {cache: 'no-cache'})
      .catch(() => caches.match(INDEX_URL).then(cached => cached || Response.error())));
    return;
  }

  if (isAppAsset(url)) {
    if (APP_IMAGE_PATHS.has(url.pathname)) {
      event.respondWith(caches.match(request).then(cached => cached || fetch(request)
        .then(response => saveResponse(event, request, response))));
      return;
    }
    event.respondWith(fetch(request, {cache: 'no-cache'})
      .then(response => saveResponse(event, request, response))
      .catch(() => caches.match(request).then(cached => cached || Response.error())));
  } else if (isPublicExternalAsset(url)) {
    event.respondWith(caches.match(request).then(cached => {
      const refresh = fetch(request).then(response => saveResponse(event, request, response));
      if (cached) { event.waitUntil(refresh.catch(() => {})); return cached; }
      return refresh;
    }));
  }
});
