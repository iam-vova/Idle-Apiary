import os
from PIL import Image
import numpy as np
G='/tmp/kd/x/Keeper-Delivery/Game'
def comp(paths):
    b=Image.new('RGBA',(280,270),(0,0,0,0))
    for p in paths:
        if os.path.exists(p): b.alpha_composite(Image.open(p).convert('RGBA'))
    return b
order=['Shadow','Table','Parcel','Character']
frames=[]
for clip,n in (('KeeperJars',40),('Keeper',48)):
    for i in range(n): frames.append(comp([f'{G}/{clip}/{L}/{i:02d}.png' for L in order]))
for st in ('TableOnly','Empty','Jars1','Jars2','Jars3','Jars4','Full','Closed'):
    frames.append(comp([f'{G}/Static/{st}/{L}.png' for L in ('Shadow','Table','Parcel')]))
for clip,n in (('W',60),('H',30)):
    for i in range(n): frames.append(comp([f'/tmp/rig/Out/{clip}/{L}/{i:02d}.png' for L in order]))
bb=(11,35,275,267); w,h=264,232
over=[]
for k,im in enumerate(frames):
    b=im.getchannel('A').point(lambda a:255 if a>2 else 0).getbbox()
    if not(b[0]>=bb[0] and b[1]>=bb[1] and b[2]<=bb[2] and b[3]<=bb[3]): over.append((k,b))
print('overflow',over[:10])
cols=12; rows=(len(frames)+cols-1)//cols
A=Image.new('RGBA',(w*cols,h*rows),(0,0,0,0))
for k,im in enumerate(frames): A.paste(im.crop(bb),((k%cols)*w,(k//cols)*h))
D='/home/claude/w8/src/assets/blender/packing'
A.save(f'{D}/packing.webp',quality=88,method=6)
A.resize((A.width//2,A.height//2),Image.LANCZOS).save(f'{D}/packing-half.webp',quality=88,method=6)
print(len(frames),A.size)
