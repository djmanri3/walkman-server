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



const waitFor=async (expression,timeout=5000)=>{for(let i=0;i<timeout/50;i++){if(await run(expression))return;await new Promise(r=>setTimeout(r,50));}throw Error('Timed out: '+expression);};
await run("window.experienceErrors=[];addEventListener('error',event=>experienceErrors.push(event.message));playlist[0].RunTimeTicks=1230000000;playlist[0].MediaSources[0].MediaStreams[0].BitDepth=24;switchTab('playing');setPS3Ambient(false)");
await run('openContextMenu(null,playlist[0])');
assert(await run("!ps3Panel.hidden && !document.getElementById('context-menu-overlay').classList.contains('open')"),'PS3 must use the XMB sheet');
await run("[...document.querySelectorAll('.ps3-action')].find(button=>button.textContent.includes(t('ps3TrackInfo'))).click()");
assert(await run("!document.getElementById('ps3-track-info').hidden && document.getElementById('ps3-track-info').textContent.includes('320 kbps') && document.getElementById('ps3-track-info').textContent.includes('44.1 kHz') && document.getElementById('ps3-track-info').textContent.includes('02:03')"),'Technical information must reflect the selected track');
await run("Promise.all(document.getElementById('ps3-action-panel').getAnimations().map(animation=>animation.finished))");
for(const [width,height] of [[1341,772],[390,844],[844,390]]){
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 assert(await run("(()=>{const panel=document.getElementById('ps3-action-panel');return panel.scrollWidth<=panel.clientWidth+1 && panel.getBoundingClientRect().right<=innerWidth+1;})()"),'Information sheet overflows '+width);
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'xmb-info-'+width+'.png'),Buffer.from(shot.data,'base64'));
}
await run("ps3ControllerAction('back')");assert(await run("!ps3Panel.hidden && document.getElementById('ps3-track-info').hidden"),'Circle must return from information to actions');
await run("ps3ControllerAction('back')");assert(await run('ps3Panel.hidden'),'Circle must close actions');
const length=await run('playlist.length');
await run("openPS3Options(playlist[0]);[...document.querySelectorAll('.ps3-action')].find(button=>button.textContent.includes(t('addToQueue'))).click()");
await waitFor('ps3Panel.hidden');assert.equal(await run('playlist.length'),length+1,'Queue action must use the real queue');
await run("openPS3Options(playlist[0]);[...document.querySelectorAll('.ps3-action')].find(button=>button.textContent.includes(t('addToFavorites'))).click()");
await waitFor('ps3Panel.hidden');assert(await run('isFavorite(playlist[0])'),'Favorite action must update the real favorite store');
// Exercise actual navigation and the options focus loop using controller actions.
await run("(async()=>{await openPS3Category('Songs');ps3ControllerAction('down')})()");
assert(await run("ps3LibraryRows().some(row=>row===document.activeElement && row.classList.contains('ps3-selected'))"),'D-pad must navigate actual library rows');
await run("ps3ControllerAction('options')");assert(await run('!ps3Panel.hidden'));
await run("ps3VisibleControls(ps3Panel).at(-1).focus()");
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab'});
assert.equal(await run("document.activeElement.className"),'ps3-panel-back','Focus must remain in the sheet');
await run("(async()=>{closePS3Options();await openPS3Category('Settings');await openPS3SettingsPanel('customization');ps3ControllerAction('down');ps3ControllerAction('right')})()");
assert.equal(await run('document.activeElement.id'),'dynamic-albums-toggle','Controller must enter XMB settings values');
await run("ps3ControllerAction('back')");assert(await run("document.activeElement.classList.contains('ps3-menu-trigger')"));
await run("[...document.querySelectorAll('.ps3-menu-trigger')].find(button=>button.textContent.includes(t('ps3Experience'))).click();document.querySelector('[data-ps3-delay=\"15\"]').click()");
assert.equal(await run("loadLS('walkman_ps3_ambient_delay')"),'15','Delay buttons must persist the actual setting');
assert.equal(await run("document.querySelectorAll('[data-ps3-delay][aria-pressed=true]').length"),1);
assert.equal(await run("document.querySelector('[data-ps3-delay=\"15\"]').getAttribute('aria-pressed')"),'true');
await run("document.getElementById('ps3-gamepad-toggle').click()");assert.equal(await run('ps3GamepadEnabled'),false);await run('setPS3Gamepad(true)');
assert(await run("document.querySelectorAll('#ps3-experience-settings .ps3-controls-guide').length===2 && t('ps3KeyboardGuide')!=='ps3KeyboardGuide'"),'Experience must show translated keyboard and controller guides');
for(const [width,height] of [[1341,772],[390,844]]){
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 await run("Promise.all(document.querySelector('.ps3-menu-detail').getAnimations().map(animation=>animation.finished))");
 assert(await run("(()=>{const panel=document.querySelector('.ps3-menu-detail');return panel.scrollWidth<=panel.clientWidth+1;})()"),'Experience controls must fit '+width);
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'xmb-experience-'+width+'.png'),Buffer.from(shot.data,'base64'));
 await run("document.querySelector('.ps3-menu-detail').scrollTop=document.querySelector('.ps3-menu-detail').scrollHeight");
 const helpShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'xmb-keyboard-'+width+'.png'),Buffer.from(helpShot.data,'base64'));
 await run("document.querySelector('.ps3-menu-detail').scrollTop=0");
}
await run('closePS3SettingsPanel()');
await run("switchTab('playing');renderQueueList();toggleQueueDrawer();ps3ControllerAction('down')");
assert(await run("document.activeElement.classList.contains('queue-item')"),'Controller must focus queue tracks');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'o',code:'KeyO'});assert(await run('!ps3Panel.hidden && ps3PanelItem===playlist[0]'),'O must act on the focused queue track');
await run("ps3ControllerAction('back');ps3ControllerAction('back')");assert(await run("!document.getElementById('queue-drawer').classList.contains('open')"),'Circle must close the queue');
// H changes views without touching playback and ignores held keys and other themes.
await run("switchTab('playing')");const shortcutTrack=await run('currentTrackIndex');const shortcutPaused=await run('audio.paused');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'h',code:'KeyH'});
assert(await run("document.getElementById('view-music').classList.contains('active')"),'H must open My music');
await run("document.dispatchEvent(new KeyboardEvent('keydown',{key:'h',repeat:true,bubbles:true,cancelable:true}))");
assert(await run("document.getElementById('view-music').classList.contains('active')"),'Holding H must not repeatedly change views');
await command('Input.dispatchKeyEvent',{type:'keyUp',key:'h',code:'KeyH'});
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'h',code:'KeyH'});
assert(await run("document.getElementById('view-playing').classList.contains('active')"),'H must return to Playing');
assert.equal(await run('currentTrackIndex'),shortcutTrack);assert.equal(await run('audio.paused'),shortcutPaused);
await run("window.shortcutInput=document.createElement('textarea');document.body.appendChild(shortcutInput);shortcutInput.focus()");
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'h',code:'KeyH',text:'h'});
assert(await run("document.getElementById('view-playing').classList.contains('active') && shortcutInput.value==='h'"),'H must remain a letter while typing');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'o',code:'KeyO',text:'o'});
assert(await run("ps3Panel.hidden && shortcutInput.value==='ho'"),'O must remain a letter while typing');
await run('shortcutInput.remove()');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'H',code:'KeyH',modifiers:8});
assert(await run("document.getElementById('view-music').classList.contains('active')"),'Uppercase H must also change views');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'h',code:'KeyH'});

