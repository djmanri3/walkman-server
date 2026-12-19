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

await run("toggleSettingsMenu();openSettingsSection('customization')");
assert.equal(await run("getComputedStyle(document.getElementById('media-go-background-settings')).display"),'block');
assert.equal(await run("document.querySelector('[data-media-go-background=original]').getAttribute('aria-pressed')"),'true');
const original=await run("getComputedStyle(document.getElementById('media-go-background')).backgroundImage");
await run("document.querySelector('[data-media-go-background=custom]').click()");
assert.equal(await run("document.getElementById('media-go-background-picker').hidden"),false);
const globalAccent=await run("loadLS('walkman_accent')");
await run("document.getElementById('media-go-background-color').value='#b82b53';document.getElementById('media-go-background-color').dispatchEvent(new Event('input',{bubbles:true}))");
assert.deepEqual(await run("JSON.parse(loadLS('walkman_mediago_background'))"),{mode:'custom',color:'#b82b53'});
const custom=await run("getComputedStyle(document.getElementById('media-go-background')).backgroundImage");
assert.notEqual(custom,original);
await screenshot('background-settings-desktop');
await run("setMediaGoBackgroundColor('not-a-color')");
assert.equal(await run("document.getElementById('media-go-background-color').value"),'#b82b53');
await run("closeSettingsMenu();playTrack(0)");
await new Promise(r=>setTimeout(r,200));
assert.equal(await run("getComputedStyle(document.getElementById('media-go-background')).backgroundImage"),custom,'Custom background changed with the song');
await run("setMediaGoBackground('album')");
assert.equal(await run("document.getElementById('media-go-background-picker').hidden"),true);
const until=async expression=>{for(let i=0;i<100;i++){if(await run(expression))return;await new Promise(r=>setTimeout(r,50));}throw Error('Timed out: '+expression);};
await until("document.getElementById('img-current').complete&&document.getElementById('img-current').naturalWidth>0");
const first=await run("document.getElementById('media-go-background').style.getPropertyValue('--media-go-bg-glow')");
await run("playTrack(3)");
await until("document.getElementById('img-current').complete&&document.getElementById('img-current').naturalWidth>0&&document.getElementById('media-go-background').style.getPropertyValue('--media-go-bg-glow')!=="+JSON.stringify(first));
assert.equal(await run("loadLS('walkman_accent')"),globalAccent,'Media Go changed the global accent');
await screenshot('background-album');
await run("switchTab('music')");
assert.equal(await run("document.querySelector('[data-media-go-background=album]').getAttribute('aria-pressed')"),'true');
await run("applyPlayingTheme('modern')");
assert.equal(await run("getComputedStyle(document.getElementById('media-go-background-settings')).display"),'none');
assert.equal(await run("getComputedStyle(document.getElementById('media-go-background')).display"),'none');
await run("applyPlayingTheme('mediago');switchTab('playing');setMediaGoBackground('original')");
assert.equal(await run("getComputedStyle(document.getElementById('media-go-background')).backgroundImage"),original);
await run("setMediaGoBackground('custom')");
assert.equal(await run("getComputedStyle(document.getElementById('media-go-background')).backgroundImage"),custom,'Switching modes forgot the chosen color');
await command('Page.reload');
await until("document.body?.dataset.theme==='mediago'&&typeof updateMediaGoBackground==='function'");
assert.equal(await run("getComputedStyle(document.getElementById('media-go-background')).backgroundImage"),custom,'Custom color was not restored');
assert.equal(await run("document.querySelector('[data-media-go-background=custom]').getAttribute('aria-pressed')"),'true');
await run("setMediaGoBackground('album')");
await command('Page.reload');
await until("document.body?.dataset.theme==='mediago'&&typeof updateMediaGoBackground==='function'");
assert.equal(await run("document.querySelector('[data-media-go-background=album]').getAttribute('aria-pressed')"),'true','Album mode was not restored');
await run("document.getElementById('emby-modal').style.display='none';toggleSettingsMenu();openSettingsSection('customization')");
for(const lang of ['en','es','fr','de','it','pt']) {
 await run(`setLang('${lang}')`);
 assert.notEqual(await run("document.getElementById('media-go-background-label').textContent"),'mediaGoBackground');
}
await run("setLang('es')");
await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await run("document.getElementById('media-go-background-settings').scrollIntoView({block:'center'})");
assert(await run("[...document.querySelectorAll('[data-media-go-background]')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})"),'Color controls overflow on mobile');
await screenshot('background-settings-mobile');
assert.deepEqual(errors,[],'Browser errors');
console.log('PASS Media Go original/custom/album backgrounds, song changes, saved settings, theme isolation, translations and mobile controls');
ws.close();
} finally {if(chrome)chrome.kill();server.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
