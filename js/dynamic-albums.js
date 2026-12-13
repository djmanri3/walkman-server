/* Real animated cover artwork looked up by the bundled Python service, in every theme. */
let dynamicAlbumsEnabled = false;
let dynamicAlbumKey = '';
let dynamicAlbumGeneration = 0;
let dynamicAlbumRequest = null;
let dynamicAlbumVideo = null;
let dynamicAlbumHls = null;
let dynamicAlbumBackgroundVideo = null;
let dynamicAlbumBackgroundFrame = null;
let dynamicAlbumBackgroundUsesVideoFrames = false;
const dynamicAlbumReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function dynamicAlbumStatus(key) {
  const status=document.getElementById('dynamic-albums-status');
  status.hidden=!dynamicAlbumsEnabled;
  status.dataset.i18n=key;
  status.textContent=t(key);
}
function dynamicAlbumUrl(value) {
  try {
    const url = new URL(value);
    return !url.username && !url.password && ['https:','http:'].includes(url.protocol) && /\.(m3u8|mp4|webm)$/i.test(url.pathname) ? url.href : '';
  } catch { return ''; }
}
function dynamicAlbumApiEndpoint() {
  const configured = window.WALKMAN_CONFIG && window.WALKMAN_CONFIG.artworkApiUrl;
  if (configured) return String(configured).replace(/\/$/,'') + '/api/animated-artwork';
  return location.protocol === 'file:'
    ? 'http://127.0.0.1:8766/api/animated-artwork'
    : new URL('api/animated-artwork', document.baseURI).href;
}
function normalizeDynamicAlbumText(value) {
  return String(value).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
}
function dynamicAlbumName(value) {
  return normalizeDynamicAlbumText(String(value).replace(/\s*(?:[-–—]\s*|\(\s*|\[\s*)(?:single|ep)\s*[)\]]?\s*$/i,''));
}
function dynamicAlbumArtistMatches(expected, actual) {
  if(normalizeDynamicAlbumText(expected)===normalizeDynamicAlbumText(actual))return true;
  const split=value=>String(value).split(/\s*(?:&|,|;|\bfeat\.?|\bft\.?|\bwith\b)\s*/i).map(normalizeDynamicAlbumText).filter(Boolean);
  const candidates=split(actual);
  return split(expected).some(artist=>candidates.includes(artist));
}
let dynamicAlbumCatalogPromise=null;
async function loadDynamicAlbumCatalog(signal) {
  if (!dynamicAlbumCatalogPromise) {
    dynamicAlbumCatalogPromise = fetch(new URL('artwork/catalog.json', document.baseURI), {
      cache:'no-cache', credentials:'omit', signal
    }).then(response => response.ok ? response.json() : null)
      .then(value => value && value.schema === 1 && Array.isArray(value.albums) ? value : null)
      .catch(() => { dynamicAlbumCatalogPromise = null; return null; });
  }
  return dynamicAlbumCatalogPromise;
}
async function findCatalogArtwork(artists, album, signal) {
  const catalog = await loadDynamicAlbumCatalog(signal);
  if (!catalog) return null;
  const wanted = dynamicAlbumName(album);
  const entry = catalog.albums.find(item => typeof item.artist === 'string' && typeof item.album === 'string'
    && dynamicAlbumName(item.album) === wanted
    && artists.some(artist => dynamicAlbumArtistMatches(artist, item.artist)));
  return entry && entry.status === 'found' ? dynamicAlbumUrl(entry.url) : '';
}
async function findDynamicAlbumArtwork(track,signal) {
  const explicit=dynamicAlbumUrl(track.AnimatedArtworkUrl);
  if(explicit)return explicit;
  const artists=[track.AlbumArtist,...(track.AlbumArtists || []).map(item=>item.Name),...(track.Artists || [])].filter(value=>typeof value==='string' && value.trim());
  const album=track.Album || '';
  const lookup=document.getElementById('dynamic-albums-lookup');
  lookup.textContent=[artists[0],album].filter(Boolean).join(' · ');lookup.hidden=!dynamicAlbumsEnabled;
  if(!artists.length || !album)return '';
  const url=new URL(dynamicAlbumApiEndpoint());
  url.searchParams.set('artist',artists[0]);
  url.searchParams.set('album',album);
  try {
    const response=await fetch(url,{cache:'no-store',credentials:'omit',signal});
    if(!response.ok)throw new Error('Artwork service unavailable');
    const result=await response.json();
    if(result.status==='found'){
      const found=dynamicAlbumUrl(result.url);
      if(found)return found;
      throw new Error('Invalid artwork result');
    }
    return '';
  } catch (error) {
    const fallback=await findCatalogArtwork(artists,album,signal);
    if(fallback===null)throw error;
    return fallback;
  }
}
function artworkAlbumKey(artist, album) {
  return JSON.stringify([normalizeDynamicAlbumText(artist), dynamicAlbumName(album)]);
}
function artworkAlbumRecord(entry) {
  const artist = entry && (entry.AlbumArtist || entry.AlbumArtists?.[0]?.Name || entry.ArtistItems?.[0]?.Name || entry.Artists?.[0]?.Name || entry.Artists?.[0] || entry.artist);
  const album = entry && (entry.Album ?? entry.album);
  return typeof artist === 'string' && typeof album === 'string' && artist.trim() && album.trim()
    ? { artist: artist.trim(), album: album.trim() }
    : null;
}
async function fetchLibraryAlbums(config = embyConfig, signal) {
  if (!config || config.serverType === 'local' || !config.host || !config.token || !config.userId || !config.libraryId) return [];
  const albums = [], seen = new Set();
  const limit = 500;
  for (let start = 0, requests = 0; requests < 200; requests++) {
    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
    let items, total;
    if (config.serverType === 'plex') {
      const query = new URLSearchParams({ type: '9', 'X-Plex-Container-Start': String(start), 'X-Plex-Container-Size': String(limit), 'X-Plex-Token': config.token });
      const data = await fetchPlexJson(`${config.host}/library/sections/${encodeURIComponent(config.libraryId)}/all?${query}`, true, { signal });
      const container = data.MediaContainer || {};
      items = Array.isArray(container.Directory) && container.Directory.length ? container.Directory : container.Metadata;
      total = container.totalSize;
    } else {
      const query = new URLSearchParams({ ParentId: config.libraryId, IncludeItemTypes: 'MusicAlbum', Recursive: 'true', StartIndex: String(start), Limit: String(limit), EnableTotalRecordCount: 'true', EnableImages: 'false', EnableUserData: 'false', SortBy: 'SortName', SortOrder: 'Ascending', api_key: config.token });
      const response = await fetch(`${config.host}/Users/${encodeURIComponent(config.userId)}/Items?${query}`, { signal });
      if (!response.ok) throw new Error('Album metadata request failed');
      const data = await response.json();
      items = data.Items;
      total = data.TotalRecordCount;
    }
    if (!Array.isArray(items) || !items.length) break;
    for (const item of items) {
      const identifier = item.Id ?? item.ratingKey ?? item.key;
      if (identifier != null) {
        if (seen.has(String(identifier))) throw new Error('Server ignored album pagination');
        seen.add(String(identifier));
      }
      if (config.serverType === 'plex') {
        albums.push({ artist: decodePlexEntities(item.parentTitle || item.grandparentTitle || ''), album: decodePlexEntities(item.title || '') });
      } else {
        albums.push({ artist: item.AlbumArtist || item.AlbumArtists?.[0]?.Name || item.ArtistItems?.[0]?.Name || item.Artists?.[0]?.Name || '', album: item.Name || '' });
      }
    }
    start += items.length;
    const count = total == null ? null : Number(total);
    if (Number.isFinite(count) ? start >= count : items.length < limit) break;
  }
  return albums;
}
async function renderDynamicAlbumCount() {
  const container = document.getElementById('dynamic-albums-count');
  if (!container) return;
  let catalog = null;
  try {
    catalog = await loadDynamicAlbumCatalog();
  } catch (error) {
    console.warn('Artwork catalog count unavailable:', error);
  }
  if (!catalog) {
    container.hidden = true;
    return;
  }
  const total = catalog.albums.length;
  const count = catalog.albums.filter(entry => entry.status === 'found' && dynamicAlbumUrl(entry.url)).length;
  const value = document.getElementById('dynamic-albums-count-value');
  const totalValue = document.getElementById('dynamic-albums-count-total');
  if (value) value.textContent = String(count);
  if (totalValue) totalValue.textContent = String(total);
  container.hidden = false;
}
async function exportArtworkAlbums() {
  const button = document.getElementById('dynamic-artwork-export');
  const message = (key, fallback) => typeof t === 'function' ? t(key) : fallback;
  if (button) button.disabled = true;
  try {
    const records = new Map();
    const add = entry => {
      const record = artworkAlbumRecord(entry);
      if (record) records.set(artworkAlbumKey(record.artist, record.album), record);
    };
    for (const entry of typeof playlist === 'undefined' ? [] : playlist) add(entry);
    for (const entry of typeof localTracks === 'undefined' ? [] : localTracks) add(entry);
    try {
      for (const entry of await fetchLibraryAlbums()) add(entry);
    } catch (error) {
      console.warn('Library album export incomplete:', error);
    }
    const albums = [...records.values()].sort((a, b) => `${a.artist} ${a.album}`.localeCompare(`${b.artist} ${b.album}`));
    const url = URL.createObjectURL(new Blob([JSON.stringify(albums, null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'albums.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (typeof showToast === 'function') showToast(message('dynamicArtworkExported', 'Album list exported.'));
  } catch (error) {
    console.warn('Album export failed:', error);
    if (typeof showToast === 'function') showToast(message('dynamicArtworkExportError', 'Could not export the album list.'), 'error');
  } finally {
    if (button) button.disabled = false;
  }
}
function dynamicAlbumVideoParent() {
  const theme=document.body.dataset.theme;
  if(theme==='music' && !document.getElementById('view-playing').classList.contains('active'))return document.getElementById('bg-container');
  return document.getElementById(theme==='ps3'?'ps3-player-position':'card-current');
}
function stopDynamicAlbumBackground() {
  if(dynamicAlbumBackgroundFrame!==null){
    if(dynamicAlbumBackgroundUsesVideoFrames)dynamicAlbumBackgroundVideo?.cancelVideoFrameCallback(dynamicAlbumBackgroundFrame);
    else cancelAnimationFrame(dynamicAlbumBackgroundFrame);
  }
  dynamicAlbumBackgroundFrame=null;
  dynamicAlbumBackgroundVideo=null;
  document.getElementById('music-animated-background')?.remove();
}
function syncDynamicAlbumBackground() {
  const video=dynamicAlbumVideo;
  const needed=video && video.classList.contains('is-ready') && document.body.dataset.theme==='music'
    && document.getElementById('view-playing').classList.contains('active');
  if(!needed){stopDynamicAlbumBackground();return;}
  if(dynamicAlbumBackgroundVideo===video)return;
  stopDynamicAlbumBackground();
  const canvas=document.createElement('canvas');
  canvas.id='music-animated-background';
  canvas.className='music-only';
  canvas.setAttribute('aria-hidden','true');
  canvas.width=Math.min(video.videoWidth || 640,640);
  canvas.height=Math.round(canvas.width*(video.videoHeight || 640)/(video.videoWidth || 640));
  document.getElementById('bg-container').appendChild(canvas);
  const context=canvas.getContext('2d');
  dynamicAlbumBackgroundVideo=video;
  dynamicAlbumBackgroundUsesVideoFrames=typeof video.requestVideoFrameCallback==='function';
  function draw(){
    if(dynamicAlbumBackgroundVideo!==video)return;
    if(video.readyState>=2)context.drawImage(video,0,0,canvas.width,canvas.height);
    dynamicAlbumBackgroundFrame=dynamicAlbumBackgroundUsesVideoFrames
      ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
  }
  draw();
}
function stopDynamicAlbumVideo() {
  stopDynamicAlbumBackground();
  dynamicAlbumHls?.destroy();
  dynamicAlbumHls = null;
  if (dynamicAlbumVideo) {
    dynamicAlbumVideo.pause();
    dynamicAlbumVideo.removeAttribute('src');
    dynamicAlbumVideo.load();
    dynamicAlbumVideo.remove();
    dynamicAlbumVideo = null;
  }
}
function playDynamicAlbumVideo() {
  const video = dynamicAlbumVideo;
  if (video && video.paused) video.play()?.catch(error=>{
    if(error.name==='AbortError')return;
    console.warn('Animated artwork playback failed:',error.name,error.message);
    if (dynamicAlbumVideo===video) { stopDynamicAlbumVideo(); dynamicAlbumStatus('dynamicAlbumsUnavailable'); }
  });
}
function mountDynamicAlbumVideo(url) {
  const video = document.createElement('video');
  video.className = 'dynamic-album-video';
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.autoplay = true;
  video.preload = 'metadata';
  video.setAttribute('aria-hidden','true');
  video.disablePictureInPicture = true;
  dynamicAlbumVideo = video;
  video.addEventListener('playing',()=>{
    if (dynamicAlbumVideo===video) { video.classList.add('is-ready'); dynamicAlbumStatus('dynamicAlbumsReady'); syncDynamicAlbumBackground(); }
  });
  video.addEventListener('error',()=>{
    console.warn('Animated artwork media error:',video.error?.code,video.error?.message);
    if (dynamicAlbumVideo===video) { stopDynamicAlbumVideo(); dynamicAlbumStatus('dynamicAlbumsUnavailable'); }
  });
  const parent = dynamicAlbumVideoParent();
  parent.appendChild(video);
  // Chromium can advertise native HLS while failing to play Apple's artwork streams.
  if (/\.m3u8(?:\?|$)/i.test(url) && typeof Hls!=='undefined' && Hls.isSupported()) {
    const hls = new Hls({maxBufferLength:15,maxMaxBufferLength:30,maxBufferSize:20*1024*1024,backBufferLength:15,startLevel:0});
    hls.autoLevelCapping=2;
    dynamicAlbumHls = hls;
    hls.on(Hls.Events.ERROR,(_,error)=>{
      if (error.fatal && dynamicAlbumHls===hls) { console.warn('Animated artwork HLS error:',error.type,error.details,error.error?.message); stopDynamicAlbumVideo(); dynamicAlbumStatus('dynamicAlbumsUnavailable'); }
    });
    hls.on(Hls.Events.MANIFEST_PARSED,()=>{
      if (dynamicAlbumVideo===video) playDynamicAlbumVideo();
    });
    hls.loadSource(url);
    hls.attachMedia(video);
  } else {
    video.src = url;
    playDynamicAlbumVideo();
  }
}
function updateDynamicAlbums() {
  const track = playlist[currentTrackIndex];
  const playing=document.getElementById('view-playing').classList.contains('active');
  const musicBackground=document.body.dataset.theme==='music' && isMusicLibraryBackgroundEnabled();
  const active = dynamicAlbumsEnabled && !dynamicAlbumReducedMotion.matches && !document.hidden
    && (playing || musicBackground) && track;
  const key = active ? JSON.stringify([track.Id,track.AlbumArtist,track.AlbumArtists,track.Artists,track.Album,track.AnimatedArtworkUrl]) : '';
  if (key===dynamicAlbumKey) {
    if (dynamicAlbumVideo) {
      const parent = dynamicAlbumVideoParent();
      if (dynamicAlbumVideo.parentElement!==parent) {
        parent.appendChild(dynamicAlbumVideo);
        playDynamicAlbumVideo();
      }
      syncDynamicAlbumBackground();
    }
    return;
  }
  dynamicAlbumKey = key;
  const generation = ++dynamicAlbumGeneration;
  dynamicAlbumRequest?.abort();
  dynamicAlbumRequest = null;
  stopDynamicAlbumVideo();
  if (!key) {
    if(!dynamicAlbumsEnabled || !track || !document.getElementById('dynamic-albums-status').textContent)dynamicAlbumStatus('dynamicAlbumsStandby');
    return;
  }
  dynamicAlbumStatus('dynamicAlbumsSearching');
  const request = new AbortController();
  dynamicAlbumRequest = request;
  const timeout = setTimeout(()=>request.abort(),30000);
  findDynamicAlbumArtwork(track,request.signal).then(url=>{
    if (generation!==dynamicAlbumGeneration || request.signal.aborted) return;
    if (url) mountDynamicAlbumVideo(url);
    else dynamicAlbumStatus('dynamicAlbumsUnavailable');
  }).catch(()=>{
    if (generation===dynamicAlbumGeneration) dynamicAlbumStatus('dynamicAlbumsServiceUnavailable');
  }).finally(()=>{
    clearTimeout(timeout);
    if (dynamicAlbumRequest===request) dynamicAlbumRequest = null;
  });
}
function setDynamicAlbums(enabled) {
  dynamicAlbumsEnabled = !!enabled;
  document.getElementById('dynamic-albums-lookup').hidden=!dynamicAlbumsEnabled;
  saveLS('walkman_dynamic_albums',enabled?'on':'off');
  applyDynamicAlbums();
}
function applyDynamicAlbums() {
  const button = document.getElementById('dynamic-albums-toggle');
  button.classList.toggle('on',dynamicAlbumsEnabled);
  button.setAttribute('aria-pressed',String(dynamicAlbumsEnabled));
  dynamicAlbumStatus('dynamicAlbumsStandby');
  updateDynamicAlbums();
}
function initDynamicAlbums() {
  dynamicAlbumsEnabled = loadLS('walkman_dynamic_albums')==='on';
  applyDynamicAlbums();
  renderDynamicAlbumCount();
  new MutationObserver(updateDynamicAlbums).observe(document.body,{attributes:true,attributeFilter:['data-theme']});
  new MutationObserver(updateDynamicAlbums).observe(document.getElementById('view-playing'),{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',updateDynamicAlbums);
  dynamicAlbumReducedMotion.addEventListener('change',updateDynamicAlbums);
}
