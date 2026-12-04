const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const servers = fs.readFileSync(path.join(root, 'js/servers.js'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8');
const config = { serverType: 'emby', host: 'https://music.test', userId: 'user', libraryId: 'library', token: 'test-token' };
const reply = data => ({ ok: true, json: async () => data, text: async () => JSON.stringify(data) });
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness(initial = config) {
  let now = 1000;
  class Clock extends Date { static now() { return now; } }
  const c = vm.createContext({ URLSearchParams, Date: Clock, console,
    document: { body: { dataset: { theme: 'classic' } }, querySelector: () => null },
    isHiResAudio: item => !!item.hires, walkmanDebug() {}, PLEX_FAVORITE_RATING: 8,
    isFeaturedEnabled: () => true, applyFeaturedVisibility() {}, renderFeaturedAlbums() {},
    localTracks: []
  });
  vm.runInContext(servers, c);
  vm.runInContext(ui.slice(ui.indexOf('    async function refreshFeatured()'), ui.indexOf('    async function playFeaturedAlbum(')), c);
  c.configure = next => vm.runInContext(`embyConfig = ${JSON.stringify(next)}`, c);
  c.configure(initial);
  c.advance = ms => { now += ms; };
  return c;
}

(async () => {
  // Real adapter + resolver calls share the same request and index.
  const c = harness();
  let requests = 0, release;
  c.fetch = () => { requests++; return new Promise(resolve => { release = resolve; }); };
  const songs = c.fetchItems('Audio');
  const first = [{ Id: 'logical', Name: 'Album', AlbumArtist: 'Artist' }];
  const second = [{ ...first[0] }];
  const resolves = [c.resolveAlbumCoverIds(first), c.resolveAlbumCoverIds(second)];
  assert.equal(requests, 1);
  release(reply({ Items: [{ Id: 'song', AlbumId: 'physical', Album: 'Album', AlbumArtist: 'Artist', hires: true }] }));
  await Promise.all([songs, ...resolves]);
  assert.equal(first[0].AlbumId, 'song');
  assert.equal(second[0].AlbumId, 'song');
  assert.equal(first[0]._hasHiRes, true);
  await c.resolveAlbumCoverIds([{ Id: 'logical', Name: 'Album', AlbumArtist: 'Artist' }]);
  assert.equal(requests, 1);
  console.log('PASS Songs and concurrent album views share one library request and retain Hi-Res markers');

  c.fetch = async () => { requests++; return reply({ Items: [] }); };
  c.advance(60001);
  await c.fetchItems('Audio');
  assert.equal(requests, 2);
  c.invalidateLibraryMediaCache();
  await c.fetchItems('Audio');
  assert.equal(requests, 3);
  c.configure({ ...config, libraryId: 'other' }); await c.fetchItems('Audio');
  c.configure({ ...config, userId: 'other' }); await c.fetchItems('Audio');
  c.configure({ ...config, token: 'new-token' }); await c.fetchItems('Audio');
  c.configure({ ...config, host: 'https://other.test' }); await c.fetchItems('Audio');
  assert.equal(requests, 7);
  c.document.body.dataset.theme = 'walkmanhires';
  c.fetch = async input => {
    assert(new URL(input).searchParams.get('Fields').includes('Genres'));
    requests++; return reply({ Items: [] });
  };
  await c.fetchItems('Audio');
  assert.equal(requests, 8);
  console.log('PASS TTL, explicit refresh, server/user/library/token isolation and Hi-Res genre fields');

  const failure = harness();
  let attempts = 0;
  failure.fetch = async () => ++attempts === 1 ? { ok: false, status: 503 } : reply({ Items: [] });
  await assert.rejects(failure.fetchItems('Audio'), /503/);
  await failure.fetchItems('Audio');
  assert.equal(attempts, 2);
  // An old in-flight read must not repopulate an invalidated cache.
  failure.invalidateLibraryMediaCache();
  let finishOld;
  failure.fetch = () => new Promise(resolve => { finishOld = resolve; });
  const old = failure.fetchItems('Audio');
  failure.invalidateLibraryMediaCache();
  failure.fetch = async () => reply({ Items: [{ Id: 'new' }] });
  await failure.fetchItems('Audio');
  finishOld(reply({ Items: [{ Id: 'old' }] })); await old;
  assert.equal((await failure.fetchItems('Audio')).Items[0].Id, 'new');
  console.log('PASS failures retry and late responses cannot repopulate an invalidated cache');

  // Different artists and different physical editions must not share a cover.
  const names = harness();
  names.fetch = async input => {
    const parent = new URL(input).searchParams.get('ParentId');
    if (parent !== 'library') return reply({ Items: [{ Id: 'fallback-' + parent }] });
    return reply({ Items: [
      { Id: 'one', AlbumId: 'a', Album: 'Same title', AlbumArtist: 'First' },
      { Id: 'two', AlbumId: 'b', Album: 'Same title', AlbumArtist: 'Second', hires: true },
      { Id: 'edition-one', AlbumId: 'c', Album: 'Editions', AlbumArtist: 'First' },
      { Id: 'edition-two', AlbumId: 'd', Album: 'Editions', AlbumArtist: 'First' }
    ] });
  };
  const albums = [
    { Id: 'logical-a', Name: 'Same title', AlbumArtist: 'First' },
    { Id: 'logical-b', Name: 'Same title', AlbumArtist: 'Second' },
    { Id: 'no-artist', Name: 'Same title' },
    { Id: 'logical-edition', Name: 'Editions', AlbumArtist: 'First' },
    { Id: 'd', Name: 'Editions', AlbumArtist: 'First' }
  ];
  await names.resolveAlbumCoverIds(albums);
  assert.deepEqual(albums.map(album => album.AlbumId), ['one', 'two', 'fallback-no-artist', 'fallback-logical-edition', 'edition-two']);
  assert.equal(albums[0]._hasHiRes, false);
  assert.equal(albums[1]._hasHiRes, true);
  console.log('PASS album ID priority, homonymous artists and ambiguous edition fallbacks');

  // Global concurrency is bounded across multiple resolvers, not just per view.
  const limited = harness();
  let active = 0, peak = 0, detailRequests = 0;
  limited.fetch = async input => {
    const url = new URL(input);
    const parent = url.searchParams.get('ParentId');
    assert.notEqual(parent, 'library', 'Featured resolution must not scan the full library');
    detailRequests++; active++; peak = Math.max(peak, active);
    await tick(); active--;
    return reply({ Items: [{ Id: 'track-' + parent }] });
  };
  const batch = offset => Array.from({ length: 10 }, (_, i) => ({ Id: 'album-' + (i + offset) }));
  const batches = [batch(0), batch(5), batch(10)];
  await Promise.all(batches.map(items => limited.resolveAlbumCoverIds(items, false)));
  assert.equal(detailRequests, 20);
  assert.equal(peak, 4);
  await limited.resolveAlbumCoverIds(batch(0), false);
  await limited.fetchItems('Audio', 'album-0', 'MusicAlbum');
  assert.equal(detailRequests, 20);
  console.log('PASS overlapping views share album requests, cap concurrency at four and reuse tracks when opening an album');

  const switching = harness();
  const pending = [], hosts = [];
  switching.fetch = input => {
    hosts.push(new URL(input).host);
    if (new URL(input).host === 'new.test') return Promise.resolve(reply({ Items: [{ Id: 'new-track' }] }));
    return new Promise(resolve => pending.push(resolve));
  };
  const oldAlbums = batch(0);
  const oldResolution = switching.resolveAlbumCoverIds(oldAlbums, false);
  while (pending.length < 4) await tick();
  switching.configure({ ...config, host: 'https://new.test' });
  const newAlbums = [{ Id: 'new-album' }];
  const newResolution = switching.resolveAlbumCoverIds(newAlbums, false);
  await tick();
  pending.forEach(resolve => resolve(reply({ Items: [{ Id: 'old-track' }] })));
  await Promise.all([oldResolution, newResolution]);
  assert.equal(hosts.filter(host => host === 'music.test').length, 4);
  assert.equal(hosts.filter(host => host === 'new.test').length, 1);
  assert.equal(newAlbums[0].AlbumId, 'new-track');
  assert(oldAlbums.every(album => !album.AlbumId));
  console.log('PASS queued requests are cancelled on library change and old covers cannot reach the new view');

  const bounded = harness();
  let boundedReads = 0;
  bounded.fetch = async () => { boundedReads++; return reply({ Items: [{ Id: 'bounded' }] }); };
  await bounded.fetchItems('Audio');
  for (let i = 0; i < 70; i++) await bounded.fetchItems('Audio', 'bounded-' + i, 'MusicAlbum');
  assert(bounded.mediaCacheEntries().size <= 64);
  await bounded.fetchItems('Audio');
  assert.equal(boundedReads, 71, 'Eviction must retain the full library lookup');
  await bounded.fetchItems('Audio', 'bounded-0', 'MusicAlbum');
  assert.equal(boundedReads, 72);
  console.log('PASS album detail cache is bounded while retaining reusable full-library metadata');

  // Exercise carousel loads with real caching of both albums and track detail.
  const home = harness();
  let albumReads = 0, songReads = 0;
  home.fetch = async input => {
    const url = new URL(input);
    if (url.searchParams.get('IncludeItemTypes') === 'MusicAlbum') {
      albumReads++; return reply({ Items: [{ Id: 'home', Name: 'Home' }] });
    }
    songReads++; return reply({ Items: [{ Id: 'home-track' }] });
  };
  await home.refreshFeatured();
  await home.refreshFeaturedImages();
  assert.equal(albumReads, 1);
  assert.equal(songReads, 1);
  console.log('PASS repeated carousel refreshes reuse album metadata and resolved cover tracks');

  const plex = harness({ ...config, serverType: 'plex' });
  let plexReads = 0;
  plex.fetch = async () => {
    plexReads++;
    return reply({ MediaContainer: { Metadata: [{ ratingKey: 'p', type: 10, parentRatingKey: 'pa',
      Media: [{ Part: [{ id: 'part', file: '/music/song.flac' }] }] }] } });
  };
  const plexSongs = await Promise.all([plex.fetchItems(10), plex.fetchItems(10)]);
  assert.equal(plexReads, 1);
  assert.equal(plexSongs[0].Items[0]._plexPartId, 'part');
  let playlistProbes = 0;
  plex.fetch = async () => ++playlistProbes === 1
    ? { ...reply({ MediaContainer: { Metadata: [] } }), ok: false }
    : reply({ MediaContainer: { Metadata: [{ ratingKey: 'fallback', type: 10 }] } });
  assert.equal((await plex.fetchItems(10, 'playlist', 'Playlist')).Items[0].Id, 'fallback');
  assert.equal(playlistProbes, 2);
  const local = harness({ ...config, serverType: 'local' });
  local.localTracks = [{ Id: 'local', Name: 'Local', Type: 'Audio', IsLocal: true }];
  assert.equal((await local.fetchItems('Audio')).Items.length, 1);
  local.localTracks.push({ Id: 'new', Name: 'New', Type: 'Audio', IsLocal: true });
  assert.equal((await local.fetchItems('Audio')).Items.length, 2);
  console.log('PASS Plex normalization and request sharing; local imports always use live tracks');
})().catch(error => { console.error(error); process.exitCode = 1; });
