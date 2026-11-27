import { distPath, scratchPath } from './paths.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createCanvas,Image,Path2D,loadImage} from '@napi-rs/canvas';
const listeners={};
globalThis.document={createElement:()=>createCanvas(1,1)};
globalThis.window={devicePixelRatio:1};
globalThis.ResizeObserver=class {observe(){} disconnect(){}};
globalThis.Image=Image;
globalThis.Path2D=Path2D;
let pending;
globalThis.requestAnimationFrame=fn=>{pending=fn;return 1;};
globalThis.cancelAnimationFrame=()=>{};
const flush=()=>{if(pending){const cb=pending;pending=null;cb();}};
const ctxCanvas=createCanvas(150,120);
ctxCanvas.getBoundingClientRect=()=>({left:0,top:0,width:150,height:120});
ctxCanvas.addEventListener=(name,fn)=>listeners[name]=fn;
ctxCanvas.removeEventListener=(name)=>delete listeners[name];

import {rooms} from '../dist/rooms.js';
import {signatureRoom} from '../dist/signature-room.js';
import {createPhotoEngine} from '../dist/photo-engine.js';
import {writeFile} from 'node:fs/promises';
let hit;
const engine = createPhotoEngine(ctxCanvas,{onSurface:id=>{hit=id;}});
for (const room of [signatureRoom,...rooms]) {
  ctxCanvas.getBoundingClientRect=()=>({left:0,top:0,width:800,height:800*room.height/room.width});
  const input = {...room, src:await readFile(distPath+room.src)};
  await engine.setRoom(input); flush();
  const original = ctxCanvas.getContext('2d').getImageData(0,0,ctxCanvas.width,ctxCanvas.height).data;
  const c = {colors:{}};
  for (const s of room.surfaces) c.colors[s.id] = '#737e65';
  const start = performance.now();
  engine.setState(c); flush();
  console.log(room.id, 'ms', Math.round(performance.now()-start));
  for (const s of room.surfaces) {
    hit = null;
    const pin = engine.project(s.pin);
    listeners.pointerdown({clientX:pin.x,clientY:pin.y,isPrimary:true,button:0});
    listeners.pointerup({clientX:pin.x,clientY:pin.y,isPrimary:true});
    console.log(' ',s.id,hit===s.id?'ok':'PIN MISSES '+hit);
  }
  const blob=await engine.exportPNG();
  const result=await loadImage(Buffer.from(await blob.arrayBuffer()));
  console.log(' Exported',result.width,result.height);
  await writeFile(scratchPath+room.id+'-graded.jpg',ctxCanvas.toBuffer('image/jpeg'));
}
