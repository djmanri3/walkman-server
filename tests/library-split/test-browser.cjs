// Split "Mi Música" library: on sufficiently landscape screens the themes
// Ericsony, Modern, Classic, Z1 and Media Go keep #category-view as a left
// sidebar while the open section renders on the right (css/shared/library-split.css).
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process'),WebSocket=require('ws'),assert=require('node:assert/strict');
const root=process.env.THEME_WEBAPP_ROOT || path.resolve(__dirname,'../..');
const fileMode = process.env.THEME_TEST_FILE === '1';
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'library-split-evidence-'));console.log('Evidence',artifacts);
const server=http.createServer((q,r)=>{let name=decodeURIComponent(new URL(q.url,'http://local').pathname);if(name==='/Items/grid-track/Images/Primary' && !q.url.includes('maxWidth=')){
 r.setHeader('Content-Type','image/svg+xml');
 r.end('<svg xmlns="http://www.w3.org/2000/svg" width="91" height="91"><rect width="91" height="91" fill="orange"/></svg>');
 return;
}
if(name==='/'){r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(path.join(root,'index.html')));return;}try{let file=path.join(root,name);r.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':file.endsWith('.css')?'text/css':'application/octet-stream');r.end(fs.readFileSync(file));}catch{r.statusCode=404;r.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let chrome;try{
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'library-split-test-'));
chrome=spawn('/usr/bin/google-chrome',['--headless','--disable-background-timer-throttling','--disable-renderer-backgrounding','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
let tabs=await(await fetch('http://127.0.0.1:'+port+'/json')).json(),ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.once('open',r));let id=0,pending=new Map();ws.on('message',raw=>{let m=JSON.parse(raw);if(m.method==='Runtime.consoleAPICalled')console.log('CONSOLE',JSON.stringify(m.params.args));if(m.method==='Runtime.exceptionThrown')console.error('EXCEPTION',JSON.stringify(m.params.exceptionDetails));if(m.id){pending.get(m.id)(m);pending.delete(m.id);}});
const command=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id:n,method,params}));});
const run=async expression=>{let r=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
const settle=(ms=350)=>new Promise(r=>setTimeout(r,ms));
const screenshot=async name=>{const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,name+'.png'),Buffer.from(shot.data,'base64'))};
const viewport=async(width,height)=>{
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 // Allow ResizeObserver and the following layout frame to run even on slow GPUs.
 await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))');
 await settle();
};

await command('Network.enable');
await command('Network.setBlockedURLs',{urls:['https://*']});
await command('Runtime.enable');
await viewport(1280,800);
await command('Page.navigate',{url:fileMode?require('node:url').pathToFileURL(path.join(root,'index.html')).href:'http://127.0.0.1:'+server.address().port+'/'});
for(let i=0;i<400;i++){if(await run("document.readyState==='complete' && typeof loadCategory==='function' && typeof setPlayingTheme==='function' && typeof backToCategories==='function'"))break;await settle(100);}

// Offline local library: three songs, two albums, so loadCategory('Songs')
// renders without touching the network.
await run(`(()=>{
 document.getElementById('emby-modal').style.display='none';
 const cover=color=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="'+color+'"/></svg>');
 embyConfig.serverType='local';
 localTracks=[
  {Id:'ls-1',Name:'First Song',Artists:['Alpha Artist'],Album:'First Album',Type:'Audio',CreateDate:'2026-01-03',coverUrl:cover('#b6bf60')},
  {Id:'ls-2',Name:'Second Song',Artists:['Beta Artist'],Album:'First Album',Type:'Audio',CreateDate:'2026-01-02',coverUrl:cover('#244f6f')},
  {Id:'ls-3',Name:'Third Song',Artists:['Gamma Artist'],Album:'Second Album',Type:'Audio',CreateDate:'2026-01-01',coverUrl:cover('#ac00c8')}
 ];
 localTracks.forEach(t=>{ t.IsLocal=true; t.AlbumArtist=t.Artists[0]; });
 playlist=[...localTracks];
 renderFeaturedAlbums([{Id:'a',Name:'First Album',AlbumArtist:'Alpha Artist',coverUrl:localTracks[0].coverUrl,IsLocal:true}]);
 return true;
})()`);

