import numpy as np
from PIL import Image, ImageFilter
S='/tmp/wc/x/WaxCasting/Spine'
a=np.asarray(Image.open(f'{S}/WaxCasting.png').convert('RGBA')).astype(np.float32)
for (x,y,w,h) in [(1207,3,380,410),(1593,3,440,385),(3124,701,452,302)]:
    r=a[y:y+h,x:x+w]
    R,G,B,A=r[...,0],r[...,1],r[...,2],r[...,3]
    m=((G>R+25)&(G>B+25)&(A>10)).astype(np.float32)
    # мягкая маска и чуть толще (на 2 px)
    mu=Image.fromarray((m*255).astype(np.uint8))
    outer=np.asarray(mu.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1))).astype(np.float32)/255*(A>10)
    mm=np.asarray(mu.filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32)/255*(A>10)
    dark=np.array([50,104,34],np.float32)
    r[...,:3]=r[...,:3]*(1-outer[...,None])+dark*outer[...,None]
    lum=(0.3*R+0.59*G+0.11*B)/255
    shade=np.clip(0.35+0.75*lum/ max(1e-3, float(np.percentile(lum[m>0],80))),0.6,1.25)[...,None]
    lime=np.array([128,200,76],np.float32)
    new=np.clip(lime*shade,0,255)
    r[...,:3]=r[...,:3]*(1-mm[...,None])+new*mm[...,None]
    a[y:y+h,x:x+w]=r
im=Image.fromarray(a.clip(0,255).astype(np.uint8))
im.crop((1207,3,1207+380,3+410)).save('/tmp/wc/round2.png')
im.resize((2048,1600),Image.LANCZOS).save('/home/claude/w8/src/assets/spine/wax-casting/wax-casting.webp',quality=90,method=6)
