const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process'),WebSocket=require('ws'),assert=require('node:assert/strict');
const root=process.env.THEME_WEBAPP_ROOT || path.resolve(__dirname,'../..');
assert(fs.readFileSync(path.join(root,'Dockerfile'),'utf8').includes('COPY ./sounds /usr/share/nginx/html/sounds'),'Docker does not ship navigation audio');
assert(fs.readFileSync(path.join(root,'sw.js'),'utf8').includes('./sounds/ps3/click.mp3'),'Navigation audio is missing from the offline cache');
assert(fs.existsSync(path.join(root,'sounds/ps3/click.mp3')),'Navigation audio is missing');
const embeddedClick=fs.readFileSync(path.join(root,'js/ps3-theme.js'),'utf8').match(/const PS3_CLICK_MP3_BASE64 = '([^']+)'/)[1];
assert.deepEqual(Buffer.from(embeddedClick,'base64'),fs.readFileSync(path.join(root,'sounds/ps3/click.mp3')),'Embedded click differs from the supplied MP3');
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'ps3-theme-evidence-'));console.log('Evidence',artifacts);
const fixtureDir=fs.mkdtempSync(path.join(os.tmpdir(),'dynamic-artwork-video-'));
for(const args of [
 ['-f','lavfi','-i','testsrc2=size=128x128:rate=15','-t','2','-an','-c:v','libx264','-pix_fmt','yuv420p','-g','15','-movflags','+faststart',path.join(fixtureDir,'loop.mp4')],
 ['-i',path.join(fixtureDir,'loop.mp4'),'-c','copy','-hls_time','1','-hls_playlist_type','vod',path.join(fixtureDir,'loop.m3u8')]
]){const result=require('node:child_process').spawnSync('ffmpeg',['-hide_banner','-loglevel','error',...args]);assert.equal(result.status,0,String(result.stderr));}
const server=http.createServer((q,r)=>{let name=decodeURIComponent(new URL(q.url,'http://local').pathname);if(name.startsWith('/__artwork/')){r.setHeader('Access-Control-Allow-Origin','*');r.setHeader('Content-Type',name.endsWith('.m3u8')?'application/vnd.apple.mpegurl':name.endsWith('.ts')?'video/mp2t':'video/mp4');r.end(fs.readFileSync(path.join(fixtureDir,path.basename(name))));return;}if(name==='/artwork/catalog.json'){r.setHeader('Content-Type','application/json');r.end(JSON.stringify({schema:1,version:'pages-test',generatedAt:new Date().toISOString(),albums:[{artist:'Rivaz',album:'Catalog only',status:'found',url:'http://'+q.headers.host+'/__artwork/loop.mp4'}]}));return;}if(name==='/'){r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(path.join(root,'index.html')));return;}try{let file=path.join(root,name);r.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');r.end(fs.readFileSync(file));}catch{r.statusCode=404;r.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let chrome;try{
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'music-theme-test-'));
chrome=spawn('/usr/bin/google-chrome',['--headless','--disable-background-timer-throttling','--disable-renderer-backgrounding','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
let tabs=await(await fetch('http://127.0.0.1:'+port+'/json')).json(),ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.once('open',r));let id=0,pending=new Map();ws.on('message',raw=>{let m=JSON.parse(raw);if(m.method==='Runtime.consoleAPICalled')console.log('CONSOLE',JSON.stringify(m.params.args));if(m.method==='Runtime.exceptionThrown')console.error('EXCEPTION',JSON.stringify(m.params.exceptionDetails));if(m.id){pending.get(m.id)(m);pending.delete(m.id);}});
const command=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id:n,method,params}));});
const run=async expression=>{let r=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
await command('Runtime.enable');await command('Emulation.setDeviceMetricsOverride',{width:1900,height:700,deviceScaleFactor:1,mobile:false});
await command('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});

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
 const cover='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#eeebe9"/><text x="300" y="290" font-size="112" text-anchor="middle" font-family="sans-serif" font-weight="bold" fill="#6d2d15">ANUAL</text></svg>');
 playlist=[0,1,2].map(i=>({Id:'theme-'+i,Type:'Audio',Name:['#1 (Colors) - Vocal Edit','4 Ever Happy','A Little More'][i],Artists:['Rivaz'],Album:'Anual 2014',coverUrl:cover,objUrl:audio.src,MediaSources:[{Container:'mp3',Bitrate:320000,MediaStreams:[{Type:'Audio',Codec:'mp3',SampleRate:44100,Channels:2}]}]}));
 originalPlaylist=[...playlist];localTracks=playlist.map((track,i)=>({...track,CreateDate:new Date(2026,0,i+1).toISOString()}));embyConfig.serverType='local';currentTrackIndex=0;playTrack(0,true);setPlayingTheme('ps3');
})()`);
await new Promise(r=>setTimeout(r,500));

await run(`(()=>{
 window.__exportBlob=null;window.__exportDownload='';
 const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
 URL.createObjectURL=blob=>{window.__exportBlob=blob;return 'blob:export-test';};
 HTMLAnchorElement.prototype.click=function(){window.__exportDownload=this.download;};
 window.__restoreExport=()=>{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;};
})()`);
await run('exportArtworkAlbums()');
assert.equal(await run('window.__exportDownload'),'albums.json','Album export should download albums.json');
const exported=JSON.parse(await run('window.__exportBlob.text()'));
assert.deepEqual(exported,[{artist:'Rivaz',album:'Anual 2014'}],'Album export should deduplicate the queue and local library');
await run('window.__restoreExport()');

assert.equal(await run('dynamicAlbumsEnabled'),false);
const mediaOrigin='http://127.0.0.1:'+server.address().port;
await run(`(()=>{
 window.__artworkApi={
  'Anual 2014':{status:'found',url:${JSON.stringify(mediaOrigin+'/__artwork/loop.mp4')}},
  'HLS album':{status:'found',url:${JSON.stringify(mediaOrigin+'/__artwork/loop.m3u8')}},
  'Static album':{status:'missing',url:''}
 };
 window.artworkApiCalls=[];
 window.originalArtworkFetch=fetch;
 window.fetch=(input,options)=>{
  const address=String(input);
  if(address.includes('/api/animated-artwork')){
   const url=new URL(address);window.artworkApiCalls.push(url.search);
   const entry=window.__artworkApi[url.searchParams.get('album')] || {status:'missing',url:''};
   return Promise.resolve(new Response(JSON.stringify(entry),{status:200,headers:{'Content-Type':'application/json'}}));
  }
  return originalArtworkFetch(input,options);
 };
})()`);
const waitFor=async expression=>{
 for(let i=0;i<100;i++){if(await run(expression))return;await new Promise(r=>setTimeout(r,100));}
 throw Error('Timed out: '+expression+' '+await run("document.getElementById('dynamic-albums-status').textContent"));
};
await waitFor("!document.getElementById('dynamic-albums-count').hidden");
assert.equal(await run("document.getElementById('dynamic-albums-count-value').textContent"),'1','Settings should show one animated album');
assert.equal(await run("document.getElementById('dynamic-albums-count-total').textContent"),'1','Settings should show the catalog total');
await run("setDynamicAlbums(true);switchTab('playing');audio.pause()");
await waitFor("!!document.querySelector('.dynamic-album-video.is-ready')");
assert.equal(await run('artworkApiCalls.length'),1,'Playback should query the Python API');
const first=await run('dynamicAlbumVideo.currentTime');await new Promise(r=>setTimeout(r,350));
assert.notEqual(await run('dynamicAlbumVideo.currentTime'),first,'Animation should run while music is paused');
assert(await run('audio.paused && dynamicAlbumVideo.muted && dynamicAlbumVideo.loop'));
await run("setPlayingTheme('music');switchTab('playing')");
await waitFor("!!document.getElementById('music-animated-background')");
assert.equal(await run("document.querySelectorAll('video.dynamic-album-video').length"),1);
const frame=await run("document.getElementById('music-animated-background').toDataURL()");await new Promise(r=>setTimeout(r,450));
assert.notEqual(await run("document.getElementById('music-animated-background').toDataURL()"),frame);
await run("if(isMusicLibraryBackgroundEnabled())toggleMusicLibraryBackground();switchTab('music')");await waitFor('dynamicAlbumVideo===null');
await run('toggleMusicLibraryBackground()');await waitFor("!!document.querySelector('#bg-container > .dynamic-album-video.is-ready')");
assert(await run("getComputedStyle(dynamicAlbumVideo).filter.includes('blur')"));
await run("switchTab('playing');toggleMusicLibraryBackground()");await waitFor("!!document.getElementById('music-animated-background')");
for(const theme of ['classic','modern','z1','music','ericsony','walkmanhires','ps3']){
 await run(`setPlayingTheme('${theme}');switchTab('playing')`);
 await waitFor("!!document.querySelector('.dynamic-album-video.is-ready')");
 assert.equal(await run('dynamicAlbumVideo.parentElement.id'),theme==='ps3'?'ps3-player-position':'card-current');
}
// HLS playback goes through hls.js for Apple-style streams.
await run("playlist[currentTrackIndex].Album='HLS album';dynamicAlbumKey='';updateDynamicAlbums()");
await waitFor("!!document.querySelector('.dynamic-album-video.is-ready') && !!dynamicAlbumHls");
// Missing artwork keeps the static cover; service errors are reported separately.
await run("playlist[currentTrackIndex].Album='Static album';updateDynamicAlbums()");
await waitFor("document.getElementById('dynamic-albums-status').dataset.i18n==='dynamicAlbumsUnavailable'");
assert.equal(await run('dynamicAlbumVideo'),null);
await run("dynamicAlbumCatalogPromise=null;window.fetch=(input,options)=>{const address=String(input);return address.includes('/api/animated-artwork')||address.includes('artwork/catalog.json')?Promise.reject(new Error('Offline')):originalArtworkFetch(input,options)};playlist[currentTrackIndex].Album='Service down';updateDynamicAlbums()");
await waitFor("document.getElementById('dynamic-albums-status').dataset.i18n==='dynamicAlbumsServiceUnavailable'");
assert.equal(await run('dynamicAlbumVideo'),null);
// GitHub Pages serves a precomputed catalog as the fallback when /api is absent.
await run("dynamicAlbumCatalogPromise=null;window.fetch=(input,options)=>String(input).includes('/api/animated-artwork')?Promise.reject(new Error('No API')):originalArtworkFetch(input,options);playlist[currentTrackIndex].Album='Catalog only';updateDynamicAlbums()");
await waitFor("!!document.querySelector('.dynamic-album-video.is-ready')");
await run(`window.fetch=(input,options)=>String(input).includes('/api/animated-artwork')?Promise.resolve(new Response(JSON.stringify({status:'found',url:${JSON.stringify(mediaOrigin+'/__artwork/loop.mp4')}}),{status:200,headers:{'Content-Type':'application/json'}})):originalArtworkFetch(input,options);playlist[currentTrackIndex].Album='Anual 2014';updateDynamicAlbums()`);
await waitFor("!!document.querySelector('.dynamic-album-video.is-ready')");
await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await waitFor('dynamicAlbumVideo===null');
await command('Emulation.setEmulatedMedia',{features:[]});await waitFor("!!document.querySelector('.dynamic-album-video.is-ready')");
await run("document.getElementById('dynamic-albums-toggle').click()");assert.equal(await run('dynamicAlbumsEnabled'),false);
await run("document.getElementById('dynamic-albums-toggle').click()");assert.equal(await run('dynamicAlbumsEnabled'),true);
await run("document.getElementById('dynamic-albums-toggle').click()");
assert.equal(await run("document.querySelectorAll('.dynamic-album-video,#music-animated-background').length"),0);
console.log('PASS Python API lookup, animated-album count, Pages catalog fallback, album-list export, MP4/HLS playback, Music background, missing vs service errors and reduced motion');
ws.close();} finally {if(chrome)chrome.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
