import bpy,numpy as np
from pathlib import Path
base=Path('dist/layout-assets')
im=bpy.data.images.load(str(base/'daylight.hdr'));w,h=im.size
if w<=512: raise SystemExit('HDR is already optimized')
pix=np.empty(w*h*4,dtype='f4');im.pixels.foreach_get(pix)
reduced=pix.reshape(h//2,2,w//2,2,4).mean(axis=(1,3))
new=bpy.data.images.new('radiance',w//2,h//2,alpha=False,float_buffer=True)
new.colorspace_settings.name='Linear Rec.709'
new.pixels.foreach_set(reduced.ravel())
path=str(Path('authoring/daylight.hdr').resolve())
new.filepath_raw=path;new.file_format='HDR';new.save()
test=bpy.data.images.load(path,check_existing=False);actual=np.empty(reduced.size,'f4');test.pixels.foreach_get(actual)
rel=np.abs(actual.reshape(reduced.shape)[:,:,:3]-reduced[:,:,:3]).sum()/reduced[:,:,:3].sum()
assert rel<.025,rel
print('HDR 512×256, relative mean absolute radiance error',round(float(rel),4))
(base/'daylight.hdr').write_bytes(Path(path).read_bytes())
