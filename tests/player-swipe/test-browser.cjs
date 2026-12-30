const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process'),WebSocket=require('ws'),assert=require('node:assert/strict');
const root=process.env.THEME_WEBAPP_ROOT || path.resolve(__dirname,'../..');
const fileMode = process.env.THEME_TEST_FILE === '1';
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'player-swipe-evidence-'));console.log('Evidence',artifacts);
const server=http.createServer((q,r)=>{let name=decodeURIComponent(new URL(q.url,'http://local').pathname);
 if(name==='/slow-cover.svg'){
  r.setHeader('Content-Type','image/svg+xml');
  setTimeout(()=>r.end('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="orange"/></svg>'),900);
  return;
 }
 if(name==='/'){r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(path.join(root,'index.html')));return;}try{let file=path.join(root,name);r.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');r.end(fs.readFileSync(file));}catch{r.statusCode=404;r.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let chrome;try{
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'player-swipe-test-'));
chrome=spawn('/usr/bin/google-chrome',['--headless','--disable-background-timer-throttling','--disable-renderer-backgrounding','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
let tabs=await(await fetch('http://127.0.0.1:'+port+'/json')).json(),ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.once('open',r));let id=0,pending=new Map();ws.on('message',raw=>{let m=JSON.parse(raw);if(m.method==='Runtime.consoleAPICalled')console.log('CONSOLE',JSON.stringify(m.params.args));if(m.method==='Runtime.exceptionThrown')console.error('EXCEPTION',JSON.stringify(m.params.exceptionDetails));if(m.id){pending.get(m.id)(m);pending.delete(m.id);}});
const command=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id:n,method,params}));});
const run=async expression=>{let r=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
await command('Runtime.enable');await command('Emulation.setDeviceMetricsOverride',{width:1900,height:700,deviceScaleFactor:1,mobile:false});
await command('Page.navigate',{url:fileMode?require('node:url').pathToFileURL(path.join(root,'index.html')).href:'http://127.0.0.1:'+server.address().port+'/'});

for(let i=0;i<400;i++){if(await run("document.readyState!=='loading' && typeof setMediaSessionPlayback==='function' && typeof audio!=='undefined'"))break;await new Promise(r=>setTimeout(r,100));}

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

await run('audio.play()');
await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const center=()=>run("(()=>{const r=document.getElementById('card-current').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
async function drag(dx,dy=0,{cancel=false,start,verifyMotion=false}={}) {
 const initialIndex=await run('currentTrackIndex');
 const p=start||await center();
 await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y,id:0}]});
 for(let i=1;i<=6;i++){
  await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+dx*i/6,y:p.y+dy*i/6,id:0}]});
  await wait(20);
 }
 if(verifyMotion) {
  assert.equal(await run('currentTrackIndex'),initialIndex,'Track changed before releasing the cover');
  assert.equal(await run("document.querySelectorAll('.album-swipe-layer').length"),1,'No live swipe preview');
  const geometry=await run(`(()=>{
   const real=document.getElementById('card-current').getBoundingClientRect();
   const copies=[...document.querySelectorAll('.album-swipe-layer .swipe-card')];
   const element=copies.find(c=>c.querySelector('img').src===playlist[currentTrackIndex].coverUrl);
   const copy=element.getBoundingClientRect();
   const incoming=copies.find(c=>c.querySelector('img').src===playlist[currentTrackIndex+${dx<0?1:-1}].coverUrl).getBoundingClientRect();
   return {theme:document.getElementById('view-playing').dataset.theme,realX:real.x,copyX:copy.x,
    centerDelta:copy.x+copy.width/2-real.x-real.width/2,realWidth:real.width,incomingWidth:incoming.width,
    rotation:new DOMMatrix(getComputedStyle(element).transform).b,
    frontOpacity:Number(getComputedStyle(copies.sort((a,b)=>{
     const r=a.getBoundingClientRect(),s=b.getBoundingClientRect(),center=real.x+real.width/2;
     return Math.abs(r.x+r.width/2-center)-Math.abs(s.x+s.width/2-center);
    })[0]).opacity)};
  })()`);
  assert(Math.abs(geometry.realX-geometry.copyX)>30,'Cover does not follow the finger');
  if(geometry.theme==='modern') {
   assert(await run("[...document.querySelectorAll('.album-swipe-layer .swipe-card')].every(card=>[0,1].includes(Number(getComputedStyle(card).opacity)))"),'Modern swipe covers must not be translucent');
   assert(Math.abs(geometry.centerDelta-dx)<3,'Modern cover does not move with the finger');
   assert(Math.abs(geometry.rotation)<0.001,'Modern cover tilts during swipe');
   assert.equal(geometry.frontOpacity,1,'The front cover should not show other artwork through it');
   assert(geometry.incomingWidth>geometry.realWidth*.84&&geometry.incomingWidth<geometry.realWidth,'Incoming Modern cover does not grow from its side slot');
  }
  const png=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,geometry.theme+'-drag-'+initialIndex+'-'+(dx<0?'left':'right')+'.png'),Buffer.from(png.data,'base64'));
 }
 await command('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
 await wait(700);
}
// Modern cover count: real geometry, persistence, resize, clicks and swipes.
const originalQueue=await run('playlist.map(track=>({...track}))');
await command('Emulation.setDeviceMetricsOverride',{width:1900,height:700,deviceScaleFactor:1,mobile:false});
await run("playlist=Array.from({length:61},(_,i)=>({...playlist[i%3],Id:'cover-'+i,Name:'Cover '+i}));playTrack(30,true);setPlayingTheme('modern');setCarouselZoom(55)");
await wait(700);
const maximum=await run('modernCoverLayout().max');
assert(maximum>=5,'Wide screen must allow more than three covers');
await run('setModernCoverCount(2)');
assert.equal(await run('Number(document.getElementById("modern-cover-count").value)'),3);
await run('setModernCoverCount(4)');
assert.equal(await run('Number(document.getElementById("modern-cover-count").value)'),5,'Counts must increase in pairs');
assert.equal(await run('document.querySelectorAll(".modern-extra").length'),2,'Each step must add one cover on each side');
await run('setModernCoverCount(999)');await wait(700);
assert.equal(await run('Number(loadLS("walkman_modern_cover_count"))'),maximum,'Count must clamp to screen capacity');
assert.equal(await run('document.querySelectorAll(".modern-extra").length'),maximum-3);
assert(await run("[...document.querySelectorAll('#view-playing .art-card')].every(card=>Number(getComputedStyle(card).opacity)===1)"),'All Modern covers must be opaque');
await run("switchTab('music');setModernCoverCount(4)");
assert.equal(await run('Number(document.getElementById("modern-cover-count").max)'),maximum,'Settings must measure the player from the library');
assert.equal(await run('Number(document.getElementById("modern-cover-count").value)'),5);
assert.equal(await run('document.getElementById("view-playing").classList.contains("active")'),false,'Measurement must keep the selected tab');
await run("switchTab('playing');setModernCoverCount(999)");await wait(700);
const expandedShot=await command('Page.captureScreenshot',{format:'png'});
fs.writeFileSync(path.join(artifacts,'modern-expanded.png'),Buffer.from(expandedShot.data,'base64'));

