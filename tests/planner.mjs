import { pathToFileURL } from 'node:url';
import { distPath, scratchPath } from './paths.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {JSDOM} from 'jsdom';
import {layouts,freshLayout,photoState} from '../dist/layouts.js';
import {makeWalk,canStand} from '../dist/walk.js';
const dir=distPath,out=scratchPath;
const require=createRequire(import.meta.url);
const {createCanvas,Image:NativeImage}=require('@napi-rs/canvas');
const target=process.argv[2]||'sunlit-gallery',live=process.argv.includes('webgl');
const old=freshLayout('walnut-house');delete old.roomId;old.title='Saved personal layout';
const {window}=new JSDOM(readFileSync(dir+'layout.html','utf8'),{url:'https://forma.test/layout.html?room='+target,pretendToBeVisual:true});
const {document}=window,$=id=>document.getElementById(id);
for(const key of ['document','Option','localStorage','location'])globalThis[key]=window[key];
Object.assign(globalThis,{window,devicePixelRatio:1,ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>setTimeout(()=>fn(performance.now()),10),cancelAnimationFrame:clearTimeout});
localStorage.setItem('forma-room-v1',JSON.stringify(old));
const adapters=new WeakMap(),images=new WeakMap(),native=(thing)=>adapters.get(thing)||images.get(thing)||thing;
const fc=$('floor-canvas'),copy=document.createElement.bind(document);
function bridge(canvas,w,h){
 const backing=createCanvas(w,h),context=backing.getContext('2d');adapters.set(canvas,backing);
 const draw=context.drawImage.bind(context);context.drawImage=(src,...args)=>draw(native(src),...args);
 for(const k of ['width','height'])Object.defineProperty(canvas,k,{get:()=>backing[k],set:v=>backing[k]=v});
 canvas.getContext=t=>t==='2d'?context:null;canvas.toBlob=fn=>fn(new Blob([backing.toBuffer('image/png')],{type:'image/png'}));
 return canvas;
}
bridge(fc,900,580);
const inset=$('walk-map-canvas');bridge(inset,170,125);
for(const [prop,value] of Object.entries({clientWidth:170,clientHeight:125}))Object.defineProperty(inset,prop,{get:()=>$('walk-map').hidden?0:value});
for(const [prop,value] of Object.entries({clientWidth:900,clientHeight:580}))Object.defineProperty(fc,prop,{get:()=>fc.hidden?0:value});
fc.getBoundingClientRect=()=>({left:0,top:0,width:900,height:580});fc.setPointerCapture=()=>{};
document.createElement=(tag,...rest)=>{const el=copy(tag,...rest);if(tag==='canvas')bridge(el,1,1);return el;};
window.HTMLCanvasElement.prototype.getContext=()=>null;
globalThis.Image=function(){
 const el=copy('img'),im=new NativeImage();images.set(el,im);
 let url='';for(const name of ['complete','naturalWidth','width','height'])Object.defineProperty(el,name,{get:()=>name==='complete'?im.complete:name==='naturalWidth'?im.width:im[name]});
 Object.defineProperty(el,'src',{get:()=>url,set:value=>{url=value;if(!existsSync(dir+url))return;im.onload=()=>el.onload?.();im.src=readFileSync(dir+value);}});return el;
};
for(const m of document.querySelectorAll('video')){
 let paused=true,duration=11;
 Object.defineProperties(m,{paused:{get:()=>paused},duration:{get:()=>duration},readyState:{get:()=>4},videoWidth:{get:()=>896},videoHeight:{get:()=>504}});
 m.play=async()=>{paused=false;m.dispatchEvent(new window.Event('play'));};m.pause=()=>{paused=true;m.dispatchEvent(new window.Event('pause'));};
}
window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'));};
let cam,loads=0,orbitDelta=0,picks=0,refined=0;
if(live){
 globalThis.importScene=async()=>{
  loads++;await new Promise(r=>setTimeout(r,15));
  return {createScene(viewport,{onReady}){
   const canvas=document.createElement('canvas');viewport.append(canvas);setTimeout(()=>onReady(false),5);
   return {canvas,canRefine:()=>true,refineStill(){refined++;},draw(){},flush(){},rebuild(s){globalThis.lastLight=[s.exposure,s.warmth]},setActive(){},setLighting(s){globalThis.lastLight=[s.exposure,s.warmth]},setDisplayed(){},setView(){},move(){},setWalkPose(p){cam={...p}},reset(){},zoom(){},orbit(dx){orbitDelta+=dx;},pick(){picks++;}};
  }};
 };
 const content=readFileSync(dir+'app.js','utf8').replace("import('./scene.js')","globalThis.importScene()").replaceAll("from './","from '"+pathToFileURL(dir).href);
 writeFileSync(out+'sim-ui-v5-'+target+'.mjs',content);await import(pathToFileURL(out+'sim-ui-v5-'+target+'.mjs').href);
}else await import(pathToFileURL(dir+'app.js').href);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const evt=(id,name)=>$(id).dispatchEvent(new window.Event(name,{bubbles:true,cancelable:true}));
const pointer=(c,name,x,y)=>{const e=new window.Event(name);Object.assign(e,{clientX:x,clientY:y,button:0,pointerId:1,isPrimary:true});c['on'+name](e);};
const state=()=>JSON.parse(localStorage.getItem(target==='personal'?'forma-room-v1':'forma-layout-v3-'+target));
if(target==='personal'){
 assert.equal($('title').textContent,'Saved personal layout');assert.equal($('pieces').length,5);
 $('add').click();assert.equal(state().items.length,5);assert.equal(state().roomId,'personal');console.log('Existing saved planner project opens and edits');window.close();process.exit(0);
}
assert.equal($('room-picker').length,6);assert.equal($('title').textContent,layouts[target].name);assert.equal($('studio-render').hidden,false);
if(live){
 assert.equal(loads,0);$('plan').click();$('walk').click();assert.equal(loads,0);
 assert.equal($('tour-film').hidden,false);$('perspective').click();
 const viewport=$('viewport');viewport.setPointerCapture=()=>{};
 pointer(viewport,'pointerdown',120,120);pointer(viewport,'pointermove',140,120);pointer(viewport,'pointermove',176,125);pointer(viewport,'pointerup',176,125);
 assert.equal(loads,1);await wait(55);
 assert.equal(orbitDelta,56);assert.equal(picks,0);assert.equal($('studio-render').hidden,true);
 assert.equal(refined,0);assert.equal($('refine-view').hidden,false);$('refine-view').click();assert.equal(refined,1);
 $('reset').click();
}
document.querySelector('[data-tab="lighting"]').click();assert.equal($('lighting').hidden,false);
$('light-exposure').value=45;evt('light-exposure','input');evt('light-exposure','change');await wait(150);
$('light-warmth').value=65;evt('light-warmth','input');evt('light-warmth','change');
assert.equal(state().exposure,.45);assert.equal(state().warmth,.65);assert.match($('read-warmth').textContent,/65% warmer/);
if(live){assert.deepEqual(globalThis.lastLight,[.45,.65]);assert.equal($('studio-render').hidden,true);}
else {assert.equal($('studio-render').hidden,false);assert.match($('studio-render').style.filter,/brightness/);}
$('undo').click();assert.equal(state().warmth,0);$('restore-light').click();assert.equal(state().exposure,0);
const startingBudget=$('budget-total').textContent;
$('catalog').value='sofa';$('add').click();assert.notEqual($('budget-total').textContent,startingBudget);
$('undo').click();assert.equal($('budget-total').textContent,startingBudget);
$('plan').click();await wait(1400);assert.equal(fc.hidden,false);
const plan=adapters.get(fc).toBuffer('image/png');writeFileSync(out+'plan-'+target+'.png',plan);
assert.ok(plan.length>40000,'Textured floor and shaded furniture');
$('show-route').click();assert.notDeepEqual(plan,adapters.get(fc).toBuffer('image/png'));
const scene=freshLayout(target),p=scene.items.find(x=>['sofa','sectional','bed'].includes(x.kind));
const scale=Math.min(835/scene.width,480/scene.depth),screenX=450+p.x*scale,screenY=295+p.z*scale;
pointer(fc,'pointerdown',screenX,screenY);pointer(fc,'pointermove',screenX+18,screenY+18);pointer(fc,'pointerup',screenX+18,screenY+18);
assert.notEqual(state().items.find(x=>x.id===p.id).x,p.x);
$('walk').click();assert.equal($('view-status').textContent,live?'Live walkthrough':'Walking route');assert.equal($('play-tour').textContent,'Pause');
$('timeline').value=620;evt('timeline','input');assert.equal($('timeline').value,'620');
if(live){
 assert.ok(cam);assert.ok(canStand(state(),cam.x,cam.z));$('explore').click();assert.ok(!$('manual-controls').hidden);
 const before={...cam};const k=new window.KeyboardEvent('keydown',{key:'s',bubbles:true});document.body.dispatchEvent(k);await wait(200);document.body.dispatchEvent(new window.KeyboardEvent('keyup',{key:'s',bubbles:true}));assert.ok(Math.hypot(before.x-cam.x,before.z-cam.z)>.005);
 $('explore').click();
}
$('undo').click();$('walk').click();assert.equal($('tour-film').hidden,false);assert.match($('tour-film').src,new RegExp(target+'-walk.mp4'));
assert.equal($('walk-map').hidden,false);$('inset-toggle').click();assert.equal($('walk-map').hidden,true);$('inset-toggle').click();assert.equal($('play-tour').textContent,'Pause');$('play-tour').click();assert.equal($('play-tour').textContent,'Play');$('timeline').value=720;evt('timeline','input');assert.ok(Math.abs($('tour-film').currentTime-7.92)<.01);
$('reference').click();assert.ok($('ref-dialog').open);assert.match($('ref-img').src,new RegExp(layouts[target].image));$('close-ref').click();
$('open-footage').click();assert.ok($('footage-dialog').open);assert.ok(!$('footage-video').paused);$('close-footage').click();assert.ok($('footage-video').paused);
$('plan').click();$('catalog').value='chair';$('add').click();assert.equal(state().items.length,scene.items.length+1);
$('rotation').value=45;evt('rotation','input');evt('rotation','change');assert.equal(state().items.at(-1).rotation,45);
$('remove').click();assert.equal(state().items.length,scene.items.length);
$('width').value='6.2';evt('room-form','submit');assert.equal(state().width,6.2);
document.querySelector('.swatch[title="Olive"]').click();assert.equal(state().palette.wall,'#929678');
if(target!=='olive-salon')assert.deepEqual(JSON.parse(localStorage.getItem('forma-photo-drafts-v1'))[target],photoState(state()));
$('undo').click();assert.equal(state().palette.wall,scene.palette.wall);
console.log('Verified',target,live?'live camera controls':'WebGL fallback','floor image / hit testing / furniture / undo / tour / seeking / footprint / film / source reference / finishes');window.close();process.exit(0);
