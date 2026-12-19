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

await command('Emulation.setDeviceMetricsOverride',{width:853,height:921,deviceScaleFactor:2,mobile:true});
await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
await run(`(()=>{
 window.visualReads=0;window.visualFrames=0;
 const read=analyserNode.getByteFrequencyData.bind(analyserNode);
 analyserNode.getByteFrequencyData=(...args)=>{visualReads++;return read(...args)};
 const vis=getVisData;getVisData=(...args)=>{visualFrames++;return vis(...args)};
 if(!beatGlowEnabled)toggleBeatGlow();if(!xpspLedEnabled)toggleXpspLeds();
})()`);
const sample=async()=>await run(`(async()=>{visualReads=0;visualFrames=0;await new Promise(r=>setTimeout(r,1000));return {reads:visualReads,frames:visualFrames,beat:beatGlowAnimId,led:xpspLedAnimId,paused:audio.paused}})()`);
await new Promise(r=>setTimeout(r,100));
assert(await run('isMobileVisualDevice()'),'Unfolded touch device was not detected');
const hiddenTheme=await sample();assert.equal(hiddenTheme.reads,0,'Hidden effects are still reading the analyser in Media Go');
assert.equal(hiddenTheme.beat,null);assert.equal(hiddenTheme.led,null);
assert.equal(await run("getComputedStyle(document.querySelector('#media-go-background path')).animationName"),'none');
assert.equal(await run("getComputedStyle(document.querySelector('#media-go-background svg')).filter"),'none');
assert.equal(await run("getComputedStyle(document.querySelector('#media-go-background svg')).animationPlayState"),'running');
await run("applyPlayingTheme('classic');switchTab('playing')");await new Promise(r=>setTimeout(r,100));
const visible=await sample();assert(visible.reads>10&&visible.reads<=66,'Mobile audio effects exceeded the frame budget: '+JSON.stringify(visible));
assert.notEqual(visible.beat,null);assert.notEqual(visible.led,null);
console.log('PASS mobile visible effects:',visible.reads,'FFT reads/s; hidden Media Go effects:',hiddenTheme.reads);
await run('audio.pause()');await new Promise(r=>setTimeout(r,100));
const paused=await sample();assert.equal(paused.reads,0);assert.equal(paused.beat,null);assert.equal(paused.led,null);
await run(`Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.testVisualHidden===true});audio.play()`);
await new Promise(r=>setTimeout(r,100));
await run("testVisualHidden=true;document.dispatchEvent(new Event('visibilitychange'))");
const background=await sample();assert.equal(background.reads,0);assert.equal(background.paused,false,'Optimization paused audio playback');
await run("testVisualHidden=false;document.dispatchEvent(new Event('visibilitychange'))");await new Promise(r=>setTimeout(r,100));
const resumed=await sample();assert(resumed.reads>10);assert.notEqual(resumed.led,null);
await run("switchTab('music')");await new Promise(r=>setTimeout(r,100));assert.equal(await run('xpspLedAnimId'),null,'Hidden LEDs keep running in library');
await run("setPlayingTheme('ps3');switchTab('playing');setPS3Scene('wave')");await new Promise(r=>setTimeout(r,100));
assert.equal(await run('ps3GamepadTimer'),0,'Disconnected gamepad keeps polling');
const scene=await sample();assert(scene.frames>5&&scene.frames<=24,'Mobile PS3 scene exceeded 20 fps: '+scene.frames);
assert(await run("document.getElementById('ps3-visualizer').width*document.getElementById('ps3-visualizer').height<752000"),'Mobile PS3 canvas exceeds its pixel budget');
await run("setVisStyle('bars');toggleVisualizerView()");await new Promise(r=>setTimeout(r,100));
assert.equal(await run('ps3Frame'),0,'Covered PS3 scene keeps drawing');
const full=await sample();assert(full.frames>10&&full.frames<=33,'Fullscreen visualizer exceeded 30 fps: '+full.frames);
assert(await run('canvas.width*canvas.height<752000'),'Fullscreen mobile canvas exceeds its pixel budget');
await run('audio.pause()');await new Promise(r=>setTimeout(r,100));
const fullPaused=await sample();assert.equal(fullPaused.frames,0);assert.equal(await run('visAnimationId'),null);
await run("setVisStyle('wave')");assert.equal(await run('visAnimationId'),null,'Paused style change restarted a loop');
await run("audio.play()");await new Promise(r=>setTimeout(r,100));
assert((await sample()).frames>10,'Visualizer did not resume after playback');
await run("testVisualHidden=true;document.dispatchEvent(new Event('visibilitychange'))");
assert.equal((await sample()).frames,0,'Hidden visualizer keeps rendering');
await run("testVisualHidden=false;document.dispatchEvent(new Event('visibilitychange'));toggleVisualizerView();applyPlayingTheme('mediago');audio.pause()");
assert.equal(await run("getComputedStyle(document.querySelector('#media-go-background svg')).animationPlayState"),'running','Waves stopped with paused audio');
assert.equal(await run("getComputedStyle(document.querySelector('#ps3-background svg')).animationPlayState"),'running','PS3 waves stopped with paused audio');
await run("testVisualHidden=true;document.dispatchEvent(new Event('visibilitychange'))");
assert.equal(await run("getComputedStyle(document.querySelector('#media-go-background svg')).animationPlayState"),'paused','Hidden waves keep moving');
await run("testVisualHidden=false;document.dispatchEvent(new Event('visibilitychange'))");
assert.equal(await run("getComputedStyle(document.querySelector('#media-go-background svg')).animationPlayState"),'running','Paused waves did not resume on return');
await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
assert.equal(await run("getComputedStyle(document.querySelector('#media-go-background svg')).animationName"),'none');
assert.equal(await run("getComputedStyle(document.querySelector('#ps3-background svg')).animationName"),'none');
assert.deepEqual(errors,[],'Browser errors');
console.log('PASS mobile frame/pixel budgets, touch foldables, hidden/paused effects, background audio, resume, controller idle and reduced motion');
ws.close();
} finally {if(chrome)chrome.kill();server.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
