import sys
from draw import *
import newclips
me=keeper()+[hand(s) for s in sides];things=props()
clip=sys.argv[1]; fn=getattr(newclips,clip)
for f in map(int,sys.argv[2:]):
  draw(f,me,things,fn,200,3,1,'Prev/'+clip+'/',True)
