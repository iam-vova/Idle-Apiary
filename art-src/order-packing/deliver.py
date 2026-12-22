import numpy as np, sys
from PIL import Image
labels=['Character','Parcel','Table','Shadow']
W,H,SW,SH=1120,1080,280,270
def ease(x):x=np.clip(x,0,1);return x*x*(3-2*x)
def deliver(src_prefix,t,out_prefix):
    L=[]
    for k in labels:
        a=np.asarray(Image.open(f'{src_prefix}/{k}/{t:02d}.png').convert('RGBA')).astype(np.float64)
        a=np.concatenate([np.zeros((80,a.shape[1],4)),a],0)
        L.append(a)
    yy,xx=np.mgrid[0:H,0:W]
    v=L[3][...,3]
    L[3][...,3]=np.round(np.maximum(0,v-3)*ease((W-1-xx)/182)*ease((H-1-yy)/33)*ease((yy-100)/180)*ease(xx/120)*ease(v/14))
    occ=np.ones((H,W))
    for i in range(4):
        a=L[i];w=a[...,3]*occ
        def pool(z):return z.reshape(SH,4,SW,4).sum((1,3))
        alpha=pool(w);unocc=pool(occ)
        out=np.zeros((SH,SW,4))
        for c in range(3): out[...,c]=np.where(alpha>0,pool(a[...,c]*w)/np.maximum(alpha,1e-9),0)
        out[...,3]=np.where(alpha>0,alpha/np.maximum(unocc,1e-9),0)
        occ=occ*(1-a[...,3]/255)
        im=Image.fromarray(np.clip(np.round(out),0,255).astype(np.uint8),'RGBA')
        p=f'{out_prefix}/{labels[i]}';__import__('os').makedirs(p,exist_ok=True); im.save(f'{p}/{t:02d}.png')
if __name__=='__main__':
    deliver(sys.argv[1],int(sys.argv[2]),sys.argv[3])
