/* PS3 presentation shares the existing player and server navigation. */
let ps3Scene = ['original', 'spectrum', 'wave', 'particles'].includes(loadLS('walkman_ps3_scene'))
  ? loadLS('walkman_ps3_scene') : 'original';
let ps3Frame = 0;
function setPS3Scene(scene) {
  if (!['original', 'spectrum', 'wave', 'particles'].includes(scene)) return;
  ps3Scene = scene;
  saveLS('walkman_ps3_scene', scene);
  document.querySelectorAll('[data-ps3-scene]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.ps3Scene === scene)));
  updatePS3Theme();
}
async function openPS3Category(category) {
  if (document.body.dataset.theme !== 'ps3') return;
  restorePS3SettingsPanel();
  document.querySelectorAll('[data-ps3-category]').forEach(button => {
    const selected = button.dataset.ps3Category === category;
    button.setAttribute('aria-current', String(selected));

  });
  positionPS3Categories();
  document.getElementById('view-music').classList.remove('ps3-options-open');
  switchTab('music');
  if (category === 'Settings') openPS3Settings();
  else if (category === 'Favorites') showFavoritesMenu();
  else await loadCategory(category);
}
let ps3EmbeddedSettings = null;
let ps3SettingsPanelEpoch = 0;
function restorePS3SettingsPanel() {
  ps3SettingsPanelEpoch++;
  if (ps3EmbeddedSettings) {
    for (const {node,placeholder} of ps3EmbeddedSettings.nodes) {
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
  body.scrollTop=0;
  const first=body.querySelector('button,input,select,[tabindex="0"]');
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
  const artwork=item ? getEmbyImageUrl(item,90) : defaultPlaceholder;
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
  const show = active && document.getElementById('view-playing').classList.contains('active') && ps3Scene !== 'original';
  canvas.hidden = !show;
  updatePS3Metadata();
  if (!show || document.hidden) return;
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(now) {
    ps3Frame = 0;
    const width = Math.min(innerWidth, 1600), height = Math.round(width * innerHeight / innerWidth);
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
        const gradient = ctx.createRadialGradient(x,y,0,x,y,radius);
        gradient.addColorStop(0,`hsla(${i*23%360},85%,75%,.7)`); gradient.addColorStop(1,'transparent');
        ctx.fillStyle=gradient; ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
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
document.addEventListener('visibilitychange',updatePS3Theme);
window.addEventListener('resize',updatePS3Theme);
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',updatePS3Theme);
document.addEventListener('keydown',event => {
  if(document.getElementById('emby-modal').style.display==='flex')return;
  if(document.body.dataset.theme==='ps3' && ps3EmbeddedSettings && event.key==='Escape'){
    event.preventDefault();closePS3SettingsPanel();return;
  }
  if(event.target.closest('#ps3-settings-content'))return;
  if (document.body.dataset.theme !== 'ps3' || !document.getElementById('view-music').classList.contains('active')
    || event.altKey || event.ctrlKey || event.metaKey || event.target.closest('input,textarea,select,[contenteditable="true"],.settings-menu,.settings-overlay,.modal,.search-overlay')) return;
  if (document.querySelector('#settings-overlay.open,#search-overlay.open,#library-overlay.open')) return;
  if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Escape'].includes(event.key)) return;
  if (event.key === 'Escape') { event.preventDefault(); handlePS3Back(); return; }
  const tabs = [...document.querySelectorAll('[data-ps3-category]')];
  const rows = ps3LibraryRows();
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    const current = Math.max(0,tabs.findIndex(button=>button.getAttribute('aria-current')==='true'));
    const next = tabs[(current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length)%tabs.length];
    next.focus({preventScroll:true}); next.click();
  } else if (rows.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    const current = rows.findIndex(row => row.classList.contains('ps3-selected'));
    const next = rows[Math.max(0,Math.min(rows.length-1,current+(event.key==='ArrowDown'?1:-1)))];
    selectPS3Row(next, true);
  } else if (event.key === 'Enter' && rows.includes(document.activeElement)) {
    event.preventDefault(); document.activeElement.click();
  }
});


function togglePS3Options() {
  const open = document.getElementById('view-music').classList.toggle('ps3-options-open');
  document.getElementById('ps3-options').setAttribute('aria-expanded', String(open));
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
function preparePS3Rows() {
  if (document.body.dataset.theme !== 'ps3') return;
  updatePS3Favorites();
  const rows = ps3LibraryRows();
  rows.forEach(row => {
    if (row.dataset.ps3Bound) return;
    row.dataset.ps3Bound = 'true';
    row.dataset.ps3Tabindex = row.getAttribute('tabindex') ?? '';
    row.addEventListener('focus',()=>{ if (document.body.dataset.theme === 'ps3') selectPS3Row(row); });
    row.addEventListener('click', event => {
      if (document.body.dataset.theme !== 'ps3') return;
      playPS3Click();
      if (event.target.closest('button,.list-item-more')) return;
      if (!row.classList.contains('ps3-selected')) {
        event.preventDefault(); event.stopImmediatePropagation(); selectPS3Row(row,true);
      }
    },true);
  });
  selectPS3Row(rows[0],false,false);
  if (rows[0]) { rows[0].parentElement._ps3Target = null; rows[0].parentElement.scrollTop = 0; }
}
let ps3OpeningLibrary = false;
function enterPS3Library() {
  const active = document.body.dataset.theme === 'ps3';
  if (!active) {
    restorePS3SettingsPanel();
    if (navStack.at(-1)?.type==='ps3-settings') backToCategories();
    document.querySelectorAll('[data-ps3-bound]').forEach(row=>{
      row.classList.remove('ps3-selected');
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
 Folders:'M4 13h21l7 7h28v33H4z',
 Favorites:'m32 4 9 18 20 3-15 14 4 21-18-10-18 10 4-21L3 25l20-3z'
};
document.querySelectorAll('[data-ps3-category]').forEach((button,index) => {
  const category = button.dataset.ps3Category;
  button.querySelector('.material-icons').outerHTML = `<svg class="ps3-xmb-icon" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="ps3-icon-${index}" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".55" stop-color="#eee"/><stop offset="1" stop-color="#b9afb0"/></linearGradient></defs><path d="${ps3IconPaths[category]}" fill="url(#ps3-icon-${index})"/></svg>`;
});
for (const container of [document.getElementById('items-container'),document.getElementById('ps3-favorites-list')]) {
  new MutationObserver(preparePS3Rows).observe(container,{childList:true});
  let frame=0;
  const unlock=event=>{ container._ps3Target=null; container._ps3UserScroll=event.type!=='scrollend'; clearTimeout(container._ps3ScrollTimer); };
  ['wheel','touchstart','scrollend'].forEach(event=>container.addEventListener(event,unlock,{passive:true}));
  container.addEventListener('scroll',()=>{
    if (document.body.dataset.theme !== 'ps3' || frame) return;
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
  const tabs=[...document.querySelectorAll('[data-ps3-category]')];
  const index=Math.max(0,tabs.findIndex(tab=>tab.getAttribute('aria-current')==='true'));
  tabs[Math.max(0,Math.min(tabs.length-1,index+(dx<0?1:-1)))].click();
},{passive:true});
ps3Library.addEventListener('touchcancel',()=>{ps3Touch=null;},{passive:true});
window.addEventListener('resize',positionPS3Categories);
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
  context.textContent=inFavorites ? document.getElementById('selected-category-title').textContent : '';
  context.hidden=!inFavorites;
  document.getElementById('ps3-options').hidden=navStack.at(-1)?.type==='ps3-settings' || inFavorites || (document.getElementById('category-view').style.display!=='none' && document.getElementById('fav-view').style.display==='block');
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
