const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process'),WebSocket=require('ws'),assert=require('node:assert/strict');
const root=process.env.THEME_WEBAPP_ROOT || path.resolve(__dirname,'../..');
assert(fs.readFileSync(path.join(root,'Dockerfile'),'utf8').includes('COPY ./sounds /usr/share/nginx/html/sounds'),'Docker does not ship navigation audio');
assert(fs.readFileSync(path.join(root,'sw.js'),'utf8').includes('./sounds/ps3/click.mp3'),'Navigation audio is missing from the offline cache');
assert(fs.existsSync(path.join(root,'sounds/ps3/click.mp3')),'Navigation audio is missing');
const fileMode = process.env.PS3_TEST_HTTP !== '1';
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'ps3-theme-evidence-'));console.log('Evidence',artifacts);
const server=http.createServer((q,r)=>{let name=decodeURIComponent(new URL(q.url,'http://local').pathname);if(name==='/'){r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(path.join(root,'index.html')));return;}try{let file=path.join(root,name);r.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');r.end(fs.readFileSync(file));}catch{r.statusCode=404;r.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let chrome;try{
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'music-theme-test-'));
chrome=spawn('/usr/bin/google-chrome',['--headless','--disable-background-timer-throttling','--disable-renderer-backgrounding','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
let tabs=await(await fetch('http://127.0.0.1:'+port+'/json')).json(),ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.once('open',r));let id=0,pending=new Map();ws.on('message',raw=>{let m=JSON.parse(raw);if(m.method==='Runtime.consoleAPICalled')console.log('CONSOLE',JSON.stringify(m.params.args));if(m.method==='Runtime.exceptionThrown')console.error('EXCEPTION',JSON.stringify(m.params.exceptionDetails));if(m.id){pending.get(m.id)(m);pending.delete(m.id);}});
const command=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id:n,method,params}));});
const run=async expression=>{let r=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
await command('Runtime.enable');
await command('Runtime.enable');await command('Emulation.setDeviceMetricsOverride',{width:1900,height:700,deviceScaleFactor:1,mobile:false});
await command('Page.navigate',{url:fileMode?require('node:url').pathToFileURL(path.join(root,'index.html')).href:'http://127.0.0.1:'+server.address().port+'/'});

for(let i=0;i<400;i++){if(await run("document.readyState==='complete' && typeof toggleVisualizerView==='function' && typeof audio!=='undefined'"))break;await new Promise(r=>setTimeout(r,100));}


await run("document.getElementById('emby-modal').style.display='none';embyConfig.serverType='local';setPlayingTheme('ps3');switchTab('music')");
await new Promise(r=>setTimeout(r,450));
await run(`(()=>{
 window.ps3MeasuredPeak=0;
 const create=AudioContext.prototype.createBufferSource;
 AudioContext.prototype.createBufferSource=function(){
  const source=create.call(this),context=this,connect=source.connect.bind(source);
  source.connect=(destination,...args)=>{
   const result=connect(destination,...args);
   if(destination===context.destination){
    const meter=context.createAnalyser();meter.fftSize=2048;
    connect(meter);const sink=context.createGain();sink.gain.value=0;meter.connect(sink);sink.connect(context.destination);
    window.ps3Meter=meter;
   }
   return result;
  };
  return source;
 };
 window.ps3MeterTimer=setInterval(()=>{
  if(!window.ps3Meter)return;
  const data=new Float32Array(ps3Meter.fftSize);ps3Meter.getFloatTimeDomainData(data);
  for(const sample of data)ps3MeasuredPeak=Math.max(ps3MeasuredPeak,Math.abs(sample));
 },5);
})()`);
const point=await run(`(()=>{const r=document.querySelector('[data-ps3-category=Albums]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+25};})()`);
await command('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});
await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1});
await new Promise(r=>setTimeout(r,200));
console.log('SOUND STATE',await run(`({url:location.href,enabled:ps3NavigationSound,context:ps3SoundContext?.state,buffer:!!ps3SoundBufferPromise,activation:navigator.userActivation.hasBeenActive})`));
assert(await run('(async()=>!!(await ps3SoundBufferPromise))()'),'Navigation sample failed to load');
assert(await run('ps3MeasuredPeak>.02'),'Actual navigation produced no audio signal');
await new Promise(r=>setTimeout(r,200));
await run('ps3MeasuredPeak=0');
await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight'});
await command('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight'});
await new Promise(r=>setTimeout(r,250));
assert(await run('ps3MeasuredPeak>.02'),'Keyboard XMB navigation produced no audio signal');
await run('setPS3NavigationSound(false)');
await new Promise(r=>setTimeout(r,150));
assert.equal(await run('ps3ClickSources.size'),0,'Sound switch did not stop active audio');
await run('clearInterval(ps3MeterTimer)');
console.log('PASS real mouse and keyboard navigation produce audio with autoplay restrictions',fileMode?'file://':'HTTP');
ws.close();} finally {if(chrome)chrome.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
