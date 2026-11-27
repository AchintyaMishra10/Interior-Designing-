from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json,struct,subprocess,io
from PIL import Image,ImageOps,ImageEnhance
D=Path('dist/layout-assets')
def fetch(url):return subprocess.check_output(['curl','-fsSL','--max-time','40','--retry','2',url])
def glb(name,target):
 b=Path('authoring/models',name+'.glb').read_bytes()
 size=struct.unpack('<I',b[12:16])[0];m=json.loads(b[20:20+size]);data=b[size+28:]
 replacement={}
 for image in m['images']:
  i=image['bufferView'];v=m['bufferViews'][i];start=v.get('byteOffset',0);img=Image.open(io.BytesIO(data[start:start+v['byteLength']]))
  img.thumbnail((768,768),Image.Resampling.LANCZOS);mem=io.BytesIO()
  alpha='A' in img.mode and img.getchannel('A').getextrema()[0]<255
  if alpha:img.save(mem,format='PNG',optimize=True)
  else:img.convert('RGB').save(mem,format='JPEG',quality=87)
  image['mimeType']='image/png' if alpha else 'image/jpeg';replacement[i]=mem.getvalue()
 result=bytearray()
 for i,v in enumerate(m['bufferViews']):
  start=v.get('byteOffset',0);value=replacement.get(i,data[start:start+v['byteLength']]);v['byteOffset']=len(result);v['byteLength']=len(value)
  result.extend(value);result.extend(b'\0'*((-len(result))%4))
 m['buffers'][0]['byteLength']=len(result)
 # The source plant includes demonstration lights, insects and animations. Retain the plant's three static meshes.
 if target=='plant':
  m['scenes']=[{'nodes':[0,1,2]}];m['scene']=0;m.pop('animations',None)
 else:m['scenes'][m.get('scene',0)]['nodes']=[i for i in m['scenes'][m.get('scene',0)]['nodes'] if 'mesh' in m['nodes'][i]]
 raw=json.dumps(m,separators=(',',':')).encode();raw+=b' '*((-len(raw))%4)
 out=struct.pack('<4sII',b'glTF',2,28+len(raw)+len(result))+struct.pack('<I4s',len(raw),b'JSON')+raw+struct.pack('<I4s',len(result),b'BIN\0')+result
 (D/(target+'.glb')).write_bytes(out)
def surface(name,short,types):
 spec=json.loads(fetch('https://api.polyhaven.com/files/'+name))
 for key,suffix in types:
  opts=spec[key]['1k'];url=(opts.get('jpg') or opts['png'])['url']
  img=Image.open(io.BytesIO(fetch(url))).convert('RGB')
  if suffix=='color':
   # Tint neutral scans in the editor while keeping the tonal detail of the grain and weave.
   img=ImageOps.grayscale(img);img=ImageOps.autocontrast(img,cutoff=1)
   bottom={'floor':105,'plaster':205,'linen':150,'wood':105}[short]
   img=ImageOps.colorize(img,(bottom,bottom,bottom),'white')
  if key!='Diffuse':img.thumbnail((640,640),Image.Resampling.LANCZOS)
  img.save(D/(short+'-'+suffix+'.jpg'),quality=85)
def modules():
 for src,name in [('loaders/GLTFLoader','GLTFLoader'),('utils/BufferGeometryUtils','BufferGeometryUtils'),('loaders/RGBELoader','RGBELoader')]:
  code=fetch('https://cdn.jsdelivr.net/npm/three@0.160.1/examples/jsm/'+src+'.js').decode().replace("from 'three'","from '../three.js'").replace("../utils/BufferGeometryUtils.js","./BufferGeometryUtils.js");(D/(name+'.js')).write_text(code)
def environment():
 name='kiara_1_morning'
 spec=json.loads(fetch('https://api.polyhaven.com/files/'+name))
 (D/'daylight.hdr').write_bytes(fetch(spec['hdri']['1k']['hdr']['url']))
def run(args):return args[0](*args[1:])
tasks=[(modules,),(environment,),(glb,'SheenChair','chair'),(glb,'GlamVelvetSofa','sofa'),(glb,'DiffuseTransmissionPlant','plant')]
for src,out in [('wood_floor','floor'),('rough_linen','linen'),('white_plaster_02','plaster'),('oak_veneer_01','wood')]:
 tasks.append((surface,src,out,[('Diffuse','color'),('nor_gl','normal')]))
with ThreadPoolExecutor(max_workers=8) as ex:
 for result in ex.map(run,tasks):pass
