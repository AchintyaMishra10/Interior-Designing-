from pathlib import Path
import time, shutil, subprocess, os, sys
from PIL import Image,ImageFilter
import numpy as np
base=Path('authoring').resolve()
dist=Path('dist/layout-assets/renders').resolve()
root=base/'finishing';root.mkdir(exist_ok=True);os.chdir(root)
ids=['walnut-house','sunlit-gallery','courtyard-house','linen-suite','olive-salon']
pending={room+suffix+'.jpg' for room in ids for suffix in ['', '-floor']}
def clean(path):
 with Image.open(path) as im: pixels=np.asarray(im.convert('RGB'),dtype='float32')/255
 h,w,_=pixels.shape
 with open('in.pfm','wb') as f:f.write(f'PF\n{w} {h}\n-1.0\n'.encode());np.flipud(pixels).tofile(f)
 cmd=['oidnDenoise','--ldr','in.pfm','--srgb','-o','out.pfm','--threads','2','-q','balanced']
 subprocess.run(cmd,check=True,stdout=subprocess.DEVNULL)
 with open('out.pfm','rb') as f:
  for _ in range(3):f.readline()
  smooth=np.flipud(np.fromfile(f,dtype='<f4').reshape(pixels.shape))
 p=np.clip(smooth*.97+pixels*.03,0,1)
 curve=[0,.12,.31,.55,.79,1] if 'walnut' in path.name else [0,.15,.34,.57,.80,1]
 p=np.interp(p,[0,.2,.4,.6,.8,1],curve)
 Image.fromarray(np.uint8(p*255)).save(str(path)+'.tmp','JPEG',quality=91,optimize=True)
 os.replace(str(path)+'.tmp',path)
while pending:
 for f in sorted(pending):
  path=dist/f
  if not path.exists() or time.time()-path.stat().st_mtime<1:continue
  if not (root/f).exists():shutil.copyfile(path,root/f)
  clean(path);pending.remove(f);print('Finished',f,flush=True)
 if pending:time.sleep(3)
