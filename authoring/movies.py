import os,sys,time,math,json,subprocess
from pathlib import Path
import numpy as np,moderngl as gl
from PIL import Image
out=Path('dist/tours');root=Path('authoring/geometry')
W,H=896,504
ctx=gl.create_standalone_context(require=330,backend='egl')
vsh='''#version 330
in vec3 v;in vec3 norm;in vec2 uv;uniform mat4 model;uniform mat4 vp;out vec3 world;out vec3 normal;out vec2 st;
void main(){world=(model*vec4(v,1)).xyz;gl_Position=vp*vec4(world,1);normal=normalize(transpose(inverse(mat3(model)))*norm);st=uv;}'''
fsh='''#version 330
in vec3 world;in vec3 normal;in vec2 st;out vec4 outputColor;uniform sampler2D base;uniform float alphaTest;uniform vec3 color;uniform vec3 sun;
uniform sampler2D col0,col1,col2,col3,col4,dep0,dep1,dep2,dep3,dep4;
uniform mat4 cam0,cam1,cam2,cam3,cam4;uniform float t;uniform bool shadow;
vec4 reference(mat4 cam,sampler2D img,sampler2D dep,float time){
vec4 s=cam*vec4(world,1);vec3 nd=s.xyz/s.w*.5+.5;vec2 pad=min(nd.xy,1.-nd.xy);float edge=smoothstep(0.,.032,min(pad.x,pad.y));
if(s.w<0. || edge<=0. || nd.z-texture(dep,nd.xy).r>.00065)return vec4(0);
float weight=edge/(.00016+pow(abs(t-time)+.001,2.6));return vec4(texture(img,nd.xy).rgb*weight,weight);}
void main(){vec4 b=texture(base,st);if(b.a<alphaTest)discard;if(shadow){outputColor=vec4(1);return;}
vec3 simple=pow(max(vec3(.003),color*pow(b.rgb,vec3(2.2))*(.56+.65*max(dot(normalize(normal),sun),0.))),vec3(1./2.2));
vec4 r=reference(cam0,col0,dep0,0.)+reference(cam1,col1,dep1,.25)+reference(cam2,col2,dep2,.5)+reference(cam3,col3,dep3,.75)+reference(cam4,col4,dep4,1.);
outputColor=vec4((r.rgb+simple*.008)/(r.a+.008),1.);}'''
p=ctx.program(vertex_shader=vsh,fragment_shader=fsh)
def matrix(m):return np.array(m,dtype='f4').T.copy().tobytes()
def persp(pose):
 x,y,z=pose['x'],pose['y'],pose['z'];a,b=pose['yaw'],pose['pitch'];f=np.array([math.sin(a)*math.cos(b),math.sin(b),math.cos(a)*math.cos(b)]);r=np.cross(f,[0,1,0]);r/=np.linalg.norm(r);up=np.cross(r,f)
 eye=np.array([x,y,z]);view=np.eye(4);view[:3,:3]=[r,up,-f];view[:3,3]=-view[:3,:3]@eye
 h=1/math.tan(math.radians(54)/2);near=.035;far=100
 return np.array([[h*H/W,0,0,0],[0,h,0,0],[0,0,(far+near)/(near-far),2*near*far/(near-far)],[0,0,-1,0]])@view
def imgtex(path,flip=True):
 with Image.open(path) as source:
  img=source.convert('RGBA');img=img.transpose(Image.Transpose.FLIP_TOP_BOTTOM) if flip else img
  return ctx.texture(img.size,4,img.tobytes())
def denoise(path,output):
 with Image.open(path) as im: pixels=np.array(im.convert('RGB'),dtype=np.float32)/255
 def save(path,x):
  with open(path,'wb') as f:
   f.write(('PF\n%d %d\n-1.0\n'%(x.shape[1],x.shape[0])).encode());np.flipud(x).tofile(f)
 save('oidn-input.pfm',pixels)
 cmd=['oidnDenoise','--ldr','oidn-input.pfm','--srgb','-o','oidn-output.pfm','--threads','2','-q','balanced']
 subprocess.run(cmd,check=True,stdout=subprocess.DEVNULL)
 with open('oidn-output.pfm','rb') as f:
  for i in range(3):f.readline()
  data=np.flipud(np.fromfile(f,dtype='<f4').reshape(pixels.shape))
 # Retain a little fine material texture after removing Monte Carlo noise.
 data=np.clip(.96*data+.04*pixels,0,1)
 Image.fromarray((data*255).astype('uint8')).save(output,quality=93)
