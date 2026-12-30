// Split "Mi Música" library: on sufficiently landscape screens the themes
// Ericsony, Modern, Classic, Z1 and Media Go keep #category-view as a left
// sidebar while the open section renders on the right (css/shared/library-split.css).
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process'),WebSocket=require('ws'),assert=require('node:assert/strict');
const root=process.env.THEME_WEBAPP_ROOT || path.resolve(__dirname,'../..');
const fileMode = process.env.THEME_TEST_FILE === '1';
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'library-split-evidence-'));console.log('Evidence',artifacts);
const server=http.createServer((q,r)=>{let name=decodeURIComponent(new URL(q.url,'http://local').pathname);if(name==='/'){r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(path.join(root,'index.html')));return;}try{let file=path.join(root,name);r.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':file.endsWith('.css')?'text/css':'application/octet-stream');r.end(fs.readFileSync(file));}catch{r.statusCode=404;r.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let chrome;try{
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'library-split-test-'));
chrome=spawn('/usr/bin/google-chrome',['--headless','--disable-background-timer-throttling','--disable-renderer-backgrounding','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
let tabs=await(await fetch('http://127.0.0.1:'+port+'/json')).json(),ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.once('open',r));let id=0,pending=new Map();ws.on('message',raw=>{let m=JSON.parse(raw);if(m.method==='Runtime.consoleAPICalled')console.log('CONSOLE',JSON.stringify(m.params.args));if(m.method==='Runtime.exceptionThrown')console.error('EXCEPTION',JSON.stringify(m.params.exceptionDetails));if(m.id){pending.get(m.id)(m);pending.delete(m.id);}});
const command=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id:n,method,params}));});
const run=async expression=>{let r=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
const settle=(ms=350)=>new Promise(r=>setTimeout(r,ms));
const screenshot=async name=>{const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,name+'.png'),Buffer.from(shot.data,'base64'))};
const viewport=async(width,height)=>{await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await settle()};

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

console.log('library-split browser test passed. Evidence:',artifacts);
process.exit(0);
}catch(e){console.error(e);process.exit(1);}finally{chrome?.kill();server.close();}})();