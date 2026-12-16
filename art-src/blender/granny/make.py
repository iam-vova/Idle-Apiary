import bpy as b, os
from math import *
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
S=b.context.scene
S.render.fps=24
skin,rose,cream,white,green,leaf,vest,boot,hair,light,dark,orange,gold,lip='efa36b ed855a ffd899 fff1cf 838536 60682d 96502e 69351f 96715b b79376 401f19 ed7927 ffb934 952f22'.split()
materials={}
def obj(name,p,xyz,data=None):
 o=b.data.objects.new(name,data); S.collection.objects.link(o);o.parent=p
 o.location=Vector(xyz)*.01
 return o
def paint(o,c):
 if c not in materials:
  m=b.data.materials.new(c);m.diffuse_color=[(i/255)**2.2 for i in bytes.fromhex(c)]+[1];materials[c]=m
 o.data.materials.append(materials[c])
 for f in o.data.polygons:f.use_smooth=True
 return o
def ball(p,c,x,y,z,a,d,h,r=0):
 b.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,radius=.01)
 o=b.context.object;o.parent=p;o.location=Vector((x,y,z))*.01;o.scale=(a,d,h);o.rotation_euler.y=r
 return paint(o,c)
def grid(p,c,rows):
 n=len(rows[0]);v=[Vector(pt)*.01 for row in rows for pt in row]
 faces=[(j,j+1,j+n+1,j+n) for j in range(len(v)-n) if (j+1)%n]
 m=b.data.meshes.new('Tailored');m.from_pydata(v,[],faces);m.update()
 return paint(obj('Panel',p,(0,0,0),m),c)
def cloth(p,c,profile,width=pi,fold=0,offset=0):
 rows=[]
 for z,a,d in profile:
  row=[]
  for i in range(97):
   t=offset+width*(i/48-1);k=1+fold*cos(t*14)
   row.append((a*sin(t)*k,-d*cos(t)*k,z))
  rows.append(row)
 o=grid(p,c,rows)
 mod=o.modifiers.new('Seam','SOLIDIFY');mod.thickness=.002
 return o
def line(p,c,w,pts):
 if c not in materials:
  m=b.data.materials.new(c);m.diffuse_color=[(i/255)**2.2 for i in bytes.fromhex(c)]+[1];materials[c]=m
 cu=b.data.curves.new('Trim','CURVE');cu.dimensions='3D';cu.bevel_depth=w*.01;cu.bevel_resolution=3;cu.use_fill_caps=True
 sp=cu.splines.new('BEZIER');sp.bezier_points.add(len(pts)-1)
 for q,v in zip(sp.bezier_points,pts):
  q.co=Vector(v[:3])*.01;q.handle_left_type=q.handle_right_type='AUTO';q.radius=v[3] if len(v)>3 else 1
 o=obj('Trim',p,(0,0,0),cu);cu.materials.append(materials[c]);return o
def flower(p,x,y,z,k):
 for i in range(5):
  t=i*2*pi/5
  ball(p,orange,x+sin(t)*k,y,z+cos(t)*k,.72*k,.24*k,1.04*k,t)
 ball(p,gold,x,y-.24*k,z,.66*k,.3*k,.66*k)
root=obj('Pelvis',None,(0,0,48))
body=obj('Chest',root,(0,0,10))
head=obj('Head',body,(0,0,21))
sk=obj('Dress',root,(0,0,0))
cloth(sk,green,[(-28,0,0),(-28,24,18),(-27,24.3,18.3),(-15,21,16),(-4,17,13),(12,10,8)],fold=.035)
cloth(sk,cream,[(-18,22,17.9),(-15,21.6,17.3),(-5,18.7,14.8),(10,11,9)],.94,.011)
cloth(sk,orange,[(-15,21.8,17.55),(-14,21.55,17.3)],.94,.011)
flower(sk,0,-15.68,-5,1.85)
for s in [-1,1]:
 line(sk,green,.23,[(0,-16.92,-11),(s*3,-16.4,-8),(s*7,-15.2,-6)])
 for x,y,z,r in [(6,-15.7,-8,-1.2),(6.7,-15.2,-5,.94),(3.2,-16.6,-10,-1)]:
  ball(sk,green,s*x,y,z,.84,.27,1.85,s*r)