def render(name):
 d=json.loads((root/(name+'.json')).read_text());buf=(root/(name+'.bin')).read_bytes()
 def arr(k,fmt):return np.frombuffer(buf,dtype=fmt,count=k[1],offset=k[0])
 geos=[];resources=[]
 for g in d['geos']:
  verts=np.column_stack([arr(g['v'],'f4').reshape(-1,3),arr(g['n'],'f4').reshape(-1,3),arr(g['uv'],'f4').reshape(-1,2)]).astype('f4')
  vbo=ctx.buffer(verts.tobytes());indices=None
  if 'ix' in g:indices=ctx.buffer(arr(g['ix'],'u2' if g['ix'][2]==2 else 'u4').astype('u4').tobytes());resources.append(indices)
  vao=ctx.vertex_array(p,[(vbo,'3f 3f 2f','v','norm','uv')],index_buffer=indices,index_element_size=4)
  resources.extend([vao,vbo]);geos.append(vao)
 white=ctx.texture((1,1),4,b'\xff'*4);resources.append(white);ts={}
 for m in d['materials']:
  path=m.get('map')
  if path and path not in ts:
   ts[path]=imgtex(path);resources.append(ts[path]);ts[path].build_mipmaps()
 def draw(vp):
  p['vp'].write(matrix(vp))
  for m in d['meshes']:
   if not m['visible']:continue
   mat=d['materials'][m['m']];ts.get(mat.get('map'),white).use(0);p['base']=0;p['color']=tuple(mat['col']);p['alphaTest']=max(.01,mat['alphaTest'])
   p['model'].write(np.array(m['matrix'],dtype='f4').tobytes());geos[m['g']].render()
 ctx.enable(gl.DEPTH_TEST)
 fbo=ctx.simple_framebuffer((W,H),components=3);resources.append(fbo)
 for i,n in enumerate([0,30,60,90,120]):
  file=Path('authoring/anchors')/(name+'-'+str(n)+'.jpg');clean=file.with_suffix('.clean.jpg');tex=imgtex(clean) if clean.exists() else (denoise(file,clean) or imgtex(clean));resources.append(tex);tex.use(1+i);p['col'+str(i)]=1+i
  depth=ctx.depth_texture((W,H));depth.compare_func='';depth.repeat_x=depth.repeat_y=False;depth.filter=(gl.NEAREST,gl.NEAREST)
  frame=ctx.framebuffer(depth_attachment=depth);resources.extend([depth,frame])
  pose=persp(d['movement'][n]);p['cam'+str(i)].write(matrix(pose));frame.use();frame.clear(depth=1);p['shadow']=True;draw(pose)
  depth.use(6+i);p['dep'+str(i)]=6+i
 fbo.use();p['shadow']=False;p['sun']=(.72,.62,.31)
 prev=np.unwrap([q['yaw'] for q in d['movement']]);frames=264
 dest=out/(name+'-walk.mp4')
 proc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','24','-i','-','-vf','vflip','-an','-c:v','libx264','-threads','2','-preset','veryfast','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=subprocess.PIPE)
 for k in range(frames):
  t=k/(frames-1);u=t*120;n=min(int(u),119);frac=u-n
  a,b=d['movement'][n:n+2];pose={key:(1-frac)*a[key]+frac*b[key] for key in a};pose['yaw']=(1-frac)*prev[n]+frac*prev[n+1]
  fbo.clear(.71,.69,.62,1);p['t']=t;draw(persp(pose));proc.stdin.write(fbo.read(components=3,alignment=1))
 proc.stdin.close();assert proc.wait()==0
 for r in resources:r.release()
 print('FILM READY',name,dest.stat().st_size,flush=True)
for room in ['walnut-house','sunlit-gallery','courtyard-house','linen-suite','olive-salon']:
 last=Path('authoring/anchors')/(room+'-120.jpg')
 if not last.is_file():raise FileNotFoundError(last)
 render(room)