await command('Input.dispatchKeyEvent',{type:'keyDown',key:'o',code:'KeyO'});
assert(await run('!ps3Panel.hidden && ps3PanelItem===getCurrentTrack()'),'O must open options for the current song');
await run("document.dispatchEvent(new KeyboardEvent('keydown',{key:'o',repeat:true,bubbles:true,cancelable:true}))");
assert(await run('!ps3Panel.hidden'),'Holding O must not toggle the panel repeatedly');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'O',code:'KeyO',modifiers:8});
assert(await run('ps3Panel.hidden'),'O must close the options panel');
await run("showServerModal()");await command('Input.dispatchKeyEvent',{type:'keyDown',key:'h',code:'KeyH'});
assert(await run("document.getElementById('view-playing').classList.contains('active') && document.getElementById('emby-modal').style.display==='flex'"),'H must preserve connection dialogs');
await run("closeServerModal();setPlayingTheme('modern')");await command('Input.dispatchKeyEvent',{type:'keyDown',key:'h',code:'KeyH'});
assert(await run("document.getElementById('view-playing').classList.contains('active')"),'H must remain scoped to PS3');
await run("setPlayingTheme('ps3')");
// Contextual hints follow compatible, enabled controllers, including hot plugging.
await run(`window.originalGamepadDescriptor=Object.getOwnPropertyDescriptor(navigator,'getGamepads');window.hintPads=[];Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>hintPads});syncPS3Gamepad()`);
const assertHints=async gamepad=>{
 assert.equal(await run('document.body.dataset.ps3Input'),gamepad?'gamepad':'keyboard');
 assert(await run(`[...document.querySelectorAll('[data-ps3-input-hint]')].every(node=>node.textContent===(node.dataset.ps3InputHint==='back'?'${gamepad?'○':'Esc'}':'${gamepad?'△':'O'}'))`),'Footer, Playing and options sheet must agree');
 assert(await run(`document.querySelector('.ps3-xmb-help').textContent.includes('${gamepad?'✕':'Enter'}')`),'Navigation help must match the controller');
};
await assertHints(false);
await run(`hintPads=[{index:20,mapping:'standard',connected:true,axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false}))}];dispatchEvent(new Event('gamepadconnected'))`);
await assertHints(true);
await run('setPS3Gamepad(false)');await assertHints(false);
await run('setPS3Gamepad(true)');await assertHints(true);
await run(`hintPads.push({...hintPads[0],index:21});hintPads.shift();dispatchEvent(Object.assign(new Event('gamepaddisconnected'),{gamepad:{index:20}}))`);
await assertHints(true);
await run(`hintPads=[];dispatchEvent(new Event('gamepaddisconnected'))`);await assertHints(false);
await run(`hintPads=[{index:22,mapping:'',connected:true}];syncPS3Gamepad()`);await assertHints(false);
await run(`hintPads=[{index:22,mapping:'standard',connected:false}];syncPS3Gamepad()`);await assertHints(false);
await run(`Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>{throw new Error('Gamepad API unavailable')}});syncPS3Gamepad()`);await assertHints(false);
await run(`if(originalGamepadDescriptor)Object.defineProperty(navigator,'getGamepads',originalGamepadDescriptor);else delete navigator.getGamepads;syncPS3Gamepad()`);
// Hardware mapping: held action buttons fire once, directions repeat only after the delay.
await run(`window.controllerCalls=[];window.realControllerAction=ps3ControllerAction;ps3ControllerAction=action=>controllerCalls.push(action);ps3GamepadStates.clear();window.pad={index:9,mapping:'standard',axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false}))};pollPS3Gamepads(0,[pad]);pad.buttons[0].pressed=true;pollPS3Gamepads(1,[pad]);pollPS3Gamepads(100,[pad]);pad.buttons[0].pressed=false;pad.buttons[13].pressed=true;pollPS3Gamepads(101,[pad]);pollPS3Gamepads(400,[pad]);pollPS3Gamepads(552,[pad]);pollPS3Gamepads(553,[]);ps3ControllerAction=realControllerAction`);
assert.deepEqual(await run('controllerCalls'),['confirm','down','down']);assert.equal(await run('ps3GamepadStates.size'),0,'Disconnected controllers must clear held states');
// Ambient playback retains audio and artwork, wakes without activating a hidden button.
await run("(async()=>{switchTab('playing');setPS3Ambient(true);await audio.play();closePS3Options();setPS3AmbientDelay(5);window.ambientNoise=setInterval(()=>document.getElementById('track-title-text').classList.toggle('test-render-tick'),100)})()");
await waitFor("document.body.classList.contains('ps3-ambient')",6500);
await run('clearInterval(ambientNoise)');
assert(await run("document.body.classList.contains('ps3-ambient') && document.getElementById('ps3-transport').inert && !audio.paused"),'Ambient mode must hide controls while retaining playback');
for(const [width,height] of [[1911,902],[390,844],[844,390],[320,640]]){
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 assert(await run(`(()=>{const cover=document.getElementById('ps3-player-cover').getBoundingClientRect(),caption=document.getElementById('ps3-ambient-caption').getBoundingClientRect();return Math.abs(cover.width-Math.min(innerHeight*.48,innerWidth*.72,440))<2&&Math.abs(cover.width-cover.height)<1&&cover.left>=0&&cover.right<=innerWidth&&cover.top>=0&&cover.bottom+12<=caption.top&&caption.bottom<=innerHeight})()`),'Large ambient cover must fit above the caption at '+width+'x'+height);
 const ambientShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'xmb-ambient-'+width+'.png'),Buffer.from(ambientShot.data,'base64'));
}
await new Promise(r=>setTimeout(r,550));
const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'xmb-ambient.png'),Buffer.from(shot.data,'base64'));
await command('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space'});
assert(await run("!document.body.classList.contains('ps3-ambient') && !document.getElementById('ps3-transport').inert && !audio.paused"),'First wake key must not pause music');
await run('openPS3Options(playlist[0]);ps3SetAmbient(true)');assert(await run("!document.body.classList.contains('ps3-ambient')"),'Dialogs must prevent ambient mode');
await run("closePS3Options();ps3SetAmbient(true);setPlayingTheme('modern')");await waitFor("!document.body.classList.contains('ps3-ambient')");
assert(await run('ps3Panel.hidden && ps3GamepadFrame===0 && !document.querySelector("header").inert'),'Leaving PS3 must stop its controller and ambient behavior');
await run("(async()=>{setPlayingTheme('ps3');switchTab('music');await openPS3Category('Albums')})()");
assert(await run("!!document.getElementById('list-view')._ps3NavigationAnimation"),'Category entry should animate');
await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
await run("document.getElementById('list-view')._ps3NavigationAnimation=null;animatePS3Navigation(document.getElementById('list-view'))");assert.equal(await run("document.getElementById('list-view')._ps3NavigationAnimation"),null,'Reduced motion must skip navigation animation');
assert.deepEqual(await run('experienceErrors'),[]);
console.log('PASS XMB actions, queue/favorites, information sheet, simulated controller navigation, ambient wake/isolation and reduced-motion transitions');
ws.close();} finally {if(chrome)chrome.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
