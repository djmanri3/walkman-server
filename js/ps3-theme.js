/* PS3 presentation shares the existing player and server navigation. */
let ps3Scene = ['original', 'spectrum', 'wave', 'particles'].includes(loadLS('walkman_ps3_scene'))
  ? loadLS('walkman_ps3_scene') : 'original';
let ps3Frame = 0;
// Sprites de partícula pre-renderizados (36 matices de 10°): se reutilizan
// en cada frame de la escena "particles" en vez de recrear degradados.
const ps3ParticleSprites = [];
for (let h = 0; h < 36; h++) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const sctx = sprite.getContext('2d');
  const grad = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `hsla(${h * 10},85%,75%,.7)`); grad.addColorStop(1, 'transparent');
  sctx.fillStyle = grad; sctx.fillRect(0, 0, 64, 64);
  ps3ParticleSprites.push(sprite);
}
function setPS3Scene(scene) {
  if (!['original', 'spectrum', 'wave', 'particles'].includes(scene)) return;
  ps3Scene = scene;
  saveLS('walkman_ps3_scene', scene);
  document.querySelectorAll('[data-ps3-scene]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.ps3Scene === scene)));
  updatePS3Theme();
}
let ps3TabKeyMove = false;
let ps3SearchTimer = null;
let ps3SearchToken = 0;
const ps3ArtistPhotos=new Map();
function ps3ArtistPhotoKey(item){return JSON.stringify([libraryMediaSource(),item.Id || item.Name]);}
function ps3ArtistPhotoUrl(item){return item?.Type==='MusicArtist'?ps3ArtistPhotos.get(ps3ArtistPhotoKey(item)) || '':'';}
function ps3ForgetArtistPhoto(item,url){
  const key=ps3ArtistPhotoKey(item);if(ps3ArtistPhotos.get(key)===url)ps3ArtistPhotos.delete(key);
}
function ps3RememberArtistPhoto(image,item,request){
  if(image._ps3PhotoLoad)image.removeEventListener('load',image._ps3PhotoLoad);
  const key=ps3ArtistPhotoKey(item);
  const remember=()=>{
    if(image._artistFallbackRequest!==request || !image.complete || !image.naturalWidth)return;
    const url=image.currentSrc || image.src;
    if([defaultPlaceholder,thumbnailPlaceholder,emergencyPlaceholder].includes(url))return;
    ps3ArtistPhotos.delete(key);ps3ArtistPhotos.set(key,url);
    if(ps3ArtistPhotos.size>128)ps3ArtistPhotos.delete(ps3ArtistPhotos.keys().next().value);
  };
  image._ps3PhotoLoad=remember;image.addEventListener('load',remember);remember();
}

function restorePS3Search() {
  clearTimeout(ps3SearchTimer);
  ps3SearchToken++;
  const bar = document.getElementById('ps3-search-bar');
  if (bar) bar.hidden = true;
  document.getElementById('list-view').classList.remove('ps3-search-open');
}

function renderPS3SearchStatus(text, isError = false) {
  const container = document.getElementById('items-container');
  const status = document.createElement('div');
  status.className = 'ps3-search-status' + (isError ? ' is-error' : '');
  status.textContent = text;
  container.replaceChildren(status);
  updatePS3Favorites();
}

function runPS3Search(query, immediate = false) {
  clearTimeout(ps3SearchTimer);
  const token = ++ps3SearchToken;
  const clearBtn = document.getElementById('ps3-search-clear');
  if (clearBtn) clearBtn.hidden = !query;
  if (!query.trim()) {
    renderPS3SearchStatus(t('searchHint'));
    return;
  }
  const execute = async () => {
    if (token !== ps3SearchToken || document.body.dataset.theme !== 'ps3' || navStack.at(-1)?.type !== 'ps3-search') return;
    renderPS3SearchStatus('...');
    try {
      const items = await fetchSearchItems(query);
      if (token !== ps3SearchToken || document.body.dataset.theme !== 'ps3' || navStack.at(-1)?.type !== 'ps3-search') return;
      if (!items.length) {
        renderPS3SearchStatus(t('noResults'));
        return;
      }
      const fragment = document.createDocumentFragment();
      items.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = 'list-item';
        const artists = item.AlbumArtist || (item.Artists ? item.Artists.join(', ') : '');
        const kind=t(item.Type==='MusicArtist'?'kindArtist':item.Type==='MusicAlbum'?'kindAlbum':item.Type==='Playlist'?'playlists':'songs');
        renderMediaRow(
          row,
          ps3ArtistPhotoUrl(item) || getEmbyImageUrl(item, listArtworkSize(item)),
          item.Name,
          artists ? `${kind} • ${artists}` : kind,
          item._hasHiRes || isHiResAudio(item)
        );
        decorateMusicMediaRow(row, item, index);
        const image=row.querySelector('img');
        if(item.Type==='MusicArtist')image.loading='eager';
        applyArtistImageFallback(image, item);
        row.onclick = () => {
          if (item.Type === 'Audio') {
            playlist = [item];
            originalPlaylist = [item];
            playlistVersion++;
            renderQueueList();
            refreshCarouselImages();
            playTrack(0);
            saveQueue();
            switchTab('playing');
          } else {
            loadSubItems(item.Id, item.Name, item.Type);
          }
        };
        const more = row.querySelector('.list-item-more');
        if (more) {
          more.onclick = event => {
            event.stopPropagation();
            openContextMenu(event, item);
          };
        }
        fragment.appendChild(row);
      });
      document.getElementById('items-container').replaceChildren(fragment);
      updatePS3Favorites();
    } catch {
      if (token === ps3SearchToken && navStack.at(-1)?.type === 'ps3-search') {
        renderPS3SearchStatus(t('noResults'), true);
      }
    }
  };
  if (immediate) execute();
  else ps3SearchTimer = setTimeout(execute, 280);
}

function openPS3Search(focusInput = true) {
  restorePS3SettingsPanel();
  beginMusicLibraryRequest();
  currentCategory = ''; currentCategoryItems = null; subItems = null; favoritesViewKind = '';
  navStack = [{ type: 'ps3-search' }];
  showSortBar(false);
  document.getElementById('category-view').style.display = 'none';
  document.getElementById('list-view').style.display = 'block';
  document.getElementById('list-view').classList.add('ps3-search-open');
  document.getElementById('ps3-search-bar').hidden = false;
  document.getElementById('selected-category-title').textContent = t('search');
  const input = document.getElementById('ps3-search-input');
  runPS3Search(input.value, true);
  if (focusInput) input.focus({ preventScroll: true });
}

