from art import *
import original as src
from sculpt import sculpt
def M(p=(0,0,0),r=I):
 a=np.eye(4);a[:3,3]=p;a[:3,:3]=r;return a
def xyz(m):return m[:3,3]
def rm(m):return m[:3,:3]
def at(m,v):return xyz(m)+rm(m)@V(v)
def align(a,b):
 a=unit(V(a));b=unit(V(b));x,y,z=np.cross(a,b);k=V([[0,-z,y],[z,0,-x],[-y,x,0]])
 return I+k+k@k/max(1e-9,1+a@b)
def mix(a,b,t):return V(a)+(V(b)-a)*t
def sat(t):return np.clip(t,0,1)
def smooth(t):t=sat(t);return t*t*(3-2*t)
def track(t,keys):
 if t<=keys[0][0]:return V(keys[0][1])
 for (a,p),(b,q) in zip(keys,keys[1:]):
  if t<=b:return mix(p,q,smooth((t-a)/(b-a)))
 return V(keys[-1][1])
sides={'R':-1,'L':1}
# Five-fingered hand: thumb plus four fingers (bone base x, y and length, metres, thumb side positive)
FINGERS=[('Index',.037,.088,.050),('Middle',.0125,.090,.055),('Ring',-.012,.088,.051),('Pinky',-.036,.082,.041)]
skin=mat('Peach','efa073',.035,.04)
def rig():
 rest={};parents={}
 def bone(b,p,pos,r=I):rest[b]=M(pos,r);parents[b]=p
 bone('Root',None,[0,0,0]);bone('Hips','Root',[0,.03,.734]);bone('Spine','Hips',[0,.03,.875]);bone('Chest','Spine',[0,.034,1.124]);bone('Neck','Chest',[0,.037,1.403]);bone('Head','Neck',[0,.03,1.47])
 for s,k in sides.items():
  bone('Thigh'+s,'Hips',[k*.114,.017,.67]);bone('Shin'+s,'Thigh'+s,[k*.12,.02,.407]);bone('Foot'+s,'Shin'+s,[k*.127,.037,.147])
  bone('Clavicle'+s,'Chest',[k*.074,.037,1.365]);bone('Upper'+s,'Clavicle'+s,[k*.19,.037,1.308])
  bone('Fore'+s,'Upper'+s,[k*.441,.037,1.299]);bone('Hand'+s,'Fore'+s,[k*.691,.037,1.299],Rz(-k*pi/2))
  h=rest['Hand'+s]
  for d,x,y,l in [('Thumb',k*.037,.036,.052)]+[(d,k*x,y,l) for d,x,y,l in FINGERS]:
   bone(d+s,'Hand'+s,at(h,[x,y,0]),rm(h));bone(d+'Tip'+s,d+s,at(h,[x+(k*.038 if d=='Thumb' else 0),y+(l if d!='Thumb' else .036),0]),rm(h))
 return rest,parents
rest,parents=rig()
def weights(v):
 x,y,z=v.T;d=abs(x)
 hd=smooth((z-1.388)/.089);neck=smooth((z-1.34)/.106)
 sp=smooth((z-.745)/.25);ch=smooth((z-.917)/.214)
 w={'Head':hd,'Neck':neck-hd,'Chest':ch-neck,'Spine':sp-ch,'Hips':1-sp}
 for s,k in sides.items():
  leg=smooth((.72-z)/.23)*(x*k>0);foot=smooth((.215-z)/.111);shin=smooth((.46-z)/.108)
  w['Hips']-=leg;w['Thigh'+s]=leg*(1-shin);w['Shin'+s]=leg*(shin-foot);w['Foot'+s]=leg*foot
  zone=smooth((z-1.075)/.166)*smooth((1.49-z)/.085)*(k*x>0)
  shoulder=smooth((d-.092)/.115)*zone;arm=smooth((d-.145)/.142)*zone;elbow=smooth((d-.375)/.116)*zone;hand=smooth((d-.65)/.085)*zone
  for key in ['Spine','Chest','Head','Neck']:w[key]*=1-shoulder
  w['Clavicle'+s]=shoulder-arm;w['Upper'+s]=arm-elbow;w['Fore'+s]=elbow-hand;w['Hand'+s]=hand
 return w
def wg(v,w):
 if isinstance(w,str):w={w:np.ones(len(v))}
 a=np.maximum(np.stack([w.get(b,np.zeros(len(v))) for b in rest],1),0);j=np.argsort(-a,axis=1)[:,:4];wt=np.take_along_axis(a,j,1)
 return j,wt/wt.sum(1)[:,None]
def geom(v,n,f,w,c,uv=None):return (v,n,f,*wg(v,w),c,uv)
def keeper():
 v=src.v.copy();n=src.n.copy();f=src.faces
 f=f[(abs(v[f,0])<.689).all(1)];ids,ff=np.unique(f.ravel(),return_inverse=True);v=v[ids];n=n[ids]
 uv=src.uv[ids];f=ff.reshape(-1,3);p=v[f].mean(1)
 # The sleeve and the shoulder are a single deforming textile surface.
 bad=(np.abs(p[:,0])>.184)&(np.abs(p[:,0])<.497)&(p[:,2]>1.122)&(p[:,2]<1.448)&(abs(p[:,1]-.037)<.132)
 i,ix=np.unique(f[bad].ravel(),return_inverse=True)
 return [geom(v,n,f[~bad],weights(v),[-1,0,0,.027,.025],uv),geom(v[i],n[i],ix.reshape(-1,3),weights(v[i]),[*color("e0c9b4"),.025,0])]
