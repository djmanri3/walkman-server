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

// Check settled geometry without artwork transitions between emulated sizes.
await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
for(const [width,height] of [[768,1024],[820,1180],[853,921],[882,1104],[921,853],[1104,882],[1024,768],[1440,900],[800,600],[844,390]]) {
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 for(const zoom of [100,125,150]) {
  await run(`setZoom(${zoom});setCarouselZoom(175);document.getElementById('view-playing').scrollTop=0`);
  await new Promise(r=>setTimeout(r,350));
  const layout=await run(`(()=>{
   const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
   return {cards:[...document.querySelectorAll('#view-playing .art-card')].filter(e=>getComputedStyle(e).display!=='none').map(box),title:box(document.querySelector('.track-header-wrapper')),queue:box(document.getElementById('media-go-queue')),controls:box(document.querySelector('.controls-wrapper')),queueVisible:getComputedStyle(document.getElementById('media-go-queue')).display!=='none',display:getComputedStyle(document.getElementById('view-playing')).display};
  })()`);
  const overlaps=(a,b)=>Math.min(a.right,b.right)-Math.max(a.x,b.x)>0&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>0;
  for(const card of layout.cards) {
   assert(!overlaps(card,layout.title),'Cover overlaps title at '+[width,height,zoom]+' '+JSON.stringify(layout));
   assert(!layout.queueVisible || !overlaps(card,layout.queue),'Cover overlaps queue at '+[width,height,zoom]+' '+JSON.stringify(layout));
  }
  if(width<=1100 && height>=601 && width/height<=4/3) {
   assert(layout.cards.every(card=>card.right+16<=layout.queue.x),'Foldable covers need space before the queue: '+JSON.stringify(layout));
   assert(layout.cards.every(card=>card.width<=width*.28+1),'Foldable covers must fit their column');
   assert(layout.queue.y<layout.controls.y,'Foldable queue should remain beside the artwork');
   if(zoom===100)assert(Math.max(...layout.cards.map(card=>card.width))>=width*.23,'Foldable artwork is still too small');
  }
  await run("document.querySelector('#view-playing .controls-wrapper').scrollIntoView({block:'center'})");
  assert(await run("(()=>{const r=document.querySelector('#view-playing .controls-wrapper').getBoundingClientRect();return r.top>=-1&&r.bottom<=innerHeight+1})()"),'Playback controls are not reachable');
  await run("document.getElementById('view-playing').scrollTop=0");
  await screenshot('fold-'+width+'x'+height+'-zoom-'+zoom);
  console.log('PASS fold separation',width,height,zoom);
 }
}
ws.close();
} finally {if(chrome)chrome.kill();server.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