// Reads the split geometry: which panes are painted, where they sit and
// whether the opened category is highlighted in the sidebar.
const layout=()=>run(`(()=>{
 const cs=getComputedStyle;
 const cat=document.getElementById('category-view'),list=document.getElementById('list-view'),
       grid=document.getElementById('home-grid'),featured=document.getElementById('home-featured'),
       view=document.getElementById('view-music');
 const cr=cat.getBoundingClientRect(),lr=list.getBoundingClientRect();
 return {
  split:document.body.classList.contains('music-split-open'),
  catDisplay:cs(cat).display,listDisplay:cs(list).display,viewDisplay:cs(view).display,
  gridDisplay:cs(grid).display,featuredDisplay:cs(featured).display,
  catRight:Math.round(cr.right),listLeft:Math.round(lr.left),
  catWidth:Math.round(cr.width),listWidth:Math.round(lr.width),
  active:[...document.querySelectorAll('#home-grid .grid-card.music-split-active')].map(c=>c.dataset.category)
 };
})()`);

const checkDock=async theme=>{
 const [cat,mini,list,view]=await run(`['category-view','z1-mini-player','list-view','view-music'].map(id=>{
  const el=document.getElementById(id),r=el.getBoundingClientRect();
  return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,overflow:el.scrollWidth-el.clientWidth};
 })`);
 assert.ok(Math.abs(mini.left-cat.left)<1&&Math.abs(mini.right-cat.right)<1,theme+' mini matches category width');
 assert.ok(Math.abs(mini.top-cat.bottom)<1&&Math.abs(mini.bottom-view.bottom)<1,theme+' mini below categories');
 assert.ok(Math.abs(list.bottom-view.bottom)<1&&mini.overflow<=1,theme+' full-height list and controls fit');
};

const openSection=async theme=>{
 await run(`(async()=>{setPlayingTheme(${JSON.stringify(theme)});switchTab('music');await loadCategory('Songs');return true})()`);
 await settle(500);
};

// 1) The five target themes split on a wide landscape screen: sidebar left,
//    section right, no overlap, slideshow retained, open category highlighted.
for(const theme of ['ericsony','modern','classic','z1','mediago']){
 await openSection(theme);
 const state=await layout();
 assert.equal(state.split,true,theme+': music-split-open should be on');
 assert.equal(state.catDisplay,'block',theme+': sidebar must override the inline display:none');
 assert.equal(state.viewDisplay,'grid',theme+': #view-music should become a two-column grid');
 assert.equal(state.gridDisplay,'grid',theme+': category grid stays visible in the sidebar');
 assert.notEqual(state.featuredDisplay,'none',theme+': the slideshow stays in the navigation pane');
 assert.ok(Math.abs(state.catWidth/(state.catWidth+state.listWidth)-.45)<.003,theme+': expected 45/55');
 const hasMini = ['z1','mediago'].includes(theme);
 assert.equal(await run("document.getElementById('z1-mini-player').getBoundingClientRect().height>0"),hasMini,theme+': mini player visibility');
 assert.equal(await run("document.body.classList.contains('z1-has-mini')"),hasMini,theme+': mini player spacing');
 assert.ok(state.catRight<=state.listLeft+1,theme+`: sidebar (right ${state.catRight}) must not overlap the list (left ${state.listLeft})`);
 assert.ok(state.catWidth<state.listWidth,theme+': sidebar should be narrower than the list pane');
 assert.deepEqual(state.active,['songs'],theme+': the open category should be the only highlighted card');
 if(hasMini)await checkDock(theme);
 assert(await run(`(()=>{
  const [cat,featured,list]=['category-view','home-featured','list-view'].map(id=>document.getElementById(id).getBoundingClientRect());
  return Math.abs(cat.top-list.top)<1 && Math.abs(featured.top-list.top)<1;
 })()`),theme+': visible category and list panels must start at the same height');
 if(theme==='z1')await screenshot('z1-split');
}

// 2) The same state on narrower or portrait screens keeps the classic layout:
//    the media query stops matching and the inline display:none wins again.
await viewport(899,540);
assert.equal((await layout()).split,false);
await viewport(900,540);
await checkDock("mediago");
assert.equal((await layout()).split,true);
await viewport(640,960);
let state=await layout();
assert.equal(state.catDisplay,'none','640x960: sidebar must collapse (below the 900px breakpoint)');
await viewport(800,1000);
state=await layout();
assert.equal(state.catDisplay,'none','800x1000: wide but portrait must not split');
await viewport(700,400);
state=await layout();
assert.equal(state.catDisplay,'none','700x400: landscape but narrow must not split');
await viewport(1280,800);
state=await layout();
assert.equal(state.catDisplay,'block','back to 1280x800: the split returns without resetting navigation');
await screenshot('mediago-resized-back');

