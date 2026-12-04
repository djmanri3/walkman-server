const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process'),WebSocket=require('ws'),assert=require('node:assert/strict');
const root=process.env.THEME_WEBAPP_ROOT || path.resolve(__dirname,'../..');
const fileMode = process.env.THEME_TEST_FILE === '1';
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'player-theme-evidence-'));console.log('Evidence',artifacts);
const server=http.createServer((q,r)=>{let name=decodeURIComponent(new URL(q.url,'http://local').pathname);if(name==='/'){r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(path.join(root,'index.html')));return;}try{let file=path.join(root,name);r.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');r.end(fs.readFileSync(file));}catch{r.statusCode=404;r.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let chrome;try{
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'player-theme-test-'));
chrome=spawn('/usr/bin/google-chrome',['--headless','--disable-background-timer-throttling','--disable-renderer-backgrounding','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
let tabs=await(await fetch('http://127.0.0.1:'+port+'/json')).json(),ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.once('open',r));let id=0,pending=new Map();ws.on('message',raw=>{let m=JSON.parse(raw);if(m.method==='Runtime.consoleAPICalled')console.log('CONSOLE',JSON.stringify(m.params.args));if(m.method==='Runtime.exceptionThrown')console.error('EXCEPTION',JSON.stringify(m.params.exceptionDetails));if(m.id){pending.get(m.id)(m);pending.delete(m.id);}});
const command=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id:n,method,params}));});
const run=async expression=>{let r=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
await command('Runtime.enable');await command('Emulation.setDeviceMetricsOverride',{width:1900,height:700,deviceScaleFactor:1,mobile:false});
await command('Page.navigate',{url:fileMode?require('node:url').pathToFileURL(path.join(root,'index.html')).href:'http://127.0.0.1:'+server.address().port+'/'});

for(let i=0;i<400;i++){if(await run("document.readyState==='complete' && typeof toggleVisualizerView==='function' && typeof audio!=='undefined'"))break;await new Promise(r=>setTimeout(r,100));}


await run("document.getElementById('emby-modal').style.display='none';switchTab('playing');document.getElementById('track-title-text').textContent='Album artwork size';document.getElementById('track-artist').textContent='Test artist';document.getElementById('track-album').textContent='Test album';const style=document.createElement('style');style.textContent='.art-card { transition: none !important; }';document.head.append(style)");
for (const [width,height] of [[1440,900],[1920,1080],[390,844],[320,640],[844,390],[768,1024]]) {
 await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 for (const theme of ['modern','classic','z1','music','ericsony','walkmanhires']) {
  await run(`setCarouselZoom(100);applyPlayingTheme('${theme}');document.getElementById('view-playing').scrollTop=0`);
  const base=await run("document.getElementById('card-current').offsetWidth");
  let previous=0;
  for (const zoom of [55,85,100,125,150,175]) {
   await run(`setCarouselZoom(${zoom})`);
   await new Promise(r=>setTimeout(r,30));
   const size=await run("document.getElementById('card-current').offsetWidth");
   assert(size>=previous,`${theme} shrinks at ${zoom}% on ${width}`);
   const limit=theme==='classic'?(width-(width<=640?48:120))/1.34:width-({modern:32,z1:32,music:64,ericsony:width/height<=1.2?20:56,walkmanhires:56}[theme]);
   assert(Math.abs(size-Math.min(base*zoom/100,limit))<=2,`${theme} ignores ${zoom}% on ${width}: ${size}, base ${base}`);
   previous=size;
   if (theme==='walkmanhires') {
    const centering=await run(`(()=>{
     const view=document.getElementById('view-playing'), style=getComputedStyle(view);
     const art=document.getElementById('card-current').getBoundingClientRect();
     const available=view.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
     const columns=style.gridTemplateColumns.split(' ').map(Number.parseFloat);
     const expectedColumn=columns.length===1?available:Math.max(art.width,(available-parseFloat(style.columnGap))/2);
     return {center:art.x+art.width/2,expected:view.getBoundingClientRect().x+parseFloat(style.paddingLeft)+expectedColumn/2};
    })()`);
    assert(Math.abs(centering.center-centering.expected)<2,`Walkman Hi-Res sleeve is not centered at ${zoom}% on ${width}: ${JSON.stringify(centering)}`);
   }

   const layout=await run(`(()=>{
    const art=document.getElementById('card-current').getBoundingClientRect();
    const selectors=['.track-header-wrapper','.progress-container', ...('${theme}'==='ericsony'?[]:['.controls'])];
    return {left:art.left,right:art.right,overlap:selectors.some(selector=>{
     const r=document.querySelector('#view-playing '+selector).getBoundingClientRect();
     return Math.min(art.right,r.right)>Math.max(art.left,r.left)+1 && Math.min(art.bottom,r.bottom)>Math.max(art.top,r.top)+1;
    })};
   })()`);
   assert(layout.left>=-1&&layout.right<=width+1,`${theme} artwork clipped at ${zoom}% on ${width}: ${JSON.stringify(layout)}`);
   assert(!layout.overlap,`${theme} artwork overlaps metadata or controls at ${zoom}% on ${width}`);
   await run("document.querySelector('#view-playing .controls').scrollIntoView({block:'center'})");
   const reachable=await run("(()=>{const r=document.querySelector('#view-playing .controls').getBoundingClientRect();return r.top>=-1&&r.bottom<=innerHeight+1})()");
   assert(reachable,`${theme} transport unreachable at ${zoom}% on ${width}`);
  }
  if (width===768 || width===1440) {
   await run("document.getElementById('view-playing').scrollTop=0");
   const shot=await command('Page.captureScreenshot',{format:'png'});
   fs.writeFileSync(path.join(artifacts,`${theme}-${width}-175.png`),Buffer.from(shot.data,'base64'));
  }
  console.log('PASS artwork size',theme,width,height);
 }
}
ws.close();}finally{chrome?.kill();server.close();}})().catch(e=>{console.error(e);process.exitCode=1});
