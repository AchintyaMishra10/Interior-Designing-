import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {prune,weld,simplifyPrimitive} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
await MeshoptSimplifier.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
const dest='dist/layout-assets/';
for(const kind of ['plant','chair']){
 const doc=await io.read(dest+kind+'.glb'),root=doc.getRoot();
 // All live instances of the potted plant use the three visible nodes in its default scene.
 const active=new Set();root.listScenes().forEach(s=>s.traverse(n=>active.add(n)));
 for(const n of root.listNodes())if(!active.has(n))n.dispose();
 await doc.transform(prune(),weld());
 for(const mesh of root.listMeshes()){
  const name=mesh.getName();
  const ratio=name==='dirt'?.035:name==='leaves'?.90:name==='pot'?.4:.34;
  const error=name==='dirt'?.015:name==='leaves'?.001:.003;
  for(const prim of mesh.listPrimitives())simplifyPrimitive(prim,{simplifier:MeshoptSimplifier,ratio,error});
 }
 await doc.transform(prune());
 for(const tex of root.listTextures()){
  const mime=tex.getMimeType();if(!['image/jpeg','image/png'].includes(mime))continue;
  const format=mime==='image/png'?'png':'jpeg',max=kind==='plant'&&format==='png'?768:512;
  const input=tex.getImage(),encoded=execFileSync('convert',['-','-resize',max+'x'+max+'>','-strip','-quality',format==='jpeg'?'82':'90',format+':-'],{input,maxBuffer:5e6});
  if(encoded.length<input.length)tex.setImage(encoded);
 }
 await io.write(dest+kind+'.glb',doc);
 console.log(kind,'geometry triangles',root.listMeshes().reduce((n,m)=>n+m.listPrimitives().reduce((s,p)=>s+p.getIndices().getCount()/3,0),0),'bytes',(await fs.stat(dest+kind+'.glb')).size);
}