// 3) Themes outside the five keep their own layouts while a section is open.
for(const theme of ['music','ps3','walkmanhires']){
 await openSection(theme);
 const state=await layout();
 assert.equal(state.split,false,theme+': split class must stay off');
 assert.equal(state.catDisplay,'none',theme+': sidebar must stay hidden');
}

// 4) Container-only resizing, independent scroll and detail selection.
await openSection('modern');
await viewport(1000,460);
await run(`(async()=>{
 setFeaturedZoom(175);
 const sample=new ArrayBuffer(480044),header=new DataView(sample);
 for(const [offset,str] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
   for(let i=0;i<str.length;i++)header.setUint8(offset+i,str.charCodeAt(i));
 for(const [offset,value] of [[4,480036],[16,16],[24,8000],[28,16000],[40,480000]])header.setUint32(offset,value,true);
 for(const [offset,value] of [[20,1],[22,1],[32,2],[34,16]])header.setUint16(offset,value,true);
 const original=localTracks[0];
 original.objUrl=URL.createObjectURL(new Blob([sample],{type:'audio/wav'}));
 for(let i=0;i<100;i++)localTracks.push({...original,Id:'s'+i,Name:'Track '+i,Album:'Album '+Math.floor(i/2)});
 await loadCategory('Songs');
})()`);
await settle();
await run("document.getElementById('category-view').scrollTop=160;document.getElementById('list-view').scrollTop=340");
await settle();
const scroll=()=>run("['category-view','list-view','view-music'].map(id=>document.getElementById(id).scrollTop)");
assert.deepEqual(await scroll(),[160,340,0]);
await run("document.getElementById('view-music').style.width='850px'");
await settle();
assert.equal((await layout()).split,false);
assert.equal((await scroll())[2],340);
await run("document.getElementById('view-music').style.width=''");
await settle();
assert.deepEqual(await scroll(),[160,340,0]);
await run("document.querySelector('#items-container .list-item:not(.list-item-shuffle)').click()");
await settle(700);
const playback=()=>run("[audio.paused,audio.currentTime,playlistVersion,currentTrackIndex,document.getElementById('view-music').classList.contains('active')]");
const inPlayer=()=>run("document.getElementById('view-playing').classList.contains('active') && !document.getElementById('view-music').classList.contains('active')");
assert(await inPlayer(),'Selecting a song opens Playing in split mode');
await run("switchTab('music')");
await settle();
assert.deepEqual(await scroll(),[160,340,0]);
const playing=await playback();
assert.equal(playing[0],false);assert.equal(playing[4],true);
await viewport(780,1040);
await viewport(1280,800);
const resumed=await playback();
assert.equal(resumed[0],false);assert.ok(resumed[1]>playing[1]);assert.deepEqual(resumed.slice(2),playing.slice(2));
await run("loadCategory('Albums')");
await settle();
await run("document.querySelector('#items-container .list-item:not(.list-item-shuffle)').click()");
await settle();
const detail=()=>run("[navStack.length,document.getElementById('selected-category-title').textContent,subItems?.title]");
const selected=await detail();
assert.equal(selected[0],2);assert.equal(selected[1],selected[2]);
assert.equal(await run("document.querySelectorAll('#category-view .grid-card:not(#home-grid > .grid-card, #fav-view .grid-card)').length"),0);
await viewport(940,1080);
assert.equal((await layout()).split,false);
await viewport(1280,800);
assert.deepEqual(await detail(),selected);
await run("setFeaturedZoom(100)");
await screenshot('album-detail');
await run("document.querySelector('#items-container .list-item:not(.list-item-shuffle)').click()");
assert(await inPlayer(),'Selecting a track from an album opens Playing');
await run("switchTab('music')");
await settle();
assert.deepEqual(await detail(),selected);
await run("backToCategories()");
await settle();
assert.deepEqual((await layout()).active,['albums']);
await run("toggleFeatured()");
assert.equal((await layout()).featuredDisplay,'none');
await run("toggleFeatured()");
assert.notEqual((await layout()).featuredDisplay,'none');

