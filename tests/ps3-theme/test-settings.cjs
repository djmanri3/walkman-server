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


await run("window.ps3SettingsErrors=[];window.addEventListener('error',event=>ps3SettingsErrors.push(event.message));openPS3Category('Settings')");
assert.equal(await run('ps3LibraryRows().length'),10);
await run(`(()=>{
 window.ps3SettingsNodes=new Map();
 for(const id of ['settings-submenu-customization','settings-submenu-effects','settings-submenu-soundControl','eq-dropdown','vis-settings-menu','vis-style-menu','library-picker']) {
  const node=document.getElementById(id);ps3SettingsNodes.set(id,{node,parent:node.parentElement});
 }
 availableLibraries=[{Id:'local-library',Name:'Local music'}];
})()`);
const sections={customization:'[data-playing-theme=ps3]',effects:'#progress-particles-btn',soundControl:'#crossfade-btn',equalizer:'#eq-preset-select',language:'.lang-select',library:'#lib-picker-select',about:'#about-app-version'};
for(const [section,control] of Object.entries(sections)){
 await run(`openPS3SettingsPanel('${section}')`);
 assert(await run(`document.getElementById('ps3-settings-content').contains(document.querySelector('${control}'))`),'Control outside XMB: '+section);
 assert(await run("!document.getElementById('settings-overlay').classList.contains('open') && !document.getElementById('eq-overlay').classList.contains('open') && !document.getElementById('library-overlay').classList.contains('open')"),'Floating overlay opened for '+section);
 if(section==='customization'){
  await run("setPS3Color('blue')");
  assert.equal(await run("loadLS('walkman_ps3_color')"),'blue');
 }
 if(section==='language'){
  await run("document.querySelector('#ps3-settings-content .lang-select').value='es';document.querySelector('#ps3-settings-content .lang-select').dispatchEvent(new Event('change',{bubbles:true}))");
  assert.equal(await run('currentLang'),'es');
 }
 if(section==='equalizer'){
  await run("switchSoundTab('vpt')");
  assert(await run("document.getElementById('sound-tab-vpt').classList.contains('active')"));
 }
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
 assert(await run("document.getElementById('ps3-settings-content').hidden"),'Escape did not leave '+section);
 assert.equal(await run('ps3LibraryRows().length'),10);
 assert(await run("[...ps3SettingsNodes.values()].every(({node,parent})=>node.parentElement===parent)"),'Live controls were not restored after '+section);
}
await run(`(()=>{
 const fullscreen=window.toggleFullscreen,clear=window.clearCache;
 window.ps3SettingsActionCalls=[];
 window.toggleFullscreen=()=>ps3SettingsActionCalls.push('fullscreen');window.clearCache=()=>ps3SettingsActionCalls.push('cache');
 document.querySelector('[data-ps3-setting=fullscreen]').click();document.querySelector('[data-ps3-setting=clearCache]').click();
 window.toggleFullscreen=fullscreen;window.clearCache=clear;
})()`);
assert.deepEqual(await run('ps3SettingsActionCalls'),['fullscreen','cache']);
for(const [width,height] of [[1341,772],[390,844],[844,390]]){
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 await run("openPS3SettingsPanel('customization')");await new Promise(r=>setTimeout(r,150));
 assert(await run("document.activeElement.classList.contains('ps3-menu-trigger')"),'Opening settings must focus a visible XMB row');
 assert(await run(`(()=>{const panel=document.getElementById('ps3-settings-content').getBoundingClientRect();return panel.width>0&&panel.left>=0&&panel.right<=innerWidth+1&&panel.top>=0&&panel.bottom<=innerHeight+1;})()`),'Embedded settings overflow at '+width);
 assert(await run(`(()=>{const detail=document.querySelector('.ps3-menu-detail');return detail.scrollWidth<=detail.clientWidth+1 && document.querySelectorAll('.ps3-menu-active').length===1;})()`),'XMB choices overflow at '+width);
 await run("[...document.querySelectorAll('.ps3-menu-trigger')].find(button=>button.textContent.includes(t('ps3Colors'))).click()");
 assert(await run("document.getElementById('ps3-color-settings').classList.contains('ps3-menu-active')"),'XMB submenu did not open its actual controls');
 await run("document.querySelector('#ps3-colors [data-ps3-color=purple]').click()");
 assert.equal(await run("loadLS('walkman_ps3_color')"),'purple','XMB values must apply the actual setting');
 const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifacts,'integrated-settings-'+width+'.png'),Buffer.from(shot.data,'base64'));
 await run('closePS3SettingsPanel()');
}
await run("openPS3SettingsPanel('customization');document.querySelector('.ps3-menu-trigger').focus()");
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown'});
assert.equal(await run("document.activeElement.textContent.includes(t('dynamicAlbums'))"),true,'Down must select the next XMB settings row');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight'});
assert.equal(await run("document.activeElement.id"),'dynamic-albums-toggle','Right must enter the selected settings controls');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
assert(await run("document.activeElement.classList.contains('ps3-menu-trigger') && !document.getElementById('ps3-settings-content').hidden"),'Escape must return from values to the option column');
await run('closePS3SettingsPanel()');
assert.equal(await run("document.querySelectorAll('.ps3-menu-columns,.ps3-menu-values').length"),0,'Temporary XMB layout must be restored on close');
await run("toggleEqualizer()");assert.equal(await run('ps3EmbeddedSettings.key'),'soundEnhancements');
await run("closePS3SettingsPanel();document.querySelector('[data-ps3-setting=serverSettings]').click()");
assert(await run("document.getElementById('emby-modal').style.display==='flex' && document.querySelector('#emby-modal .modal-content') && !ps3EmbeddedSettings"),'Server settings did not open the normal modal');
assert.equal(await run("document.querySelector('[data-ps3-setting=visualizer]')"),null,'Visualizer setting is still present');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight'});
assert.equal(await run("document.querySelector('[aria-current=true][data-ps3-category]').dataset.ps3Category"),'Settings','XMB moved behind the server window');
await run('closeServerModal()');
await run("availableLibraries=[];openPS3SettingsPanel('library')");
assert(await run("document.getElementById('emby-modal').style.display==='flex' && !ps3EmbeddedSettings"),'Empty library settings did not fall back to the normal connection modal');
await run('closeServerModal()');
await run("closePS3SettingsPanel();openPS3SettingsPanel('customization');setPlayingTheme('modern')");
assert(await run("[...ps3SettingsNodes.values()].every(({node,parent})=>node.parentElement===parent) && !document.querySelector('.ps3-embedded-settings')"),'Changing theme did not restore original settings');
await run("toggleSettingsMenu();openSettingsSection('customization')");
assert(await run("document.getElementById('settings-submenu-customization').classList.contains('open') && document.getElementById('settings-submenu-customization').parentElement===document.body"),'Other themes lost settings');
assert.deepEqual(await run('ps3SettingsErrors'),[],'Settings produced an uncaught error');
console.log('PASS Settings controls, normal server window, removed visualizer, navigation and theme isolation');
ws.close();} finally {if(chrome)chrome.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
