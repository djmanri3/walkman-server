/* XMB interaction layer. Shared queue, favorites and audio remain the source of truth. */
let ps3PanelItem=null,ps3PanelReturnFocus=null,ps3PanelBusy=false;
const ps3Panel=document.createElement('div');
ps3Panel.id='ps3-action-overlay';ps3Panel.hidden=true;
ps3Panel.innerHTML='<section id="ps3-action-panel" role="dialog" aria-modal="true" aria-labelledby="ps3-action-title" tabindex="-1"><button class="ps3-panel-back" type="button" aria-keyshortcuts="Escape"><span class="ps3-input-hint" data-ps3-input-hint="back" aria-hidden="true">Esc</span> <span data-i18n="back"></span></button><h2 id="ps3-action-title"></h2><p id="ps3-action-sub"></p><div id="ps3-action-buttons"></div><div id="ps3-track-info" hidden></div></section>';
document.body.appendChild(ps3Panel);
ps3Panel.querySelector('.ps3-panel-back').onclick=()=>ps3PanelBack();
ps3Panel.addEventListener('click',event=>{if(event.target===ps3Panel)closePS3Options();});
function ps3SelectedItem(){
  if(document.getElementById('view-playing').classList.contains('active'))return getCurrentTrack();
  const row=ps3LibraryRows().find(row=>row.classList.contains('ps3-selected'));
  return row?._ps3Item || row?._musicPresentation?.[0] || null;
}
function openPS3Options(item=ps3SelectedItem(),queueIndex=-1){
  if(document.body.dataset.theme!=='ps3')return;
  ps3WakeAmbient();
  ps3PanelReturnFocus=document.activeElement;ps3PanelItem=item;ps3Panel.hidden=false;
  document.getElementById('ps3-options').setAttribute('aria-expanded','true');
  ps3Panel.querySelector('[data-i18n=back]').textContent=t('back');
  document.getElementById('ps3-action-title').textContent=item?.Name || t('ps3Options');
  document.getElementById('ps3-action-sub').textContent=item?.Artists?.join(', ') || item?.AlbumArtist || '';
  document.getElementById('ps3-track-info').hidden=true;
  const buttons=document.getElementById('ps3-action-buttons');buttons.hidden=false;buttons.replaceChildren();
  const add=(icon,key,action)=>{
    const button=document.createElement('button');button.type='button';button.className='ps3-action';
    const symbol=document.createElement('span');symbol.className='material-icons';symbol.textContent=icon;symbol.setAttribute('aria-hidden','true');
    const label=document.createElement('span');label.textContent=t(key);button.append(symbol,label);
    button.onclick=async()=>{
      if(ps3PanelBusy)return;
      playPS3Click();ps3PanelBusy=true;buttons.querySelectorAll('button').forEach(node=>node.disabled=true);
      try{await action();}catch{showToast(t('ps3ActionFailed'),'error');}
      finally{ps3PanelBusy=false;buttons.querySelectorAll('button').forEach(node=>node.disabled=false);}
    };buttons.appendChild(button);
  };
  const shared=action=>async()=>{ctxMenuItem=item;ctxQueueIdx=queueIndex;await action();closePS3Options();};
  if(item){
    if(['Audio','MusicAlbum','MusicArtist','Playlist'].includes(item.Type) || item===getCurrentTrack()){
      add('play_arrow','play',shared(ctxPlay));
      add('skip_next','playNext',shared(ctxPlayNext));
      add('queue_music','addToQueue',shared(ctxAddToQueue));
    }
    if(favoriteKind(item))add(isFavorite(item)?'favorite':'favorite_border',isFavorite(item)?'removeFromFavorites':'addToFavorites',async()=>{await toggleFavorite(item);closePS3Options();});
    if(queueIndex>=0)add('remove_circle_outline','removeFromQueue',shared(ctxRemoveFromQueue));
    if(item.Type==='Audio'||item===getCurrentTrack())add('playlist_add','addToPlaylist',shared(ctxAddToPlaylist));
    add('info_outline','ps3TrackInfo',()=>showPS3TrackInfo(item));
  }
  if(document.getElementById('view-music').classList.contains('active') && document.getElementById('list-sortbar').style.display!=='none'){
    add('sort','sortBy',()=>{
      const info=document.getElementById('ps3-track-info');info.replaceChildren();info.hidden=false;buttons.hidden=true;
      const bar=document.getElementById('list-sortbar');const home=document.createComment('XMB sort controls');bar.before(home);
      info.appendChild(bar);bar.classList.add('ps3-panel-sort');ps3Panel._restoreSort=()=>{bar.classList.remove('ps3-panel-sort');home.replaceWith(bar);};
      bar.querySelector('select')?.focus();
    });
  }
  if(!buttons.children.length){closePS3Options();return;}
  buttons.querySelector('button').focus();
}
function ps3PanelBack(){
  if(!document.getElementById('ps3-track-info').hidden){
    ps3Panel._restoreSort?.();ps3Panel._restoreSort=null;
    document.getElementById('ps3-track-info').hidden=true;
    document.getElementById('ps3-action-buttons').hidden=false;
    document.querySelector('#ps3-action-buttons button')?.focus();
  }else closePS3Options();
}
function closePS3Options(restoreFocus=true){
  if(ps3Panel.hidden)return;
  ps3Panel._restoreSort?.();ps3Panel._restoreSort=null;ps3Panel.hidden=true;ps3PanelItem=null;
  document.getElementById('ps3-options').setAttribute('aria-expanded','false');
  if(restoreFocus && ps3PanelReturnFocus?.isConnected && ps3PanelReturnFocus.getClientRects().length)ps3PanelReturnFocus.focus({preventScroll:true});
  ps3PanelReturnFocus=null;ps3ResetAmbientTimer();
}
function showPS3TrackInfo(item){
  const info=document.getElementById('ps3-track-info');info.replaceChildren();info.hidden=false;
  document.getElementById('ps3-action-buttons').hidden=true;
  const cover=document.createElement('img');cover.className='ps3-info-cover';cover.alt='';setArtworkImage(cover,getEmbyImageUrl(item,320));info.appendChild(cover);
  const data=getEmbyMediaInfo(item) || item._audioQuality || {};
  const stream=item.MediaSources?.[0]?.MediaStreams?.find(stream=>stream.Type==='Audio') || {};
  const duration=item.RunTimeTicks?item.RunTimeTicks/10000000:item.Duration || (item===getCurrentTrack()?audio.duration:0);
  const rows=[['infoName',item.Name],['infoArtist',item.Artists?.join(', ') || item.AlbumArtist],['infoAlbum',item.Album],
    ['ps3Format',musicTrackCodec(item) || data.audioCodec || data.codec || data.container],
    ['ps3Bitrate',data.bitrate?formatBitrate(data.bitrate):''],['ps3SampleRate',data.sampleRate?formatSampleRate(data.sampleRate):''],
    ['ps3BitDepth',stream.BitDepth || data.bitDepth],['ps3Duration',Number.isFinite(duration)&&duration>0?formatTime(duration):'']];
  const list=document.createElement('dl');
  for(const [key,value] of rows){const term=document.createElement('dt'),definition=document.createElement('dd');term.textContent=t(key);definition.textContent=value || t('noAvailable');list.append(term,definition);}
  info.appendChild(list);ps3Panel.querySelector('.ps3-panel-back').focus();
}
ps3Panel.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();ps3PanelBack();return;}
  const controls=[...ps3Panel.querySelectorAll('button:not(:disabled),select')].filter(node=>node.getClientRects().length);
  if(event.key==='Tab'){
    event.preventDefault();const index=controls.indexOf(document.activeElement);controls[(index+(event.shiftKey?-1:1)+controls.length)%controls.length]?.focus();
  }else if(['ArrowDown','ArrowUp'].includes(event.key) && !event.target.matches('select')){
    event.preventDefault();event.stopPropagation();const index=controls.indexOf(document.activeElement);controls[(index+(event.key==='ArrowDown'?1:-1)+controls.length)%controls.length]?.focus();
  }
});
// Triangle is also available on Playing without changing the five transport controls.
const ps3PlayingOptions=document.createElement('button');ps3PlayingOptions.id='ps3-playing-options';ps3PlayingOptions.className='ps3-only';ps3PlayingOptions.type='button';ps3PlayingOptions.innerHTML='<span class="ps3-input-hint" data-ps3-input-hint="options" aria-hidden="true">O</span>';ps3PlayingOptions.setAttribute('aria-keyshortcuts','O');ps3PlayingOptions.onclick=()=>openPS3Options();
ps3PlayingOptions.setAttribute('aria-label',t('ps3Options'));document.querySelector('#view-playing .controls-wrapper').appendChild(ps3PlayingOptions);
ps3PlayingOptions.dataset.i18nAriaLabel='ps3Options';