// 5) The same favorites submenu occupies the right pane until we go back.
await openSection('z1');
await run('showFavoritesMenu()');
await settle();
assert.equal((await layout()).split,true);
assert.equal(await run("getComputedStyle(document.getElementById('fav-view')).display"),'block');
await run('backToCategories()');
await settle();
state=await layout();
assert.equal(state.split,false);
assert.equal(state.listDisplay,'none');
assert.equal(state.gridDisplay,'grid');
await screenshot('z1-home');

// Home customization: actual long presses must not open the dragged item.
await openSection('z1');
await run("document.getElementById('category-view').scrollTop=0");
const order=()=>run("[...document.querySelectorAll('#home-grid > *')].map(el=>el.dataset.shortcut||el.dataset.category||'sensme')");
const initial=await order();
assert.deepEqual(initial.slice(0,3),['artists','songs','albums']);
const mediaOrder=['songs','albums','artists',...initial.slice(3)];
const dragTile=async touch=>{
 if(touch)await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await run("document.getElementById('category-view').scrollTop=0");
 await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
 const [a,b]=await run(`[...document.querySelectorAll('#home-grid > *')].slice(0,2).map(el=>{
  const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}
 })`);
 if(touch){
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
 }else await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...a});
 for(let i=0;i<30;i++){
  if(await run("!!document.querySelector('#home-grid .moving')"))break;
  await settle(50);
 }
 assert(await run("!!document.querySelector('#home-grid .moving')"),'Long press starts dragging');
 if(touch){
  await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[b]});
  await settle(80);
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }else{
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...b});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...b});
 }
 await settle(220);
 assert.equal(await run('currentCategory'),'Songs');
 assert(await run(`[...document.querySelectorAll('#home-grid > *')].slice(0,2).every(el=>getComputedStyle(el).order==='0')`),'CSS must respect the new order');
};
await dragTile(false);
assert.deepEqual(await order(),[initial[1],initial[0],...initial.slice(2)]);
await openSection('mediago');
assert.deepEqual(await order(),mediaOrder);
await openSection('z1');
assert.deepEqual(await order(),[initial[1],initial[0],...initial.slice(2)]);
await dragTile(true);
assert.deepEqual(await order(),initial);
await run("localTracks[0].RelativePath='Music/Jazz/one.mp3';folderLibrary=null");
await run("loadFolderView('Music/Jazz',false)");
await run("document.getElementById('home-pin').click()");
assert.equal((await order()).at(-1),'Folder:Music/Jazz');
await run("loadCategory('Artists')");
await run("document.querySelector('#items-container .list-item-more').click();document.getElementById('ctx-shortcut').click()");
assert.match((await order()).at(-1),/^MusicArtist:/);
await run("loadCategory('Albums')");
await run("document.querySelector('#items-container .list-item:not(.list-item-shuffle)').click()");
await settle();
await run("document.getElementById('home-pin').click()");
const pinned=await order();
assert.match(pinned.at(-1),/^MusicAlbum:/);
assert.equal(pinned.length,initial.length+3);
await screenshot('z1-shortcuts');
for(const theme of ['mediago','modern','classic','ericsony','z1']){
 await openSection(theme);
 assert.deepEqual(await order(),theme==='mediago'?mediaOrder:pinned);
 if(theme==='mediago')continue;
 assert(await run(`(async()=>{
  const images=[...document.querySelectorAll('#home-grid .home-shortcut img')];
  await Promise.all(images.map(image=>image.decode()));
  return images.length===2 && images.every(image=>image.naturalWidth && image.src!==thumbnailPlaceholder && image.src!==defaultPlaceholder && image.getBoundingClientRect().width>0);
 })()`),theme+': artist and album shortcuts have visible artwork');
 for(const [index,type] of ['Folder','MusicArtist','MusicAlbum'].entries()){
  await run(`document.querySelectorAll('#home-grid .home-shortcut')[${index}].click()`);
  await settle(140);
  assert.equal(await run('navStack.at(-1).shortcut?.Type'),type);
  assert.equal(await run("document.querySelector('#home-grid .music-split-active')?.dataset.shortcut"),pinned[index+initial.length]);
  assert(await run("!!document.querySelector('#items-container .list-item')"));
 }
}
await viewport(390,844);
await run("document.getElementById('home-pin').click()");
assert.deepEqual(await order(),pinned.slice(0,-1));
await run("backToCategories()");
await settle();
await run("backToCategories()");
await settle();
assert(await run("document.querySelector('#home-grid .home-shortcut').getBoundingClientRect().width>0"));
await run("folderLibrary=null;document.querySelector('#home-grid .home-shortcut').click()");
await settle();
assert.equal(await run("navStack.at(-1)?.path"),'Music/Jazz');
assert.equal(await run("document.getElementById('home-pin').getAttribute('aria-pressed')"),'true');
if(!fileMode){
 // Migrate old IDs, recover a rejected thumbnail, and reuse the artist photo cache.
 assert(await run(`(async()=>{
  const oldFetch=fetchItems,originalConfig=embyConfig;
  embyConfig={serverType:'jellyfin',host:location.origin,userId:'grid-user',libraryId:'test-grid',token:'fake-grid-token'};
  const key='walkman_home_grid:'+musicLibrarySource();
  const portrait=localTracks[2].coverUrl;
  artistImageCache['grid artist']=portrait;
  artistImageCacheExpires['grid artist']=Date.now()+60000;
  saveLS(key,{shortcuts:[{Type:'MusicAlbum',Id:'grid-album',Name:'Grid album'},{Type:'MusicArtist',Id:'grid-artist',Name:'Grid artist'}]});
  fetchItems=async(type,id)=>({Items:id==='grid-album'?[{Id:'grid-track'}]:[]});
  try {
   homeGrid.sync();
   for(let i=0;i<100;i++){
    const [album,artist]=document.querySelectorAll('#home-grid .home-shortcut img');
    if(album?.naturalWidth===91 && artist?.currentSrc===portrait && artist.naturalWidth){
     const saved=loadLS(key);
     return JSON.parse(saved).shortcuts[0].AlbumId==='grid-track'&&!saved.includes('fake-grid-token')&&!saved.includes('data:image');
    }
    await new Promise(resolve=>setTimeout(resolve,30));
   }
   return false;
  }finally{fetchItems=oldFetch;embyConfig=originalConfig;localStorage.removeItem(key);homeGrid.sync()}
 })()`),'Existing shortcuts should recover album and artist images');
}

