const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process'),WebSocket=require('ws'),assert=require('node:assert/strict');
const root=process.env.THEME_WEBAPP_ROOT || path.resolve(__dirname,'../..');
assert(fs.readFileSync(path.join(root,'Dockerfile'),'utf8').includes('COPY ./sounds /usr/share/nginx/html/sounds'),'Docker does not ship navigation audio');
assert(fs.readFileSync(path.join(root,'sw.js'),'utf8').includes('./sounds/ps3/click.mp3'),'Navigation audio is missing from the offline cache');
assert(fs.existsSync(path.join(root,'sounds/ps3/click.mp3')),'Navigation audio is missing');
const embeddedClick=fs.readFileSync(path.join(root,'js/ps3-theme.js'),'utf8').match(/const PS3_CLICK_MP3_BASE64 = '([^']+)'/)[1];
assert.deepEqual(Buffer.from(embeddedClick,'base64'),fs.readFileSync(path.join(root,'sounds/ps3/click.mp3')),'Embedded click differs from the supplied MP3');
const fileMode = process.env.THEME_TEST_FILE === '1';
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'ps3-theme-evidence-'));console.log('Evidence',artifacts);
const server=http.createServer((q,r)=>{let name=decodeURIComponent(new URL(q.url,'http://local').pathname);if(name==='/'){r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(path.join(root,'index.html')));return;}try{let file=path.join(root,name);r.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');r.end(fs.readFileSync(file));}catch{r.statusCode=404;r.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let chrome;try{
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'music-theme-test-'));
chrome=spawn('/usr/bin/google-chrome',['--headless','--disable-background-timer-throttling','--disable-renderer-backgrounding','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
let tabs=await(await fetch('http://127.0.0.1:'+port+'/json')).json(),ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.once('open',r));let id=0,pending=new Map();ws.on('message',raw=>{let m=JSON.parse(raw);if(m.method==='Runtime.consoleAPICalled')console.log('CONSOLE',JSON.stringify(m.params.args));if(m.method==='Runtime.exceptionThrown')console.error('EXCEPTION',JSON.stringify(m.params.exceptionDetails));if(m.id){pending.get(m.id)(m);pending.delete(m.id);}});
const command=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id:n,method,params}));});
const run=async expression=>{let r=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
await command('Runtime.enable');await command('Emulation.setDeviceMetricsOverride',{width:1900,height:700,deviceScaleFactor:1,mobile:false});
await command('Page.navigate',{url:fileMode?require('node:url').pathToFileURL(path.join(root,'index.html')).href:'http://127.0.0.1:'+server.address().port+'/'});

for(let i=0;i<400;i++){if(await run("document.readyState==='complete' && typeof toggleVisualizerView==='function' && typeof audio!=='undefined'"))break;await new Promise(r=>setTimeout(r,100));}

await run(`(async()=>{
 const rate=44100,count=rate*10,bytes=new Uint8Array(44+count*2),v=new DataView(bytes.buffer);
 const text=(off,s)=>{for(let i=0;i<s.length;i++)bytes[off+i]=s.charCodeAt(i)};
 text(0,'RIFF');v.setUint32(4,36+count*2,true);text(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,count*2,true);
 for(let i=0;i<count;i++)v.setInt16(44+i*2,(Math.sin(i*2*Math.PI*220/rate)+Math.sin(i*2*Math.PI*880/rate))*6000,true);
 audio.src=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));audio.loop=true;
 initAudioContext();await audioCtx.resume();await audio.play();
 document.getElementById('emby-modal').style.display='none';
})()`);

await run(`(()=>{
 const cover=color=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="'+color+'"/><path d="M160 80v190a35 35 0 1 1-20-32V100l120-20v150a35 35 0 1 1-20-32V60z" fill="white"/></svg>');
 playlist=['#ac00c8','#b6bf60','#244f6f'].map((color,i)=>({Id:'theme-'+i,Name:['1000 Faces','Second song','Third song'][i],Artists:['Jason Ross, Dia Frampton'],Album:'1000 Faces (Single)',IsLocal:true,coverUrl:cover(color),objUrl:audio.src}));
 currentTrackIndex=0;playTrack(0);return true;
})()`);
await new Promise(r=>setTimeout(r,500));

await run(`(()=>{
 const cover='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#eeebe9"/><path d="M80 0h210a70 70 0 0 1 0 140H180a65 65 0 0 0 0 130h250a70 70 0 0 1 0 140H240a60 60 0 0 0 0 120h230" fill="none" stroke="#cfad39" stroke-width="90"/><text x="300" y="290" font-size="112" text-anchor="middle" font-family="sans-serif" font-weight="bold" fill="#6d2d15">ANUAL</text><text x="300" y="340" font-size="22" text-anchor="middle" fill="#777">EL ÁLBUM DANCE DEL AÑO 2014</text></svg>');
 playlist=playlist.map((track,i)=>({...track,Type:'Audio',Name:['#1 (Colors) - Vocal Edit','4 Ever Happy','A Little More'][i],Artists:['Rivaz'],Album:'Anual 2014',coverUrl:i===0?cover:track.coverUrl,MediaSources:[{Container:'mp3',Bitrate:320000,MediaStreams:[{Type:'Audio',Codec:'mp3',SampleRate:44100,Channels:2}]}]}));
 playlist[2].MediaSources=[{Container:'flac',MediaStreams:[{Type:'Audio',Codec:'flac'}]}];
 originalPlaylist=[...playlist];localTracks=playlist.map((track,i)=>({...track,CreateDate:new Date(2026,0,i+1).toISOString()}));embyConfig.serverType='local';currentTrackIndex=0;playTrack(0,true);setPlayingTheme('ps3');
})()`);
await new Promise(r=>setTimeout(r,500));

assert.equal(await run("document.body.dataset.theme"),'ps3');
await run('setPS3Ambient(false)');

for (const width of [1341,320]) {
 await command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<600});
 await run("toggleSettingsMenu();openSettingsSection('customization');[...document.querySelectorAll('.ps3-menu-trigger')].find(button=>button.textContent.includes(t('ps3Colors'))).click()");
 await new Promise(r=>setTimeout(r,350));
 assert(await run("document.getElementById('settings-submenu-customization').contains(document.getElementById('ps3-color-settings'))"));
 const colors=await run("Object.keys(PS3_COLORS)");
 const backgrounds=new Set();
 for (const color of colors) {
  const point=await run(`(()=>{
   const button=document.querySelector('[data-ps3-color="${color}"]');button.scrollIntoView({block:'center',behavior:'instant'});
   const r=button.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
   return {x,y,reachable:button.contains(document.elementFromPoint(x,y)),hit:document.elementFromPoint(x,y)?.outerHTML.slice(0,200),rect:{left:r.left,top:r.top,bottom:r.bottom}};
  })()`);
  assert(point.reachable,'Color swatch blocked at '+width+': '+color+' '+JSON.stringify(point));
  if (width<600) {
   await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y,id:1}]});
   await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  } else {
   await command('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});
   await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1});
  }
  await new Promise(r=>setTimeout(r,40));
  assert.equal(await run("loadLS('walkman_ps3_color')"),color);
  assert.equal(await run("document.querySelectorAll('[data-ps3-color][aria-pressed=true]').length"),1);
  backgrounds.add(await run("getComputedStyle(document.getElementById('ps3-background')).backgroundImage"));
  assert(await run("!audio.paused"),'Color interrupted playback');
 }
 assert.equal(backgrounds.size,colors.length,'Color presets have identical backgrounds');
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'color-settings-'+width+'.png'),Buffer.from(shot.data,'base64'));
 await run("setPS3Color('blue');closeSettingsMenu();switchTab('music')");
 assert(await run("getComputedStyle(document.getElementById('ps3-background')).backgroundImage.includes('9, 41, 81')"),'Library did not use selected palette');
 await run("switchTab('playing')");
 assert(await run("getComputedStyle(document.getElementById('ps3-background')).backgroundImage.includes('9, 41, 81')"),'Player did not use selected palette');
 await run("setPS3Color('red')");
 console.log('PASS classic XMB colors in customization, mouse/touch and both views',width);
}
for(const [width,height] of [[1341,772],[844,390],[390,844],[320,640]]) {
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 await new Promise(r=>setTimeout(r,150));
 assert(await run(`(()=>{
  const selectors=['.track-header-wrapper','.controls','#progress-bar','#ps3-scenes'];
  return selectors.every(s=>{const r=document.querySelector(s).getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1});
 })()`),'Player overflow at '+width);
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'ps3-'+width+'.png'),Buffer.from(shot.data,'base64'));
 for (const scene of ['spectrum','wave','particles','original']) {
  const point=await run(`(()=>{
    const button=document.querySelector('[data-ps3-scene="${scene}"]'),r=button.getBoundingClientRect();
    const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
    return {x,y,reachable:button.contains(hit),hit:hit?.outerHTML.slice(0,160)};
  })()`);
  assert(point.reachable,'Scene '+scene+' blocked at '+width+': '+point.hit);
  if (width<600) {
   await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y,id:1}]});
   await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  } else {
   await command('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});
   await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1});
  }
  await new Promise(r=>setTimeout(r,60));
  assert.equal(await run("document.querySelector('[data-ps3-scene="+scene+"]').getAttribute('aria-pressed')"),'true','Scene click failed');
  assert.equal(await run("document.getElementById('ps3-visualizer').hidden"),scene==='original');
  assert.equal(await run("loadLS('walkman_ps3_scene')"),scene);
  assert(await run("!audio.paused"),'Scene click interrupted playback');
  if (width===1341 && scene==='wave') {
   const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'scene-wave.png'),Buffer.from(shot.data,'base64'));
  }
 }
 const clickAction=async(action)=>{
  const point=await run(`(()=>{
   const button=document.querySelector('[data-ps3-action="${action}"]'),r=button.getBoundingClientRect();
   const x=r.x+r.width/2,y=r.y+r.height/2;
   return {x,y,reachable:button.contains(document.elementFromPoint(x,y)),width:r.width,height:r.height};
  })()`);
  assert(point.reachable&&point.width>=44&&point.height>=40,'Transport blocked or too small: '+action+' at '+width);
  if(width<600) {
   await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y,id:1}]});
   await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  } else {
   await command('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});
   await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1});
  }
  await new Promise(r=>setTimeout(r,80));
 };
 assert.equal(await run("document.querySelectorAll('#ps3-transport button').length"),5);
 assert(await run(`(()=>{
  const controls=document.getElementById('ps3-transport').getBoundingClientRect();
  const time=document.getElementById('time-current').getBoundingClientRect();
  const buttons=[...document.querySelectorAll('#ps3-transport button')].map(button=>button.getBoundingClientRect());
  return controls.bottom<=time.top && buttons.every(button=>Math.abs(button.top-buttons[0].top)<1)
    && getComputedStyle(document.querySelector('.extra-controls-right')).display==='none'
    && getComputedStyle(document.querySelector('#view-playing .top-btns')).display==='none';
 })()`),'Controls are not a single row above the time');
 await clickAction('toggle');assert(await run('audio.paused'));
 assert.equal(await run("document.querySelector('[data-ps3-action=toggle]').dataset.playing"),'false');
 await clickAction('toggle');assert(await run('!audio.paused'));
 assert.equal(await run("document.querySelector('[data-ps3-action=toggle]').dataset.playing"),'true');
 await clickAction('queue');assert(await run("document.getElementById('queue-drawer').classList.contains('open')"));
 await run('toggleQueueDrawer()');await new Promise(r=>setTimeout(r,400));
 await clickAction('lyrics');assert(await run("document.getElementById('view-lyrics').classList.contains('active')"));
 await run('closeLyricsIfOpen()');
 await run('currentTrackIndex=0');
 await clickAction('next');assert.equal(await run('currentTrackIndex'),1);
 await clickAction('previous');assert.equal(await run('currentTrackIndex'),0);
 const shotControls=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'controls-'+width+'.png'),Buffer.from(shotControls.data,'base64'));
 assert(await run("document.getElementById('view-playing').scrollHeight<=document.getElementById('view-playing').clientHeight+2"),'Player requires scrolling at '+width);
 console.log('PASS player layout, scene clicks and multimedia actions',width,height);
}
for (const [width,height] of [[1341,772],[844,390],[390,844],[320,640]]) {
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 await run("openPS3Category('Settings')");await new Promise(r=>setTimeout(r,450));
 assert.equal(await run('ps3LibraryRows().length'),10);
 assert.equal(await run("document.querySelector('[data-ps3-category=Settings]').getAttribute('aria-current')"),'true');
 assert(await run("document.getElementById('ps3-options').hidden"),'Settings should not show library sorting');
 assert(await run(`(()=>{
  const category=document.querySelector('[data-ps3-category=Settings] svg').getBoundingClientRect();
  const icon=document.querySelector('.ps3-settings-icon').getBoundingClientRect();
  const row=ps3LibraryRows()[0].getBoundingClientRect();
  return Math.abs(category.x+category.width/2-(icon.x+icon.width/2))<2 && row.top>category.bottom && row.right<=innerWidth;
 })()`),'Settings not aligned with XMB at '+width);
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'xmb-settings-'+width+'.png'),Buffer.from(shot.data,'base64'));
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown'});
 assert.equal(await run("document.activeElement.dataset.ps3Setting"),'effects');
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter'});
 assert(await run("document.getElementById('settings-submenu-effects').classList.contains('open')"),'Settings keyboard activation failed');
 await run('closeSettingsMenu()');
}
for (const section of ['customization','soundControl']) {
 await run(`document.querySelector('[data-ps3-setting="${section}"]').click()`);
 assert(await run(`document.getElementById('settings-submenu-${section}').classList.contains('open')`));
 await run('closeSettingsMenu()');
}
await run("document.querySelector('[data-ps3-setting=language]').click()");
assert(await run("document.activeElement.matches('#ps3-settings-content .lang-select')"),'Language settings unavailable');
await run('closeSettingsMenu()');
await run("setPlayingTheme('modern')");
assert(await run("!document.querySelector('#items-container .ps3-settings-row')?.getClientRects().length"),'XMB settings leaked into other themes');
await run("setPlayingTheme('ps3');openPS3Category('Settings');switchTab('playing');switchTab('music')");
assert.equal(await run('ps3LibraryRows().length'),10,'Returning from Playing lost Settings');
console.log('PASS XMB Settings layout, keyboard, existing panels, route preservation and theme isolation');
await run("openPS3Category('Songs')");
await run(`(()=>{
 document.activeElement?.blur();
 window.ps3ShortcutCalls=[];
 window.ps3OriginalShortcuts={};
 for (const name of ['togglePlay','prevTrack','nextTrack','toggleMute','toggleRepeat','toggleShuffle','setVolume']) {
  ps3OriginalShortcuts[name]=window[name];
  window[name]=(...args)=>{ps3ShortcutCalls.push(name);};
 }
})()`);
for (const key of [' ','m','M','r','R','s','ArrowDown','ArrowUp','ArrowRight','ArrowLeft','MediaPlayPause','MediaTrackNext','MediaTrackPrevious']) {
 await command('Input.dispatchKeyEvent',{type:'keyDown',key});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key});
}
await run(`(()=>{
 const roleButton=document.createElement('div');roleButton.id='ps3-shortcut-role-test';
 roleButton.setAttribute('role','button');roleButton.tabIndex=0;
 roleButton.setAttribute('data-a11y','togglePlay');roleButton.setAttribute('onclick','togglePlay()');
 document.body.appendChild(roleButton);roleButton.focus();
})()`);
await command('Input.dispatchKeyEvent',{type:'keyDown',key:' '});
await command('Input.dispatchKeyEvent',{type:'keyUp',key:' '});
await run("document.getElementById('ps3-shortcut-role-test').remove()");
assert.deepEqual(await run('ps3ShortcutCalls'),[],'XMB navigation triggered multimedia shortcuts');
assert(await run("document.getElementById('view-music').classList.contains('active')"));
await run("switchTab('playing');document.activeElement?.blur()");
await command('Input.dispatchKeyEvent',{type:'keyDown',key:' '});
assert.deepEqual(await run('ps3ShortcutCalls'),['togglePlay'],'PS3 player lost keyboard controls');
await run("setPlayingTheme('modern');switchTab('music');document.activeElement?.blur();ps3ShortcutCalls=[]");
await command('Input.dispatchKeyEvent',{type:'keyDown',key:' '});
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight'});
assert.deepEqual(await run('ps3ShortcutCalls'),['togglePlay','nextTrack'],'Other themes lost keyboard controls');
await run(`(()=>{
 Object.assign(window,ps3OriginalShortcuts);
 delete window.ps3OriginalShortcuts;delete window.ps3ShortcutCalls;
 setPlayingTheme('ps3');
})()`);
console.log('PASS PS3 My music ignores playback shortcuts, preserves XMB navigation, player and other themes');
await run("openPS3Category('Songs')");
assert(await run("document.querySelectorAll('#items-container .list-item').length>0"));
for (const [width,height] of [[1341,772],[390,844]]) {
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'xmb-'+width+'.png'),Buffer.from(shot.data,'base64'));
}
await run("openPS3Category('Albums')");
assert.equal(await run("document.querySelector('[data-ps3-category=Albums]').getAttribute('aria-current')"),'true');
await run("openPS3Category('Artists')");
await run("openPS3Category('Playlists')");
await run("openPS3Category('Folders')");
await run(`(async()=>{
 await setFavorite(localTracks[0],true);
 await setFavorite({Id:'ps3-favorite-album',Name:localTracks[0].Album,Type:'MusicAlbum',IsLocal:true},true);
})()`);
await run("openPS3Category('Favorites')");
assert.equal(await run("document.getElementById('fav-view').style.display"),'block');
for (const [width,height] of [[1341,772],[844,390],[390,844],[320,640]]) {
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 await run("openPS3Category('Favorites')");await new Promise(r=>setTimeout(r,450));
 assert.equal(await run('ps3LibraryRows().length'),2);
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'xmb-favorites-'+width+'.png'),Buffer.from(shot.data,'base64'));
 assert(await run(`(()=>{
  const category=document.querySelector('[data-ps3-category=Favorites] svg').getBoundingClientRect();
  const rows=ps3LibraryRows().map(row=>row.getBoundingClientRect());
  const icon=document.querySelector('.ps3-favorite-icon').getBoundingClientRect();
  return Math.abs(category.x+category.width/2-(icon.x+icon.width/2))<2
   && rows.every(row=>row.width>0&&row.left>=0&&row.right<=innerWidth&&row.top>category.bottom&&row.bottom<innerHeight-35)
   && getComputedStyle(document.querySelector('#fav-view > .grid-menu')).display==='none';
 })()`),'Favorites do not align with XMB at '+width);

 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown'});
 assert(await run("document.activeElement===document.querySelector('#ps3-favorites-list button:last-child')"));
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter'});
 await new Promise(r=>setTimeout(r,600));
 assert(await run(`(()=>{
  const stage=document.getElementById('ps3-detail-stage');
  const column=stage?.querySelector('.ps3-detail-column');
  const rows=column?[...column.querySelectorAll('.ps3-detail-list .list-item')]:[];
  return document.getElementById('view-music').dataset.ps3Depth==='1'
   && !!column && column.classList.contains('is-active')
   && document.querySelector('#ps3-favorites-list .ps3-selected')?.dataset.ps3Favorites==='Songs'
   && !!rows.find(row=>row._ps3Kind==='playAll')
   && !!rows.find(row=>row._ps3Kind==='Audio');
 })()`),'Favorite songs did not open an XMB column at '+width);
 await run('ps3DetailBack()');
 await new Promise(r=>setTimeout(r,520));
 assert(await run(`(()=>!document.getElementById('ps3-detail-stage')
  && !document.getElementById('view-music').dataset.ps3Depth
  && ps3LibraryRows().length===2
  && document.querySelector('#ps3-favorites-list .ps3-selected')?.dataset.ps3Favorites==='Songs')()`),'Favorite songs back did not restore the menu at '+width+' '+JSON.stringify(await run("({stage:!!document.getElementById('ps3-detail-stage'),depth:document.getElementById('view-music').dataset.ps3Depth,rows:ps3LibraryRows().length,selected:document.querySelector('#ps3-favorites-list .ps3-selected')?.dataset.ps3Favorites})")));

 await run("document.querySelector('#ps3-favorites-list .ps3-favorite-row[data-ps3-favorites=Albums]').click()");
 await new Promise(r=>setTimeout(r,600));
 assert(await run(`(()=>{
  const stage=document.getElementById('ps3-detail-stage');
  const column=stage?.querySelector('.ps3-detail-column');
  const rows=column?[...column.querySelectorAll('.ps3-detail-list .list-item')]:[];
  const album=rows.find(row=>row._ps3Kind==='MusicAlbum');
  const img=album?.querySelector('img');
  return !!album && !!img && !!img.src && !img.src.includes('default-album-cover');
 })()`),'Favorite album column is missing artwork at '+width);
 await run(`(()=>{const rows=[...document.querySelectorAll('#ps3-detail-stage .ps3-detail-list .list-item')];rows.find(row=>row._ps3Kind==='MusicAlbum').click();})()`);
 await new Promise(r=>setTimeout(r,600));
 assert(await run(`(()=>{
  const columns=[...document.querySelectorAll('#ps3-detail-stage .ps3-detail-column')];
  return document.getElementById('view-music').dataset.ps3Depth==='2' && columns.length===2
   && columns[1].classList.contains('is-active')
   && [...columns[1].querySelectorAll('.ps3-detail-list .list-item')].some(row=>row._ps3Kind==='Audio');
 })()`),'Favorite album did not open its songs at '+width);
 await run('ps3ResetDetail(false)');
 await new Promise(r=>setTimeout(r,200));
}
await run("openPS3Category('Favorites');setPS3NavigationSound(true);preparePS3Sound()");
await new Promise(r=>setTimeout(r,150));
await run(`(()=>{
 window.ps3TestClickCount=0;
 const create=ps3SoundContext.createBufferSource.bind(ps3SoundContext);
 ps3SoundContext.createBufferSource=()=>{ps3TestClickCount++;return create();};
})()`);
await command('Input.dispatchKeyEvent',{type:'keyDown',key:await run("ps3LibraryRows()[0].classList.contains('ps3-selected') ? 'ArrowDown' : 'ArrowUp'")});
await new Promise(r=>setTimeout(r,100));
assert.equal(await run('ps3TestClickCount'),1,'XMB navigation did not play the supplied click');
assert(await run(`(async()=>{const buffer=await loadPS3Click(ps3SoundContext);let peak=0;for(const value of buffer.getChannelData(0))peak=Math.max(peak,Math.abs(value));return buffer.duration>.08&&buffer.duration<.17&&peak>.1;})()`),'Supplied cut MP3 is silent or has the wrong duration');
await run("toggleSettingsMenu();openSettingsSection('customization');[...document.querySelectorAll('.ps3-menu-trigger')].find(button=>button.textContent.includes(t('ps3NavigationSound'))).click();document.getElementById('ps3-navigation-sound').scrollIntoView({block:'center',behavior:'instant'})");
await new Promise(r=>setTimeout(r,350));
const soundPoint=await run(`(()=>{
 const button=document.getElementById('ps3-navigation-sound'),r=button.getBoundingClientRect();
 const x=r.x+r.width/2,y=r.y+r.height/2;
 return {x,y,reachable:document.elementFromPoint(x,y)===button};
})()`);
assert(soundPoint.reachable,'Sound setting is blocked');
await command('Input.dispatchMouseEvent',{type:'mousePressed',x:soundPoint.x,y:soundPoint.y,button:'left',clickCount:1});
await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:soundPoint.x,y:soundPoint.y,button:'left',clickCount:1});
assert.equal(await run("loadLS('walkman_ps3_navigation_sound')"),'false');
const countWhenMuted=await run('ps3TestClickCount');
await run('closeSettingsMenu()');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:await run("ps3LibraryRows()[0].classList.contains('ps3-selected') ? 'ArrowDown' : 'ArrowUp'")});
await new Promise(r=>setTimeout(r,100));
assert.equal(await run('ps3TestClickCount'),countWhenMuted,'Disabled click still produced sound');
await run("setPS3NavigationSound(true);setPlayingTheme('modern');playPS3Click()");
await new Promise(r=>setTimeout(r,100));
const tonesOtherTheme=await run('ps3TestClickCount');
await run('playPS3Click()');assert.equal(await run('ps3TestClickCount'),tonesOtherTheme,'XMB sound leaked to another theme');
await run("setPlayingTheme('ps3');setPS3NavigationSound(false)");
console.log('PASS favorites XMB layout, keyboard navigation, sample playback, setting click and theme isolation');

