const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const context = vm.createContext({ URL, URLSearchParams, btoa,
  window: { devicePixelRatio: 1, location: { search: '' }, addEventListener() {} }, console,
  document: { baseURI: 'https://app.test/player/', body: { dataset: { theme: 'classic' }, classList: { contains: () => false } } }
});
for (const name of ['utils', 'servers']) vm.runInContext(fs.readFileSync(path.join(root, 'js/' + name + '.js'), 'utf8'), context);
const config = { serverType: 'emby', host: 'https://music.test', token: 'test&token', userId: 'user', libraryId: 'library' };
const configure = value => vm.runInContext(`embyConfig = ${JSON.stringify(value)}`, context);
const song = { Id: 'song', Type: 'Audio', AlbumId: 'physical' };
configure(config);
const original = context.getEmbyImageUrl(song);
assert.equal(new URL(original).pathname, '/Items/physical/Images/Primary');
assert.equal(new URL(original).searchParams.has('maxWidth'), false);
assert.equal(new URL(original).searchParams.get('api_key'), 'test&token');
for (const [dpr, expected] of [[1, 96], [2, 192], [3, 192]]) {
  context.window.devicePixelRatio = dpr;
  const url = new URL(context.getEmbyImageUrl(song, 64));
  assert.equal(Number(url.searchParams.get('maxWidth')), expected);
  assert.equal(Number(url.searchParams.get('maxHeight')), expected);
  assert.equal(url.searchParams.get('quality'), '100');
  assert.equal(context.originalArtworkSource(url.href), original);
}
assert.equal(new URL(context.getEmbyImageUrl({ Id: 'album', Type: 'MusicAlbum', AlbumId: 'resolved-track' }, 64)).pathname,
  '/Items/resolved-track/Images/Primary');
assert.equal(context.listArtworkSize(), 64);
context.document.body.classList.contains = () => true;
assert.equal(context.listArtworkSize(), 0, 'Configurable wide album grids must keep full-size art');
console.log('PASS Emby/Jellyfin thumbnail dimensions respect density, preserve album fallbacks and keep full player/grid URLs');

configure({ ...config, serverType: 'plex', host: 'https://plex.test/proxy' });
const plexSong = { Type: 'Audio', _plexParentThumb: '/library/metadata/42/thumb/1' };
const plexOriginal = context.getEmbyImageUrl(plexSong);
const plexThumb = context.getEmbyImageUrl(plexSong, 64);
const plexUrl = new URL(plexThumb);
assert.equal(plexUrl.pathname, '/proxy/photo/:/transcode');
assert.equal(plexUrl.searchParams.get('width'), '192');
assert.equal(plexUrl.searchParams.get('format'), 'png');
assert.equal(plexUrl.searchParams.get('upscale'), '0');
assert.equal(plexUrl.searchParams.get('minSize'), '0');
assert.equal(plexUrl.searchParams.get('X-Plex-Token'), 'test&token');
assert.equal(new URL(plexUrl.searchParams.get('url'), 'https://plex.test').searchParams.get('X-Plex-Token'), 'test&token');
assert.equal(context.originalArtworkSource(plexThumb), plexOriginal);
for (const coverUrl of ['blob:local-cover', 'file:///music/cover.jpg', 'data:image/png;base64,abc']) {
  assert.equal(context.getEmbyImageUrl({ IsLocal: true, coverUrl }, 64), coverUrl);
}
console.log('PASS Plex uses lossless thumbnails with authentication, no upscaling and reverse-proxy-safe fallback; local originals are untouched');

const image = () => ({ dataset: {}, src: '', removeAttribute() {} });
const small = image();
context.setArtworkImage(small, plexThumb);
assert.equal(small.decoding, 'async');
small.onerror(); assert.equal(small.src, plexOriginal);
small.onerror(); assert(small.src.endsWith('/images/default-album-cover-small.webp'));
small.onerror(); assert(small.src.startsWith('data:image/svg+xml;base64,'));
assert.equal(small.onerror, null);
const full = image();
context.setArtworkImage(full, plexOriginal);
full.onerror(); assert(full.src.endsWith('/images/default-album-cover.webp'));
full.onerror(); assert(full.src.startsWith('data:image/svg+xml;base64,'));
assert.equal(full.onerror, null);
console.log('PASS unsupported thumbnails retry the original once and terminate safely at the correctly sized placeholder');

// Every image referenced by the precache/on-demand manifest exists in the bundle.
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const names = [];
vm.runInContext(sw.slice(0, sw.indexOf('const CACHE_OPEN_PROMISE')) + '\nglobalThis.imageAssets = [...ON_DEMAND_IMAGES, ...SHELL_ASSETS.filter(name => /\\.(png|webp)$/.test(name))];',
  vm.createContext({ globalThis: { set imageAssets(value) { names.push(...value); } } }));
names.forEach(name => assert(fs.existsSync(path.join(root, name)), name));
console.log('PASS precached placeholders and every on-demand theme image exist in the bundle');
