# Подмалёвок двора для PixelLab: раскладка (домик, дорожки, изгороди, лес по краям) по местам построек.
# Места (slots) должны совпадать с game/world/slots.ts. Запуск: python3 tools/yard_guide.py out.png
# Дальше — create_image_pro 512×384 с этим подмалёвком (layout) и картинкой-референсом (стиль), см. src/assets/art/yard-source.md.
from PIL import Image, ImageDraw
import random, math, sys
random.seed(3)
import os
A=os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'art') + os.sep
OUT=sys.argv[1] if len(sys.argv) > 1 else 'yard-guide.png'
C=32; W,H=16*C,12*C
im=Image.new('RGBA',(W,H),(118,168,74,255))
d=ImageDraw.Draw(im)
for _ in range(500):
  x,y=random.randrange(W),random.randrange(H); d.rectangle([x,y,x+1,y+2],fill=(96,148,60,255))
PATH=(212,178,120,255)
def blob(x,y,r): d.ellipse([x-r,y-r,x+r,y+r],fill=PATH)
pts=[(46+t*0.6, 118+t*2.0) for t in range(40)]
pts+=[(x,198+3*math.sin(x/40)) for x in range(70,W+20,3)]
pts+=[(333+2*math.sin(t/6),198+t*2.6) for t in range(40)]
for x,y in pts: blob(x,y,9)
FENCE=(126,84,46,255); FD=(82,52,28,255)
def fence_h(x0,x1,y,gap=None):
  for x in range(int(x0),int(x1),4):
    if gap and gap[0]<x<gap[1]: continue
    d.rectangle([x,y-6,x+3,y-5],fill=FENCE); d.rectangle([x,y-2,x+3,y-1],fill=FENCE)
  for x in range(int(x0),int(x1),14):
    if gap and gap[0]<x<gap[1]: continue
    d.rectangle([x,y-10,x+2,y+1],fill=FD)
def fence_v(x,y0,y1,gap=None):
  for y in range(int(y0),int(y1),2):
    if gap and gap[0]<y<gap[1]: continue
    d.rectangle([x-1,y,x+2,y+1],fill=FENCE)
  for y in range(int(y0),int(y1),12):
    if gap and gap[0]<y<gap[1]: continue
    d.rectangle([x-1,y-6,x+2,y+1],fill=FD)
fence_v(11*C, 40, 9*C-6, gap=(182,214))
fence_h(0, W, 9*C+4, gap=(318,350))
slots=[(3.6,1.5),(6.4,1.6),(3.6,3.5),(6.6,3.7),(0.8,6.8),(3.8,6.8),(9,1.9),(7.4,6.7),(12.4,1.6),(12,3.8),(13.2,6.8),(6,9.5),(2.4,9.7),(12.6,9.6)]
def free(px,py,r=14):
  for sx,sy in slots:
    if sx*C-r<px<(sx+2)*C+r and sy*C-r-40<py<(sy+2)*C+r: return False
  if 0<px<100 and 20<py<130: return False
  return True
trees=[Image.open(A+f'tree-{i}.png').convert('RGBA') for i in (1,2,3)]
spots=[(x+random.randint(-6,6), random.randint(26,40)) for x in range(-10,W+20,26)]
for y in range(60,H-10,28): spots.append((random.randint(-14,-2),y)); spots.append((W+random.randint(2,14),y))
spots.sort(key=lambda p:p[1])
for x,y in spots:
  if not free(x,y): continue
  t=random.choice(trees)
  layer=Image.new('RGBA',im.size,(0,0,0,0)); layer.paste(t,(int(x-t.size[0]/2), int(y-t.size[1]+12)),t); im=Image.alpha_composite(im,layer)
d=ImageDraw.Draw(im)
house=Image.open(A+'house.png').convert('RGBA')
layer=Image.new('RGBA',im.size,(0,0,0,0)); layer.paste(house,(46-house.size[0]//2, 116-house.size[1]),house); im=Image.alpha_composite(im,layer)
im.convert('RGB').save(OUT)
