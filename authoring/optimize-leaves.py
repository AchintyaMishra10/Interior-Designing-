from pathlib import Path
from PIL import Image
import numpy as np,struct,io,json
root=Path('dist/layout-assets')
path=root/'plant.glb';b=path.read_bytes();l=struct.unpack_from('<I',b,12)[0];doc=json.loads(b[20:20+l]);data=b[28+l:];packed=bytearray()
imview=next(i['bufferView'] for i in doc['images'] if i['mimeType']=='image/png')
for i,v in enumerate(doc['bufferViews']):
 start=v.get('byteOffset',0);chunk=data[start:start+v['byteLength']]
 if i==imview:
  img=Image.open(io.BytesIO(chunk)).convert('RGBA');q=img.quantize(256,method=Image.Quantize.FASTOCTREE);arr=np.asarray(img).astype('int16');after=np.asarray(q.convert('RGBA')).astype('int16')
  assert np.mean((arr[:,:,3]>128)!=(after[:,:,3]>128))<.008
  assert np.abs(arr[:,:,:3]-after[:,:,:3])[arr[:,:,3]>128].mean()<8
  o=io.BytesIO();q.save(o,format='PNG',optimize=True);chunk=o.getvalue()
  print('Plant alpha mask retained; texture bytes',len(chunk))
 v['byteOffset']=len(packed);v['byteLength']=len(chunk);packed+=chunk;packed+=b'\0'*(-len(packed)%4)
doc['buffers'][0]['byteLength']=len(packed)
j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
path.write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(j)+len(packed),len(j),0x4e4f534a)+j+struct.pack('<I4s',len(packed),b'BIN\0')+packed)
