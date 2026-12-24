from draw import *
import newclips
me=keeper()+[hand(s) for s in sides];things=props()
for clip,fn,count in (('J',jars,40),('K',packing,48),('W',newclips.wait,60),('H',newclips.handover,30)):
  for f in range(count):
    if Path(f'Frames/{clip}/Shadow/{f:02}.png').exists(): continue
    draw(f,me,things,fn,400,6,2,'Frames/'+clip,False)
print('DONE',flush=True)
