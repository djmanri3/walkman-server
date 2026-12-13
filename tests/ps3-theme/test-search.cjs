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



const waitFor=async expression=>{for(let i=0;i<100;i++){if(await run(expression))return;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out: '+expression);};
await run(`(()=>{
 window.searchErrors=[];addEventListener('error',event=>searchErrors.push(event.message));
 window.searchArtist={Id:'tame',Type:'MusicArtist',Name:'Tame Impala',coverUrl:localTracks[0].coverUrl};
 window.searchTracks=localTracks.map((track,index)=>({...track,Id:'tame-'+index,Artists:['Tame Impala'],AlbumArtist:'Tame Impala',Album:['Deadbeat','Dracula (feat. JENNIE)','Flower In A Hurricane (feat. Tame Impala, SZA, King Gizzard & The Lizard Wizard)'][index],Name:'Long song title '+index}));
 searchTracks[2]._hasHiRes=true;
 window.fetchSearchItems=async()=>[searchArtist,searchTracks[0]];
 window.originalSearchFetchItems=fetchItems;
 window.fetchItems=async(type,id,kind)=>kind==='MusicArtist'?{Items:searchTracks}:originalSearchFetchItems(type,id,kind);
})()`);
for(const [width,height] of [[1383,635],[844,390],[390,844],[320,640]]){
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 await run("(async()=>{document.getElementById('ps3-search-input').value='tame';await openPS3Category('Search')})()");
 await waitFor("ps3LibraryRows().length===2");
 await run("ps3LibraryRows()[0].click()");
 await waitFor("ps3DetailDepth===1 && ps3DetailColumns[0].list.querySelectorAll('.list-item').length===4");
 await new Promise(r=>setTimeout(r,500));
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'search-artist-'+width+'.png'),Buffer.from(shot.data,'base64'));
 assert(await run("(()=>{const stage=document.getElementById('ps3-detail-stage').getBoundingClientRect();return stage.left>=0 && stage.right<=innerWidth+1 && document.documentElement.scrollWidth<=innerWidth+1;})()"),'Search columns must fit the viewport at '+width);
 if(width>900)assert(await run("(()=>{const row=document.querySelector('#items-container .ps3-selected'),image=row.querySelector('img').getBoundingClientRect(),container=row.parentElement.getBoundingClientRect(),text=row.querySelector('.ps3-title-text');return image.left>=container.left && text.clientWidth<text.scrollWidth && getComputedStyle(text).textOverflow==='ellipsis';})()"),'Parent artwork and truncated name must remain intact');
 await run("window.longAlbumRow=ps3DetailColumns[0].list.querySelector('.list-item:last-child');ps3SelectDetailRow(longAlbumRow,true)");
 await new Promise(r=>setTimeout(r,450));
 assert(await run("(()=>{const title=longAlbumRow.querySelector('.ps3-title-text');return title.scrollWidth>title.clientWidth && getComputedStyle(title).textOverflow==='ellipsis';})()"),'Long album names must use ellipsis at '+width);
 assert(await run("(()=>{const text=longAlbumRow.querySelector('.ps3-title-text').getBoundingClientRect(),badge=longAlbumRow.querySelector('.list-hires-icon').getBoundingClientRect(),title=longAlbumRow.querySelector('.list-item-title').getBoundingClientRect();return text.right<=badge.left+1 && badge.right<=title.right+1;})()"),'Long titles must preserve the HR badge at '+width);
 const longShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'search-long-title-'+width+'.png'),Buffer.from(longShot.data,'base64'));
 await run('longAlbumRow.click()');await waitFor("ps3DetailDepth===2 && ps3DetailColumns[1].list.querySelector('.list-item')");
 assert(await run("document.getElementById('ps3-search-bar').hidden && document.getElementById('ps3-search-input').value==='tame'"),'Nested details must retain the original search');
 await run('ps3DetailBack()');await waitFor('ps3DetailDepth===1');
 await run('ps3DetailBack()');await waitFor('ps3DetailDepth===0 && !ps3DetailStage');
 assert(await run("!document.getElementById('ps3-search-bar').hidden && document.getElementById('ps3-search-input').value==='tame' && ps3LibraryRows().length===2"),'Returning from search details must restore the query and search field at '+width);
}
assert.deepEqual(await run('searchErrors'),[]);
console.log('PASS Search artist columns, long titles, viewport fit and restoring the query after detail navigation');
ws.close();} finally {if(chrome)chrome.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