assert(await run(`(()=>{
 const root=document.querySelector('#view-playing .carousel-container').getBoundingClientRect();
 return [...document.querySelectorAll('.modern-extra')].every(card=>{const r=card.getBoundingClientRect();return r.left>=root.left-1&&r.right<=root.right+1});
})()`),'Additional covers must fit inside the carousel');
assert(await run(`(()=>{
 const center=document.getElementById('card-current').getBoundingClientRect().width;
 const near=document.getElementById('card-next').getBoundingClientRect().width;
 const cards=[...document.querySelectorAll('.modern-extra')].filter(card=>Number(card.dataset.modernSlot)>0)
  .sort((a,b)=>Number(a.dataset.modernSlot)-Number(b.dataset.modernSlot));
 let previous=near;
 return center>near && cards.every(card=>{
  const width=card.getBoundingClientRect().width;
  const smaller=width<previous;
  previous=width;
  return smaller;
 });
})()`),'Modern covers must get progressively smaller away from the center');
await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await run('setCarouselZoom(100)');await wait(700);
assert.equal(await run('Number(document.getElementById("modern-cover-count").max)'),3);
assert.equal(await run('document.querySelectorAll(".modern-extra").length'),0);
assert.equal(await run('Number(loadLS("walkman_modern_cover_count"))'),maximum,'Resize must retain preferred count');
await command('Emulation.setDeviceMetricsOverride',{width:1900,height:700,deviceScaleFactor:1,mobile:false});
await run('setCarouselZoom(55)');await wait(700);
assert.equal(await run('document.querySelectorAll(".modern-extra").length'),maximum-3,'Count must recover on a larger screen');
// Button changes must move every sleeve and meet the settled layout exactly.
for (const [theme,count] of [['classic'],['z1'],['mediago'],['modern',3],['modern',5],['modern',7]]) {
 await run(`setPlayingTheme('${theme}');playTrack(30,true)`);
 await wait(700);
 for (const step of [1,-1,3]) {
  const animation=await run(`(async()=>{
   if ('${theme}'==='modern') setModernCoverCount(${count});playTrack(30,true);
   const sample=()=>[...document.querySelectorAll('.album-swipe-layer .swipe-card')].map(card=>{
    const r=card.getBoundingClientRect();return {index:Number(card.dataset.trackIndex),x:r.x+r.width/2,width:r.width,opacity:Number(getComputedStyle(card).opacity)};
   });
   playTrack(30+${step});
   const frames=[sample()];
   await new Promise(resolve=>{
    const tick=()=>{const cards=sample();if(cards.length){frames.push(cards);requestAnimationFrame(tick);}else resolve()};
    requestAnimationFrame(tick);
   });
   const settled=[...document.querySelectorAll('#view-playing .carousel-container > .art-card')].filter(card=>getComputedStyle(card).display!=='none').map(card=>{
    const stacked=['classic','z1'].includes('${theme}');
    const slot=Number(card.dataset.modernSlot||card.dataset.mediaGoSlot)||
     (card.id==='card-prev'?(stacked?1:-1):card.id==='card-next'?(stacked?2:1):0);
    const r=card.getBoundingClientRect();return {index:currentTrackIndex+slot,x:r.x+r.width/2,width:r.width};
   });
   return {frames,settled};
  })()`);
  assert(animation.frames.length>3,'Button change must animate rather than jump');
  const first=animation.frames[0],mid=animation.frames[Math.floor(animation.frames.length/2)],last=animation.frames.at(-1);
  if(theme==='modern' && step===1) {
   const front=first.find(card=>card.index===30);
   for(const cards of animation.frames) {
    const current=cards.find(card=>card.index===30);
    const distance=(front.x-current.x)/(.58*front.width);
    assert(Math.abs(current.width-front.width*.82**distance)<1,'Modern must shrink continuously along its original path');
   }
  }
  if(theme!=='modern' && step===1) {
   const front=first.find(card=>card.index===30),next=first.find(card=>card.index===31);
   assert(animation.frames.some(cards=>{
    const outgoing=cards.find(card=>card.index===30),incoming=cards.find(card=>card.index===31);
    return outgoing.x<front.x-front.width*.1&&outgoing.width>front.width*.94&&incoming.width>next.width;
   }),theme+' must slide the front cover left at full size while enlarging the next');
  }
  if(theme==='modern') for(const initial of first) {
   const moved=mid.find(card=>card.index===initial.index);
   assert(Math.sign(moved.x-initial.x)===-Math.sign(step),'Every cover must move in the direction of the song change');
   assert.equal(moved.opacity,1,'Moving covers must remain opaque');
  }
  for(const card of animation.settled) {
   const previous=last.find(copy=>copy.index===card.index);
   assert(previous,'Destination cover must participate in the animation');
   assert(Math.abs(previous.x-card.x)<2&&Math.abs(previous.width-card.width)<2,'Cover jumps when animation ends '+JSON.stringify({previous,card,theme,count,step}));
  }
 }
}
assert(await run(`(async()=>{
 setModernCoverCount(7);playTrack(30,true);playTrack(31);
 await new Promise(resolve=>setTimeout(resolve,100));
 const positions=()=>new Map([...document.querySelectorAll('.album-swipe-layer .swipe-card')].map(card=>{
  const r=card.getBoundingClientRect();return [card.dataset.trackIndex,{x:r.x,width:r.width}];
 }));
 const before=positions();playTrack(32);const after=positions();
 return [...before].every(([index,r])=>after.has(index)&&Math.abs(after.get(index).x-r.x)<1&&Math.abs(after.get(index).width-r.width)<1);
})()`),'A second button press must continue from the current animation positions');
await run('playTrack(30,true);playTrack(31);playTrack(32);playTrack(33)');
await wait(700);
assert.equal(await run('currentTrackIndex'),33,'Rapid changes must keep the latest song');
assert.equal(await run('document.querySelectorAll(".album-swipe-layer").length'),0,'Rapid changes must clean up animation');
assert(await run('document.getElementById("img-current").src===playlist[33].coverUrl'),'An old animation must not restore stale artwork');
await run('setModernCoverCount(999);playTrack(30,true)');
console.log('PASS Classic, Z1, Media Go and Modern (3/5/7 covers) button animations, forward/backward/jumps, final geometry and rapid changes');
await drag(-75);assert.equal(await run('currentTrackIndex'),31,'Expanded Modern swipe must advance once');
await drag(75);assert.equal(await run('currentTrackIndex'),30,'Expanded Modern swipe must go back');
const target=await run('currentTrackIndex+Number(document.querySelector(".modern-extra").dataset.modernSlot)');
await run('document.querySelector(".modern-extra").click()');await wait(700);
assert.equal(await run('currentTrackIndex'),target,'Extra cover must play its own queue entry');
await run('playTrack(60,true)');
assert(await run('[...document.querySelectorAll(".modern-extra")].every(card=>Number(card.dataset.modernSlot)<0)'),'Missing queue entries must be hidden');
await run("setPlayingTheme('classic')");
assert.equal(await run('document.querySelectorAll(".modern-extra").length'),0);
assert.equal(await run('getComputedStyle(document.getElementById("modern-cover-settings")).display'),'none');
await run(`playlist=${JSON.stringify(originalQueue)};setPlayingTheme('modern');setModernCoverCount(3);setCarouselZoom(100);playTrack(0,true)`);
await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await wait(700);
console.log('PASS Modern count minimum/maximum, steps of two, geometry, resize persistence, expanded swipes, clicks and theme isolation');
for(const theme of ['modern','classic','mediago','z1']) {
 await run(`setPlayingTheme('${theme}');playTrack(0)`);await wait(700);
 await drag(-110,0,{verifyMotion:true});
 assert.equal(await run('currentTrackIndex'),1,theme+' left swipe must advance exactly once');
 if(theme==='z1') assert(await run("document.getElementById('img-prev').src===playlist[2].coverUrl&&document.getElementById('card-next').style.display==='none'"),'Z1 swipe must keep only upcoming artwork');
 assert.equal(await run("document.getElementById('album-actions-overlay').classList.contains('open')"),false,'Swipe also opened the album menu');
 await drag(110,0,{verifyMotion:true});assert.equal(await run('currentTrackIndex'),0,theme+' right swipe must go back');
 await drag(0,-70);assert.equal(await run('currentTrackIndex'),0,'Vertical scrolling changed songs');
 await drag(-25);assert.equal(await run('currentTrackIndex'),0,'Short swipe should spring back');
 assert.equal(await run("document.querySelectorAll('.album-swipe-layer').length"),0,'Short swipe did not clean up');
 await drag(-30,0,{cancel:true});assert.equal(await run('currentTrackIndex'),0,'Canceled gesture changed songs');
 // Small finger movement is still a tap and must open the album actions.
 await drag(3);
 assert(await run("document.getElementById('album-actions-overlay').classList.contains('open')"),'Tap no longer opens album menu');
 await run('closeAlbumActionsMenu()');
 // Swiping on an exposed upcoming cover must not also activate its click.
 const edge=await run("(()=>{const current=document.getElementById('card-current').getBoundingClientRect();return {x:current.right+10,y:current.y+current.height/2}})()");
 await drag(-110,0,{start:edge});
 assert.equal(await run('currentTrackIndex'),1,'Side-cover swipe activated more than one song');
 assert(await run('!audio.paused'));
 assert.equal(await run("document.querySelectorAll('.album-swipe-layer').length"),0,'Preview not cleaned up');
 console.log('PASS',theme,'touch swipes, vertical scroll, cancel, tap and side-cover click suppression');
}
await run("(async()=>{playlist.push({...playlist[2],Id:'fourth-song',Name:'Fourth song',coverUrl:playlist[1].coverUrl});playTrack(1);await audio.play()})()");
assert(await run("document.getElementById('img-prev').src===playlist[2].coverUrl&&document.getElementById('img-next').src===playlist[3].coverUrl"),'Z1 must exclude the previous track in the middle of the queue');
assert(await run("(()=>{const a=document.getElementById('card-current').getBoundingClientRect(),b=document.getElementById('card-prev').getBoundingClientRect(),c=document.getElementById('card-next').getBoundingClientRect();return b.left>a.left&&b.right>a.right&&c.right>b.right})()"),'Z1 upcoming covers must form a visible stack to the right');
await run("(async()=>{document.getElementById('card-next').click();await audio.play()})()");
assert.equal(await run('currentTrackIndex'),3);
assert(await run("document.getElementById('card-prev').style.display==='none'&&document.getElementById('card-next').style.display==='none'"),'Z1 must hide missing covers at the queue end');
await run("(async()=>{playlist.pop();playTrack(0);await audio.play()})()");
console.log('PASS Z1 two upcoming covers, perspective stack, click targets and end-of-queue cleanup');
await run('repeatMode=0;playTrack(0)');await wait(700);
await drag(110);assert.equal(await run('currentTrackIndex'),0,'Previous swipe exceeded queue start');
await run('playTrack(2)');await wait(700);
await drag(-110);assert.equal(await run('currentTrackIndex'),2,'Next swipe exceeded queue end');
await run('repeatMode=1');await drag(-110);assert.equal(await run('currentTrackIndex'),0,'Swipe should respect repeat-all');
// Lyrics must keep their own scrolling and selection behavior.
await run("document.getElementById('view-lyrics').classList.add('active')");
await drag(-110);assert.equal(await run('currentTrackIndex'),0,'Lyrics gesture changed songs');
await run("document.getElementById('view-lyrics').classList.remove('active')");
console.log('PASS queue boundaries, repeat and lyrics isolation');
if(!fileMode) {
 for(const theme of ['modern','classic','z1','mediago','music','ericsony','walkmanhires','ps3']) {
  const state=await run(`(async()=>{
   setPlayingTheme('${theme}');
   playlist[1]={...playlist[1],coverUrl:location.origin+'/slow-cover.svg?${theme}'};
   playTrack(0,true);
   const row=document.querySelector('#queue-list-container .queue-item');
   const cover=document.getElementById('${theme}'==='ps3'?'ps3-player-cover':'img-current');
   const ready=async index=>{
    const url=new URL(playlist[index].coverUrl,document.baseURI).href;
    for(let i=0;i<150;i++){
     if(cover.currentSrc===url&&cover.complete&&cover.naturalWidth&&!cover.style.opacity)return true;
     await new Promise(resolve=>setTimeout(resolve,20));
    }
    return false;
   };
   if(!await ready(0))throw Error('${theme} initial artwork unavailable');
   playTrack(1);
   const active=row===document.querySelector('#queue-list-container .queue-item')&&row.nextElementSibling.classList.contains('active');
   const visible=img=>img.naturalWidth>0||getComputedStyle(img).backgroundImage!=='none';
   const incoming=document.querySelector('.swipe-card[data-track-index="1"] img')||cover;
   const preview=visible(incoming);
   await new Promise(resolve=>setTimeout(resolve,560));
   const pending=visible(cover)&&(incoming===cover||cover.parentElement.style.backgroundImage.includes('default-album-cover-small'));
   return {active,preview,pending,loaded:await ready(1)};
  })()`);
  assert.deepEqual(state,{active:true,preview:true,pending:true,loaded:true},theme+' must retain artwork and queue rows while loading');
 }
 console.log('PASS slow artwork, final cover and queue reuse in all eight themes');
}
ws.close();}finally{chrome?.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1});
