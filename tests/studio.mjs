import { pathToFileURL } from 'node:url';
import { distPath } from './paths.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createCanvas, Image: NativeImage, Path2D, loadImage } = require('@napi-rs/canvas');
const dist = distPath;
const dom = new JSDOM(readFileSync(dist + 'index.html', 'utf8'), { url: 'https://forma.test/', pretendToBeVisual:true });
const { window } = dom, { document } = window;
for (const key of ['document','Option','localStorage','location']) globalThis[key] = window[key];
Object.assign(globalThis, {
  window, Path2D,
  matchMedia:()=>({matches:true}),
  requestAnimationFrame:fn=>setImmediate(fn),
  cancelAnimationFrame:clearImmediate,
  ResizeObserver:class {observe(){} disconnect(){}}
});
window.IntersectionObserver = globalThis.IntersectionObserver = class {observe(){} disconnect(){}};
globalThis.Image = class extends NativeImage {
  set src(path){ super.src = readFileSync(dist + path); }
};
window.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
window.HTMLDialogElement.prototype.close = function(){this.open=false;this.dispatchEvent(new window.Event('close'));};
window.Element.prototype.animate = ()=>{};
const make = document.createElement.bind(document);
document.createElement = (tag,...rest)=>tag.toLowerCase()==='canvas'?createCanvas(1,1):make(tag,...rest);
for(const canvas of document.querySelectorAll('canvas')){
  const backing=createCanvas(1,1);
  for(const k of ['width','height']){
    Object.defineProperty(canvas,k,{get:()=>backing[k],set:v=>{backing[k]=v;}});
  }
  canvas.getContext=(type,options)=>backing.getContext(type,options);
  canvas.getBoundingClientRect=()=>({left:0,top:0,width:680,height:500});
}
let exportFile;
window.HTMLAnchorElement.prototype.click = function(){
  if(this.download)exportFile={filename:this.download,url:this.href};
};
const $ = id=>document.getElementById(id);
const click=(node)=>{assert.ok(node);assert.ok(!node.disabled);node.click();};
async function until(condition,message) {
  for(let i=0; i<300; i++){
    if(condition())return;
    await new Promise(r=>setTimeout(r,10));
  }
  throw new Error(message);
}
await import(pathToFileURL(dist+'studio.js').href);
assert.equal($('cards').children.length,4);
click($('film').children[1]);
assert.equal($('hero-name').textContent,'Sunlit Gallery');
assert.match($('hero-tour').href,/sunlit-gallery&view=walk/);
assert.match($('cards').children[1].querySelector('a').href,/sunlit-gallery&view=plan/);
let started=false;
$('house-film').scrollIntoView=()=>{};
$('house-video').play=async()=>{started=true};
click($('watch-film'));assert.ok(started);assert.ok($('house-video').controls);
click($('film').children[0]);
click($('start'));
await until(()=>$('editor').getAttribute('aria-busy')==='false','studio ready: '+$('feedback').textContent);
assert.equal($('edit-title').textContent,'Walnut House');
assert.equal($('pins').children.length,3);
const sofa=$('pins').querySelector('[data-id="sofa"]');
assert.equal($('surface').value,'sofa');
const canvas=$('photo-canvas');
const sofaPixel=()=>Array.from(canvas.getContext('2d').getImageData(parseFloat(sofa.style.left),parseFloat(sofa.style.top),1,1).data);
await new Promise(r=>setImmediate(r));
const before=sofaPixel();
click($('swatches').querySelector('[title=Olive]'));
await new Promise(r=>setImmediate(r));
const after=sofaPixel();assert.notDeepEqual(before,after);
click($('compare'));
$('wipe').value=100;
$('wipe').dispatchEvent(new window.Event('input'));
await new Promise(r=>setImmediate(r));
assert.ok(sofaPixel().every((v,i)=>Math.abs(v-before[i])<=2), 'Original lighting restored across the compare divider');
click($('compare'));
click($('pins').querySelector('[data-id="table"]'));
assert.equal($('surface').value,'table');
click(document.querySelector('[data-tab=light]'));
$('exposure').value='36';$('exposure').dispatchEvent(new window.Event('input'));$('exposure').dispatchEvent(new window.Event('change'));
$('warmth').value='25';$('warmth').dispatchEvent(new window.Event('input'));$('warmth').dispatchEvent(new window.Event('change'));
click($('save-design'));
assert.match($('feedback').textContent,/Saved to My designs/);
const designKey='forma-photo-designs-v1';
let saved=Object.values(JSON.parse(localStorage.getItem(designKey)));
assert.equal(saved.length,1);assert.equal(saved[0].state.exposure,.36);assert.equal(saved[0].state.warmth,.25);
assert.equal(saved[0].state.colors.sofa,'#828263');assert.match(saved[0].thumbnail,/^data:image\/jpeg/);
click($('undo'));assert.equal($('warmth').value,'0');
click($('save-design'));assert.equal(Object.keys(JSON.parse(localStorage.getItem(designKey))).length,2);
click($('export'));await until(()=>exportFile,'export');
const pic=await loadImage(Buffer.from(await (await fetch(exportFile.url)).arrayBuffer()));
assert.equal(exportFile.filename,'walnut-house-zenish.png');assert.equal(pic.width,1536);assert.equal(pic.height,1024);
click($('exit'));click($('my-designs'));
assert.equal($('library').open,true);assert.equal($('saved-list').children.length,2);
click($('saved-list').querySelector('.remove-design'));assert.equal($('saved-list').children.length,1);
click($('restore-save'));assert.equal($('saved-list').children.length,2);
click($('saved-list').querySelector('.saved'));
await until(()=>$('editor').getAttribute('aria-busy')==='false','reopen');
assert.equal($('swatches').querySelector('[title=Olive]').getAttribute('aria-pressed'),'true');
assert.equal($('exposure').value,'36');
click($('exit'));
for(let i=1;i<$('cards').children.length;i++){
  click($('cards').children[i].querySelector('.room-card'));await until(()=>$('editor').getAttribute('aria-busy')==='false','collection room');
  assert.equal($('pins').childElementCount,3);click($('exit'));
}
click($('study-swatches').querySelector('[title="Tobacco linen"]'));
await until(()=>$('study-finish').textContent==='Tobacco linen','material study finish');
click($('study-open'));await until(()=>$('editor').getAttribute('aria-busy')==='false','material study handoff');
assert.equal($('surface').value,'sofa');assert.equal($('custom').value,'#aa7455');
click($('original'));assert.equal($('custom').value,'#d0b494');click($('undo'));assert.equal($('custom').value,'#aa7455');
console.log('Pass: 4 room entry points, live fabric pixels, comparison, 3 material pins, light controls, saved variation thumbnails, reopening, removal/undo, PNG dimensions, and finish handoff.');
dom.window.close();