async function openPS3Category(category) {
  if (document.body.dataset.theme !== 'ps3') return;
  ps3ResetDetail(false);
  restorePS3SettingsPanel();
  if (category !== 'Search') restorePS3Search();
  document.querySelectorAll('[data-ps3-category]').forEach(button => {
    const selected = button.dataset.ps3Category === category;
    button.setAttribute('aria-current', String(selected));

  });
  positionPS3Categories();
  document.getElementById('view-music').classList.remove('ps3-options-open');
  switchTab('music');
  if (category === 'Settings') openPS3Settings();
  else if (category === 'Favorites') showFavoritesMenu();
  else if (category === 'Search') openPS3Search(!ps3TabKeyMove);
  else await loadCategory(category);
  if(document.querySelector('[data-ps3-category][aria-current=true]')?.dataset.ps3Category===category)animatePS3Navigation(document.getElementById('list-view'));
}
let ps3EmbeddedSettings = null;
let ps3SettingsPanelEpoch = 0;
// Reuse the real controls in a two-column XMB submenu, then return them home.
function buildPS3SettingsMenu(root) {
  const groups=[...root.children].filter(node=>node.classList.contains('settings-group') && getComputedStyle(node).display!=='none');
  if(groups.length<2)return ()=>{};
  const shell=document.createElement('div');shell.className='ps3-menu-columns';
  const list=document.createElement('div');list.className='ps3-menu-list';
  const detail=document.createElement('div');detail.className='ps3-menu-detail';
  shell.append(list,detail);root.appendChild(shell);
  const entries=groups.map((group,index)=>{
    const placeholder=document.createComment('XMB option home');group.before(placeholder);
    const label=group.querySelector('.settings-group-label,[data-i18n],label');
    const button=document.createElement('button');button.type='button';button.className='ps3-menu-trigger';
    const icon=document.createElement('span');icon.className='material-icons';icon.setAttribute('aria-hidden','true');icon.textContent=group.querySelector('.settings-btn > .material-icons')?.textContent || (group.id==='ps3-color-settings' || group.querySelector('.playing-theme-options')?'palette':'build');
    const text=document.createElement('span');text.textContent=label?.textContent || t('settings');
    if(label?.dataset.i18n)text.dataset.i18n=label.dataset.i18n;
    button.append(icon,text);button.setAttribute('aria-expanded','false');
    const originalId=group.id;
    if(!group.id)group.id=`ps3-menu-values-${ps3SettingsPanelEpoch}-${index}`;
    button.setAttribute('aria-controls',group.id);
    group.classList.add('ps3-menu-values');detail.appendChild(group);list.appendChild(button);
    const entry={group,placeholder,button,originalId};
    button.onclick=()=>{button.focus({preventScroll:true});select(index);playPS3Click();};
    button.onfocus=()=>select(index);
    return entry;
  });
  function select(index) {
    if(entries[index].button.getAttribute('aria-expanded')==='true')return;
    entries.forEach((entry,i)=>{
      entry.group.classList.toggle('ps3-menu-active',i===index);
      entry.button.setAttribute('aria-expanded',String(i===index));
    });
    detail.scrollTop=0;
    if(typeof animatePS3Navigation==='function')animatePS3Navigation(detail);
  }
  shell.addEventListener('keydown',event=>{
    const index=entries.findIndex(entry=>entry.button===document.activeElement);
    if(index>=0 && ['ArrowDown','ArrowUp','Home','End','ArrowRight'].includes(event.key)){
      event.preventDefault();event.stopPropagation();
      if(event.key==='ArrowRight')detail.querySelector('.ps3-menu-active :is(button,input,select,[tabindex="0"])')?.focus();
      else {
        const next=event.key==='Home'?0:event.key==='End'?entries.length-1:(index+(event.key==='ArrowDown'?1:-1)+entries.length)%entries.length;
        entries[next].button.focus();entries[next].button.scrollIntoView({block:'nearest'});
      }
      playPS3Click();
    }else if(index<0 && (event.key==='Escape' || event.key==='ArrowLeft' && !event.target.matches('input,select,textarea'))){
      event.preventDefault();event.stopPropagation();entries.find(entry=>entry.button.getAttribute('aria-expanded')==='true')?.button.focus();
    }
  });
  select(0);
  return ()=>{
    entries.forEach(({group,placeholder,originalId})=>{group.classList.remove('ps3-menu-values','ps3-menu-active');if(!originalId)group.removeAttribute('id');placeholder.replaceWith(group);});
    shell.remove();
  };
}
function restorePS3SettingsPanel() {
  ps3SettingsPanelEpoch++;
  if (ps3EmbeddedSettings) {
    for (const {node,placeholder} of ps3EmbeddedSettings.nodes) {
      node._ps3RestoreMenu?.();delete node._ps3RestoreMenu;
      node.classList.remove('ps3-embedded-settings','open');
      placeholder.replaceWith(node);
    }
    ps3EmbeddedSettings=null;
  }
  document.getElementById('ps3-settings-content').hidden=true;
  document.getElementById('list-view').classList.remove('ps3-settings-panel-open');
}
function closePS3SettingsPanel() {
  const key=ps3EmbeddedSettings?.key;
  restorePS3SettingsPanel();
  if (document.body.dataset.theme!=='ps3') return;
  openPS3Settings();
  queueMicrotask(()=>{
    if(ps3EmbeddedSettings || document.body.dataset.theme!=='ps3' || !document.getElementById('view-music').classList.contains('active'))return;
    const row=[...document.querySelectorAll('[data-ps3-setting]')].find(row=>row.dataset.ps3Setting===key);
    if(row) selectPS3Row(row,true);
  });
}
function handlePS3Back() {
  if (ps3EmbeddedSettings) closePS3SettingsPanel();
  else if (ps3DetailDepth > 0) ps3DetailBack();
  else backToCategories();
}
async function openPS3SettingsPanel(section) {
  if(document.body.dataset.theme!=='ps3')return;
  section=section || 'language';
  restorePS3SettingsPanel();
  if(section==='server'){ showServerModal(); return; }
  if(navStack.at(-1)?.type!=='ps3-settings') openPS3Category('Settings');
  const epoch=ps3SettingsPanelEpoch;
  document.getElementById('settings-overlay').classList.remove('open');
  document.getElementById('settings-menu').classList.remove('open');
  document.querySelectorAll('.settings-submenu.open').forEach(node=>node.classList.remove('open'));
  closeEqualizer();closeLibraryPicker();
  let nodes=[],key=section;
  if(['customization','effects','soundControl'].includes(section)) nodes=[document.getElementById('settings-submenu-'+section)];
  else if(section==='language') nodes=[document.querySelector('#settings-menu .lang-select').closest('.settings-group')];
  else if(section==='equalizer') {
    initAudioContext();
    if(audioCtx?.state==='suspended')audioCtx.resume().catch(()=>{});
    renderVptCards();nodes=[document.getElementById('eq-dropdown')];key='soundEnhancements';
  } else if(section==='library') {
    if(!availableLibraries.length) await loadAvailableLibraries();
    if(epoch!==ps3SettingsPanelEpoch || document.body.dataset.theme!=='ps3')return;
    if(availableLibraries.length) {
      showLibraryPicker();closeLibraryPicker();nodes=[document.getElementById('library-picker')];key='changeLibrary';
    } else {
      showServerModal();return;
    }
  } else if(section==='about') { nodes=[document.querySelector('#github-popup-overlay .github-popup-card')];key='appVersion'; }
  if(!nodes.length)return;
  const body=document.getElementById('ps3-settings-panel-body');
  const mounted=nodes.map(node=>{
    const placeholder=document.createComment('XMB settings home');node.before(placeholder);
    node.classList.add('ps3-embedded-settings','open');body.appendChild(node);
    return {node,placeholder};
  });
  ps3EmbeddedSettings={nodes:mounted,key};
  const title=document.getElementById('ps3-settings-panel-title');title.dataset.i18n=key;title.textContent=t(key);
  document.getElementById('ps3-settings-content').hidden=false;
  document.getElementById('list-view').classList.add('ps3-settings-panel-open');
  if(['customization','effects','soundControl'].includes(section))nodes.forEach(node=>{node._ps3RestoreMenu=buildPS3SettingsMenu(node);});
  body.scrollTop=0;
  animatePS3Navigation(document.getElementById('ps3-settings-content'));
  const first=body.querySelector('.ps3-menu-trigger') || [...body.querySelectorAll('button,input,select,[tabindex="0"]')].find(node=>!node.disabled && node.getClientRects().length);
  if(first)first.focus({preventScroll:true});
}
function openPS3Settings() {
  restorePS3SettingsPanel();
  beginMusicLibraryRequest();
  currentCategory='';currentCategoryItems=null;subItems=null;favoritesViewKind='';
  navStack=[{type:'ps3-settings'}];
  showSortBar(false);
  document.getElementById('category-view').style.display='none';
  document.getElementById('list-view').style.display='block';
  document.getElementById('selected-category-title').textContent=t('settings');
  const fragment=document.createDocumentFragment();
  const options=[
    ['customization','palette',()=>openPS3SettingsPanel('customization')],
    ['effects','auto_awesome',()=>openPS3SettingsPanel('effects')],
    ['soundControl','tune',()=>openPS3SettingsPanel('soundControl')],
    ['soundEnhancements','equalizer',()=>openPS3SettingsPanel('equalizer')],
    ['language','language',()=>openPS3SettingsPanel('language')],
    ['serverSettings','storage',()=>showServerModal()],
    ['changeLibrary','library_music',()=>openPS3SettingsPanel('library')],
    ['fullscreen','fullscreen',()=>toggleFullscreen()],
    ['clearCache','delete_sweep',()=>clearCache()],
    ['appVersion','info_outline',()=>openPS3SettingsPanel('about')]
  ];
  for (const [key,icon,action] of options) {
    const row=document.createElement('button');row.type='button';row.className='list-item ps3-settings-row';row.dataset.ps3Setting=key;
    const symbol=document.createElement('span');symbol.className='material-icons ps3-settings-icon';symbol.setAttribute('aria-hidden','true');symbol.textContent=icon;
    const info=document.createElement('span');info.className='list-item-info';
    const label=document.createElement('span');label.className='list-item-title';label.dataset.i18n=key;label.textContent=t(key);
    info.appendChild(label);row.append(symbol,info);row.onclick=action;fragment.appendChild(row);
  }
  document.getElementById('items-container').replaceChildren(fragment);
}
function ps3Playback(action) {
  if (document.body.dataset.theme !== 'ps3') return;
  if (action === 'previous') prevTrack();
  else if (action === 'next') nextTrack();
  else if (action === 'toggle') togglePlay();
  updatePS3Metadata();
}
function updatePS3Metadata() {
  if (document.body.dataset.theme !== 'ps3') return;
  const toggle = document.querySelector('[data-ps3-action="toggle"]');
  const playing = !audio.paused && !audio.ended;
  const label = playing ? 'pause' : 'play';
  toggle.dataset.playing = String(playing);
  toggle.dataset.i18nTitle = label;
  toggle.dataset.i18nAriaLabel = label;
  toggle.title = t(label);
  toggle.setAttribute('aria-label',t(label));
  const item = playlist[currentTrackIndex];
  const cover=document.getElementById('ps3-player-cover');
  // Reuse the full-resolution player artwork: ambient mode enlarges this cover.
  const artwork=item ? getEmbyImageUrl(item) : defaultPlaceholder;
  if(cover.dataset.ps3Source!==artwork){
    cover.dataset.ps3Source=artwork;
    setArtworkImage(cover,artwork);
  }
  document.getElementById('ps3-codec').textContent = item ? musicTrackCodec(item) || 'AUDIO' : 'AUDIO';
  const percent = audio.duration > 0 ? Math.min(100, audio.currentTime / audio.duration * 100) : 0;
  document.getElementById('progress-bar').style.setProperty('--ps3-progress', percent + '%');
}
function updatePS3Theme() {
  cancelAnimationFrame(ps3Frame);
  ps3Frame = 0;
  const canvas = document.getElementById('ps3-visualizer');
  const active = document.body.dataset.theme === 'ps3';
  const show = active && document.getElementById('view-playing').classList.contains('active') && ps3Scene !== 'original' && !document.getElementById('visualizer-overlay').classList.contains('open');
  canvas.hidden = !show;
  updatePS3Metadata();
  if (!show || document.hidden) return;
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // En pantallas táctiles se limita a ~30 fps: el dibujado a 60 fps duplica
  // el trabajo de GPU/CPU y es una fuente de calor reconocida en móviles.
  const minFrameMs = isMobileVisualDevice() ? 50 : 0;
  let lastFrameMs = 0;
  function draw(now) {
    ps3Frame = 0;
    if (!reduced && !audio.paused && now - lastFrameMs < minFrameMs) { ps3Frame = requestAnimationFrame(draw); return; }
    lastFrameMs = now;
    const width = Math.round(Math.min(innerWidth, isMobileVisualDevice() ? Math.sqrt(750000 * innerWidth / innerHeight) : 1600)), height = Math.round(width * innerHeight / innerWidth);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    ctx.clearRect(0,0,width,height);
    ctx.fillStyle = '#080910'; ctx.fillRect(0,0,width,height);
    const vis = getVisData();
    const bins = vis?.bins || [];
    const time = reduced || audio.paused ? 0 : now / 1000;
    if (ps3Scene === 'spectrum') {
      const columns = 32, rows = 9, cell = width / (columns + 2);
      for (let x=0;x<columns;x++) {
        const level = Math.round((bins[Math.floor(x * bins.length / columns)] || 0) * rows);
        for (let y=0;y<rows;y++) {
          ctx.fillStyle = y > 6 ? '#ff6363' : y > 3 ? '#ffc968' : '#71edff';
          ctx.globalAlpha = y <= level ? .9 : .08;
          ctx.fillRect((x+1)*cell, height*.79-y*height*.045, cell*.56, Math.max(3,height*.013));
        }
      }
      ctx.globalAlpha = 1;
    } else if (ps3Scene === 'wave') {
      for (let layer=0;layer<7;layer++) {
        ctx.beginPath(); ctx.strokeStyle = `rgba(94,205,255,${.8/(layer+1)})`; ctx.lineWidth = layer ? 1 : 2;
        for (let x=0;x<=width;x+=5) {
          const fraction = x / width;
          const value = bins[Math.min(bins.length-1,Math.floor(fraction*bins.length))] || 0;
          const y = height*.57 + Math.sin(fraction*24 + time*2 + layer*.35) * Math.sin(fraction*Math.PI) * height * (.025+value*.24) * (1+layer*.15);
          if (!x) ctx.moveTo(x,y); else ctx.lineTo(x,y);
        }
        ctx.stroke();
      }
    } else {
      for (let i=0;i<65;i++) {
        const x = ((i*137.5 + Math.sin(time*.2+i)*60)%width+width)%width;
        const y = height*.25 + ((i*79 + time*12)%(height*.6));
        const radius = 3 + (i%9)*3 + (vis?.avg || 0)*20;
        // Sprite pre-renderizado por matiz: crear un degradado radial por
        // partícula en cada frame era la parte más cara de esta escena.
        const sprite = ps3ParticleSprites[Math.round(i*23%360/10)%36];
        ctx.drawImage(sprite, x-radius, y-radius, radius*2, radius*2);
      }
    }
    if (!reduced && !audio.paused) ps3Frame = requestAnimationFrame(draw);
  }
  draw(performance.now());
}
new MutationObserver(updatePS3Theme).observe(document.body,{attributes:true,attributeFilter:['data-theme']});
new MutationObserver(updatePS3Theme).observe(document.getElementById('view-playing'),{attributes:true,attributeFilter:['class']});
new MutationObserver(updatePS3Metadata).observe(document.getElementById('track-title-text'),{childList:true,subtree:true,characterData:true});
audio.addEventListener('timeupdate',updatePS3Metadata);
['play','pause','loadedmetadata','emptied'].forEach(event => audio.addEventListener(event,updatePS3Theme));
new MutationObserver(updatePS3Theme).observe(document.getElementById('visualizer-overlay'),{attributes:true,attributeFilter:['class']});
document.addEventListener('visibilitychange',updatePS3Theme);
window.addEventListener('resize',updatePS3Theme);
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',updatePS3Theme);
document.addEventListener('keydown',event => {
  if(document.getElementById('emby-modal').style.display==='flex')return;
  if(document.body.dataset.theme==='ps3' && ps3EmbeddedSettings && event.key==='Escape'){
    event.preventDefault();closePS3SettingsPanel();return;
  }
  if(event.target.closest('#ps3-settings-content,#ps3-action-overlay'))return;
  if(typeof ps3Panel!=='undefined' && !ps3Panel.hidden)return;
  if (document.body.dataset.theme !== 'ps3' || !document.getElementById('view-music').classList.contains('active')
    || event.altKey || event.ctrlKey || event.metaKey || event.target.closest('input,textarea,select,[contenteditable="true"],.settings-menu,.settings-overlay,.modal,.search-overlay')) return;
  if (document.querySelector('#settings-overlay.open,#search-overlay.open,#library-overlay.open')) return;
  if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Escape'].includes(event.key)) return;
  if (event.key === 'Escape') { event.preventDefault(); handlePS3Back(); return; }
  if (ps3DetailDepth > 0) {
    // Inside an XMB column, left goes back one level and right enters the
    // highlighted album, artist or playlist (songs stay on Enter/click).
    if (event.key === 'ArrowLeft') { event.preventDefault(); ps3DetailBack(); return; }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const selected = ps3LibraryRows().find(row => row.classList.contains('ps3-selected'));
      if (selected && ['MusicAlbum','MusicArtist','Playlist'].includes(selected._ps3Kind)) selected.click();
      return;
    }
  }
  const tabs = [...document.querySelectorAll('[data-ps3-category]')];
  const rows = ps3LibraryRows();
  const inSearch = navStack.at(-1)?.type === 'ps3-search' && ps3DetailDepth === 0;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    const current = Math.max(0,tabs.findIndex(button=>button.getAttribute('aria-current')==='true'));
    const next = tabs[(current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length)%tabs.length];
    ps3TabKeyMove = true;
    try { next.focus({preventScroll:true}); next.click(); } finally { ps3TabKeyMove = false; }
  } else if (inSearch && (event.key === 'ArrowDown' || event.key === 'Enter') && document.activeElement?.dataset?.ps3Category === 'Search') {
    event.preventDefault();
    document.getElementById('ps3-search-input').focus({preventScroll:true});
  } else if (rows.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    const current = rows.findIndex(row => row.classList.contains('ps3-selected'));
    if (inSearch && event.key === 'ArrowUp' && current === 0) {
      document.getElementById('ps3-search-input').focus({preventScroll:true});
      return;
    }
    const next = rows[Math.max(0,Math.min(rows.length-1,current+(event.key==='ArrowDown'?1:-1)))];
    selectPS3Row(next, true);
  } else if (event.key === 'Enter' && rows.includes(document.activeElement)) {
    event.preventDefault(); document.activeElement.click();
  }
});

