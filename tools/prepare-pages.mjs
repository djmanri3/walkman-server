#!/usr/bin/env node
// Build the static-only Pages artifact.
import {cp,mkdir,readdir,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
let output=resolve(root,'_site');
for(let i=2;i<process.argv.length;i++){
  if(process.argv[i]==='--out')output=resolve(process.argv[++i]);
  else throw new Error('Usage: node tools/prepare-pages.mjs [--out directory]');
}
await mkdir(output,{recursive:true});
if((await readdir(output)).length)throw new Error('The Pages output directory must be empty. Choose a new --out directory.');
const assets=['index.html','manifest.json','version.json','sw.js','css','js','vendor','sounds','icons','images','backgrounds','artwork'];
for(const asset of assets)await cp(resolve(root,asset),resolve(output,asset),{recursive:true});
const config={language:'English',serverType:'Emby',serverUrl:'',sensmeStorage:'client'};
await writeFile(resolve(output,'config.js'),'// Public configuration generated for GitHub Pages.\nwindow.WALKMAN_CONFIG = '+JSON.stringify(config,null,2)+';\n');
await writeFile(resolve(output,'.nojekyll'),'');
console.log('Pages artifact generated.');
