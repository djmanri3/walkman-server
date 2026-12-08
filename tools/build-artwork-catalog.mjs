#!/usr/bin/env node
// Generate the static animated-artwork catalog used by GitHub Pages.
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const APPLE_HOSTS=new Set(['itunes.apple.com','music.apple.com']);
const VIDEO_HOSTS=new Set(['mvod.itunes.apple.com','mvod.itunes.apple.com.edgesuite.net']);
const FOUND_TTL=30*86400;
const MISSING_TTL=7*86400;

export function normalize(value){
  return String(value).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
}
export function albumName(value){
  return normalize(String(value).replace(/\s*(?:[-–—]\s*|\(\s*|\[\s*)(?:single|ep)\s*[)\]]?\s*$/i,''));
}
export function artistMatches(expected,actual){
  if(normalize(expected)===normalize(actual))return true;
  const split=value=>String(value).split(/\s*(?:&|,|;|\bfeat\.?|\bft\.?|\bwith\b)\s*/i).map(normalize).filter(Boolean);
  const candidates=split(actual);
  return split(expected).some(artist=>candidates.includes(artist));
}
export function validVideo(url){
  try{
    const parsed=new URL(url);
    return parsed.protocol==='https:' && VIDEO_HOSTS.has(parsed.hostname)
      && !parsed.username && !parsed.password && parsed.pathname.endsWith('.m3u8');
  }catch{return false;}
}
function serializedData(page){
  const match=String(page).match(/<script[^>]*\bid=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/i);
  return match?match[1]:'';
}
function* walk(value,depth=0){
  if(depth>48)return;
  if(Array.isArray(value)){for(const child of value)yield* walk(child,depth+1);return;}
  if(value&&typeof value==='object'){yield value;for(const child of Object.values(value))yield* walk(child,depth+1);return;}
  if(typeof value==='string'&&(value.startsWith('{')||value.startsWith('['))){
    try{yield* walk(JSON.parse(value),depth+1);}catch{}
  }
}
export function appleMotionUrl(page,identifier){
  const data=serializedData(page);
  if(!data)throw new Error('Apple metadata unavailable');
  const payload=JSON.parse(data);
  for(const node of walk(payload)){
    if(!('videoArtwork' in node)&&!('tallVideoArtwork' in node))continue;
    const descriptor=node.contentDescriptor||{};
    const ids=[node.id,(descriptor.identifiers||{}).storeAdamID];
    for(const item of walk(descriptor))ids.push(item.id);
    if(!ids.map(String).includes(String(identifier)))continue;
    for(const key of ['videoArtwork','tallVideoArtwork']){
      for(const artwork of walk(node[key])){
        if(validVideo(artwork.video))return artwork.video;
      }
    }
  }
  return '';
}
export async function loadText(url,fetchImpl=fetch){
  let current=url;
  for(let attempt=0;attempt<5;attempt++){
    const target=new URL(current);
    if(target.protocol!=='https:'||!APPLE_HOSTS.has(target.hostname))throw new Error('Invalid upstream');
    const response=await fetchImpl(target,{redirect:'manual',headers:{'User-Agent':'Mozilla/5.0 WalkmanArtwork/5.0','Accept':'application/json,text/html'},signal:AbortSignal.timeout(7000)});
    if([301,302,303,307,308].includes(response.status)){
      const location=response.headers.get('location');
      if(!location)throw new Error('Unexpected upstream redirect');
      current=new URL(location,current).href;
      continue;
    }
    if(!response.ok)throw new Error('Upstream request failed');
    const text=await response.text();
    if(text.length>4*1024*1024)throw new Error('Metadata too large');
    return text;
  }
  throw new Error('Too many upstream redirects');
}
export async function lookup(artist,album,load=loadText){
  const candidates=[],seen=new Set();
  for(const entity of ['album','song']){
    const query=new URLSearchParams({term:artist+' '+album,entity,country:'es',limit:'25'});
    const catalog=JSON.parse(await load('https://itunes.apple.com/search?'+query));
    for(const entry of catalog.results||[]){
      const identifier=String(entry.collectionId??'');
      if(/^\d+$/.test(identifier)&&!seen.has(identifier)
        &&artistMatches(artist,entry.artistName||'')
        &&albumName(album)===albumName(entry.collectionName||'')){
        seen.add(identifier);
        candidates.push(entry);
      }
    }
    if(candidates.length)break;
  }
  candidates.sort((a,b)=>(normalize(a.collectionName||'')!==normalize(album))-(normalize(b.collectionName||'')!==normalize(album)));
  for(const entry of candidates.slice(0,2)){
    const url=appleMotionUrl(await load('https://music.apple.com/es/album/'+entry.collectionId),entry.collectionId);
    if(url)return {status:'found',url};
  }
  return {status:'missing',url:''};
}
function albumKey(artist,album){
  return JSON.stringify([normalize(artist),albumName(album)]);
}
function previousEntries(catalog){
  const entries=new Map();
  if(catalog&&Array.isArray(catalog.albums)){
    for(const entry of catalog.albums){
      if(entry&&typeof entry.artist==='string'&&typeof entry.album==='string'){
        entries.set(albumKey(entry.artist,entry.album),entry);
      }
    }
  }
  return entries;
}
function fresh(entry,now){
  const checked=Number(entry?.checkedAt);
  if(!Number.isFinite(checked))return false;
  const ttl=entry.status==='found'?FOUND_TTL:MISSING_TTL;
  return now-checked<ttl;
}
function checkedResult(result,artist,album,now){
  const status=result?.status;
  const url=status==='found'?result.url||'':'';
  if(!['found','missing'].includes(status))throw new Error('Invalid artwork status');
  if(status==='found'&&!validVideo(url))throw new Error('Invalid artwork URL');
  return {artist,album,status,url,checkedAt:now};
}
export async function buildCatalog(albums,previous,{search=lookup,refresh=false,now=Date.now()/1000}={}){
  const cached=previousEntries(previous);
  const seen=new Set(),catalog=[],warnings=[];
  for(const item of albums){
    if(!item||typeof item.artist!=='string'||typeof item.album!=='string'||!item.artist.trim()||!item.album.trim()){
      warnings.push('Ignoring album entry without artist and album');
      continue;
    }
    const artist=item.artist.trim(),album=item.album.trim(),key=albumKey(artist,album);
    if(seen.has(key))continue;
    seen.add(key);
    const old=cached.get(key);
    if(old&&!refresh&&fresh(old,now)){
      catalog.push({...old,artist,album});
      continue;
    }
    try{
      catalog.push(checkedResult(await search(artist,album),artist,album,now));
    }catch(error){
      if(old&&old.status==='found'&&validVideo(old.url||'')){
        catalog.push({...old,artist,album});
        warnings.push(`${artist} · ${album}: kept previous URL (${error.message||error})`);
      }else{
        catalog.push({artist,album,status:'unavailable',url:'',checkedAt:now});
        warnings.push(`${artist} · ${album}: ${error.message||error}`);
      }
    }
  }
  const signature=catalog.map(entry=>JSON.stringify([entry.artist,entry.album,entry.status,entry.url])).join('\n');
  return {
    catalog:{
      schema:1,
      version:createHash('sha256').update(signature).digest('hex').slice(0,16),
      generatedAt:new Date(now*1000).toISOString(),
      albums:catalog
    },
    warnings
  };
}
async function readJson(path){
  try{return JSON.parse(await readFile(path,'utf8'));}catch{return null;}
}
async function main(){
  const args=process.argv.slice(2);
  let albumsPath=resolve(ROOT,'artwork/albums.json'),output=resolve(ROOT,'artwork/catalog.json'),refresh=false;
  for(let i=0;i<args.length;i++){
    if(args[i]==='--albums')albumsPath=resolve(args[++i]);
    else if(args[i]==='--out')output=resolve(args[++i]);
    else if(args[i]==='--refresh')refresh=true;
    else throw new Error('Usage: node tools/build-artwork-catalog.mjs [--albums list.json] [--out catalog.json] [--refresh]');
  }
  const albums=await readJson(albumsPath);
  if(!Array.isArray(albums))throw new Error('The album list must be a JSON array');
  const {catalog,warnings}=await buildCatalog(albums,await readJson(output),{refresh});
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify(catalog,null,2)+'\n');
  for(const warning of warnings)console.warn('warning:',warning);
  console.log(`Wrote ${catalog.albums.length} albums to ${output}`);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(error=>{console.error(error);process.exitCode=1;});
}