{
  const input = document.getElementById('ps3-search-input');
  const clearBtn = document.getElementById('ps3-search-clear');
  input.addEventListener('input', () => runPS3Search(input.value));
  input.addEventListener('keydown', event => {
    if (document.body.dataset.theme !== 'ps3' || navStack.at(-1)?.type !== 'ps3-search') return;
    if (event.key === 'ArrowDown') {
      const rows = ps3LibraryRows();
      if (rows.length) { event.preventDefault(); selectPS3Row(rows[0], true); }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (input.value) { input.value = ''; runPS3Search('', true); }
      else document.querySelector('[data-ps3-category="Search"]')?.focus({ preventScroll: true });
    } else if (event.key === 'ArrowLeft' && !input.value) {
      event.preventDefault();
      const fav = document.querySelector('[data-ps3-category="Favorites"]');
      if (fav) { fav.focus({ preventScroll: true }); fav.click(); }
    }
  });
  clearBtn.addEventListener('click', () => {
    input.value = '';
    runPS3Search('', true);
    input.focus({ preventScroll: true });
  });
}


function togglePS3Options() {
  if(ps3Panel.hidden)openPS3Options();else closePS3Options();
}
function positionPS3Categories() {
  const tabs = [...document.querySelectorAll('[data-ps3-category]')];
  const selected = Math.max(0,tabs.findIndex(button => button.getAttribute('aria-current') === 'true'));
  tabs.forEach((button,index) => button.style.setProperty('--xmb-offset',index-selected));
}
function ps3LibraryRows() {
  if(ps3EmbeddedSettings)return [];
  const inFavorites = document.getElementById('category-view').style.display !== 'none' && document.getElementById('fav-view').style.display === 'block';
  return [...document.querySelectorAll(inFavorites ? '#ps3-favorites-list .list-item' : '#items-container .list-item')];
}
// XMB detail columns: every album, artist or playlist opens a new vertical
// column while the list that contained it stays visible, dimmed and shifted.
let ps3DetailDepth = 0;
let ps3DetailColumns = [];
let ps3DetailStage = null;
let ps3DetailTrack = null;
let ps3DetailNavBase = null;
let ps3DetailCategoryState = null;
const ps3CoreLibraryRows = ps3LibraryRows;
ps3LibraryRows = function() {
  if (document.body.dataset.theme === 'ps3' && ps3DetailDepth > 0) {
    const rows = ps3DetailCurrentRows();
    if (rows.length) return rows;
  }
  return ps3CoreLibraryRows();
};
function selectPS3Row(row, focus = false, scroll = true) {
  if (!row) return;
  const rows = ps3LibraryRows();
  if(!rows.includes(row))return;
  if (focus && !row.classList.contains('ps3-selected')) playPS3Click();
  rows.forEach(item => { item.classList.toggle('ps3-selected',item === row); item.tabIndex = item === row ? 0 : -1; });
  if (focus) row.focus({preventScroll:true});
  if (scroll) {
    const container = row.parentElement;
    container._ps3Target = row;
    clearTimeout(container._ps3ScrollTimer);
    container._ps3ScrollTimer = setTimeout(()=>{container._ps3Target=null;},1200);
    container.scrollTo({top:row.offsetTop - rows[0].offsetTop, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  }
}
function fitPS3RowTitle(row){
  const title=row.querySelector('.list-item-title');
  if(!title || title.querySelector('.ps3-title-text'))return;
  const nodes=[...title.childNodes].filter(node=>node.nodeType===Node.TEXT_NODE);
  const text=document.createElement('span');text.className='ps3-title-text';
  title.prepend(text);nodes.forEach(node=>text.appendChild(node));
}
function preparePS3Rows() {
  if (document.body.dataset.theme !== 'ps3' || ps3DetailDepth > 0) return;
  updatePS3Favorites();
  const rows = ps3LibraryRows();
  rows.forEach(row => {
    fitPS3RowTitle(row);
    if (row.dataset.ps3Bound) return;
    row.dataset.ps3Bound = 'true';
    row.dataset.ps3Tabindex = row.getAttribute('tabindex') ?? '';
    const originalClick = typeof row.onclick === 'function' ? row.onclick : null;
    row._ps3OriginalClick = originalClick;
    row.addEventListener('focus',()=>{ if (document.body.dataset.theme === 'ps3') selectPS3Row(row); });
    // Replace the shared handler so albums, artists and playlists open an XMB
    // column instead of replacing the current list. Everything else keeps the
    // original behaviour of the active theme.
    const favoritesKind = row.dataset.ps3Favorites;
    if (favoritesKind) row._ps3Kind = 'Favorites' + favoritesKind;
    row.onclick = event => {
      if (document.body.dataset.theme !== 'ps3') {
        if (originalClick) originalClick.call(row, event);
        return;
      }
      if (event.target.closest('.list-item-more')) return;
      event.preventDefault();
      event.stopPropagation();
      playPS3Click();
      selectPS3Row(row,true);
      const item = row._musicPresentation?.[0] || (favoritesKind ? ps3FavoritesMenuItem(favoritesKind) : null);
      const kind = favoritesKind ? 'Favorites' + favoritesKind : ps3DetailContentKind(item);
      // Albums, artists, playlists and both favorite lists open a new XMB
      // column; everything else (songs, shuffle, settings) keeps its action.
      if (kind) ps3OpenDetail(item, kind);
      else if (originalClick) originalClick.call(row, event);
    };
  });
  selectPS3Row(rows[0],false,false);
  if (rows[0]) { rows[0].parentElement._ps3Target = null; rows[0].parentElement.scrollTop = 0; }
}
function ps3DetailCurrentRows() {
  const column = ps3DetailColumns[ps3DetailColumns.length - 1];
  return column ? [...column.list.querySelectorAll('.list-item')] : [];
}
function ps3DetailContentKind(item) {
  if (!item) return '';
  if (item.Type === 'MusicAlbum' || item.Type === 'Album') return 'MusicAlbum';
  if (item.Type === 'MusicArtist' || item.Type === 'Artist') return 'MusicArtist';
  if (item.Type === 'Playlist') return 'Playlist';
  return '';
}
function ps3FavoritesMenuItem(kind) {
  return {
    Id: 'ps3-favorites-' + kind,
    Name: kind === 'Albums' ? t('favAlbums') : t('favSongs'),
    Type: 'Favorites',
    _ps3FavoritesKind: kind
  };
}
function ps3CategoryContainer() {
  const inFavorites = document.getElementById('category-view').style.display !== 'none'
    && document.getElementById('fav-view').style.display === 'block';
  return document.getElementById(inFavorites ? 'ps3-favorites-list' : 'items-container');
}
function ps3CaptureCategoryState() {
  const container = ps3CategoryContainer();
  const rows = ps3CoreLibraryRows();
  return {
    container,
    row: container ? container.querySelector('.ps3-selected') : null,
    index: rows.findIndex(row => row.classList.contains('ps3-selected')),
    scrollTop: container ? container.scrollTop : 0
  };
}
function ps3UpdateDetailChrome() {
  const view = document.getElementById('view-music');
  if (!view) return;
  if (ps3DetailDepth > 0) {
    if (!ps3DetailCategoryState) {
      // Freeze the category column on the selected item and remember where it
      // was so the exact same position returns when the user backs out.
      ps3DetailCategoryState = ps3CaptureCategoryState();
      const container = ps3DetailCategoryState.container;
      if (container) { container._ps3Target = null; container.scrollTop = 0; }
      if (ps3DetailCategoryState.row) ps3DetailCategoryState.row.tabIndex = -1;
    }
    view.dataset.ps3Depth = String(Math.min(3, ps3DetailDepth));
    view.classList.remove('ps3-options-open');
  } else {
    delete view.dataset.ps3Depth;
    if (ps3DetailCategoryState) {
      const state = ps3DetailCategoryState;
      ps3DetailCategoryState = null;
      requestAnimationFrame(() => {
        if (ps3DetailDepth) return;
        const container = state.container?.isConnected ? state.container : ps3CategoryContainer();
        if (container) {
          // Suppress the scroll-driven row selection while the old position is
          // restored so the parent item the user entered keeps its focus.
          container._ps3Target = state.row;
          const first=container.querySelector('.list-item');
          // A quick Enter can precede the end of the smooth scroll. Restore
          // the selected row's position rather than that intermediate offset.
          container.scrollTo({top:state.row && first?state.row.offsetTop-first.offsetTop:state.scrollTop,behavior:'instant'});
          setTimeout(() => { if (container._ps3Target === state.row) container._ps3Target = null; }, 500);
        }
        if (state.row?.isConnected) state.row.tabIndex = 0;
      });
    }
  }
  updatePS3Favorites();
}
function ps3EnsureDetailStage() {
  const view = document.getElementById('view-music');
  if (ps3DetailStage?.classList.contains('is-closing')) {
    ps3DetailStage.remove();
    ps3DetailStage = null;
    ps3DetailTrack = null;
  }
  if (!ps3DetailStage || !view.contains(ps3DetailStage)) {
    const stage = document.createElement('div');
    stage.id = 'ps3-detail-stage';
    stage.className = 'is-entering';
    const track = document.createElement('div');
    track.className = 'ps3-detail-track';
    stage.appendChild(track);
    view.appendChild(stage);
    ps3DetailStage = stage;
    ps3DetailTrack = track;
  }
  return ps3DetailStage;
}
function ps3BuildDetailHeader(item, kind) {
  const header = document.createElement('div');
  header.className = 'ps3-detail-header';
  const art = document.createElement('span');
  art.className = 'ps3-detail-art';
  const icon = kind === 'Playlist' && !hasServerImage(item) ? 'queue_music'
    : kind === 'FavoritesAlbums' ? 'album'
    : kind === 'FavoritesSongs' ? 'music_note' : '';
  if (icon) {
    const symbol = document.createElement('span');
    symbol.className = 'material-icons';
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = icon;
    art.appendChild(symbol);
  } else {
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'eager';
    const parent=kind==='MusicArtist'?[...document.querySelectorAll('#items-container .list-item,.ps3-detail-list .list-item')]
      .find(row=>row._musicPresentation?.[0]===item || row._ps3Item===item)?.querySelector('img'):null;
    if(parent){
      // The XMB header is a view of the existing result, not a second lookup.
      const sync=()=>setArtworkImage(image,parent.src);
      sync();
      const observer=new MutationObserver(sync);observer.observe(parent,{attributes:true,attributeFilter:['src']});
      header._ps3ReleaseArtwork=()=>observer.disconnect();
    }else{
      setArtworkImage(image, ps3ArtistPhotoUrl(item) || getEmbyImageUrl(item, 128));
      applyArtistImageFallback(image, item);
    }
    art.appendChild(image);
  }
  const heading = document.createElement('span');
  heading.className = 'ps3-detail-heading';
  const kicker = document.createElement('span');
  kicker.className = 'ps3-detail-kicker';
  kicker.textContent = t(kind === 'MusicArtist' ? 'kindArtist'
    : kind === 'Playlist' ? 'kindPlaylist'
    : kind.startsWith('Favorites') ? 'favorites' : 'kindAlbum');
  const title = document.createElement('span');
  title.className = 'ps3-detail-title';
  title.textContent = item.Name || '';
  heading.append(kicker, title);
  header.append(art, heading);
  return header;
}
function ps3CreateDetailColumn(item, kind) {
  const el = document.createElement('div');
  el.className = 'ps3-detail-column';
  el.dataset.ps3Kind = kind;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', item.Name || '');
  const list = document.createElement('div');
  list.className = 'ps3-detail-list';
  el.append(ps3BuildDetailHeader(item, kind), list);
  const column = {
    el, list, item, kind, tracks: [], selectedIndex: 0,
    isArtist: kind === 'MusicArtist',
    isFavorites: kind.startsWith('Favorites'),
    isFavoritesSongs: kind === 'FavoritesSongs'
  };
  ps3BindDetailScroll(column);
  return column;
}
function ps3SelectDetailRow(row, focus = false, scroll = true) {
  if (!row) return;
  selectPS3Row(row, focus, scroll);
  const column = ps3DetailColumns[ps3DetailColumns.length - 1];
  if (column) column.selectedIndex = [...column.list.children].indexOf(row);
}
function ps3BindDetailRows(column) {
  [...column.list.querySelectorAll('.list-item')].forEach(row => {
    fitPS3RowTitle(row);
    row.tabIndex = -1;
    row.addEventListener('focus', () => {
      if (document.body.dataset.theme === 'ps3' && ps3DetailColumns[ps3DetailColumns.length - 1] === column) {
        ps3SelectDetailRow(row, false, false);
      }
    });
    row.addEventListener('click', event => {
      if (document.body.dataset.theme !== 'ps3' || ps3DetailColumns[ps3DetailColumns.length - 1] !== column) return;
      if (event.target.closest('button,.list-item-more')) return;
      event.preventDefault();
      event.stopPropagation();
      playPS3Click();
      ps3SelectDetailRow(row, true, false);
      ps3ActivateDetailRow(column, row);
    });
    const more = row.querySelector('.list-item-more');
    if (more && row._ps3Item) {
      more.onclick = event => {
        event.stopPropagation();
        openContextMenu(event, row._ps3Item);
      };
    }
  });
}
function ps3ActivateDetailRow(column, row) {
  const item = row._ps3Item;
  const kind = row._ps3Kind;
  if (kind === 'shuffle') {
    if (column.tracks.length) playShuffleAll(column.tracks);
    return;
  }
  if (kind === 'Audio' || kind === 'playAll') {
    if (!column.tracks.length) return;
    const index = kind === 'playAll' ? 0 : (Number.isInteger(row._ps3Index) ? row._ps3Index : 0);
    playlist = [...column.tracks];
    originalPlaylist = [...column.tracks];
    playlistVersion++;
    renderQueueList();
    refreshCarouselImages();
    playTrack(index);
    saveQueue();
    switchTab('playing');
    return;
  }
  if (item && ['MusicAlbum', 'MusicArtist', 'Playlist'].includes(kind)) ps3OpenDetail(item, kind);
}
function ps3BindDetailScroll(column) {
  const container = column.list;
  let frame = 0;
  const unlock = event => {
    container._ps3Target = null;
    container._ps3UserScroll = event.type !== 'scrollend';
    clearTimeout(container._ps3ScrollTimer);
  };
  ['wheel', 'touchstart', 'scrollend'].forEach(event => container.addEventListener(event, unlock, { passive: true }));
  container.addEventListener('scroll', () => {
    if (document.body.dataset.theme !== 'ps3' || frame || ps3DetailColumns[ps3DetailColumns.length - 1] !== column) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (container._ps3Target) return;
      const rows = [...container.querySelectorAll('.list-item')];
      if (!rows.length) return;
      const first = rows[0].offsetTop;
      const nearest = rows.reduce((best, row) => Math.abs(row.offsetTop - first - container.scrollTop) < Math.abs(best.offsetTop - first - container.scrollTop) ? row : best, rows[0]);
      if (container._ps3UserScroll && !nearest.classList.contains('ps3-selected')) playPS3Click();
      selectPS3Row(nearest, false, false);
    });
  }, { passive: true });
}
function ps3DetailShuffleRow(tracks) {
  const row = document.createElement('div');
  row.className = 'list-item list-item-shuffle';
  row._ps3Kind = 'shuffle';
  row.innerHTML = `
    <div class="list-item-shuffle-icon"><span class="material-icons">shuffle</span></div>
    <div class="list-item-info">
      <div class="list-item-title">${t('shuffle')}</div>
      <div class="list-item-sub">${t('shuffleAll')} ${tracks.length}</div>
    </div>
  `;
  return row;
}
function ps3DetailPlayRow(tracks) {
  const row = document.createElement('div');
  row.className = 'list-item list-item-shuffle';
  row._ps3Kind = 'playAll';
  const count = t(tracks.length === 1 ? 'musicOneTrack' : 'musicTracks').replace('{count}', String(tracks.length));
  row.innerHTML = `
    <div class="list-item-shuffle-icon"><span class="material-icons">play_arrow</span></div>
    <div class="list-item-info">
      <div class="list-item-title">${t('playAll')}</div>
      <div class="list-item-sub">${count}</div>
    </div>
  `;
  return row;
}
function ps3RenderDetailLoading(column) {
  column.list.replaceChildren();
  const loading = document.createElement('div');
  loading.className = 'ps3-detail-loading';
  loading.textContent = t('loadingSongs');
  column.list.appendChild(loading);
}
function ps3RenderDetailItems(column, items, kind, tracks) {
  column.list.replaceChildren();
  column.tracks = (tracks || []).filter(track => track && track.Type !== 'Playlist');
  column.contentKind = kind;
  // Artists and favorite songs expose a "play all" shortcut whether the
  // artist lists albums or songs.
  if ((column.isArtist || column.isFavoritesSongs) && column.tracks.length) {
    column.list.appendChild(ps3DetailPlayRow(column.tracks));
  }
  if (kind === 'Audio') {
    if (column.tracks.length) column.list.appendChild(ps3DetailShuffleRow(column.tracks));
    column.tracks.forEach((track, index) => {
      const row = document.createElement('div');
      row.className = 'list-item';
      row._ps3Item = track;
      row._ps3Kind = 'Audio';
      row._ps3Index = index;
      // Local tracks that lost their own thumbnail inherit the album cover.
      const artItem = !track.coverUrl && column.item?.coverUrl
        ? { ...track, coverUrl: column.item.coverUrl } : track;
      renderMediaRow(row, getEmbyImageUrl(artItem, 64), track.Name,
        track.Artists ? track.Artists.join(', ') : t('unknown'), isHiResAudio(track));
      decorateMusicMediaRow(row, track, index, true);
      column.list.appendChild(row);
    });
  } else {
    items.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'list-item';
      row._ps3Item = item;
      row._ps3Kind = ps3DetailContentKind(item) || 'MusicAlbum';
      renderMediaRow(row, getEmbyImageUrl(item, listArtworkSize(item)), item.Name,
        item.AlbumArtist || (item.Artists ? item.Artists.join(', ') : ''),
        item._hasHiRes || isHiResAudio(item));
      decorateMusicMediaRow(row, item, index);
      applyArtistImageFallback(row.querySelector('img'), item);
      column.list.appendChild(row);
    });
  }
  if (!column.list.children.length) {
    const empty = document.createElement('div');
    empty.className = 'ps3-detail-empty';
    empty.textContent = t('noResults');
    column.list.appendChild(empty);
  }
  ps3BindDetailRows(column);
  const first = column.list.querySelector('.list-item');
  if (first) ps3SelectDetailRow(first, true, false);
}
// Build album groups from the artist's own tracks. Track metadata always
// carries the album artwork (AlbumId or the Plex parent thumb), so the artist
// column no longer loses covers when the server does not expose album images.
function ps3TrackArtworkSources(track){
  const sources=[];
  const add=(source,priority)=>sources.push({...source,_ps3ArtworkPriority:priority});
  if(embyConfig.serverType==='local' || track.IsLocal){
    if(track.coverUrl)add({Type:'MusicAlbum',IsLocal:true,coverUrl:track.coverUrl},0);
  }else if(embyConfig.serverType==='plex'){
    for(const [index,thumb] of [track._plexParentThumb,track._plexThumb].entries())if(thumb)add({Type:'MusicAlbum',_plexThumb:thumb},index);
  }else{
    if(track.AlbumId && track.AlbumPrimaryImageTag)add({Id:track.AlbumId,Type:'MusicAlbum',ImageTags:{Primary:track.AlbumPrimaryImageTag}},0);
    if(track.Id)add({Id:track.Id,Type:'MusicAlbum'},track.ImageTags?.Primary || track.PrimaryImageTag?1:2);
    if(track.AlbumId)add({Id:track.AlbumId,Type:'MusicAlbum'},3);
  }
  return sources;
}
function applyPS3AlbumImageFallback(image,item){
  const sources=[...new Set(item._ps3ArtworkSources.flatMap(source=>{
    const url=getEmbyImageUrl(source,64);return [url,originalArtworkSource(url)].filter(Boolean);
  }))];
  let index=Math.max(0,sources.indexOf(image.src));
  image.onerror=()=>{
    if(++index<sources.length)image.src=sources[index];
    else {image.onerror=()=>handleArtworkError(image);handleArtworkError(image);}
  };
  if(image.complete && !image.naturalWidth)queueMicrotask(()=>image.onerror?.());
}
function ps3GroupArtistAlbums(artist, tracks) {
  const st = embyConfig.serverType;
  const albums = new Map();
  tracks.filter(track => track && track.Type !== 'Playlist').forEach(track => {
    const name = track.Album || 'Desconocido';
    const key = track.AlbumId || name;
    let album = albums.get(key);
    if (!album) {
      const local = st === 'local' || track.IsLocal;
      album = {
        Id: track.AlbumId || (local ? 'local_album_' + name : 'ps3_album_' + key),
        Name: name,
        Type: 'MusicAlbum',
        AlbumArtist: track.AlbumArtist || artist.Name || '',
        Artists: [],
        Count: 0,
        AlbumId: track.AlbumId || '',
        ImageTags: track.ImageTags?.Primary || track.PrimaryImageTag
          ? { Primary: track.ImageTags?.Primary || track.PrimaryImageTag } : {},
        PrimaryImageTag: track.PrimaryImageTag || '',
        AlbumPrimaryImageTag: track.AlbumPrimaryImageTag || '',
        coverUrl: track.coverUrl || '',
        _plexThumb: track._plexParentThumb || track._plexGrandparentThumb || '',
        _plexGrandparentThumb: track._plexGrandparentThumb || '',
        ProductionYear: track.ProductionYear ?? null,
        PremiereDate: track.PremiereDate || null,
        CreateDate: track.CreateDate || null,
        IsLocal: local,
        _ps3Tracks: []
      };
      albums.set(key, album);
    }
    album.Count++;
    album._ps3Tracks.push(track);
    const unique=new Map();
    for(const source of [...(album._ps3ArtworkSources || []),...ps3TrackArtworkSources(track)]){
      const key=JSON.stringify([source.Id,source._plexThumb,source.coverUrl]);
      if(!unique.has(key) || unique.get(key)._ps3ArtworkPriority>source._ps3ArtworkPriority)unique.set(key,source);
    }
    album._ps3ArtworkSources=[...unique.values()].sort((a,b)=>a._ps3ArtworkPriority-b._ps3ArtworkPriority).slice(0,6);
    if (!album.coverUrl && track.coverUrl) album.coverUrl = track.coverUrl;
    if (!album._plexThumb && (track._plexParentThumb || track._plexGrandparentThumb)) {
      album._plexThumb = track._plexParentThumb || track._plexGrandparentThumb;
    }
    if (track._hasHiRes || isHiResAudio(track)) album._hasHiRes = true;
  });
  return [...albums.values()];
}
async function ps3FetchArtistContent(artist) {
  const st = embyConfig.serverType;
  const data = await fetchItems(SERVER_TYPES[st].Audio, artist.Id, 'MusicArtist');
  const tracks = data.Items || [];
  return { albums: ps3GroupArtistAlbums(artist, tracks), tracks };
}
// Fallback used only when the tracks request is empty: ask the server for the
// artist's albums directly (Emby/Jellyfin children, Plex metadata children).
async function ps3FetchArtistAlbums(artist) {
  const st = embyConfig.serverType;
  if (st === 'local') {
    const wanted = String(artist.Name || artist.AlbumArtist || '').trim().toLowerCase();
    const tracks = localTracks.filter(track => {
      if (track.Type === 'Playlist') return false;
      return [...(track.Artists || []), track.AlbumArtist]
        .filter(Boolean)
        .some(name => String(name).trim().toLowerCase() === wanted);
    });
    return ps3GroupArtistAlbums(artist, tracks);
  }
  if (st === 'plex') {
    const data = await fetchPlexJson(`${embyConfig.host}/library/metadata/${encodeURIComponent(artist.Id)}/children?type=9&X-Plex-Token=${encodeURIComponent(embyConfig.token)}`);
    const meta = data?.MediaContainer?.Metadata || data?.MediaContainer?.Directory || [];
    return meta.map(normalizePlexItem);
  }
  const data = await fetchItems(SERVER_TYPES[st].Album, artist.Id, 'MusicArtist');
  return data.Items || [];
}
async function ps3FetchDetailContent(item, kind) {
  const st = embyConfig.serverType;
  if (kind === 'FavoritesAlbums') {
    const items = await fetchFavorites('Albums');
    return { items: sortListItems(items, getListSort(), getListSortDir()), kind: 'MusicAlbum', tracks: null };
  }
  if (kind === 'FavoritesSongs') {
    const tracks = await fetchFavorites('Songs');
    return { items: tracks, kind: 'Audio', tracks };
  }
  if (kind === 'MusicArtist') {
    let content = { albums: [], tracks: [] };
    try { content = await ps3FetchArtistContent(item); } catch {}
    if (!content.tracks.length) {
      // Some servers do not resolve audio below an artist id; retry by name.
      try {
        const byName = await fetchItems(SERVER_TYPES[st].Audio, item.Id, 'MusicArtist', item.Name);
        const found = byName.Items || [];
        if (found.length) content = { albums: ps3GroupArtistAlbums(item, found), tracks: found };
      } catch {}
    }
    if (content.albums.length) {
      return { items: sortListItems(content.albums, getListSort(), getListSortDir()), kind: 'MusicAlbum', tracks: content.tracks };
    }
    if (!content.tracks.length) {
      let albums = [];
      try { albums = await ps3FetchArtistAlbums(item); } catch {}
      if (albums.length) return { items: sortListItems(albums, getListSort(), getListSortDir()), kind: 'MusicAlbum', tracks: null };
    }
    return { items: content.tracks, kind: 'Audio', tracks: content.tracks };
  }
  if (kind === 'MusicAlbum') {
    if (item._ps3Tracks?.length) {
      return { items: item._ps3Tracks, kind: 'Audio', tracks: item._ps3Tracks };
    }
    // Local favorite albums can carry an arbitrary snapshot id, so resolve
    // their songs by album name instead of trusting the id.
    if (st === 'local' || item.IsLocal) {
      const albumName = item.Name || '';
      const tracks = localTracks.filter(track => track.Type !== 'Playlist'
        && (track.Album || 'Desconocido') === albumName);
      return { items: tracks, kind: 'Audio', tracks };
    }
  }
  const data = await fetchItems(SERVER_TYPES[st].Audio, item.Id, kind);
  let tracks = data.Items || [];
  if (kind === 'Playlist') tracks = sortListItems(tracks, getListSort(), getListSortDir());
  return { items: tracks, kind: 'Audio', tracks };
}
async function ps3LoadDetail(column, item, kind) {
  let content;
  try { content = await ps3FetchDetailContent(item, kind); }
  catch { content = { items: [], kind: 'Audio', tracks: [] }; }
  if (!ps3DetailColumns.includes(column) || document.body.dataset.theme !== 'ps3') return;
  ps3RenderDetailItems(column, content.items, content.kind, content.tracks);
}
function ps3UpdateDetailColumns() {
  ps3DetailColumns.forEach((column, index) => {
    const active = index === ps3DetailColumns.length - 1;
    column.el.classList.toggle('is-active', active);
    column.el.classList.toggle('is-parent', !active);
    column.el.setAttribute('aria-hidden', String(!active));
    column.list.querySelectorAll('.list-item').forEach(row => {
      row.tabIndex = active && row.classList.contains('ps3-selected') ? 0 : -1;
    });
  });
}
function ps3LayoutDetailTrack() {
  if (!ps3DetailTrack || !ps3DetailColumns.length) return;
  const gap = parseFloat(getComputedStyle(ps3DetailTrack).columnGap) || 0;
  const width = ps3DetailColumns[0].el.getBoundingClientRect().width || 0;
  const offset = Math.max(0, ps3DetailColumns.length - 1) * (width + gap);
  ps3DetailTrack.style.transform = `translate3d(${-offset}px,0,0)`;
}
async function ps3OpenDetail(item, kind) {
  if (!item || !['MusicAlbum', 'MusicArtist', 'Playlist', 'FavoritesAlbums', 'FavoritesSongs'].includes(kind)) return false;
  if (!ps3DetailDepth) ps3DetailNavBase = navStack.length;
  const current = navStack[navStack.length - 1] || null;
  navStack.push({
    type: 'subitems',
    category: current ? current.category : '',
    favKind: current ? current.favKind : ''
  });
  ps3EnsureDetailStage();
  const column = ps3CreateDetailColumn(item, kind);
  ps3DetailColumns.push(column);
  ps3DetailTrack.appendChild(column.el);
  ps3DetailDepth = ps3DetailColumns.length;
  ps3RenderDetailLoading(column);
  ps3UpdateDetailColumns();
  ps3UpdateDetailChrome();
  requestAnimationFrame(() => {
    if (!ps3DetailColumns.includes(column)) return;
    ps3DetailStage?.classList.remove('is-entering');
    ps3LayoutDetailTrack();
  });
  ps3LoadDetail(column, item, kind);
  return true;
}
function ps3DetailBack() {
  if (!ps3DetailDepth) return false;
  const column = ps3DetailColumns.pop();
  column.el.querySelector('.ps3-detail-header')?._ps3ReleaseArtwork?.();
  ps3DetailDepth = ps3DetailColumns.length;
  column.el.classList.remove('is-active', 'is-parent');
  column.el.classList.add('is-leaving');
  if (navStack.length > (ps3DetailNavBase ?? 0)) navStack.pop();
  if (!ps3DetailDepth) {
    const stage = ps3DetailStage;
    if (ps3DetailTrack) ps3DetailTrack.style.transform = 'translate3d(0,0,0)';
    stage?.classList.remove('is-entering');
    stage?.classList.add('is-closing');
    ps3UpdateDetailChrome();
    const baseRows = ps3CoreLibraryRows();
    const row = baseRows.find(item => item.classList.contains('ps3-selected')) || baseRows[0];
    if (row) selectPS3Row(row, true, false);
    ps3DetailNavBase = null;
    setTimeout(() => {
      if (!ps3DetailDepth && stage === ps3DetailStage) {
        stage.remove();
        ps3DetailStage = null;
        ps3DetailTrack = null;
      }
    }, 420);
  } else {
    ps3UpdateDetailColumns();
    ps3UpdateDetailChrome();
    requestAnimationFrame(ps3LayoutDetailTrack);
    const previous = ps3DetailColumns[ps3DetailColumns.length - 1];
    const row = previous?.list.querySelector('.ps3-selected') || previous?.list.querySelector('.list-item');
    if (row) ps3SelectDetailRow(row, true, false);
  }
  setTimeout(() => {
    if (!ps3DetailColumns.includes(column)) column.el.remove();
  }, 520);
  return true;
}
function ps3ResetDetail(animate = false, preserveNavigation = false) {
  if (!ps3DetailDepth && !ps3DetailColumns.length && !ps3DetailStage) return;
  const base = ps3DetailNavBase;
  ps3DetailColumns.forEach(column=>column.el.querySelector('.ps3-detail-header')?._ps3ReleaseArtwork?.());
  ps3DetailDepth = 0;
  ps3DetailColumns = [];
  if (!preserveNavigation && base !== null && navStack.length > base) navStack.length = base;
  ps3DetailNavBase = null;
  const view = document.getElementById('view-music');
  if (view) delete view.dataset.ps3Depth;
  const stage = ps3DetailStage;
  if (stage) {
    stage.classList.remove('is-entering');
    stage.classList.add('is-closing');
    if (ps3DetailTrack) ps3DetailTrack.style.transform = 'translate3d(0,0,0)';
    if (animate) {
      setTimeout(() => {
        if (stage === ps3DetailStage && !ps3DetailDepth) {
          stage.remove();
          ps3DetailStage = null;
          ps3DetailTrack = null;
        }
      }, 360);
    } else {
      stage.remove();
      ps3DetailStage = null;
      ps3DetailTrack = null;
    }
  }
  ps3UpdateDetailChrome();
}

