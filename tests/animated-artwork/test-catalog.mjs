import test from 'node:test';
import assert from 'node:assert/strict';
import {albumName,appleMotionUrl,artistMatches,buildCatalog,lookup,normalize,validVideo} from '../../tools/build-artwork-catalog.mjs';

const VIDEO='https://mvod.itunes.apple.com/itunes-assets/Video/v4/ab/cd/ef/abcdef.m3u8';
const page=(id,url)=>`<script id="serialized-server-data" type="application/json">${JSON.stringify([{data:{sections:[{items:[{id:String(id),contentDescriptor:{identifiers:{storeAdamID:String(id)}},videoArtwork:url?{dictionary:{motionDetailSquare:{video:url}}}:null,tallVideoArtwork:null},{id:'recommendation',videoArtwork:{video:VIDEO}}]}]}}])}</script>`;

test('validVideo only accepts Apple HTTPS HLS URLs',()=>{
  assert.equal(validVideo(VIDEO),true);
  assert.equal(validVideo('http://mvod.itunes.apple.com/a.m3u8'),false);
  assert.equal(validVideo('https://evil.example/a.m3u8'),false);
  assert.equal(validVideo('https://mvod.itunes.apple.com/a.mp4'),false);
  assert.equal(validVideo('not a url'),false);
});

test('artist and album normalization',()=>{
  assert.equal(normalize('Krewella & Friends'),'krewellafriends');
  assert.equal(albumName('AL GOLPITO - Single'),albumName('Al Golpito'));
  assert.equal(albumName('Get Wet (EP)'),'getwet');
  assert.equal(artistMatches('Krewella','Krewella & Friends'),true);
  assert.equal(artistMatches('Krewella','Other Artist'),false);
});

test('appleMotionUrl reads only the matching album motion artwork',()=>{
  assert.equal(appleMotionUrl(page(1440833098,VIDEO),1440833098),VIDEO);
  assert.equal(appleMotionUrl(page(1440833098,''),1440833098),'');
  assert.throws(()=>appleMotionUrl('<html></html>',1),/metadata unavailable/);
});

test('lookup filters by artist and album and returns Apple artwork',async()=>{
  const requested=[];
  const load=async url=>{
    requested.push(url);
    const target=new URL(url);
    if(target.hostname==='itunes.apple.com'){
      assert.equal(target.searchParams.get('entity'),'album');
      return JSON.stringify({results:[
        {collectionId:1440833098,artistName:'Krewella',collectionName:'Get Wet'},
        {collectionId:42,artistName:'Other Artist',collectionName:'Get Wet'},
      ]});
    }
    assert.equal(url,'https://music.apple.com/es/album/1440833098');
    return page(1440833098,VIDEO);
  };
  assert.deepEqual(await lookup('Krewella','Get Wet',load),{status:'found',url:VIDEO});
  assert.equal(requested.length,2);
});

test('lookup returns missing when no album matches',async()=>{
  const load=async url=>JSON.stringify({results:url.startsWith('https://itunes.apple.com/search?')
    ? [{collectionId:1,artistName:'Other',collectionName:'Other Album'}]
    : []});
  assert.deepEqual(await lookup('Krewella','Get Wet',load),{status:'missing',url:''});
});

test('buildCatalog reuses fresh entries, refreshes when asked and deduplicates',async()=>{
  const now=1000000;
  const previous={schema:1,albums:[{artist:'Krewella',album:'Get Wet',status:'found',url:VIDEO,checkedAt:now-10}]};
  let calls=0;
  const search=async()=>{calls++;return {status:'found',url:VIDEO};};
  const albums=[{artist:'Krewella',album:'Get Wet'},{artist:'Krewella',album:'Get Wet'},{artist:'Quevedo',album:'EL BAIFO'}];
  const freshRun=await buildCatalog(albums,previous,{search,now});
  assert.equal(calls,1);
  assert.equal(freshRun.catalog.albums.length,2);
  assert.equal(freshRun.catalog.version.length,16);
  const refreshed=await buildCatalog(albums,previous,{search,now,refresh:true});
  assert.equal(calls,3);
  assert.equal(refreshed.catalog.albums.length,2);
  assert.ok(refreshed.catalog.albums.every(entry=>entry.status==='found'));
});

test('buildCatalog keeps a previous URL on failure and marks unknown albums unavailable',async()=>{
  const now=1000000;
  const previous={schema:1,albums:[{artist:'Krewella',album:'Get Wet',status:'found',url:VIDEO,checkedAt:now-40*86400}]};
  const search=async(artist)=>{
    if(artist==='Krewella')throw new Error('upstream down');
    return {status:'missing',url:''};
  };
  const {catalog,warnings}=await buildCatalog([
    {artist:'Krewella',album:'Get Wet'},
    {artist:'Unknown',album:'Album'},
    {artist:'',album:'Invalid'},
  ],previous,{search,now});
  assert.equal(catalog.albums[0].status,'found');
  assert.equal(catalog.albums[0].url,VIDEO);
  assert.equal(catalog.albums[1].status,'missing');
  assert.equal(catalog.albums.length,2);
  assert.equal(warnings.length,2);
});