function animatePS3Navigation(element,direction=1){
  if(document.body.dataset.theme!=='ps3' || !element || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  element._ps3NavigationAnimation?.cancel();
  element._ps3NavigationAnimation=element.animate([{opacity:.15,transform:`translateX(${direction*24}px)`},{opacity:1,transform:'translateX(0)'}],{duration:280,easing:'cubic-bezier(.22,.7,.2,1)'});
}

/* Ambient playback only idles when music is playing and no dialog is open. */
let ps3AmbientEnabled=loadLS('walkman_ps3_ambient')!=='off';
const ps3AmbientDelays=[5,10,15];
let ps3AmbientDelay=ps3AmbientDelays.includes(Number(loadLS('walkman_ps3_ambient_delay')))?Number(loadLS('walkman_ps3_ambient_delay')):5;
let ps3AmbientTimer=null,ps3WakeClickUntil=0;
const ps3AmbientCaption=document.createElement('div');ps3AmbientCaption.id='ps3-ambient-caption';ps3AmbientCaption.hidden=true;
const ps3AmbientTitle=document.createElement('div'),ps3AmbientArtist=document.createElement('div');ps3AmbientCaption.append(ps3AmbientTitle,ps3AmbientArtist);document.getElementById('view-playing').appendChild(ps3AmbientCaption);
function ps3HasOpenDialog(){return !ps3Panel.hidden || !!document.querySelector('.modal[style*="flex"],.context-menu-overlay.open,#settings-overlay.open,#library-overlay.open,#eq-dropdown.open,#queue-drawer.open') || document.getElementById('view-lyrics').classList.contains('active');}
function ps3AmbientAllowed(){return ps3AmbientEnabled && document.body.dataset.theme==='ps3' && !document.hidden && document.getElementById('view-playing').classList.contains('active') && !audio.paused && !!getCurrentTrack() && !ps3HasOpenDialog();}
function ps3SetAmbient(active){
  active=!!active && ps3AmbientAllowed();
  // Evita rehacer el trabajo (inert, textos) cuando el estado no cambia:
  // el observador de clases del subárbol dispara esta función muy a menudo.
  if(active===document.body.classList.contains('ps3-ambient')){
    if(active){const item=getCurrentTrack();ps3AmbientTitle.textContent=item?.Name || '';ps3AmbientArtist.textContent=item?.Artists?.join(', ') || item?.AlbumArtist || '';}
    return;
  }
  document.body.classList.toggle('ps3-ambient',active);ps3AmbientCaption.hidden=!active;
  for(const node of document.querySelectorAll('header,#ps3-transport,#ps3-scenes,#view-playing .progress-container,#ps3-playing-options'))node.inert=active;
  const item=getCurrentTrack();ps3AmbientTitle.textContent=item?.Name || '';ps3AmbientArtist.textContent=item?.Artists?.join(', ') || item?.AlbumArtist || '';
}
new MutationObserver(()=>{if(document.body.classList.contains('ps3-ambient'))ps3SetAmbient(true);}).observe(document.getElementById('track-title-text'),{childList:true,subtree:true,characterData:true});
function ps3ResetAmbientTimer(){
  clearTimeout(ps3AmbientTimer);ps3AmbientTimer=null;
  if(ps3AmbientAllowed())ps3AmbientTimer=setTimeout(()=>{ps3AmbientTimer=null;ps3SetAmbient(true);},ps3AmbientDelay*1000);
}
function syncPS3AmbientState(){
  if(!ps3AmbientAllowed()){
    clearTimeout(ps3AmbientTimer);ps3AmbientTimer=null;ps3SetAmbient(false);
  }else if(ps3AmbientTimer===null && !document.body.classList.contains('ps3-ambient'))ps3ResetAmbientTimer();
}
function ps3WakeAmbient(){ps3SetAmbient(false);ps3ResetAmbientTimer();}
function setPS3Ambient(enabled){ps3AmbientEnabled=!!enabled;saveLS('walkman_ps3_ambient',enabled?'on':'off');document.getElementById('ps3-ambient-toggle').checked=ps3AmbientEnabled;ps3WakeAmbient();}
function syncPS3AmbientDelay(){
  document.getElementById('ps3-ambient-delay').value=String(ps3AmbientDelay);
  document.querySelectorAll('[data-ps3-delay]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.ps3Delay)===ps3AmbientDelay)));
}
function setPS3AmbientDelay(value){ps3AmbientDelay=ps3AmbientDelays.includes(Number(value))?Number(value):5;saveLS('walkman_ps3_ambient_delay',String(ps3AmbientDelay));syncPS3AmbientDelay();ps3WakeAmbient();}
let ps3WakeMoveAt=0;
['pointermove','pointerdown','wheel','keydown'].forEach(type=>document.addEventListener(type,event=>{
  if(document.body.dataset.theme!=='ps3')return;
  if(type==='pointermove'){
    // El táctil genera pointermove en cada fotograma del gesto; sin límite
    // esto despierta el modo ambiental y recalcula temporizadores sin parada.
    const now=performance.now();
    if(now-ps3WakeMoveAt<400)return;
    ps3WakeMoveAt=now;
  }
  if(document.body.classList.contains('ps3-ambient') && type!=='pointermove' && type!=='wheel'){
    if(type==='pointerdown')ps3WakeClickUntil=performance.now()+500;
    event.preventDefault();event.stopImmediatePropagation();
  }
  ps3WakeAmbient();
},{capture:true,passive:false}));
document.addEventListener('click',event=>{if(document.body.dataset.theme==='ps3' && performance.now()<ps3WakeClickUntil){event.preventDefault();event.stopImmediatePropagation();}},{capture:true});
document.addEventListener('keydown',event=>{
  const key=event.key.toLowerCase();
  if(document.body.dataset.theme!=='ps3' || !['h','o'].includes(key) || event.altKey || event.ctrlKey || event.metaKey || event.isComposing)return;
  if(event.target.isContentEditable || event.target.closest?.('input,textarea,select'))return;
  if([...document.querySelectorAll('.modal')].some(node=>node.getClientRects().length))return;
  event.preventDefault();event.stopPropagation();
  if(event.repeat)return;
  if(key==='o'){
    if(!ps3Panel.hidden)closePS3Options();else ps3ControllerAction('options');
    return;
  }
  const next=document.getElementById('view-playing').classList.contains('active')?'music':'playing';
  closePS3Options(false);closeSettingsMenu();closeEqualizer();closeLibraryPicker();
  if(document.getElementById('queue-drawer').classList.contains('open'))toggleQueueDrawer();
  switchTab(next);document.getElementById('nav-'+next).focus({preventScroll:true});
},{capture:true});
['play','pause','ended','emptied'].forEach(type=>audio.addEventListener(type,ps3WakeAmbient));
// Rendering updates are not user activity: retain the existing inactivity deadline.
// Se agrupa en microtarea: los ráfagas de cambios de clase (renders, toasts)
// solo necesitan una comprobación, no una por mutación.
let ps3AmbientSyncPending=false;
new MutationObserver(()=>{if(ps3AmbientSyncPending)return;ps3AmbientSyncPending=true;queueMicrotask(()=>{ps3AmbientSyncPending=false;syncPS3AmbientState();});}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['class'],childList:false});

/* Standard Gamepad API: edges for actions, delayed repeat for directions. */
let ps3GamepadEnabled=loadLS('walkman_ps3_gamepad')!=='off',ps3GamepadFrame=0,ps3GamepadTimer=0;
const ps3GamepadStates=new Map();
function ps3ConnectedGamepads(){
  try{return [...(navigator.getGamepads?.() || [])];}catch{return [];}
}
function updatePS3InputHints(pads=ps3ConnectedGamepads()){
  const gamepad=ps3GamepadEnabled && pads.some(pad=>pad && pad.connected!==false && pad.mapping==='standard');
  const mode=gamepad?'gamepad':'keyboard';
  if(document.body.dataset.ps3Input===mode)return;
  document.body.dataset.ps3Input=mode;
  for(const node of document.querySelectorAll('[data-ps3-input-hint]')){
    node.textContent=node.dataset.ps3InputHint==='back'?(gamepad?'○':'Esc'):(gamepad?'△':'O');
  }
  document.querySelector('.ps3-xmb-help').textContent=gamepad?'↑ ↓ / ← → · ✕ · L1 / R1':'← → / ↑ ↓ · Enter';
}
function setPS3Gamepad(enabled){ps3GamepadEnabled=!!enabled;saveLS('walkman_ps3_gamepad',enabled?'on':'off');document.getElementById('ps3-gamepad-toggle').checked=ps3GamepadEnabled;syncPS3Gamepad();}
function ps3VisibleControls(root){
  if(root.id==='queue-drawer'){
    return [...root.querySelectorAll('.queue-item')].map(row=>{row.tabIndex=-1;row.dataset.ps3GamepadRow='true';return row;});
  }
  return [...root.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),[role=button],[tabindex="0"]')].filter(node=>node.getClientRects().length && !node.closest('[inert]'));
}
function ps3ControllerAction(action){
  if(document.body.dataset.theme!=='ps3' || document.hidden)return;
  const sleeping=document.body.classList.contains('ps3-ambient');ps3WakeAmbient();if(sleeping)return;
  const modal=[...document.querySelectorAll('.modal,.context-menu-overlay.open,#settings-menu.open,#settings-submenu-customization.open,#settings-submenu-effects.open,#settings-submenu-soundControl.open,#eq-dropdown.open,#library-picker.open,#queue-drawer.open,#view-lyrics.active')].find(node=>!node.classList.contains('ps3-embedded-settings') && node.getClientRects().length);
  const root=!ps3Panel.hidden?ps3Panel:modal;
  const playing=document.getElementById('view-playing').classList.contains('active');
  if(action==='back'){
    if(!ps3Panel.hidden)ps3PanelBack();
    else if(modal){
      const close={ 'emby-modal':closeServerModal,'context-menu-overlay':closeContextMenu,'album-actions-overlay':closeAlbumActionsMenu,'playlist-select-overlay':closePlaylistSelectMenu,'eq-dropdown':closeEqualizer,'library-picker':closeLibraryPicker,'settings-menu':closeSettingsMenu,'github-popup-overlay':closeGithubPopup,'queue-drawer':toggleQueueDrawer,'view-lyrics':closeLyricsIfOpen }[modal.id];
      if(close)close();else document.activeElement?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    }
    else if(playing)switchTab('music');
    else if(document.activeElement?.closest('.ps3-menu-detail'))document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    else handlePS3Back();return;
  }
  if(action==='options'){
    if(root?.id==='queue-drawer'){
      const index=Number(document.activeElement.closest('.queue-item')?.dataset.idx);
      if(Number.isInteger(index) && playlist[index])openPS3Options(playlist[index],index);
    }else if(!root)openPS3Options();return;
  }
  if(action==='start'){if(!root)ps3Playback('toggle');return;}
  if(action==='previousCategory' || action==='nextCategory'){
    if(root)return;
    if(playing){ps3Playback(action==='previousCategory'?'previous':'next');return;}
    const tabs=[...document.querySelectorAll('[data-ps3-category]')],current=tabs.findIndex(tab=>tab.getAttribute('aria-current')==='true');
    tabs[(current+(action==='nextCategory'?1:-1)+tabs.length)%tabs.length]?.click();return;
  }
  const focused=document.activeElement;
  if(action==='confirm'){
    const node=root?(root.contains(focused)?focused:ps3VisibleControls(root)[0]):playing?(focused.closest('#ps3-transport')?focused:document.querySelector('[data-ps3-action=toggle]')):(ps3LibraryRows().find(row=>row.classList.contains('ps3-selected')) || focused);
    node?.click();return;
  }
  const key={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'}[action];if(!key)return;
  if(focused.matches('select') && ['up','down'].includes(action)){
    const options=[...focused.options].filter(option=>!option.disabled && option.value),index=options.findIndex(option=>option.value===focused.value);
    focused.value=options[Math.max(0,Math.min(options.length-1,index+(action==='down'?1:-1)))]?.value || focused.value;focused.dispatchEvent(new Event('change',{bubbles:true}));return;
  }
  if(focused.matches('input[type=range],input[type=number]') && ['left','right'].includes(action)){
    action==='right'?focused.stepUp():focused.stepDown();focused.dispatchEvent(new Event('input',{bubbles:true}));focused.dispatchEvent(new Event('change',{bubbles:true}));return;
  }
  if(root || playing){
    const nodes=ps3VisibleControls(root || document.getElementById('ps3-transport')),index=nodes.indexOf(focused);
    const next=nodes[(index+(['down','right'].includes(action)?1:-1)+nodes.length)%nodes.length];
    next?.focus();next?.scrollIntoView({block:'nearest'});playPS3Click();return;
  }
  (focused===document.body?document.querySelector('[data-ps3-category][aria-current=true]'):focused)?.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
}
function pollPS3Gamepads(now,pads){
  updatePS3InputHints(pads);
  const seen=new Set();
  for(const pad of pads){
    if(!pad || pad.connected===false || pad.mapping!=='standard')continue;seen.add(pad.index);
    const state=ps3GamepadStates.get(pad.index) || {held:new Set(),repeat:new Map()};
    const pressed=new Set();
    const map={0:'confirm',1:'back',3:'options',4:'previousCategory',5:'nextCategory',9:'start',12:'up',13:'down',14:'left',15:'right'};
    for(const [index,action] of Object.entries(map))if(pad.buttons[index]?.pressed)pressed.add(action);
    if(pad.axes[0]<-.55)pressed.add('left');if(pad.axes[0]>.55)pressed.add('right');if(pad.axes[1]<-.55)pressed.add('up');if(pad.axes[1]>.55)pressed.add('down');
    for(const action of pressed){
      const directional=['up','down','left','right'].includes(action);
      if(!state.held.has(action) || directional && now>=(state.repeat.get(action)||0)){
        ps3ControllerAction(action);state.repeat.set(action,now+(state.held.has(action)?160:450));
      }
    }
    state.held=pressed;ps3GamepadStates.set(pad.index,state);
  }
  for(const index of ps3GamepadStates.keys())if(!seen.has(index))ps3GamepadStates.delete(index);
}
function syncPS3Gamepad(){
  cancelAnimationFrame(ps3GamepadFrame);ps3GamepadFrame=0;clearTimeout(ps3GamepadTimer);ps3GamepadTimer=0;ps3GamepadStates.clear();
  updatePS3InputHints();
  if(!ps3GamepadEnabled || document.body.dataset.theme!=='ps3' || document.hidden)return;
  function frame(now){
    let hasPad=false;
    try{
      const pads=[...(navigator.getGamepads?.() || [])];
      hasPad=pads.some(pad=>pad && pad.connected!==false && pad.mapping==='standard');
      pollPS3Gamepads(now,pads);
    }catch{}
    // Sin mando conectado solo se comprueba dos veces por segundo: un bucle a
    // 60 fps mantendría el procesador despierto sin necesidad (móviles).
    if(hasPad)ps3GamepadFrame=requestAnimationFrame(frame);
    else ps3GamepadTimer=setTimeout(()=>frame(performance.now()),500);
  }
  frame(performance.now());
}
function syncPS3Experience(){
  if(document.body.dataset.theme!=='ps3'){
    closePS3Options(false);
    document.querySelectorAll('[data-ps3-gamepad-row]').forEach(row=>{row.removeAttribute('tabindex');delete row.dataset.ps3GamepadRow;});
  }
  ps3WakeAmbient();syncPS3Gamepad();
}
new MutationObserver(syncPS3Experience).observe(document.body,{attributes:true,attributeFilter:['data-theme']});
document.addEventListener('visibilitychange',syncPS3Experience);
window.addEventListener('gamepadconnected',event=>{
  syncPS3Gamepad();
  if(event.gamepad)updatePS3InputHints([...ps3ConnectedGamepads(),event.gamepad]);
});
window.addEventListener('gamepaddisconnected',event=>{
  ps3GamepadStates.clear();
  updatePS3InputHints(ps3ConnectedGamepads().filter(pad=>pad && pad.index!==event.gamepad?.index));
});
window.addEventListener('pagehide',()=>{clearTimeout(ps3AmbientTimer);clearTimeout(ps3GamepadTimer);cancelAnimationFrame(ps3GamepadFrame);ps3SetAmbient(false);});
document.getElementById('ps3-ambient-toggle').checked=ps3AmbientEnabled;
syncPS3AmbientDelay();
document.getElementById('ps3-gamepad-toggle').checked=ps3GamepadEnabled;
syncPS3Experience();