ball(body,cream,0,0,6,12,8.6,14)
cloth(body,white,[(-1,12,9.2),(2,12,9.2)])
cloth(body,vest,[(-9,18.6,15),(-8,18.5,15),(2,13,10),(9,12.8,9.7),(17,12,8),(19,10,6),(20,4,4)],pi-.39,0,pi)
ball(body,skin,0,0,19,4,4,6)
for z in [5,9,13]:ball(body,gold,0,-8.6,z,.85,.55,.85)
ball(head,hair,0,3,12,15,13,15)
ball(head,skin,0,-2,11,11.2,10.8,11.4)
ball(head,rose,0,-13,9,1.95,1.65,1.56)
ball(head,hair,0,6,28,9,8,6.6)
for i in range(-2,3):ball(head,light,i*2.8,3,29-.29*i*i,3.2,6,5,-i*.25)
line(head,lip,.22,[(-3.4,-11.54,6.4,.3),(0,-11.67,5.45),(3.4,-11.54,6.4,.3)])
line(head,dark,.26,[(-1.8,-13.65,10),(0,-14,10.7),(1.8,-13.65,10)])
arms={};legs={}
for s in [-1,1]:
 ball(body,white,s*4,-6.7,17,2.6,1.1,4,s*.87)
 ball(body,'af6339',s*11,-10.55,-2,3,1.45,3.5,-s*.28)
 ball(body,vest,s*11,-11.7,0,2.9,.85,1.25)
 ball(head,skin,s*10,-3,8,2,2,3)
 ball(head,white,s*4.2,-12,11.7,2.25,1.04,2.35)
 ball(head,dark,s*4,-12.88,11.6,1.35,.58,1.65)
 ball(head,white,s*4-.42,-13.43,12.27,.36,.18,.38)
 line(head,hair,.54,[(s*2.4,-11.5,16,.6),(s*4.4,-10.95,16.5),(s*6.8,-9.9,15.3,.4)])
 line(head,dark,.245,[(s*5+3.38*cos(i*pi/6),-13.65,10.2+3.22*sin(i*pi/6)) for i in range(13)])
 line(head,dark,.23,[(s*8.3,-13.65,10.6),(s*10,-10,11),(s*11,-4,11)])
 line(head,light,2.45,[(0,-8,21,.62),(s*4,-9,22),(s*10,-8,17),(s*14,-4,15,.65)])
 line(head,hair,2,[(s*11,-6,17),(s*13,-6,13),(s*11,-6,7),(s*10,-5,4,.12)])
 line(head,cream,2.5,[(0,-5,26),(s*7,-5,24.6),(s*13,-4,19),(s*15,-2,11),(s*10,6,3)])
 for x,z,y in [(4,25.7,-7.5),(11,21.8,-6.8)]:flower(head,s*x,y,z,.96)
 u=obj('Shoulder'+str(s),body,(s*10,0,14))
 f=obj('Elbow'+str(s),u,(s*15,0,0));arms[s]=(u,f)
 ball(u,cream,s*7,0,0,10,6,6.3)
 ball(f,skin,s*5,0,0,8,3,3)
 ball(f,white,s*2,0,0,2.5,5.6,5.6)
 ball(f,skin,s*11,0,0,4.6,3,2.1)
 ball(f,skin,s*10,-2.55,-1,2.9,1.35,1.35)
 l=obj('Hip'+str(s),root,(s*8,0,-8));k=obj('Knee'+str(s),l,(0,0,-19));legs[s]=(l,k)
 ball(l,skin,0,0,-10,4,4,13);ball(k,skin,0,0,-5,4,4,9)
 ball(k,boot,0,0,-13,4.5,4.5,6)
 ball(k,vest,0,0,-10,5,5,2.4)
 ball(k,vest,0,-2,-17,5,7,3.6)
 ball(k,boot,0,-2,-19.6,5.1,7.2,1.4)