// Keep the shared back action working even if some caller bypasses
// handlePS3Back(): collapse the detail stage first and leave a single history
// entry so the existing category/favorites flow still resolves correctly.
const ps3CoreBackToCategories = backToCategories;
backToCategories = function() {
  if (document.body.dataset.theme === 'ps3' && ps3DetailDepth > 0) {
    const base = ps3DetailNavBase ?? Math.max(1, navStack.length - 1);
    ps3ResetDetail(false, true);
    if (navStack.length > base + 1) navStack.length = base + 1;
  }
  restorePS3Search();
  return ps3CoreBackToCategories.apply(this, arguments);
};
const ps3CoreToggleSearchOverlay = toggleSearchOverlay;
toggleSearchOverlay = function() {
  if (document.body.dataset.theme === 'ps3') {
    document.getElementById('search-overlay').classList.remove('open');
    openPS3Category('Search');
    return;
  }
  return ps3CoreToggleSearchOverlay.apply(this, arguments);
};

let ps3OpeningLibrary = false;
function enterPS3Library() {
  const active = document.body.dataset.theme === 'ps3';
  if (!active) {
    ps3ResetDetail(false);
    restorePS3SettingsPanel();
    restorePS3Search();
    if (navStack.at(-1)?.type==='ps3-settings' || navStack.at(-1)?.type==='ps3-search') backToCategories();
    document.querySelectorAll('[data-ps3-bound]').forEach(row=>{
      row.classList.remove('ps3-selected');
      if (row._ps3OriginalClick) row.onclick = row._ps3OriginalClick;
      delete row._ps3OriginalClick;
      delete row.dataset.ps3Bound;
      if (row.dataset.ps3Tabindex === '') row.removeAttribute('tabindex');
      else row.setAttribute('tabindex',row.dataset.ps3Tabindex);
    });
    return;
  }
  const clock = document.getElementById('ps3-xmb-clock');
  const now = new Date();
  clock.textContent = new Intl.DateTimeFormat(document.documentElement.lang || 'es',{day:'numeric',month:'numeric'}).format(now) + '  ' + now.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  positionPS3Categories();
  if (!document.getElementById('view-music').classList.contains('active') || ps3OpeningLibrary) return;
  if (document.getElementById('list-view').style.display === 'none' && document.getElementById('fav-view').style.display !== 'block') {
    ps3OpeningLibrary = true;
    openPS3Category('Songs').finally(()=>{ps3OpeningLibrary=false;});
  } else if (!ps3LibraryRows().some(row=>row.classList.contains('ps3-selected'))) preparePS3Rows();
}
// Simple monochrome, softly lit icons keep the console's original silhouette.
const ps3IconPaths = {
 Settings:'M23 8h18v8h16v38H7V16h16V8zm5 5v3h8v-3zM7 29v5h21v6h8v-6h21v-5H36v-4h-8v4z',
 Songs:'M23 10v31a8 8 0 1 1-4-7V14l29-6v27a8 8 0 1 1-4-7V3z',
 Albums:'M32 5a27 27 0 1 0 0 54 27 27 0 0 0 0-54zm0 20a7 7 0 1 1 0 14 7 7 0 0 1 0-14z',
 Artists:'M23 7a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM3 53V42c0-15 40-15 40 0v11zM46 9c16 0 16 21 0 21v-5c8 0 8-11 0-11zM48 34c10 0 14 5 14 11v8H48z',
 Playlists:'M5 10h35v5H5zm0 12h35v5H5zm0 12h24v5H5zm40-16v27a8 8 0 1 1-4-7V22l19-4v7z',
 SensMe:'M28 20C32 12 42 12 44 20C46 28 40 36 28 48C16 36 10 28 12 20C14 12 24 12 28 20zM38 44a6 6 0 1 1 12 0a6 6 0 1 1-12 0zM45 12h3v30h-3zM48 12l7 5-7 5z',
 Folders:'M4 13h21l7 7h28v33H4z',
 Favorites:'m32 4 9 18 20 3-15 14 4 21-18-10-18 10 4-21L3 25l20-3z',
 Search:'M26 7a19 19 0 1 1 0 38 19 19 0 1 1 0-38zm0 7a12 12 0 1 0 0 24 12 12 0 1 0 0-24zM35 40l5-5 16 16a3.54 3.54 0 0 1-5 5z'
};
document.querySelectorAll('[data-ps3-category]').forEach((button,index) => {
  const icon = ps3IconPaths[button.dataset.ps3Category];
  const d = typeof icon === 'string' ? icon : icon?.d;
  if (!d) return;
  const vb = icon.viewBox ? `viewBox="${icon.viewBox}"` : 'viewBox="0 0 64 64"';
  button.querySelector('.material-icons').outerHTML = `<svg class="ps3-xmb-icon" ${vb} aria-hidden="true"><defs><linearGradient id="ps3-icon-${index}" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".55" stop-color="#eee"/><stop offset="1" stop-color="#b9afb0"/></linearGradient></defs><path d="${d}" fill="url(#ps3-icon-${index})"${icon.transform?` transform="${icon.transform}"`:''}/></svg>`;
});
for (const container of [document.getElementById('items-container'),document.getElementById('ps3-favorites-list')]) {
  new MutationObserver(preparePS3Rows).observe(container,{childList:true});
  let frame=0;
  const unlock=event=>{ container._ps3Target=null; container._ps3UserScroll=event.type!=='scrollend'; clearTimeout(container._ps3ScrollTimer); };
  ['wheel','touchstart','scrollend'].forEach(event=>container.addEventListener(event,unlock,{passive:true}));
  container.addEventListener('scroll',()=>{
    if (document.body.dataset.theme !== 'ps3' || frame || ps3DetailDepth > 0) return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if (container._ps3Target) return;
      const rows=ps3LibraryRows();
      if (!rows.length) return;
      const first=rows[0].offsetTop;
      const nearest=rows.reduce((best,row)=>Math.abs(row.offsetTop-first-container.scrollTop)<Math.abs(best.offsetTop-first-container.scrollTop)?row:best,rows[0]);
      if (container._ps3UserScroll && !nearest.classList.contains('ps3-selected')) playPS3Click();
      selectPS3Row(nearest,false,false);
    });
  },{passive:true});
}
new MutationObserver(()=>{
  if(!document.getElementById('view-music').classList.contains('active'))restorePS3SettingsPanel();
  enterPS3Library();
}).observe(document.getElementById('view-music'),{attributes:true,attributeFilter:['class']});
new MutationObserver(enterPS3Library).observe(document.getElementById('list-view'),{attributes:true,attributeFilter:['style']});
new MutationObserver(enterPS3Library).observe(document.body,{attributes:true,attributeFilter:['data-theme']});
let ps3Touch = null;
const ps3Library = document.getElementById('view-music');
ps3Library.addEventListener('touchstart',event=>{
  if (document.body.dataset.theme !== 'ps3' || event.touches.length !== 1 || event.target.closest('button,input,select')) return;
  ps3Touch={x:event.touches[0].clientX,y:event.touches[0].clientY};
},{passive:true});
ps3Library.addEventListener('touchend',event=>{
  if (!ps3Touch) return;
  const dx=event.changedTouches[0].clientX-ps3Touch.x,dy=event.changedTouches[0].clientY-ps3Touch.y;
  ps3Touch=null;
  if (Math.abs(dx)<55 || Math.abs(dx)<Math.abs(dy)*1.5) return;
  if (ps3DetailDepth > 0) {
    if (dx > 0) ps3DetailBack();
    return;
  }
  const tabs=[...document.querySelectorAll('[data-ps3-category]')];
  const index=Math.max(0,tabs.findIndex(tab=>tab.getAttribute('aria-current')==='true'));
  tabs[Math.max(0,Math.min(tabs.length-1,index+(dx<0?1:-1)))].click();
},{passive:true});
ps3Library.addEventListener('touchcancel',()=>{ps3Touch=null;},{passive:true});
window.addEventListener('resize',positionPS3Categories);
window.addEventListener('resize',()=>{ if(ps3DetailDepth) ps3LayoutDetailTrack(); });
setPS3Scene(ps3Scene);
positionPS3Categories();

