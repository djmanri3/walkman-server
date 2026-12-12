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


for(const [width,height] of [[1911,902],[1341,772],[844,390],[390,844],[320,640]]){
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 for(const index of [0,1,2]){
  await run(`playTrack(${index},true)`);
  await new Promise(r=>setTimeout(r,150));
  assert(await run(`(async()=>{
   const image=document.getElementById('ps3-player-cover');await image.decode();
   const box=image.getBoundingClientRect(),title=document.getElementById('track-title').getBoundingClientRect();
   return image.dataset.ps3Source===getEmbyImageUrl(playlist[currentTrackIndex])
    && image.complete&&image.naturalWidth>0&&box.width>0&&Math.abs(box.width-box.height)<1
    && box.right<=title.left&&box.left>=0&&box.top>=0
    && !document.getElementById('ps3-player-position').textContent.trim();
  })()`),'Album cover not updated or overlaps metadata at '+width+' track '+index);
 }
 assert(await run(`(()=>{
  const button=document.getElementById('ps3-playing-options'),box=button.getBoundingClientRect();
  const overlaps=selector=>{const other=document.querySelector(selector).getBoundingClientRect();return box.left<other.right&&box.right>other.left&&box.top<other.bottom&&box.bottom>other.top};
  return box.width>=44&&box.height>=44&&box.top>=0&&box.bottom<=innerHeight
    && !overlaps('#view-playing .progress-container')&&!overlaps('#ps3-transport')&&!overlaps('#ps3-scenes')
    && button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
 })()`),'Options button overlaps playback controls or is blocked at '+width+'x'+height);
 await run("document.getElementById('ps3-playing-options').click()");assert(await run('!ps3Panel.hidden'),'Options button must open its sheet');await run('closePS3Options()');
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'ps3-player-cover-'+width+'.png'),Buffer.from(shot.data,'base64'));
}
// Remote libraries must request original artwork rather than the 96px thumbnail.
await run(`window.coverConfig={...embyConfig};embyConfig={...embyConfig,serverType:'emby',host:'http://127.0.0.1:${server.address().port}',token:'test'};playlist[currentTrackIndex].IsLocal=false;updatePS3Metadata()`);
assert(await run(`(()=>{const url=new URL(document.getElementById('ps3-player-cover').dataset.ps3Source);return url.pathname.includes('/Images/Primary')&&!url.searchParams.has('maxWidth')&&!url.searchParams.has('maxHeight')})()`),'XMB must use original-resolution remote artwork');
await run('embyConfig=coverConfig;playlist[currentTrackIndex].IsLocal=true;updatePS3Metadata()');
await run(`(()=>{
 window.ps3ArtworkChanges=0;
 new MutationObserver(list=>{ps3ArtworkChanges+=list.length}).observe(document.getElementById('ps3-player-cover'),{attributes:true,attributeFilter:['src']});
 for(let i=0;i<5;i++)updatePS3Metadata();
})()`);
assert.equal(await run('ps3ArtworkChanges'),0,'Cover reloaded on every progress update');
await run(`(()=>{playlist[currentTrackIndex].coverUrl=new URL('missing-ps3-cover.png',location.href).href;updatePS3Metadata();})()`);
await new Promise(r=>setTimeout(r,350));
assert(await run(`(()=>{const image=document.getElementById('ps3-player-cover');return image.complete&&image.naturalWidth>0&&image.src!==image.dataset.ps3Source;})()`),'Missing cover has no placeholder');
await run('ps3ArtworkChanges=0;updatePS3Metadata()');
assert.equal(await run('ps3ArtworkChanges'),0,'Missing cover is retried on each progress update');
await run('playlist=[];currentTrackIndex=-1;updatePS3Metadata()');
assert.equal(await run("document.getElementById('ps3-player-cover').dataset.ps3Source"),await run('defaultPlaceholder'));
console.log('PASS PS3 album covers, track changes, square layout, fallback and no repeated loads');
ws.close();} finally {if(chrome)chrome.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