def hand(s):
 k=sides[s];h=rest['Hand'+s]
 def cap(*pts):return (5,[(*a[:3],*([a[3]]*3 if len(a)==4 else a[3:])) for a in pts])
 parts=[cap((0,-9,0,46,38,43),(0,35,0,52,41,39),(0,75,0,50,31,29)),cap((k*33,30,0,24),(k*72,70,0,17),(k*84,104,0,14.5))]
 # four rounded fingers, slightly fanned, with a small blend so they stay separate along their length
 for a,l,fan in [(37,92,5),(12.5,100,1.5),(-12,94,-2),(-36,76,-5.5)]:
  parts.append((2.2,[(a*k,74,0,13.5,13.5,14),(k*(a+fan*.5),74+l*.55,0,12.5,12.5,13),(k*(a+fan),74+l,0,11.5,11.5,11.5)]))
 p,n,f=sculpt(parts,2.6);idx,iv,fac=np.unique(p.round(3),axis=0,return_index=True,return_inverse=True);p=p[iv];n=n[iv];f=fac.reshape(-1,3)
 x,y,z=p.T;x=x*k;thumb=smooth((x-43)/22)*smooth((y-15)/44);fingers=smooth((y-80)/30)*(1-thumb)
 a,b,c=smooth((x-24.75)/10+.5),smooth((x-.25)/10+.5),smooth((x+24)/10+.5)
 split=[a,b-a,c-b,1-c]
 w={'Hand'+s:1-thumb-fingers}
 for d,ww,progress in [('Thumb',thumb,smooth((y-55)/31))]+[(d,fingers*g,smooth((y-(by+bl)*1000+14)/28)) for (d,bx,by,bl),g in zip(FINGERS,split)]:
  w[d+s]=ww*(1-progress);w[d+'Tip'+s]=ww*progress
 v=p/1000@rm(h).T+xyz(h)
 return geom(v,n@rm(h).T,f,w,pal[skin])
def deform(meshes,pose):
 dif=V([pose[k]@np.linalg.inv(m) for k,m in rest.items()])
 for v,n,f,j,w,c,uv in meshes:
  a=(dif[j,:,:]*w[:,:,None,None]).sum(1)
  yield np.einsum('ijk,ik->ij',a[:,:3,:3],v)+a[:,:3,3],unit(np.einsum('ijk,ik->ij',a[:,:3,:3],n)),f,c,uv
def skeleton(base,lean,turn,look,arms,buyer=False,step=0):
 pose={};goals={}
 def relative(b,r=I):
  p=parents[b];pose[b]=pose[p]@np.linalg.inv(rest[p])@rest[b]@M(r=r)
 pose['Root']=base;relative('Hips');relative('Spine',Rx(lean*.57)@Rz(turn*.5));relative('Chest',Rx(lean*.43)@Rz(turn*.5));relative('Neck',Rx(-lean*.5));relative('Head',Rz(look)@Rx(-.035-lean*.21-.28*smooth((look-.18)/.32)))
 for s,k in sides.items():
  relative('Thigh'+s,Rx(step*k*.26));relative('Shin'+s,Rx(-abs(step)*.25));relative('Foot'+s,Rx(-step*k*.24+abs(step)*.25))
  W,rot,curl=arms[s];relative('Clavicle'+s);relative('Upper'+s);S=xyz(pose['Upper'+s]).copy()
  d=W-S;l=np.linalg.norm(d);direction=d/l
  u=np.linalg.norm(xyz(rest['Fore'+s])-xyz(rest['Upper'+s]));v=.25
  slide=max(l-(u+v-.018),0)
  S+=direction*slide;l-=slide;pose['Clavicle'+s][:3,3]+=direction*slide
  pole=rm(base)@V([k*(.42 if W[2]>1.27 else 1.03),.24,-1.13])
  P=unit(pole-direction*(direction@pole));a=(u*u+l*l-v*v)/(2*l)
  E=S+a*direction+sqrt(max(0,u*u-a*a))*P
  for b,Q,U,B in [('Upper',S,E,'Fore'),('Fore',E,W,'Hand')]:
   orig=xyz(rest[B+s])-xyz(rest[b+s]);r=rm(base)@align(orig,rm(base).T@(U-Q));pose[b+s]=M(Q,r)
  pose['Hand'+s]=M(W,rot)
  th,ix,md=np.reshape(curl,(3,3))
  # ring and pinky follow the middle finger, the pinky curls a little more
  for d,(aa,bb,cc) in zip(['Thumb','Index','Middle','Ring','Pinky'],[th,ix,md,md,(md[0],md[1]*1.08,md[2]*1.1)]):
   relative(d+s,Rz(rad(-aa*k))@Rx(rad(-bb)));relative(d+'Tip'+s,Rx(rad(-cc)))
  goals[s]=dict(wrist=W.tolist(),pole=(E+.35*P).tolist(),slide=slide)
 return pose,goals