// Hand-tuned console-style gradients; this preference is independent of the scene.
const PS3_COLORS = {
  red:      ['#a90619','#ec2016','#ff8b23','#f42628','#ffb64b','#ffce86'],
  orange:   ['#73300d','#c45c12','#efa63a','#ea8421','#ffd17a','#ffe2ab'],
  yellow:   ['#5d4c10','#a38b19','#c2ad50','#bda833','#ead98a','#fff2c2'],
  green:    ['#193d0d','#477b1b','#8bb34c','#6d9d26','#b2d878','#ddf1b3'],
  emerald:  ['#073b31','#12674c','#3d9b6b','#218562','#85c79e','#b9e8cb'],
  turquoise:['#063b45','#126d7c','#5caeb2','#2594a4','#9bd5d3','#cbefef'],
  blue:     ['#092951','#125f9b','#61b7db','#208bc0','#9cdded','#d5f3ff'],
  violet:   ['#232047','#514b85','#9a8ac3','#6e62a5','#c6b3e1','#e5d7f6'],
  purple:   ['#3e154d','#772e85','#b775ba','#91429e','#d6a1d5','#efd0ed'],
  pink:     ['#64213d','#ae456c','#e194aa','#c85c85','#f3bccb','#ffe0e8'],
  silver:   ['#353b43','#626d77','#9ba5ac','#808c96','#c6cfd4','#edf2f5'],
  black:    ['#050609','#11171e','#303943','#222c36','#65727e','#a6b0bb']
};
let ps3Color = 'red';
function applyPS3Palette(colors) {
  const properties=['top','middle','bottom','glow','wave','wave-edge'];
  colors.forEach((value,index)=>document.getElementById('ps3-background').style.setProperty('--ps3-'+properties[index],value));
  // The scene preview and header use the same palette without changing other themes.
  for (const property of ['top','bottom']) document.body.style.setProperty('--ps3-'+property,colors[property==='top'?0:2]);
}
function updatePS3AlbumColor() {
  if(ps3Color!=='album')return;
  const image=document.getElementById('img-current');
  const {r,g,b}=image.complete && image.naturalWidth ? dominantFromCanvas(image,true) : {r:120,g:120,b:120};
  const tone=(scale,white=0)=>`rgb(${[r,g,b].map(value=>Math.round(value*scale+255*white)).join(',')})`;
  const colors=[tone(.3),tone(.65),tone(.75,.12),tone(.85),tone(.5,.4),tone(.25,.7)];
  applyPS3Palette(colors);
  const swatch=document.querySelector('[data-ps3-color="album"] .ps3-color-swatch');
  swatch.style.setProperty('--swatch-top',colors[0]);swatch.style.setProperty('--swatch-bottom',colors[2]);
}
function setPS3Color(color) {
  if(color!=='album' && !Object.hasOwn(PS3_COLORS,color))return;
  ps3Color=color;
  saveLS('walkman_ps3_color',color);
  if(color==='album')updatePS3AlbumColor();
  else applyPS3Palette(PS3_COLORS[color]);
  document.querySelectorAll('[data-ps3-color]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.ps3Color===color)));
}
for (const [name,colors] of Object.entries({...PS3_COLORS,album:PS3_COLORS.silver})) {
  const key='ps3Color'+name[0].toUpperCase()+name.slice(1);
  const button=document.createElement('button');
  button.type='button'; button.dataset.ps3Color=name;
  button.setAttribute('aria-pressed','false');
  const swatch=document.createElement('span');swatch.className='ps3-color-swatch';swatch.setAttribute('aria-hidden','true');
  swatch.style.setProperty('--swatch-top',colors[0]);swatch.style.setProperty('--swatch-bottom',colors[2]);
  const check=document.createElement('span');check.className='material-icons';check.textContent='check';swatch.appendChild(check);
  const label=document.createElement('span');label.dataset.i18n=key;label.textContent=t(key);
  button.append(swatch,label);button.addEventListener('click',()=>setPS3Color(name));
  document.getElementById('ps3-colors').appendChild(button);
}
const ps3SavedColor=loadLS('walkman_ps3_color');
document.getElementById('img-current').addEventListener('load',updatePS3AlbumColor);
setPS3Color(ps3SavedColor==='album' || Object.hasOwn(PS3_COLORS,ps3SavedColor)?ps3SavedColor:'red');


function updatePS3Favorites() {
  for (const kind of ['albums','songs']) {
    document.getElementById('ps3-count-fav-'+kind).textContent=document.getElementById('count-fav-'+kind).textContent;
  }
  const context=document.getElementById('ps3-library-context');
  const inFavorites=navStack.some(entry=>entry.type==='favorites');
  const inSearch=navStack.at(-1)?.type==='ps3-search';
  const searchContext=navStack.some(entry=>entry.type==='ps3-search');
  if(searchContext){
    document.getElementById('list-view').classList.add('ps3-search-open');
    document.getElementById('ps3-search-bar').hidden=ps3DetailDepth>0;
  }else if(document.getElementById('list-view').classList.contains('ps3-search-open'))restorePS3Search();
  const channel=navStack.at(-1)?.category==='SensMe' && navStack.length>1;
  context.textContent=inFavorites || channel ? document.getElementById('selected-category-title').textContent : '';
  context.hidden=!inFavorites && !channel;
  document.getElementById('ps3-options').hidden=(navStack.at(-1)?.category==='SensMe' && !channel) || navStack.at(-1)?.type==='ps3-settings' || inSearch || (document.getElementById('category-view').style.display!=='none' && document.getElementById('fav-view').style.display==='block');
}
for (const kind of ['albums','songs']) {
  new MutationObserver(updatePS3Favorites).observe(document.getElementById('count-fav-'+kind),{childList:true,characterData:true,subtree:true});
}
new MutationObserver(()=>{
  if (document.body.dataset.theme==='ps3') preparePS3Rows();
}).observe(document.getElementById('fav-view'),{attributes:true,attributeFilter:['style']});

// Embed the supplied MP3 so file:// works without fetch/CORS or a local server.
const PS3_CLICK_MP3_BASE64 = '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';
// The supplied XMB click is decoded once; music keeps its own audio graph.
let ps3NavigationSound = loadLS('walkman_ps3_navigation_sound') !== 'false';
let ps3SoundContext = null;
let ps3SoundBufferPromise = null;
let ps3SoundGeneration = 0;
const ps3ClickSources = new Set();
let ps3LastClick = -Infinity;
function stopPS3Clicks() {
  ps3SoundGeneration++;
  for (const source of ps3ClickSources) { try { source.stop(); } catch {} }
  ps3ClickSources.clear();
}
function setPS3NavigationSound(enabled) {
  ps3NavigationSound=Boolean(enabled);
  saveLS('walkman_ps3_navigation_sound',String(ps3NavigationSound));
  document.getElementById('ps3-navigation-sound').checked=ps3NavigationSound;
  if (ps3NavigationSound) playPS3Click(true);
  else {
    stopPS3Clicks();
    if (ps3SoundContext?.state==='running') ps3SoundContext.suspend().catch(()=>{});
  }
}
function loadPS3Click(context) {
  if (!ps3SoundBufferPromise) {
    const bytes=Uint8Array.from(atob(PS3_CLICK_MP3_BASE64),character=>character.charCodeAt(0));
    ps3SoundBufferPromise=context.decodeAudioData(bytes.buffer)
      .catch(()=>{ ps3SoundBufferPromise=null; return null; });
  }
  return ps3SoundBufferPromise;
}
function preparePS3Sound() {
  if (!ps3NavigationSound || document.body.dataset.theme!=='ps3') return null;
  const Context=window.AudioContext || window.webkitAudioContext;
  if (!Context) return null;
  try {
    if (!ps3SoundContext || ps3SoundContext.state==='closed') ps3SoundContext=new Context();
    if (ps3SoundContext.state==='suspended') ps3SoundContext.resume().catch(()=>{});
    loadPS3Click(ps3SoundContext);
    return ps3SoundContext;
  } catch { return null; }
}
async function playPS3Click(preview=false) {
  const available=()=>ps3NavigationSound && document.body.dataset.theme==='ps3' && !document.hidden
    && (preview || document.getElementById('view-music').classList.contains('active'));
  if (!available()) return;
  const now=performance.now();
  if (now-ps3LastClick<45) return;
  const context=preparePS3Sound();
  if (!context) return;
  ps3LastClick=now;
  const generation=ps3SoundGeneration;
  let buffer;
  try {
    // Request the unlock during the gesture, then wait for decoding and resume together.
    const ready=context.state==='running' ? Promise.resolve() : context.resume();
    [buffer]=await Promise.all([loadPS3Click(context),ready]);
  } catch { return; }
  // A disabled setting or a theme change also cancels pending first-click loads.
  if (!buffer || !available() || generation!==ps3SoundGeneration || context.state!=='running') return;
  if (ps3ClickSources.size>=3) ps3ClickSources.values().next().value.stop();
  const source=context.createBufferSource();
  source.buffer=buffer;
  source.connect(context.destination);
  ps3ClickSources.add(source);
  source.onended=()=>{ ps3ClickSources.delete(source); source.disconnect(); };
  source.start();
}
document.getElementById('ps3-navigation-sound').checked=ps3NavigationSound;
ps3Library.addEventListener('pointerdown',preparePS3Sound,{passive:true});
ps3Library.addEventListener('keydown',preparePS3Sound);
ps3Library.addEventListener('click',event=>{
  if (event.target.closest('[data-ps3-category],#ps3-xmb-footer button')) playPS3Click();
},true);

function suspendPS3Sound() {
  if (document.hidden || document.body.dataset.theme!=='ps3') {
    stopPS3Clicks();
    if (ps3SoundContext?.state==='running') ps3SoundContext.suspend().catch(()=>{});
  }
}
document.addEventListener('visibilitychange',suspendPS3Sound);
new MutationObserver(suspendPS3Sound).observe(document.body,{attributes:true,attributeFilter:['data-theme']});