ball(head,cream,-11,6,4,4,4,4)
for i in [0,1]:ball(head,cream,-13+i*3,6,-.5,2,2,6,.63-i*.5)
b.ops.object.select_all(action='SELECT')
for o in list(S.objects):
 if o.type=='EMPTY':o.select_set(False)
b.context.view_layer.objects.active=b.context.selected_objects[0]
b.ops.object.convert(target='MESH')
for name,n in [('idle',96),('Walking',24),('wave',60)]:
 nodes=[]
 for i in range(0,n+1,2):
  t=i*2*pi/n;w=int(name=='Walking');a=sin(t)*w
  g=min(1,2*sin(t/2)**2) if name=='wave' else 0
  def key(o,x=0,y=0,z=0):
   o.rotation_euler=(x,y,z);o.keyframe_insert(data_path='rotation_euler',frame=i+1)
   if not i:nodes.append(o)
  root.location=(.012*a,0,.48+.006*(1-cos(t))*(1-w)+w*(.016*cos(t*2)-.004))
  root.keyframe_insert(data_path='location',frame=i+1)
  key(root,0,0,.055*a)
  key(body,.04*w,.035*sin(t)-.08*g,-.14*a)
  key(head,.045*cos(t),-.06*sin(t)-.11*g,.14*sin(t))
  key(sk,.075*a,.03*a)
  for s in [-1,1]:
   u,f=arms[s];h=g if s==1 else 0
   key(u,0,s*(1.00+.035*cos(t)-.99*h),-.33*s*a-.09*s)
   key(f,0,-s*h*(1.64+.32*sin(4*t)),-s*(.16+.12*w))
   l,k=legs[s]
   bend=max(0,-s*cos(t))*w
   key(l,s*.31*a-.24*bend);key(k,.54*bend)
 for o in nodes:
  ad=o.animation_data;act=ad.action;act.name=name+'_'+o.name;ad.action=None
  tr=ad.nla_tracks.new();tr.name=name;st=tr.strips.new(name,1,act);st.extrapolation='NOTHING';tr.mute=name!='wave'
S.frame_end=60;S.frame_set(17)
b.ops.object.select_all(action='SELECT')
for m in materials.values():
 color=tuple(m.diffuse_color);m.use_nodes=True;m.node_tree.nodes.get("Principled BSDF").inputs[0].default_value=color
b.ops.export_scene.gltf(filepath=os.path.abspath('Granny.glb'),export_animation_mode='NLA_TRACKS',export_apply=True,export_optimize_animation_size=False)
def aim(o):o.rotation_euler=(Vector((0,0,.57))-o.location).to_track_quat('-Z','Y').to_euler()
b.ops.object.camera_add(location=(.86,-4,1.13));cam=S.camera=b.context.object;aim(cam);cam.data.type='ORTHO';cam.data.ortho_scale=1.38
S.world=b.data.worlds.new('Studio');S.world.color=(.55,.46,.4)
for loc,e,size in [((-2,-3,4),260,3),((2,-2,2),95,2),((1,2,3),310,2)]:
 b.ops.object.light_add(type='AREA',location=loc);o=b.context.object;o.data.energy=e;o.data.shape='DISK';o.data.size=size;aim(o)
S.render.engine='CYCLES';S.cycles.samples=5;S.cycles.use_denoising=True
S.render.resolution_percentage=100;S.render.resolution_x=480;S.render.resolution_y=560
S.render.filepath='//preview.png'
b.context.preferences.filepaths.save_version=0
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('Granny.blend'))
b.ops.render.render(write_still=True)
S.render.resolution_percentage=65
S.cycles.samples=2
os.makedirs('/private/tmp/granny-reel',exist_ok=True)
j=0
for name,n in [('wave',60),('Walking',24),('idle',96)]:
 for o in nodes:
  for tr in o.animation_data.nla_tracks:tr.mute=tr.name!=name
 cam.location.x=2.9 if name=='Walking' else .86;aim(cam)
 for i in range(1,n+1,2):
  S.frame_set(i);S.render.filepath=f'/private/tmp/granny-reel/{j:03}.png'
  b.ops.render.render(write_still=True);j+=1
