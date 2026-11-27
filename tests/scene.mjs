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
 if(String(u).endsWith('.glb'))modelFetches.add(String(u).split('/').at(-1));
 if(String(u).startsWith('file:'))return new Response(await fs.readFile(fileURLToPath(u)));
 return realFetch(url,...rest);
};
globalThis.createImageBitmap=async blob=>{
 const buffer=Buffer.from(await blob.arrayBuffer()),hash=createHash('sha1').update(buffer).digest('hex');
 const file=out+hash+(blob.type.includes('png')?'.png':'.jpg');await fs.writeFile(file,buffer);
 return {width:768,height:768,close(){},file};
};
let captured,draws=0,shadows=0,modelFetches=new Set(),disposed=new Set();
globalThis.CaptureRenderer=class{
 constructor(){globalThis.testRenderer=this;this.shadowMap={};this.capabilities={getMaxAnisotropy:()=>1,isWebGL2:false};this.domElement={};}
 setPixelRatio(){}setSize(){}render(scene,cam){scene.updateMatrixWorld(true);cam.updateMatrixWorld();draws++;if(this.shadowMap.autoUpdate||this.shadowMap.needsUpdate){shadows++;this.shadowMap.needsUpdate=false;}captured={scene,cam};}
};
T.TextureLoader.prototype.load=function(url){const t=new T.Texture();t.name=fileURLToPath(url);return t;};
const orig=await fs.readFile(dist+'scene.js','utf8');
const src=orig.replace('new T.WebGLRenderer(', 'new globalThis.CaptureRenderer(')
 .replaceAll("from './","from '"+pathToFileURL(dist).href)
 .replace("new URL('./layout-assets/' + name, import.meta.url).href","'"+pathToFileURL(dist+'layout-assets/').href+"'+name");
await fs.writeFile(out+'capture.mjs',src);
const {createScene}=await import(pathToFileURL(out+'capture.mjs').href);
const viewport={append(){},clientWidth:1100,clientHeight:660};
import assert from 'node:assert/strict';
for(const id of Object.keys(layouts)){
 modelFetches.clear();let loadCount=0,ready;const complete=new Promise(r=>ready=r);
 const api=createScene(viewport,{onReady(){loadCount++;ready();}}),state=freshLayout(id);
 api.rebuild(state);await complete;flush();
 assert.deepEqual([...modelFetches].sort(),[...new Set(state.items.filter(p=>['sofa','chair','plant'].includes(p.kind)&&!(id==='walnut-house'&&p.kind==='sofa')).map(p=>p.kind+'.glb'))].sort());
 const world=captured.scene,sun=world.children.find(o=>o.isDirectionalLight);
 const before=sun.color.getHex();
 api.setLighting({exposure:.7,warmth:.7});flush();
 assert.notEqual(sun.color.getHex(),before);assert.equal(globalThis.testRenderer.toneMappingExposure,1.03*2**.7);
 api.setLighting(state);flush();assert.equal(sun.color.getHex(),before);
 const meshes=()=>{let n=0;world.traverse(o=>{if(o.isMesh)n++;});return n;};
 const count=meshes();assert.ok(count>40);
 const get=id=>{let obj;world.traverse(o=>{if(o.userData.id===id)obj=o;});return obj;};
 const piece=state.items.find(i=>i.kind!=='rug'),first=get(piece.id),rest=state.items.filter(i=>i!==piece).map(i=>get(i.id));
 const shadow=shadows;for(let i=0;i<20;i++){api.orbit(.2,0);flush();}assert.equal(shadows,shadow,'stable cutaway has no shadow pass on orbit');
 piece.x+=.04;api.move(piece);api.rebuild(state);flush();assert.equal(get(piece.id),first);assert.equal(shadows,shadow+1);
 state.items.push({id:'extra',kind:'lamp',x:1,z:1,rotation:0});api.rebuild(state);flush();assert.ok(get('extra'));assert.equal(get(piece.id),first);
 const lamp=get('extra');let freed=false;lamp.children[0].geometry.addEventListener('dispose',()=>freed=true);
 state.items.pop();api.rebuild(state);flush();assert.ok(freed);assert.equal(meshes(),count);assert.equal(get('extra'),undefined);
 state.width+=.2;api.rebuild(state);flush();assert.equal(get(piece.id),first);
 state.palette.wall='#b5b095';api.rebuild(state);flush();assert.equal(get(piece.id),first);
 state.palette.fabric='#b66242';api.rebuild(state);flush();assert.notEqual(get(piece.id),first);
 const route=makeWalk(state);api.setView('walk');
 for(const t of [0,.25,.5,.75,1]){
  const pose=route.sample(t);api.setWalkPose(pose);flush();const cam=captured.cam;
  for(const k of ['x','y','z'])assert.ok(Math.abs(cam.position[k]-pose[k])<.001);
 }
 api.setDisplayed(false);const n=draws;api.draw();flush();assert.equal(draws,n);
 console.log('Passed',id,': required models, retained furniture, lighting, shadow cache, disposal and first-person cameras.');
}
