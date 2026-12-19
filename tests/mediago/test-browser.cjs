const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process'),WebSocket=require('ws'),assert=require('node:assert/strict');
const root=process.env.THEME_WEBAPP_ROOT || path.resolve(__dirname,'../..');
const fileMode = process.env.THEME_TEST_FILE === '1';
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'media-go-evidence-'));console.log('Evidence',artifacts);
const server=http.createServer((q,r)=>{let name=decodeURIComponent(new URL(q.url,'http://local').pathname);if(name==='/'){r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(path.join(root,'index.html')));return;}try{let file=path.join(root,name);r.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');r.end(fs.readFileSync(file));}catch{r.statusCode=404;r.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let chrome;try{
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'media-go-test-'));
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
 playlist=['#5c577e','#6778a4','#244f6f','#ba7466','#72876e'].map((color,i)=>({Id:'theme-'+i,Name:['First song','Second song','Midnight Drive','Fourth song','Last song'][i],Artists:['Jason Ross, Dia Frampton'],Album:'After Hours',AlbumArtist:'Neon Coast',Type:'Audio',RunTimeTicks:2680000000,IsLocal:true,coverUrl:cover(color),objUrl:audio.src}));
 currentTrackIndex=0;playTrack(0);return true;
})()`);
await new Promise(r=>setTimeout(r,500));
const errors=[];
ws.on('message', raw => {const m=JSON.parse(raw);if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails);});
await run("localTracks=playlist.slice();embyConfig.serverType='local';setLang('es');setPlayingTheme('mediago');playTrack(2)");
const screenshot=async name=>{const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,name+'.png'),Buffer.from(shot.data,'base64'));};
await new Promise(r=>setTimeout(r,700));
assert.equal(await run("document.body.dataset.theme"),'mediago');
assert.equal(await run("loadLS('walkman_playing_theme')"),'mediago');
assert.equal(await run("document.querySelector('[data-playing-theme=mediago]').getAttribute('aria-pressed')"),'true');
assert.equal(await run("document.querySelectorAll('.media-go-far').length"),2);
assert.equal(await run("document.querySelectorAll('.media-go-queue-track').length"),3);
assert.equal(await run("document.querySelector('.media-go-queue-track[aria-current=true] .media-go-track-name').textContent"),'Midnight Drive');
assert.equal(await run("document.querySelector('.media-go-track-duration').textContent"),'04:28');
assert(await run('!audio.paused'));
assert.equal(await run("getComputedStyle(document.getElementById('volume-bar')).visibility"),'visible');
for(const [width,height] of [[1440,900],[1280,720],[1024,768],[800,600],[844,390],[768,1024],[760,900],[640,900],[390,844],[320,640]]) {
  await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
  await new Promise(r=>setTimeout(r,700));
  const layout=await run(`(()=>{
    const rect=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
    return {art:rect('#card-current'),title:rect('#track-title'),controls:rect('.controls'),progress:rect('#progress-bar'),volume:rect('#volume-bar'),nav:rect('#media-go-navigation'),scroll:document.body.scrollWidth};
  })()`);
  assert(layout.scroll<=width+1,'Page overflow at '+width);
  for(const name of ['art','title','controls','progress','volume','nav']) {
    const box=layout[name];assert(box.width>0,name+' hidden at '+width);
    assert(box.x>=-1 && box.right<=width+1,name+' outside viewport at '+width+': '+JSON.stringify(box));
    assert(box.y>=0,name+' above viewport at '+width);
  }
  if(width>760) {
    assert(layout.art.right<=layout.title.x, 'Artwork overlaps metadata at '+width);
    assert(layout.controls.bottom<=height+1,'Controls below desktop viewport at '+width);
    assert(layout.title.bottom<=layout.controls.y,'Metadata overlaps transport at '+width);
  } else {
    assert(layout.art.bottom<=layout.title.y,'Artwork overlaps mobile metadata at '+width);
    await run("document.querySelector('#view-playing .controls-wrapper').scrollIntoView({block:'end'})");
    assert(await run("(()=>{const r=document.querySelector('#view-playing .controls-wrapper').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1})()"),'Mobile controls unreachable at '+width);
  }
  await screenshot('playing-'+width+'x'+height);
  await run("document.getElementById('view-playing').scrollTop=0");
  console.log('PASS Media Go layout',width,height);
}
await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
await run("document.querySelector('[data-media-go-category=Albums]').click()");
await new Promise(r=>setTimeout(r,300));
assert.equal(await run('currentCategory'),'Albums');
assert(await run("document.getElementById('view-music').classList.contains('active')"));
assert.equal(await run("document.querySelector('[data-media-go-category=Albums]').getAttribute('aria-current')"),'true');
assert(await run("document.querySelectorAll('#items-container .list-item').length>0"));
await screenshot('albums');
await run("document.querySelector('[data-media-go-category=Artists]').click()");
await new Promise(r=>setTimeout(r,300));assert.equal(await run('currentCategory'),'Artists');
await run("document.querySelector('[data-media-go-category=Playlists]').click()");
await new Promise(r=>setTimeout(r,300));assert.equal(await run('currentCategory'),'Playlists');
await run("document.querySelector('[data-media-go-category=settings]').click()");
assert(await run("document.getElementById('settings-overlay').classList.contains('open')"));
assert.equal(await run("document.querySelector('[data-media-go-category=settings]').getAttribute('aria-current')"),'true');
await run("openSettingsSection('customization')");await screenshot('settings');
await run("closeSettingsMenu();navigateMediaGo('playing');document.querySelector('.media-go-queue-track:last-child').click()");
assert.equal(await run('currentTrackIndex'),4);
assert.equal(await run("document.querySelector('.media-go-queue-track[aria-current=true] .media-go-track-name').textContent"),'Last song');
await run("document.querySelector('[data-media-go-slot=\"-2\"]').click()");assert.equal(await run('currentTrackIndex'),2);
await run("document.querySelector('#view-playing .control-btn.play').click()");assert(await run('audio.paused'));
await run("document.querySelector('#view-playing .control-btn.play').click()");assert(await run('!audio.paused'));
const initialRepeat=await run('repeatMode');
await run("toggleRepeat()");assert.equal(await run('repeatMode'),(initialRepeat+1)%3);
await run("toggleRepeat();toggleRepeat()");assert.equal(await run('repeatMode'),initialRepeat);
await run("toggleShuffle()");assert(await run('isShuffle'));
assert.equal(await run("document.querySelector('.media-go-queue-track[aria-current=true] .media-go-track-name').textContent"),'Midnight Drive');
await run("toggleShuffle()");assert.equal(await run('currentTrackIndex'),2);
await run("reorderPlaylist(2,0);renderQueueList()");assert.equal(await run('currentTrackIndex'),0);
assert.equal(await run("document.querySelector('.media-go-queue-track:first-child .media-go-track-name').textContent"),'Midnight Drive');
await run("reorderPlaylist(0,2);renderQueueList()");
await run("setVolume(37);seekTrack(25)");assert(await run('Math.abs(audio.volume-.37)<.01'));
await run("playTrack(0)");assert.equal(await run("document.querySelectorAll('.media-go-far').length"),1);
await run("playTrack(2);applyPlayingTheme('modern')");assert.equal(await run("document.querySelectorAll('.media-go-far').length"),0);
assert.equal(await run("getComputedStyle(document.getElementById('media-go-navigation')).display"),'none');
assert(await run('!audio.paused&&currentTrackIndex===2'));
await run("applyPlayingTheme('ps3');applyPlayingTheme('mediago')");
for(const lang of ['en','es','fr','de','it','pt']) {
  await run(`setLang('${lang}')`);
  assert.equal(await run("document.getElementById('track-title-text').textContent"),'Midnight Drive');
  assert.notEqual(await run("document.querySelector('[data-i18n=mediaGoMusic]').textContent"),'mediaGoMusic');
}
const coverSize=await run("document.getElementById('card-current').offsetWidth");
await run("setCarouselZoom(55)");
assert(Math.abs(await run("document.getElementById('card-current').offsetWidth")-coverSize*.55)<2,'Artwork size setting was ignored');
await run("setCarouselZoom(100)");
await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
assert.equal(await run("getComputedStyle(document.querySelector('#media-go-background path')).animationName"),'none');
await run("playlist=[];currentTrackIndex=-1;renderQueueList()");
assert.equal(await run("document.querySelectorAll('.media-go-queue-track,.media-go-far').length"),0);
await command('Page.reload');
for(let i=0;i<200;i++) {if(await run("document.body?.dataset.theme==='mediago' && typeof updateMediaGoData==='function'")) break;await new Promise(r=>setTimeout(r,50));}
assert.equal(await run("document.body.dataset.theme"),'mediago','Theme was not restored after reload');
assert.deepEqual(errors,[],'Browser errors');
assert(fs.readFileSync(path.join(root,'sw.js'),'utf8').includes('./js/media-go.js'));
assert(fs.readFileSync(path.join(root,'sw.js'),'utf8').includes('./css/mediago/styles.css'));
console.log('PASS Media Go navigation, queue, playback, persistence, languages, theme switching and reduced motion');
ws.close();
} finally {if(chrome)chrome.kill();server.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