// Playlists become shortcuts too: pinning one from its row menu adds a tile
// with the playlist artwork, clicking it opens the sortable playlist view,
// and dragging it onto the trash removes the tile and its saved entry while
// the playlist and its tracks stay intact.
await viewport(1280,800);
await run(`(()=>{
 const cover=color=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="'+color+'"/></svg>');
 localTracks.push({Id:'lp-test',Name:'Test Playlist',Type:'Playlist',PlaylistIds:['ls-2','ls-1'],IsLocal:true,coverUrl:cover('#7a4fd0'),SongCount:2});
 return true;
})()`);
await run("loadCategory('Playlists')");
await settle();
assert(await run("!!document.querySelector('#items-container .list-item')"),'The Playlists category lists local playlists');
await run("document.querySelector('#items-container .list-item-more').click()");
await settle();
assert(await run("getComputedStyle(document.getElementById('ctx-shortcut')).display!=='none'"),'Playlist rows offer the shortcut action');
await run("document.getElementById('ctx-shortcut').click()");
await settle();
assert.equal((await order()).at(-1),'Playlist:lp-test');
assert(await run(`(async()=>{
 const img=document.querySelector('#home-grid .home-shortcut[data-shortcut="Playlist:lp-test"] img');
 if(!img)return false;
 await img.decode();
 return img.naturalWidth>0 && img.src===localTracks.find(t=>t.Id==='lp-test').coverUrl;
})()`),'The playlist shortcut tile shows the playlist artwork');
await run(`document.querySelector('#home-grid .home-shortcut[data-shortcut="Playlist:lp-test"]').click()`);
await settle(140);
assert.equal(await run('navStack.at(-1).shortcut?.Type'),'Playlist','A playlist shortcut opens its playlist');
assert.equal(await run("getComputedStyle(document.getElementById('list-sortbar')).display"),'flex','Playlist views stay sortable');
assert.equal(await run("document.querySelectorAll('#items-container .list-item:not(.list-item-shuffle)').length"),2);
assert.equal(await run("document.getElementById('home-pin').hidden"),false,'The open playlist offers the pin button');
assert.equal(await run("document.getElementById('home-pin').getAttribute('aria-pressed')"),'true','The pin reflects the saved playlist shortcut');
assert.equal(await run("document.querySelector('#home-grid .music-split-active')?.dataset.shortcut"),'Playlist:lp-test');
if(!fileMode){
 const saved=await run("JSON.parse(localStorage.getItem('walkman_home_grid:'+musicLibrarySource())||'{}').shortcuts||[]");
 assert(saved.some(entry=>entry.Type==='Playlist'&&entry.Id==='lp-test'&&entry.Name==='Test Playlist'),'The playlist shortcut persists with its identity');
}
await run("backToCategories()");
await settle();
await run("document.getElementById('category-view').scrollTop=0");
// Drag the shortcut onto the corner trash: the tile and its saved entry go
// away for good, but the playlist itself is never touched.
const playlistTile=await run(`(()=>{const r=document.querySelector('#home-grid .home-shortcut[data-shortcut="Playlist:lp-test"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
const corner=await run(`(()=>{const r=document.getElementById('home-grid-tool').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
const categoryBefore=await run('currentCategory');
for(let attempt=0;attempt<2;attempt++){
 await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...playlistTile});
 let moving=false;
 for(let i=0;i<30;i++){ if(await run("!!document.querySelector('#home-grid .moving')")){moving=true;break} await settle(50); }
 if(moving)break;
 await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...playlistTile});
 await settle(120);
}
assert(await run("!!document.querySelector('#home-grid .moving')"),'A playlist tile starts the same drag gesture');
await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...corner});
await settle(80);
await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...corner});
await settle(220);
assert(await run("!document.querySelector('#home-grid .home-shortcut[data-shortcut=\"Playlist:lp-test\"]')"),'Dropping a shortcut on the trash removes the tile');
assert.equal(await run('currentCategory'),categoryBefore,'Dropping on the trash must not navigate');
assert.equal(await run("document.getElementById('home-grid-tool').classList.contains('show')"),false,'The trash hides after the drop');
assert(await run("document.getElementById('context-toast').classList.contains('show')"),'Removing a shortcut confirms with a toast');
if(!fileMode){
 const saved=await run("JSON.parse(localStorage.getItem('walkman_home_grid:'+musicLibrarySource())||'{}').shortcuts||[]");
 assert(!saved.some(entry=>entry.Type==='Playlist'),'The removed playlist shortcut is gone from storage');
}
// The playlist keeps its content: the entry and both of its tracks survive.
await run("loadCategory('Playlists')");
await settle();
assert(await run("localTracks.find(t=>t.Id==='lp-test')?.PlaylistIds?.length===2"),'Removing a shortcut never deletes the playlist');
assert(await run("document.querySelectorAll('#items-container .list-item').length>0"),'The playlist still renders after its shortcut was removed');
await run('backToCategories()');
await settle();
await run("localTracks=localTracks.filter(t=>t.Id!=='lp-test')");

