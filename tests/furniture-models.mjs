import fs from 'node:fs/promises';
import {GLTFLoader} from '../dist/layout-assets/GLTFLoader.js';
import {Box3,Vector3} from '../dist/three.js';
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>({width:768,height:768,close(){}});
globalThis.ProgressEvent=class{constructor(type,values){this.type=type;Object.assign(this,values);}};
for (const kind of ['sofa','chair','plant']){
  const b=await fs.readFile(new URL('../dist/layout-assets/'+kind+'.glb', import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');
  const bounds=new Box3().setFromObject(scene),size=bounds.getSize(new Vector3());
  let triangles=0,meshes=0;
  scene.traverse(c=>{if(c.isMesh){triangles+=(c.geometry.index?.count??c.geometry.attributes.position.count)/3;meshes++;}});
  if(!meshes||!Object.values(size).every(x=>Number.isFinite(x)&&x>0))throw Error('Invalid model '+kind);
  console.log(kind,meshes,'meshes,',triangles,'triangles, bounds',size.toArray());
}