await run("openPS3Category('Songs')");
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown'});
assert(await run("document.activeElement.classList.contains('list-item')"));
await new Promise(r=>setTimeout(r,450));
assert(await run("document.activeElement.classList.contains('ps3-selected')"),'Focused row lost XMB selection');
for (const [width,height] of [[1341,772],[844,390],[390,844],[320,640]]) {
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 await run("openPS3Category('Albums')");
 await new Promise(r=>setTimeout(r,450));
 assert(await run(`(()=>{
  const category=document.querySelector('[data-ps3-category=Albums] svg').getBoundingClientRect();
  const row=document.querySelector('#items-container .ps3-selected').getBoundingClientRect();
  return Math.abs(category.x+category.width/2-(row.x+29))<2 && row.y>category.bottom && row.bottom<innerHeight-35;
 })()`),'XMB axes misaligned at '+width);
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'xmb-selected-'+width+'.png'),Buffer.from(shot.data,'base64'));
}
await run(`(async()=>{
 const tracks=Array.from({length:35},(_,i)=>({...localTracks[0],Id:'long-'+i,Name:'Track '+String(i).padStart(2,'0')}));
 renderCategoryList('Songs',tracks);
})()`);
for(let i=0;i<20;i++) await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown'});
await new Promise(r=>setTimeout(r,900));
assert.equal(await run("ps3LibraryRows().indexOf(document.querySelector('#items-container .ps3-selected'))"),20,'Rapid key presses lost selection');
assert(await run(`(()=>{
 const row=document.querySelector('#items-container .ps3-selected').getBoundingClientRect();
 return row.y>150 && row.bottom<innerHeight-50 && document.activeElement.classList.contains('ps3-selected');
})()`),'Long XMB list scrolled selected row out of view');
await run("togglePS3Options();[...document.querySelectorAll('.ps3-action')].find(button=>button.textContent.includes(t('sortBy'))).click()");
assert(await run("getComputedStyle(document.getElementById('list-sortbar')).display==='flex'"),'Sort options inaccessible');
await run("togglePS3Options();openPS3Category('Albums')");
await new Promise(r=>setTimeout(r,150));
const parentRows=await run("document.querySelectorAll('#items-container .list-item').length");
await run("document.querySelector('#items-container .ps3-selected').click()");
await new Promise(r=>setTimeout(r,450));
assert(await run("navStack.length>1"),'Selected album did not open');
assert(await run(`(()=>{
 const stage=document.getElementById('ps3-detail-stage'),column=stage?.querySelector('.ps3-detail-column');
 return !!stage && document.getElementById('view-music').dataset.ps3Depth==='1'
  && stage.querySelectorAll('.ps3-detail-column').length===1
  && column.classList.contains('is-active')
  && column.querySelectorAll('.ps3-detail-list .list-item').length>0
  && column.querySelector('.ps3-detail-title').textContent.length>0;
})()`),'Album did not open an XMB detail column');
assert.equal(await run("document.querySelectorAll('#items-container .list-item').length"),parentRows,'Detail column replaced its parent list');
await run("backToCategories()");
await new Promise(r=>setTimeout(r,450));
assert.equal(await run("navStack.length"),1);
assert.equal(await run("!!document.getElementById('ps3-detail-stage')"),false,'Back did not restore the category column');
await run("openPS3Category('Artists')");
await new Promise(r=>setTimeout(r,450));
await run("document.querySelector('#items-container .ps3-selected').click()");
await new Promise(r=>setTimeout(r,600));
assert(await run(`(()=>{
 const stage=document.getElementById('ps3-detail-stage'),column=stage?.querySelector('.ps3-detail-column');
 if(!stage||!column)return false;
 const rows=[...column.querySelectorAll('.ps3-detail-list .list-item')];
 const playAll=rows.find(row=>row._ps3Kind==='playAll');
 const albums=rows.filter(row=>row._ps3Kind==='MusicAlbum');
 return !!playAll && playAll.querySelector('.list-item-title').textContent.trim().length>0
  && albums.length>0 && albums.every(row=>{
   const img=row.querySelector('img');
   return !!img && !!img.src && !img.src.includes('default-album-cover');
  });
})()`),'Artist column needs play-all and album artwork');
await run(`(()=>{const rows=[...document.querySelectorAll('#ps3-detail-stage .ps3-detail-list .list-item')];rows.find(row=>row._ps3Kind==='MusicAlbum').click();})()`);
await new Promise(r=>setTimeout(r,500));
assert(await run(`(()=>{
 const stage=document.getElementById('ps3-detail-stage');const columns=[...stage.querySelectorAll('.ps3-detail-column')];
 return document.getElementById('view-music').dataset.ps3Depth==='2' && columns.length===2
  && columns[1].classList.contains('is-active')
  && columns[1].querySelectorAll('.ps3-detail-list .list-item').length>0
  && [...columns[1].querySelectorAll('.ps3-detail-list .list-item')].some(row=>row._ps3Kind==='Audio');
})()`),'Artist album did not open its songs');
await run("ps3ResetDetail(false)");
await new Promise(r=>setTimeout(r,200));
await run("switchTab('playing')");
for(const scene of ['spectrum','wave','particles','original']) {
 await run("setPS3Scene('"+scene+"')");
 assert.equal(await run("document.getElementById('ps3-visualizer').hidden"),scene==='original');
 assert(await run("!audio.paused"),'Scene interrupted playback');
}
await run("setPlayingTheme('modern')");
assert(await run("getComputedStyle(document.getElementById('ps3-background')).display==='none'"));
await run("setPlayingTheme('ps3')");
assert.equal(await run("loadLS('walkman_playing_theme')"),'ps3');
await run("setPS3Color('blue')");
await command('Page.reload');await new Promise(r=>setTimeout(r,900));
assert.equal(await run("document.getElementById('ps3-navigation-sound').checked"),false,'Sound preference lost on reload');
assert.equal(await run("document.querySelector('[data-ps3-color=blue]').getAttribute('aria-pressed')"),'true','Color not restored after reload');
await run("setPlayingTheme('modern')");
assert.equal(await run("getComputedStyle(document.getElementById('ps3-color-settings')).display"),'none','Palette leaked into another theme');
console.log('PASS XMB axes at four sizes, long-list focus, album navigation, sort options, categories, scenes and theme isolation');
ws.close();
} finally {if(chrome)chrome.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
