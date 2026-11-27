import { distPath, scratchPath } from './paths.mjs';
import fs from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import * as T from '../dist/three.js';
import {layouts,freshLayout} from '../dist/layouts.js';
import {makeWalk} from '../dist/walk.js';
import {createHash} from 'node:crypto';
const dist=distPath,out=scratchPath;
await fs.mkdir(out,{recursive:true});
const require=createRequire(import.meta.url);
const {createCanvas}=require('@napi-rs/canvas');
globalThis.document={hidden:false,createElement:()=>createCanvas(96,96)};
globalThis.self=globalThis;
globalThis.devicePixelRatio=2;
globalThis.ResizeObserver=class{observe(){}};
let next=0;const frames=new Map();globalThis.cancelAnimationFrame=id=>frames.delete(id);globalThis.requestAnimationFrame=fn=>{frames.set(++next,fn);return next;};
function flush(){const copy=[...frames.values()];frames.clear();for(const fn of copy)fn(performance.now());}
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
let captured,draws=0;
globalThis.CaptureRenderer=class{
 constructor(){globalThis.testRenderer=this;this.shadowMap={};this.capabilities={getMaxAnisotropy:()=>1,isWebGL2:false};this.domElement={};}
 setPixelRatio(){}setSize(){}render(scene,cam){scene.updateMatrixWorld(true);cam.updateMatrixWorld();draws++;captured={scene,cam};}
};
T.TextureLoader.prototype.load=function(url){const t=new T.Texture();t.name=fileURLToPath(url);return t;};
const orig=await fs.readFile(dist+'scene.js','utf8');
const src=orig.replace('new T.WebGLRenderer(', 'new globalThis.CaptureRenderer(')
 .replaceAll("from './","from '"+pathToFileURL(dist).href)
 .replace("new URL('./layout-assets/' + name, import.meta.url).href","'"+pathToFileURL(dist+'layout-assets/').href+"'+name");
await fs.writeFile(out+'capture.mjs',src);
const {createScene}=await import(pathToFileURL(out+'capture.mjs').href);
const viewport={append(){},clientWidth:1100,clientHeight:660};
for(const id of ['walnut-house','sunlit-gallery','linen-suite']){
 let ready;const complete=new Promise(r=>ready=r);
 const api=createScene(viewport,{onReady:ready}),state=freshLayout(id);
 api.rebuild(state);api.setView('3d');await complete;flush();api.draw();flush();
 const world=captured.scene;let triangles=0;const group=()=>world.getObjectByProperty('isScene',true);
 world.traverseVisible(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});
 const first=state.items.find(p=>p.kind!=='rug'),find=()=>{let obj;world.traverse(o=>{if(o.userData.id===first.id)obj=o;});return obj;};
 const meshKeys=()=>{const ids=new Set();world.traverse(o=>{if(o.isMesh)ids.add(o.geometry.uuid);});return ids;};
 const original=find(),geos=meshKeys();
 draws=0;for(let i=0;i<120;i++)api.orbit(1,-.01);flush();const burst=draws;
 const t=performance.now();first.x+=.08;api.move(first);api.rebuild(state);flush();const moveMs=performance.now()-t;
 const after=meshKeys();const replaced=[...geos].filter(k=>!after.has(k)).length;
 console.log(JSON.stringify({id,triangles:Math.round(triangles),renderCallsPerBurst:burst,geometriesReplacedByMove:replaced,originalFurnitureRetained:original===find(),shadowPixels:world.children.find(o=>o.isDirectionalLight).shadow.mapSize.x**2,commitMs:+moveMs.toFixed(2)}));
}
