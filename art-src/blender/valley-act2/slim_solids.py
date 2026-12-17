"""Твёрдое окружение для ходьбы: из <out>/walk_solids.json (valley_act2.py --solids) → прямоугольники solids
в manifest.json и фикстура проверки маршрутов. python3 slim_solids.py <out> <src/assets/blender/farm-layers/manifest.json>"""
import json, math, numpy as np, sys
OUT_DIR, MP = sys.argv[1], sys.argv[2]
d=json.load(open(OUT_DIR+'/walk_solids.json'))['solids']
m=json.load(open(MP))
lines=[p['world'] for p in m['paths']]+m['valley']['paths']
pts=[o['anchor']['world'][:2] for o in m['objects']]+[s['anchor']['world'][:2] for s in m['valley']['slots'].values()]
def seg_d(p,a,b):
    ax,ay=a;bx,by=b;px,py=p;dx,dy=bx-ax,by-ay;L=dx*dx+dy*dy or 1e-9
    t=max(0,min(1,((px-ax)*dx+(py-ay)*dy)/L));return math.hypot(px-ax-t*dx,py-ay-t*dy)
def near(h,r=3.5):
    for p in h:
        for l in lines:
            for a,b in zip(l,l[1:]):
                if seg_d(p,a,b)<r: return True
        for q in pts:
            if math.hypot(p[0]-q[0],p[1]-q[1])<r: return True
    return False
def hull2(pts):
    pts=sorted(set(map(tuple,pts)))
    if len(pts)<3: return [list(p) for p in pts]
    cr=lambda o,a,b:(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0])
    lo,up=[],[]
    for p in pts:
        while len(lo)>=2 and cr(lo[-2],lo[-1],p)<=0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up)>=2 and cr(up[-2],up[-1],p)<=0: up.pop()
        up.append(p)
    return [list(p) for p in lo[:-1]+up[:-1]]
out=[]
groups={}
for s in d:
    if s['id'].startswith('env:') and s['id'].split(':')[1] in ('Bushes','Valley_Bushes','Rocks','Valley_Rocks'):
        groups.setdefault((s['id'],s['stage']),[]).append(s)
    else: out.append(s)
for (i,st),ss in groups.items():
    cs=[np.mean(s['hull'],0) for s in ss]; par=list(range(len(ss)))
    def f(x):
        while par[x]!=x: par[x]=par[par[x]]; x=par[x]
        return x
    for a in range(len(ss)):
        for b in range(a+1,len(ss)):
            if np.hypot(*(cs[a]-cs[b]))<0.3: par[f(a)]=f(b)
    cl={}
    for k,s in enumerate(ss): cl.setdefault(f(k),[]).extend(s['hull'])
    for h in cl.values(): out.append({'id':i,'stage':st,'hull':hull2(h)})
S2=math.sqrt(2)
def river_v(u): return -11.0+0.7*math.sin(0.3*u+0.5)+0.25*math.sin(0.9*u)
for s_ in out:
    if s_['id']!='water': continue
    h=s_['hull']
    if len(h)==4:     # полоса реки: видимая вода — до 1,3 м от середины (дальше её закрывает берег)
        nh=[]
        for x,y in h:
            u=(x+y)/S2; v=(y-x)/S2; c=river_v(u); v=c+(v-c)*1.3/1.7
            nh.append([(u-v)/S2,(u+v)/S2])
        s_['hull']=nh
    else:             # пруд: видимая вода чуть меньше диска
        cx=sum(p[0] for p in h)/len(h); cy=sum(p[1] for p in h)/len(h)
        s_['hull']=[[cx+(x-cx)*0.82,cy+(y-cy)*0.82] for x,y in h]
out=[s for s in out if not s['id'].startswith('env:') and s['id']!='water' or near(s['hull'])]
for s in out: s['hull']=[[round(x,2),round(y,2)] for x,y in s['hull']]
json.dump({'solids':out},open(OUT_DIR+'/walk_solids_slim.json','w'),separators=(',',':'))
print(len(out), sum(len(s['hull']) for s in out))
from collections import Counter; print(Counter(s['id'].split(':')[-1] if s['id'].startswith('env') else ('bld' if s['stage']==0 else s['id']) for s in out))
# в манифест: прямоугольники твёрдого окружения (вода и мост — нет; домик — его основание из манифеста)
mp=MP
mm=json.load(open(mp))
boxes=[]
for s in out:
    if not s['id'].startswith('env:') or s['id']=='env:Cottage': continue
    xs=[p[0] for p in s['hull']]; ys=[p[1] for p in s['hull']]
    boxes.append([round(min(xs),2),round(min(ys),2),round(max(xs),2),round(max(ys),2),s['stage']])
mm['solids']=boxes
json.dump(mm,open(mp,'w'),ensure_ascii=False,indent=2)
out2=[s for s in out if s['id']!='env:Cottage']
json.dump({'solids':out2},open(OUT_DIR+'/walk_solids_slim.json','w'),separators=(',',':'))
print('boxes',len(boxes))
# подходы, которые на карте закрыты окружением: перед второй лавандовой грядкой растёт куст — подход слева, с дорожки
# гречиха: перед грядками ограда поля — подход сзади, с дорожки вдоль поля
ACCESS_FIX={'bed_lavender_6':[0.25,7.9,0.0],'bed_buckwheat_7':[-4.4,-6.5,0.0],'bed_buckwheat_8':[-2.6,-6.5,0.0]}
mm=json.load(open(mp))
cam=mm['camera'];C=np.array(cam['center']);R=np.array(cam['right']);U=np.array(cam['up']);ppm=cam['pixels_per_meter']
for o in mm['objects']:
    if o['id'] in ACCESS_FIX:
        p=np.array(ACCESS_FIX[o['id']]);d=p-C
        o['access']={'world':ACCESS_FIX[o['id']],'pixel':[round(float(1280+d@R*ppm),1),round(float(720-d@U*ppm),1)]}
json.dump(mm,open(mp,'w'),ensure_ascii=False,indent=2)
