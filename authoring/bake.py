import bpy,sys,numpy as np,json,math,mathutils as mu
from pathlib import Path
from mathutils import Matrix,Vector,Quaternion
ROOT=Path('authoring/geometry'); OUT=Path('dist/layout-assets/renders').resolve();OUT.mkdir(exist_ok=True)
names=['walnut-house','sunlit-gallery','courtyard-house','linen-suite','olive-salon']
sizes={'sofa':2.72,'sectional':3.38,'bed':2.23,'bench':1.52,'slab':1.52,'chair':1.08,'table':1.12,'rug':3.55,'lamp':.64,'plant':.78,'cabinet':1.44,'nightstand':.55,'ottoman':.82}
C=Matrix.Rotation(math.pi/2,4,'X')
def bake(name):
 data=json.loads((ROOT/(name+'.json')).read_text()); buf=(ROOT/(name+'.bin')).read_bytes()
 bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene
 def arr(ref,dtype):
  off,n,sz=ref;return np.frombuffer(buf,dtype=dtype,count=n,offset=off)
 geos=[]
 for i,g in enumerate(data['geos']):
  v=arr(g['v'],'<f4').reshape(-1,3);ix=arr(g['ix'],'<u2' if g.get('ix',[0,0,4])[2]==2 else '<u4') if 'ix' in g else np.arange(len(v))
  faces=ix.reshape(-1,3).astype(np.int32)
  me=bpy.data.meshes.new('part'+str(i));me.vertices.add(len(v));me.vertices.foreach_set('co',v.ravel())
  me.loops.add(len(ix));me.loops.foreach_set('vertex_index',faces.ravel());me.polygons.add(len(faces))
  me.polygons.foreach_set('loop_start',np.arange(0,len(ix),3,dtype=np.int32));me.polygons.foreach_set('use_smooth',np.ones(len(faces),dtype=np.bool_));me.update()
  if 'uv' in g:
   uv=arr(g['uv'],'<f4').reshape(-1,2).copy();layer=me.uv_layers.new();layer.data.foreach_set('uv',uv[ix].ravel())
  if 'n' in g:me.normals_split_custom_set_from_vertices(arr(g['n'],'<f4').reshape(-1,3).tolist())
  geos.append(me)
 mats=[]
 for m in data['materials']:
  mat=bpy.data.materials.new('finish');mat.use_nodes=True;ns=mat.node_tree.nodes;ln=mat.node_tree.links;bs=ns.get('Principled BSDF')
  col=m['col'];bs.inputs['Base Color'].default_value=(*col,1);bs.inputs['Roughness'].default_value=m['rough'];bs.inputs['Metallic'].default_value=m['metal']
  def tex(path):
   tx=ns.new('ShaderNodeTexImage');tx.image=bpy.data.images.load(str(Path(path).resolve()),check_existing=True);return tx
  if m.get('map'):
   tx=tex(m['map']);mul=ns.new('ShaderNodeMixRGB');mul.blend_type='MULTIPLY';mul.inputs[0].default_value=1;mul.inputs[2].default_value=(*col,1);ln.new(tx.outputs['Color'],mul.inputs[1]);ln.new(mul.outputs[0],bs.inputs['Base Color'])
   if m['alphaTest'] or 'leaf' in mat.name.lower():ln.new(tx.outputs['Alpha'],bs.inputs['Alpha'])
   if m['basic'] or m['intensity']:
    ln.new(tx.outputs['Color'],bs.inputs['Emission Color']);bs.inputs['Emission Strength'].default_value=.90 if m['basic'] else .06
  if m.get('normal'):
   tx=tex(m['normal']);tx.image.colorspace_settings.name='Non-Color';nm=ns.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.25;ln.new(tx.outputs['Color'],nm.inputs['Color']);ln.new(nm.outputs[0],bs.inputs['Normal'])
  if not m.get('map') and any(m['em']):bs.inputs['Emission Color'].default_value=(*m['em'],1);bs.inputs['Emission Strength'].default_value=m['intensity']
  mats.append(mat)
 objs=[]
 for i,m in enumerate(data['meshes']):
  me=geos[m['g']];o=bpy.data.objects.new(m.get('kind') or 'architecture',me);sc.collection.objects.link(o)
  if not me.materials:me.materials.append(mats[m['m']])
  o.material_slots[0].link='OBJECT';o.material_slots[0].material=mats[m['m']]
  o.matrix_world=C@Matrix(np.array(m['matrix']).reshape(4,4).T.tolist());o.visible_shadow=m['casts'];o.hide_render=not m['visible'];objs.append(o)
 world=bpy.data.worlds.new('daylight');sc.world=world;world.use_nodes=True;env=world.node_tree.nodes.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(str(Path('dist/layout-assets/daylight.hdr').resolve()));bg=world.node_tree.nodes.get('Background');world.node_tree.links.new(env.outputs[0],bg.inputs[0]);bg.inputs[1].default_value=.55
 def light(typ,pos,target,energy,size,color):
  obj=bpy.data.objects.new('daylight',bpy.data.lights.new('daylight',typ));sc.collection.objects.link(obj);obj.location=pos;obj.rotation_euler=(Vector(target)-Vector(pos)).to_track_quat('-Z','Y').to_euler();obj.data.energy=energy;obj.data.color=color
  if typ=='AREA':obj.data.shape='DISK';obj.data.size=size
  else:obj.data.angle=size
  return obj
 side=1 if data['def']['window']=='right' else -1
 light('SUN',(side*7,-2.4,5.1),(0,0,0),2.65,.048,(1,.90,.72))
 light('AREA',(side*data['state']['width']*.49,0,1.9),(0,0,.75),260,3.4,(1,.96,.87))
 light('AREA',(0,-3.5,2.2),(0,0,.74),180,3.5,(1,.94,.86))
 cam=bpy.data.objects.new('Room camera',bpy.data.cameras.new('Camera'));sc.collection.objects.link(cam);sc.camera=cam
 q=data['camera']['quaternion'];cam.matrix_world=C@Matrix.LocRotScale(Vector(data['camera']['position']),Quaternion((q[3],q[0],q[1],q[2])),Vector((1,1,1)));cam.data.sensor_fit='VERTICAL';cam.data.sensor_height=24;cam.data.lens=12/math.tan(math.radians(data['camera']['fov'])/2)
 sc.render.engine='CYCLES';sc.cycles.samples=36;sc.cycles.use_denoising=False;sc.cycles.max_bounces=6;sc.render.threads_mode='FIXED';sc.render.threads=2;sc.render.resolution_percentage=100;sc.render.resolution_x=1080;sc.render.resolution_y=640;sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=90;sc.render.filepath=str(OUT/(name+'.jpg'));bpy.ops.render.render(write_still=True)
 print('ROOM READY',name,flush=True)
 sc.render.film_transparent=True;cam.data.type='ORTHO';cam.data.sensor_fit='AUTO';cam.rotation_euler=(0,0,0);cam.location=(0,0,5);sc.render.resolution_x=sc.render.resolution_y=320;sc.cycles.samples=18;sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA'
 used=set()
 for item in data['state']['items']:
  kind=item['kind']
  if kind in used:continue
  used.add(kind);translate=Matrix.Translation(Vector((-item['x'],item['z'],0)));rotate=Matrix.Rotation(-math.radians(item['rotation']),4,'Z')
  for ob,m in zip(objs,data['meshes']):
   enabled=m['item']==item['id'];ob.hide_render=not enabled
   if enabled:ob.matrix_world=rotate@translate@ob.matrix_world
  cam.data.ortho_scale=sizes[kind]*1.20;sc.render.filepath=str(OUT/(name+'-'+kind+'.png'));bpy.ops.render.render(write_still=True)
 print('SPRITES READY',name,flush=True)
for name in names:bake(name)
