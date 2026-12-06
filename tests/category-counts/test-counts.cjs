const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const elements = new Map();
const storage = new Map();
const config = { serverType: 'emby', host: 'https://music.test', userId: 'user', libraryId: 'library', token: 'test-token' };
const context = vm.createContext({
  URLSearchParams, console, localTracks: [],
  document: { body: { dataset: { theme: 'classic' } }, getElementById(id) {
    if (!elements.has(id)) elements.set(id, { textContent: '--', value: '' });
    return elements.get(id);
  } },
  loadLS: key => storage.get(key) || null,
  saveLS: (key, value) => storage.set(key, typeof value === 'string' ? value : JSON.stringify(value)),
  updateFavoritesCount() { elements.set('count-favorites', { textContent: 7 }); },
  async refreshFavoritesCount() {}, async refreshFeatured() {},
  invalidateFavoritesCache() {}, invalidateAlbumDates() {}, onServerUrlInput() {},
  walkmanDebug() {}, renderMusicLibrary() {}
});
vm.runInContext(fs.readFileSync(path.join(root, 'js/servers.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'js/folders.js'), 'utf8'), context);
context.onServerUrlInput = () => {};
const setConfig = value => vm.runInContext(`embyConfig = ${JSON.stringify(value)}`, context);
const response = body => ({ ok: true, json: async () => body, text: async () => JSON.stringify(body) });
const value = id => elements.get('count-' + id)?.textContent;
const tick = () => new Promise(resolve => setImmediate(resolve));

(async () => {
  setConfig(config);
  const requested = [];
  context.fetch = async input => {
    const url = new URL(input); requested.push(url);
    return response({ TotalRecordCount: url.searchParams.get('IncludeItemTypes') === 'Playlist' ? 0 : 12345, Items: [] });
  };
  await context.updateCategoryCounts();
  assert.equal(requested.length, 5);
  assert.equal(value('songs'), 12345);
  assert.equal(value('albums'), 12345);
  assert.equal(value('artists'), 12345);
  assert.equal(value('playlists'), 0);
  assert.equal(value('folders'), 12345);
  assert.equal(value('favorites'), 7);
  requested.forEach(url => {
    assert.equal(url.searchParams.get('Limit'), '1');
    assert.equal(url.searchParams.get('ParentId'), 'library');
    assert.equal(url.searchParams.has('Fields'), false);
  });
  const folders = requested.find(url => url.searchParams.get('IsFolder'));
  assert.equal(folders.searchParams.get('Recursive'), 'false');
  assert(!storage.get('walkman_category_counts').includes('test-token'));
  console.log('PASS lightweight totals, real zero totals, all category counters and token-free cache');

  // No response is ready: restoration must still finish and show cached totals.
  const pending = [];
  context.fetch = input => new Promise(resolve => pending.push({ url: new URL(input), resolve }));
  storage.set('walkman_server_config', JSON.stringify(config));
  assert.equal(await context.restoreServerConfig(), true);
  assert.equal(pending.length, 5);
  assert.equal(value('songs'), 12345);
  assert.equal(value('playlists'), 0);
  console.log('PASS saved playback can restore while every count request is still pending');

  // A slow old library must not overwrite the selected library or its cache.
  setConfig({ ...config, libraryId: 'new-library' });
  context.fetch = async input => {
    const url = new URL(input);
    if (url.searchParams.get('IncludeItemTypes') === 'MusicArtist') return { ok: false, status: 503 };
    return response({ TotalRecordCount: 8, Items: [] });
  };
  await context.updateCategoryCounts();
  assert.equal(value('songs'), 8);
  assert.equal(value('artists'), '--');
  pending.forEach(item => item.resolve(response({ TotalRecordCount: 999, Items: [] })));
  await tick();
  assert.equal(value('songs'), 8);
  assert(storage.get('walkman_category_counts').includes('new-library'));
  context.fetch = async () => { throw Error('offline'); };
  await context.updateCategoryCounts();
  assert.equal(value('songs'), 8);
  assert.equal(value('artists'), '--');
  console.log('PASS source isolation, independent failures and cached totals offline');

  // Older servers omit totals: count actual pages, including Directory XML.
  const starts = [];
  context.fetch = async input => {
    const start = Number(new URL(input).searchParams.get('StartIndex')); starts.push(start);
    return response({ Items: start === 0 ? [{ Id: 'first' }] : [{ Id: 'second' }, { Id: 'third' }] });
  };
  assert.equal(await context.fetchCategoryCount('Audio', config), 3);
  assert.deepEqual(starts, [0, 1]);
  context.fetch = async () => response({ Items: [{ Id: 'repeated' }] });
  await assert.rejects(context.fetchCategoryCount('Audio', config), /ignored count pagination/);
  const plex = { ...config, serverType: 'plex' };
  context.fetch = async () => response({ MediaContainer: { totalSize: '9000', size: 1, Metadata: [{}] } });
  assert.equal(await context.fetchCategoryCount('Audio', plex), 9000);
  let page = 0;
  context.fetch = async () => ({ ok: true, text: async () => page++ === 0
    ? '<MediaContainer size="1"><Directory key="a" /></MediaContainer>'
    : '<MediaContainer size="1"><Directory key="b" /></MediaContainer>' });
  assert.equal(await context.fetchCategoryCount('Album', plex), 2);
  context.fetch = async () => response({ MediaContainer: { Metadata: [
    { playlistType: 'audio' }, { playlistType: 'video' }, { playlistType: 'audio' }
  ] } });
  assert.equal(await context.fetchCategoryCount('Playlist', plex), 2);
  console.log('PASS pagination fallback, ignored-pagination protection, Plex totals/XML and audio-only playlists');

  context.fetch = async input => {
    const url = new URL(input);
    if (url.pathname === '/library/sections') return response({ MediaContainer: { Directory: [
      { key: 'library', title: 'Selected', Location: [{ path: '/data/music' }] }
    ] } });
    return response({ MediaContainer: { totalSize: 3, Metadata: [
      { ratingKey: '1', Media: [{ Part: [{ file: '/data/music/Selected/A/a.flac' }] }] },
      { ratingKey: '2', Media: [{ Part: [{ file: '/data/music/Selected/A/b.flac' }] }] },
      { ratingKey: '3', Media: [{ Part: [{ file: '/data/music/Selected/B/c.flac' }] }] }
    ] } });
  };
  assert.equal(await context.fetchCategoryCount('Folders', plex), 2);
  setConfig({ ...config, serverType: 'local' });
  context.localTracks = [
    { Id: '1', Type: 'Audio', IsLocal: true, RelativePath: 'A/a.flac', Album: 'A', Artists: ['Artist'] },
    { Id: '2', Type: 'Audio', IsLocal: true, RelativePath: 'B/b.flac', Album: 'B', Artists: ['Artist'] },
    { Id: 'p', Type: 'Playlist', PlaylistIds: ['1'] }
  ];
  context.fetch = async () => { throw Error('Local mode must not use the network'); };
  await context.updateCategoryCounts();
  assert.equal(value('songs'), 2);
  assert.equal(value('albums'), 2);
  assert.equal(value('artists'), 1);
  assert.equal(value('playlists'), 1);
  assert.equal(value('folders'), 2);
  console.log('PASS Plex and local folder counts preserve the top-level folder semantics');

  // Exercise the real carousel loader: never scan all tracks for home artwork.
  setConfig(config);
  context.document.querySelector = () => null;
  context.isFeaturedEnabled = () => true;
  context.applyFeaturedVisibility = () => {};
  context.isHiResAudio = () => false;
  let active = 0, peak = 0, trackRequests = 0, slides;
  context.renderFeaturedAlbums = albums => { slides = albums; };
  context.fetchItems = async (type, parent) => {
    if (type === 'MusicAlbum') return { Items: Array.from({ length: 60 }, (_, i) => ({ Id: 'album-' + i, Name: 'Album ' + i })) };
    assert(parent, 'Home artwork must not request all library tracks');
    trackRequests++; active++; peak = Math.max(peak, active);
    await tick(); active--;
    return { Items: [{ Id: 'track-' + parent }] };
  };
  const ui = fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8');
  vm.runInContext(ui.slice(ui.indexOf('    async function refreshFeatured()'), ui.indexOf('    async function refreshFeaturedImages()')), context);
  await context.refreshFeatured();
  assert.equal(slides.length, 10);
  assert.equal(trackRequests, 10);
  assert.equal(peak, 4);
  assert(slides.every(album => album.AlbumId.startsWith('track-')));
  context.isFeaturedEnabled = () => false;
  await context.refreshFeatured();
  assert.equal(trackRequests, 10);
  console.log('PASS home resolves only ten album covers, with four requests at most and no library-wide track scan');

  // Favorites still synchronize; a delayed previous library cannot replace them.
  vm.runInContext(fs.readFileSync(path.join(root, 'js/favorites.js'), 'utf8'), context);
  setConfig(config);
  let resolveOld;
  context.fetch = () => new Promise(resolve => { resolveOld = resolve; });
  const oldFavorites = context.syncFavoritesFromServer();
  setConfig({ ...config, libraryId: 'other' });
  context.invalidateFavoritesCache();
  context.fetch = async () => response({ Items: [{ Id: 'new-favorite', Name: 'Favorite', Type: 'Audio' }] });
  await context.syncFavoritesFromServer();
  assert.equal(context.favoritesCount('Songs'), 1);
  resolveOld(response({ Items: [] }));
  await oldFavorites;
  assert.equal(context.favoritesCount('Songs'), 1);
  assert(storage.get('walkman_favorites').includes('new-favorite'));
  console.log('PASS favorites synchronize without stale library responses replacing the current store');
})().catch(error => { console.error(error); process.exitCode = 1; });
