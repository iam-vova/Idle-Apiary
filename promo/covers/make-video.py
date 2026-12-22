import sys, os, shutil
from playwright.sync_api import sync_playwright
MODE=sys.argv[1]  # land | port
OUT=f'/tmp/vid-{MODE}'; shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT)
FPS=30
with sync_playwright() as p:
  b=p.chromium.launch()
  dev=b.new_page()
  dev.goto('http://localhost:5202/'); dev.wait_for_timeout(1500)
  save=dev.evaluate("""async()=>{const cp=await import('/src/services/chapter-preset.ts');const bs=await import('/src/services/blender-save.ts');const q=await import('/src/view-models/blender-quests.ts');const hs=await import('/src/game/slice/homestead.ts');const s=cp.chapterPreset(2);const st=q.chapterStart(2)
    const off=s.homestead.game.orders.offers.find(o=>hs.offerWaitLeft(s.homestead,o.id)<=0); if(off) hs.takeOrder(s.homestead,off.id)
    const a=s.homestead.game.orders.active; if(a){ for (const k of Object.keys(a.wants)) a.got[k]=Math.max(0,a.wants[k]-2) }
    for (const h of s.game.hives) h.honey=Math.max(h.honey, 6)
    return bs.encodeFarm(s,{questIndex:st,rewardsClaimed:st,largestOrder:9,guideHidden:true,playing:true})}""")
  dev.close()
  opts=dict(viewport={'width':1920,'height':1080}) if MODE=='land' else dict(viewport={'width':360,'height':540},device_scale_factor=3,is_mobile=True,has_touch=True)
  pg=b.new_page(**opts)
  pg.clock.install()
  pg.goto('http://localhost:5303/'); pg.clock.run_for(500)
  pg.evaluate("s=>{localStorage.clear();localStorage.setItem('idle-apiary.farm.save',s);localStorage.setItem('idle-apiary.scenario','apiary');localStorage.setItem('idle-apiary.lang','en');localStorage.setItem('idle-apiary.onboarding',JSON.stringify({seen:['intro-apiary'],skipped:true}))}", save)
  pg.goto('http://localhost:5303/')
  for i in range(60): pg.clock.run_for(200); pg.wait_for_timeout(60)
  n=[0]
  def shoot(sec):
    for i in range(int(sec*FPS)):
      pg.clock.run_for(round(1000/FPS)); pg.screenshot(path=f'{OUT}/{n[0]:04d}.jpg',type='jpeg',quality=92); n[0]+=1
  def tap(sel, idx=0):
    loc=pg.locator(sel)
    if loc.count()>idx:
      bb=loc.nth(idx).bounding_box()
      if bb:
        x,y=bb['x']+bb['width']/2, bb['y']+bb['height']/2
        if MODE=='port': loc.nth(idx).evaluate('e=>e.click()')
        else: pg.mouse.click(x,y)
        return True
    return False
  HONEY='.map-markers__bubble:not(.map-markers__bubble--icon):not(.map-markers__bubble--alert)'
  tap('.blender-pilot__whole') if MODE=='land' else None
  pg.clock.run_for(800)
  cx,cy=(1100,640) if MODE=='land' else (200,300)
  if MODE=='land':
    pg.mouse.move(cx,cy)
    for i in range(3): pg.mouse.wheel(0,-150); pg.clock.run_for(300)
  else:
    pg.mouse.move(330,320)
    for i in range(2): pg.mouse.wheel(0,-150); pg.clock.run_for(300)
    pg.mouse.move(300,300); pg.mouse.down()
    for i in range(13): pg.mouse.move(300-10*i,300-3*i); pg.clock.run_for(30)
    pg.mouse.up()
  pg.clock.run_for(1500)
  pg.screenshot(path=f'{OUT}/start.png')
  shoot(1.0)
  for k in range(3):
    if not tap(HONEY,0): break
    shoot(1.3)
  shoot(9)
  tap('.map-markers__bubble--icon',0); shoot(2)
  tap(HONEY,0); shoot(3)
  print('frames',n[0])
  b.close()
