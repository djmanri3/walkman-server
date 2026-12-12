const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process'),WebSocket=require('ws'),assert=require('node:assert/strict');
const root=process.env.THEME_WEBAPP_ROOT || path.resolve(__dirname,'../..');
assert(fs.readFileSync(path.join(root,'Dockerfile'),'utf8').includes('COPY ./sounds /usr/share/nginx/html/sounds'),'Docker does not ship navigation audio');
assert(fs.readFileSync(path.join(root,'sw.js'),'utf8').includes('./sounds/ps3/click.mp3'),'Navigation audio is missing from the offline cache');
assert(fs.existsSync(path.join(root,'sounds/ps3/click.mp3')),'Navigation audio is missing');
const embeddedClick=fs.readFileSync(path.join(root,'js/ps3-theme.js'),'utf8').match(/const PS3_CLICK_MP3_BASE64 = '([^']+)'/)[1];
assert.deepEqual(Buffer.from(embeddedClick,'base64'),fs.readFileSync(path.join(root,'sounds/ps3/click.mp3')),'Embedded click differs from the supplied MP3');
const fileMode = process.env.THEME_TEST_FILE === '1';
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'ps3-theme-evidence-'));console.log('Evidence',artifacts);
const imageRequests=[];
const server=http.createServer((q,r)=>{let name=decodeURIComponent(new URL(q.url,'http://local').pathname);if(name.startsWith('/Items/') || name.startsWith('/__artist/')){
 imageRequests.push(q.url);
 if(['/__artist/tame.svg','/Items/fast-artist/Images/Primary','/Items/song-one/Images/Primary','/Items/song-two/Images/Primary','/Items/album-three/Images/Primary'].includes(name)){
  r.setHeader('Content-Type','image/svg+xml');r.end('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="'+(name.includes('artist')?'#5977bd':'#d6a64f')+'"/></svg>');
 }else{r.statusCode=404;r.end('No artwork');}return;
}
if(name==='/'){r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(path.join(root,'index.html')));return;}try{let file=path.join(root,name);r.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');r.end(fs.readFileSync(file));}catch{r.statusCode=404;r.end();}});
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



const waitFor=async expression=>{for(let i=0;i<180;i++){if(await run(expression))return;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out: '+expression);};
const origin='http://127.0.0.1:'+server.address().port;
await run(`(()=>{
 window.artworkErrors=[];addEventListener('error',event=>artworkErrors.push(event.message));
 embyConfig={serverType:'emby',host:${JSON.stringify(origin)},token:'test-token',userId:'user',libraryId:'library'};
 window.artistPhoto=${JSON.stringify(origin+'/__artist/tame.svg')};
 window.artArtist={Id:'tame',Type:'MusicArtist',Name:'Tame Impala'};
 window.artTracks=[
 {Id:'song-one',Type:'Audio',Name:'First song',Album:'Deadbeat',AlbumId:'missing-album',AlbumPrimaryImageTag:'album-tag',ImageTags:{Primary:'song-tag'},Artists:['Tame Impala']},
 {Id:'song-two',Type:'Audio',Name:'Second song',Album:'Dracula',ImageTags:{Primary:'song-tag'},Artists:['Tame Impala']},
 {Id:'song-three',Type:'Audio',Name:'Third song',Album:'Flower',AlbumId:'album-three',AlbumPrimaryImageTag:'album-tag',Artists:['Tame Impala']}
 ];
 window.fetchSearchItems=async()=>[artArtist];
 window.fetchItems=async type=>({Items:type==='MusicArtist'?[artArtist]:type==='Audio'?artTracks:[]});
 window.actualArtistLookup=fetchExternalArtistImage;
 window.fetchExternalArtistImage=async()=>artistPhoto;
})()`);
for(const category of ['Search','Artists']){
 await run(`(async()=>{document.getElementById('ps3-search-input').value='Tame';await openPS3Category('${category}')})()`);
 await waitFor("ps3LibraryRows().length===1 && ps3LibraryRows()[0].querySelector('img')?.complete && ps3LibraryRows()[0].querySelector('img')?.naturalWidth>0");
 assert.equal(await run("ps3LibraryRows()[0].querySelector('img').src"),origin+'/__artist/tame.svg',category+' artist result must use external artwork');
 await run('ps3LibraryRows()[0].click()');
 await waitFor("ps3DetailDepth===1 && ps3DetailColumns[0].list.querySelectorAll('img').length===3 && [...ps3DetailColumns[0].el.querySelectorAll('img')].every(image=>image.complete && image.naturalWidth>0)");
 assert.equal(await run("ps3DetailColumns[0].el.querySelector('.ps3-detail-art img')?.src"),origin+'/__artist/tame.svg',category+' header must fetch the artist photo instead of a fixed icon');
 const covers=await run("[...ps3DetailColumns[0].list.querySelectorAll('img')].map(image=>new URL(image.src).pathname)");
 assert.deepEqual(covers,['/Items/song-one/Images/Primary','/Items/song-two/Images/Primary','/Items/album-three/Images/Primary'],category+' must use valid song/album image IDs and fall back from broken album URLs');
 await run("ps3DetailColumns[0].list.querySelectorAll('.list-item')[1].click()");
 await waitFor("ps3DetailDepth===2 && ps3DetailColumns[1].el.querySelector('.ps3-detail-art img')?.naturalWidth>0");
 assert.equal(await run("new URL(ps3DetailColumns[1].el.querySelector('.ps3-detail-art img').src).pathname"),'/Items/song-one/Images/Primary','Album header must share the working fallback');
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'artwork-'+category+'.png'),Buffer.from(shot.data,'base64'));
}
assert(!imageRequests.some(url=>url.includes('ps3_album_')),'Synthetic group IDs must never be used as server artwork IDs');
// XMB must reuse the already loaded artist photo instead of requesting a second size.
await run("(async()=>{fetchSearchItems=async()=>[{Id:'fast-artist',Type:'MusicArtist',Name:'Fast Artist',ImageTags:{Primary:'tag'}}];await openPS3Category('Search')})()");
await waitFor("ps3LibraryRows().length===1 && ps3LibraryRows()[0].querySelector('img')?.naturalWidth>0 && ps3LibraryRows()[0].querySelector('img')?.src.includes('/Items/fast-artist/')");
const loadedArtistPhoto=await run("ps3LibraryRows()[0].querySelector('img').src");
await run('ps3LibraryRows()[0].click()');
await waitFor("ps3DetailDepth===1 && ps3DetailColumns[0].el.querySelector('.ps3-detail-art img')?.naturalWidth>0");
assert.equal(await run("ps3DetailColumns[0].el.querySelector('.ps3-detail-art img').src"),loadedArtistPhoto,'XMB header must reuse the loaded result, without requesting another image size');
assert(!imageRequests.some(url=>url.includes('/Items/fast-artist/') && url.includes('maxWidth=192')),'XMB must not start another resize for an already loaded artist');
await run("fetchSearchItems=async()=>[artArtist]");
// If the external photo is still pending, opening its column must share that work.
await run("(async()=>{ps3ArtistPhotos.clear();window.pendingPhotoRequests=0;fetchExternalArtistImage=()=>{pendingPhotoRequests++;return new Promise(resolve=>window.finishPendingPhoto=()=>resolve(artistPhoto))};fetchSearchItems=async()=>[artArtist];await openPS3Category('Search')})()");
await waitFor("ps3LibraryRows().length===1 && typeof finishPendingPhoto==='function'");
await run('ps3LibraryRows()[0].click()');await waitFor('ps3DetailDepth===1');
assert.equal(await run('pendingPhotoRequests'),1,'XMB must not start another lookup when the parent photo is pending');
await run('finishPendingPhoto()');
await waitFor("ps3DetailColumns[0].el.querySelector('.ps3-detail-art img')?.src===artistPhoto && ps3DetailColumns[0].el.querySelector('.ps3-detail-art img')?.naturalWidth>0");
await run('fetchExternalArtistImage=async()=>artistPhoto');


// A previous empty cache result or a duplicate with no picture must not hide a valid photo.
assert(await run("(async()=>{const previous=jsonp;let requests=0;jsonp=async()=>{requests++;return {data:[{name:'Cache Artist',picture_big:'https://cdn-images.dzcdn.net/images/artist//500x500.jpg'},{name:'Cache Artist',picture_big:artistPhoto}]}};artistImageCache['cache artist']='';const first=await actualArtistLookup('Cache Artist');const second=await actualArtistLookup('Cache Artist');jsonp=previous;return first===artistPhoto && second===artistPhoto && requests===1})()"),'Artist lookup must skip empty photos, recover cached misses and reuse a verified photo');
assert(await run("(async()=>{const previous=jsonp;jsonp=async()=>({data:[{name:'Fallback Artist',picture_big:artistPhoto.replace('tame.svg','broken.svg'),picture_medium:artistPhoto}]});const result=await actualArtistLookup('Fallback Artist');jsonp=previous;return result===artistPhoto})()"),'An invalid artist URL must fall back to another working picture');
assert(await run("(async()=>{const previous=jsonp;jsonp=async()=>({data:[{name:'Light Artist',picture_medium:artistPhoto,picture_big:artistPhoto.replace('tame.svg','broken.svg')}]});const result=await actualArtistLookup('Light Artist');jsonp=previous;return result===artistPhoto})()"),'Artist lookup must prefer the lighter photo');
assert(await run("(async()=>{const previous=jsonp,calls=[],held=[];let slow=true;jsonp=url=>{const key=new URL(url).searchParams.get('q');calls.push(key);const data={data:[{name:key,picture_medium:artistPhoto}]};return slow?new Promise(resolve=>held.push(()=>resolve(data))):Promise.resolve(data)};const first=Array.from({length:4},(_,i)=>actualArtistLookup('Busy Artist '+i));const background=actualArtistLookup('Queued Background');const search=actualArtistLookup('Priority Search',true);slow=false;held.forEach(resolve=>resolve());await Promise.all([...first,background,search]);jsonp=previous;return calls[4]==='priority search'})()"),'Visible search requests must run before queued background photos');
// Unavailable artist photo must end on a valid bundled placeholder, not a broken image.
await run(`(async()=>{ps3ArtistPhotos.clear();fetchExternalArtistImage=async()=>${JSON.stringify(origin+'/__artist/broken.svg')};await openPS3Category('Search')})()`);
await waitFor("ps3LibraryRows().length===1 && ps3LibraryRows()[0].querySelector('img')?.complete && ps3LibraryRows()[0].querySelector('img')?.naturalWidth>0 && !ps3LibraryRows()[0].querySelector('img').src.includes('/__artist/')");
assert(await run("(async()=>{const previous=fetchExternalArtistImage;let finish;fetchExternalArtistImage=()=>new Promise(resolve=>finish=resolve);const image=new Image();setArtworkImage(image,defaultPlaceholder);applyArtistImageFallback(image,artArtist);setArtworkImage(image,thumbnailPlaceholder);applyArtistImageFallback(image,{Type:'Audio'});finish(artistPhoto);await new Promise(resolve=>setTimeout(resolve,0));fetchExternalArtistImage=previous;return image.src===thumbnailPlaceholder})()"),'A late artist lookup must not overwrite an image reused for a song');
// Plex must use the album/track thumbnail, never the artist thumbnail for an album.
assert(await run("(()=>{embyConfig.serverType='plex';const album=ps3GroupArtistAlbums(artArtist,[{Id:'plex-song',Album:'Plex album',_plexThumb:'/track/thumb',_plexParentThumb:'/album/thumb',_plexGrandparentThumb:'/artist/thumb'}])[0];return getEmbyImageUrl(album).includes('/album/thumb');})()"));
if(process.env.ARTWORK_LIVE_ARTIST==='1'){
 assert(await run("(async()=>{const url=await actualArtistLookup('Tame Impala');if(!url)return false;const image=new Image();image.src=url;await image.decode();return image.naturalWidth>0})()"),'Live Tame Impala artist image must load');
 console.log('PASS Live artist lookup and decoded image for Tame Impala');
}
assert.deepEqual(await run('artworkErrors'),[]);
await waitFor("JSON.parse(loadLS('walkman_artist_photos_v1') || '[]').some(entry=>entry[0]==='cache artist')");
await command('Page.reload',{ignoreCache:true});
await waitFor("document.readyState==='complete' && typeof fetchExternalArtistImage==='function' && typeof ARTIST_PHOTO_CACHE_KEY!=='undefined'");
assert.equal(await run("(async()=>{jsonp=()=>{throw Error('Cached photo must not repeat metadata lookup')};loadArtistPicture=()=>{throw Error('Cached photo must not repeat validation')};return fetchExternalArtistImage('Cache Artist')})()"),origin+'/__artist/tame.svg','Artist photo URLs must survive reload and bypass lookup/probing');

console.log('PASS Artist photos in Search/Artists, grouped album covers, bad-URL and header fallbacks, Plex sources and safe placeholders');
ws.close();} finally {if(chrome)chrome.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