// 6) Hide items by dragging them onto the trash icon anchored to the featured
//    artwork corner, re-enable them from the gear menu, and keep both the
//    visibility and the order persisted. Hiding never removes the data.
await viewport(1280,800);
await openSection('z1');
await run("document.getElementById('category-view').scrollTop=0");
const toolPoint=()=>run("(()=>{const r=document.getElementById('home-grid-tool').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
const tilePoint=key=>run(`(()=>{const r=document.querySelector('#home-grid [data-category="${key}"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
const itemPoint=()=>run("(()=>{const r=document.querySelector('.home-grid-menu-item').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
const visibleKeys=()=>run("[...document.querySelectorAll('#home-grid > *')].filter(el=>getComputedStyle(el).display!=='none').map(el=>el.dataset.shortcut||el.dataset.category||'sensme')");
const savedGrid=()=>run("(()=>{try{return JSON.parse(localStorage.getItem('walkman_home_grid:'+musicLibrarySource()))}catch{return null}})()");
const waitMoving=async()=>{for(let i=0;i<30;i++){if(await run("!!document.querySelector('#home-grid .moving')"))return true;await settle(50)}return false};
const pressTile=async key=>{
 // A stray blur (focus churn) cancels a gesture, so give the press one retry.
 for(let attempt=0;attempt<2;attempt++){
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...await tilePoint(key)});
  if(await waitMoving())return;
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...await tilePoint(key)});
  await settle(120);
 }
 assert(false,'Long press starts dragging');
};
const holdTile=async key=>{
 await pressTile(key);
 await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...await tilePoint(key)});
 await settle(150);
};

// A hold without movement shows the gear and must not open the dragged item.
await holdTile('songs');
assert(await run("document.getElementById('home-grid-tool').classList.contains('show')"),'A hold shows the corner tool');
assert(await run("document.getElementById('home-grid-tool').classList.contains('mode-gear')"),'A hold shows the gear icon');
assert.equal(await run('currentCategory'),'Songs','A plain hold must not open the dragged item');
// The gear opens the menu of hidden items, which is empty right now.
const gear=await toolPoint();
await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...gear});
await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...gear});
await settle(150);
assert(await run("document.getElementById('home-grid-menu').classList.contains('open')"),'The gear opens the hidden items menu');
assert(await run("!!document.querySelector('.home-grid-menu-empty')"),'With nothing hidden the menu says everything is visible');
assert.equal(await run("getComputedStyle(document.getElementById('home-grid-tool')).pointerEvents"),'none','The gear goes inert while its menu is open');
// A press anywhere else closes the menu (the sidebar background, not the mini player).
await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x:10,y:400});
await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:10,y:400});
await settle(120);
assert.equal(await run("document.getElementById('home-grid-menu').classList.contains('open')"),false,'Pressing outside closes the menu');

// Dragging an item onto the trash hides it; the tile and its data stay.
const songsTitle=await run("document.querySelector('#home-grid [data-category=\"songs\"] .grid-card-title').textContent");
const visibleBefore=await visibleKeys();
await pressTile('songs');
const trash=await toolPoint();
await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...trash});
await settle(80);
assert(await run("document.getElementById('home-grid-tool').classList.contains('mode-trash')"),'Dragging turns the corner icon into a trash');
assert(await run("document.getElementById('home-grid-tool').classList.contains('armed')"),'Hovering the trash arms the drop target');
await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...trash});
await settle(200);
assert(await run("document.querySelector('#home-grid [data-category=\"songs\"]').classList.contains('home-hidden')"),'Dropping on the trash hides the item');
assert.equal(await run("getComputedStyle(document.querySelector('#home-grid [data-category=\"songs\"]')).display"),'none','A hidden tile leaves the layout');
assert.equal(await run('currentCategory'),'Songs','Dropping on the trash must not navigate');
assert.equal(await run("document.getElementById('home-grid-tool').classList.contains('show')"),false,'The trash hides after the drop');
assert(await run("document.getElementById('context-toast').classList.contains('show')"),'Hiding confirms with a toast');
assert.equal(await run("document.querySelector('#home-grid [data-category=\"songs\"] .grid-card-title').textContent"),songsTitle,'The hidden tile keeps its label');
assert(await run("document.querySelector('#home-grid [data-category=\"songs\"]').isConnected"),'Hiding does not remove the tile from the document');
assert.deepEqual(await order(),visibleBefore,'The order keeps the hidden tile in place');
const savedHidden=await savedGrid();
if(!fileMode)assert.deepEqual(savedHidden.hidden,['songs'],'Hidden state is persisted');
// The hidden item keeps its content: Songs still renders its tracks.
await run("loadCategory('Songs')");
await settle();
assert(await run("document.querySelectorAll('#items-container .list-item').length>0"),'Hidden Songs still renders its tracks');
await run('backToCategories()');
await settle();

// The gear menu re-enables the hidden item in its saved position.
await holdTile('albums');
const gear2=await toolPoint();
await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...gear2});
await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...gear2});
await settle(150);
assert.equal(await run("document.querySelectorAll('.home-grid-menu-item').length"),1,'The menu lists the hidden item');
assert.equal(await run("document.querySelector('.home-grid-menu-item .material-icons').textContent"),'music_note','Menu entries use the item icon');
const item=await itemPoint();
await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...item});
await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...item});
await settle(150);
assert.equal(await run("document.querySelector('#home-grid [data-category=\"songs\"]').classList.contains('home-hidden')"),false,'The menu re-enables the hidden item');
assert.equal(await run("getComputedStyle(document.querySelector('#home-grid [data-category=\"songs\"]')).display"),'flex','A restored tile returns to the layout');
assert.equal(await run("document.getElementById('home-grid-menu').classList.contains('open')"),false,'Restoring closes the menu');
assert.deepEqual(await visibleKeys(),visibleBefore,'The restored item returns to its saved position');
const savedHidden2=await savedGrid();
if(!fileMode)assert.deepEqual(savedHidden2.hidden,[],'Restoring clears the persisted hidden state');

// Touch works the same way: a touch hold shows the gear, a touch drag hides.
await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
const artists=await tilePoint('artists');
await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[artists]});
assert(await waitMoving(),'A touch hold starts the same gesture');
const trash2=await toolPoint();
await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[trash2]});
await settle(80);
await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await settle(200);
assert(await run("document.querySelector('#home-grid [data-category=\"artists\"]').classList.contains('home-hidden')"),'A touch drag hides the item too');
const holdTile2=await tilePoint('albums');
await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[holdTile2]});
await waitMoving();
await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await settle(150);
assert(await run("document.getElementById('home-grid-tool').classList.contains('mode-gear')"),'A touch hold shows the gear');
const gear3=await toolPoint();
await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[gear3]});
await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await settle(150);
assert(await run("document.getElementById('home-grid-menu').classList.contains('open')"),'A touch tap on the gear opens the menu');
const item2=await itemPoint();
await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[item2]});
await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await settle(150);
assert.equal(await run("document.querySelector('#home-grid [data-category=\"artists\"]').classList.contains('home-hidden')"),false,'A touch tap re-enables the hidden item');
await command('Emulation.setTouchEmulationEnabled',{enabled:false});

if(!fileMode){
 // Hide one more item, reload the page, and both state come back.
 await pressTile('playlists');
 const trash3=await toolPoint();
 await command('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...trash3});
 await settle(80);
 await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...trash3});
 await settle(200);
 assert(await run("document.querySelector('#home-grid [data-category=\"playlists\"]').classList.contains('home-hidden')"),'Playlists hidden before the reload');
 const orderBefore=await order();
 await command('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 for(let i=0;i<400;i++){if(await run("document.readyState==='complete' && typeof loadCategory==='function' && typeof setPlayingTheme==='function' && typeof backToCategories==='function'"))break;await settle(100);}
 await viewport(1280,800);
 await run(`(()=>{
  document.getElementById('emby-modal').style.display='none';
  const cover=color=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="'+color+'"/></svg>');
  embyConfig.serverType='local';
  localTracks=[
   {Id:'ls-1',Name:'First Song',Artists:['Alpha Artist'],Album:'First Album',Type:'Audio',CreateDate:'2026-01-03',coverUrl:cover('#b6bf60')},
   {Id:'ls-2',Name:'Second Song',Artists:['Beta Artist'],Album:'First Album',Type:'Audio',CreateDate:'2026-01-02',coverUrl:cover('#244f6f')},
   {Id:'ls-3',Name:'Third Song',Artists:['Gamma Artist'],Album:'Second Album',Type:'Audio',CreateDate:'2026-01-01',coverUrl:cover('#ac00c8')}
  ];
  localTracks.forEach(t=>{ t.IsLocal=true; t.AlbumArtist=t.Artists[0]; });
  playlist=[...localTracks];
  renderFeaturedAlbums([{Id:'a',Name:'First Album',AlbumArtist:'Alpha Artist',coverUrl:localTracks[0].coverUrl,IsLocal:true}]);
  return true;
})()`);
 await openSection('z1');
 assert.equal(await run("getComputedStyle(document.querySelector('#home-grid [data-category=\"playlists\"]')).display"),'none','Hidden state survives a reload');
 assert.deepEqual(await order(),orderBefore,'The saved order survives a reload');
 assert.deepEqual(await visibleKeys(),orderBefore.filter(key=>key!=='playlists'),'Only the hidden tile is missing after the reload');
}
console.log('PASS home grid drag, shortcuts, theme isolation, removal, hide and restore');

console.log('library-split browser test passed. Evidence:',artifacts);
process.exit(0);
}catch(e){console.error(e);process.exit(1);}finally{chrome?.kill();server.close();}})();