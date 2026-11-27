import fs from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import * as T from '../dist/three.js';
import {layouts,freshLayout} from '../dist/layouts.js';
import {makeWalk} from '../dist/walk.js';
import {createHash} from 'node:crypto';
import path from 'node:path';
const dist=fileURLToPath(new URL('../dist/',import.meta.url));
const out=path.resolve(process.argv[2] || '.test-output/geometry')+path.sep;
await fs.mkdir(out,{recursive:true});
const require=createRequire(import.meta.url);
const {createCanvas}=require('@napi-rs/canvas');
globalThis.document={hidden:false,createElement:()=>createCanvas(96,96)};
globalThis.self=globalThis;
globalThis.devicePixelRatio=1;
globalThis.ResizeObserver=class{observe(){}};
globalThis.cancelAnimationFrame=()=>{};
globalThis.requestAnimationFrame=()=>0;
globalThis.ProgressEvent=class {constructor(type,fields){Object.assign(this,fields);this.type=type;}};
const realFetch=globalThis.fetch;
globalThis.fetch=async function(url,...rest){
 const u=url.url||url;
 if(String(u).startsWith('file:'))return new Response(await fs.readFile(fileURLToPath(u)));
 return realFetch(url,...rest);
};
globalThis.createImageBitmap=async blob=>{
 const buffer=Buffer.from(await blob.arrayBuffer()),hash=createHash('sha1').update(buffer).digest('hex');
 const file=out+hash+(blob.type.includes('png')?'.png':'.jpg');await fs.writeFile(file,buffer);
 return {width:768,height:768,close(){},file};
};
let captured;
globalThis.CaptureRenderer=class{
 constructor(){this.shadowMap={};this.capabilities={getMaxAnisotropy:()=>1,isWebGL2:false};this.domElement={};}
 setPixelRatio(){}setSize(){}render(scene,cam){captured={scene,cam};}
};
T.TextureLoader.prototype.load=function(url){const t=new T.Texture();t.name=fileURLToPath(url);return t;};
const orig=await fs.readFile(dist+'scene.js','utf8');
const src=orig.replace('new T.WebGLRenderer(', 'new globalThis.CaptureRenderer(')
 .replaceAll("from './","from '"+pathToFileURL(dist).href)
 .replace("new URL('./layout-assets/' + name, import.meta.url).href","'"+pathToFileURL(dist+'layout-assets/').href+"'+name");
await fs.writeFile(out+'capture.mjs',src);
const {createScene}=await import(pathToFileURL(out+'capture.mjs').href);
function vec(v){return v.toArray();}
for(const id of Object.keys(layouts)){
 let ready;
 const loaded=new Promise(resolve=>ready=resolve);
 const scene=createScene({append(){},clientWidth:1280,clientHeight:760},{onReady:ready});
 const state=freshLayout(id);
 scene.rebuild(state);scene.setView('3d');await loaded;scene.flush();
 const {scene:world,cam}=captured;world.updateMatrixWorld(true);cam.updateMatrixWorld();
 let bits=[],total=0;const materials=[],geos=[],meshes=[];
 const geometryIds=new Map(),materialIds=new Map();
 function put(array){
  if(!array)return;
  const bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength);bits.push(bytes);
  const rec=[total,array.length,array.BYTES_PER_ELEMENT];total+=bytes.length;return rec;
 }
 function texture(t){if(!t)return;const source=t.image?.file||(t.name?path.resolve(dist,'layout-assets',t.name):undefined);return source?path.relative(process.cwd(),source).split(path.sep).join('/'):undefined;}
 world.traverse(o=>{
  if(!o.isMesh||o.userData.contact||!o.parent)return;
  const g=o.geometry,m=o.material;if(Array.isArray(m))throw Error('Unsupported multiple material');
  if(!geometryIds.has(g)){
   geometryIds.set(g,geos.length);geos.push({v:put(g.attributes.position.array),n:put(g.attributes.normal.array),uv:put(g.attributes.uv?.array),ix:put(g.index?.array)});
  }
  if(!materialIds.has(m)){
   materialIds.set(m,materials.length);materials.push({col:vec(m.color),rough:m.roughness??.8,metal:m.metalness??0,map:texture(m.map),normal:texture(m.normalMap),em:m.emissive?vec(m.emissive):[0,0,0],intensity:m.emissiveIntensity||0,basic:m.isMeshBasicMaterial||false,alphaTest:m.alphaTest||0});
  }
  let parent=o,kind=null,item=null,visible=true;
  while(parent){if(!parent.visible)visible=false;if(parent.userData.kind){kind=parent.userData.kind;item=parent.userData.id;}parent=parent.parent;}
  meshes.push({g:geometryIds.get(g),m:materialIds.get(m),matrix:vec(o.matrixWorld),kind,item,visible,casts:o.castShadow});
 });
 const tour=makeWalk(state);
 const movement=Array.from({length:121},(_,i)=>tour.sample(i/120));
 await fs.writeFile(out+id+'.bin',Buffer.concat(bits));await fs.writeFile(out+id+'.json',JSON.stringify({state,def:layouts[id],materials,geos,meshes,movement,camera:{position:vec(cam.position),quaternion:vec(cam.quaternion),fov:cam.fov}}));
 console.log(id,meshes.length,'meshes',Math.round(total/1048576)+' MB');
}
