const layout={"table": [0.0, 334.8694], "spout": [6.0617, 662.0147], "empty": 357.2901, "height": {"Hex": 135.9792, "Round": 168.7453, "Bar": 114.6813}, "rewards": {"0": [], "1": [[-40.3307, 343.7492]], "2": [[-125.9599, 361.1281], [42.458, 324.0466]], "3": [[-11.5288, 396.3885], [-161.562, 328.4175], [11.3371, 290.3494]], "4": [[-118.5532, 413.8088], [47.2507, 377.3029], [-178.759, 323.8482], [-12.9552, 287.3423]], "5": [[-118.5532, 413.8088], [47.2507, 377.3029], [-182.6897, 320.5359], [-12.778, 283.1255], [150.9395, 237.7403]], "6": [[-126.0219, 415.4532], [26.3385, 381.9073], [175.3379, 349.1013], [-181.9501, 326.7626], [-25.8555, 292.3944], [129.1189, 258.2729]]}, "target": 0.715};
const byForm={Round:['Pillar','Votive'],Hex:['CellCandle','Comb'],Bar:['Ingot']};
export function validateRewards(value,form) {
  if(Number.isSafeInteger(value) && value>=0){
    const set=byForm[form];
    return Array.from({length:value},(_,i)=>set[i%set.length]);
  }
  if(Array.isArray(value)&&value.every(x=>Object.values(byForm).flat().includes(x)))return [...value];
  throw RangeError('Expected a nonnegative integer or product names');
}
export function makeControls(){
  return {form:'Hex',level:0,length:null,products:['CellCandle','Pillar','Votive','CellCandle']};
}
function position(i,n){
  if(n<=6)return layout.rewards[n][i];
  const cols=Math.ceil(Math.sqrt(n*1.72)),rows=Math.ceil(n/cols),row=Math.floor(i/cols);
  const items=Math.min(cols,n-row*cols);
  const x=.17+((i%cols)+.5-items/2)*1.54/cols,y=(.5-(row+.5)/rows)*1.02;
  return [400*(.9335804*x+.3583679*y),layout.table[1]+229.4306*(-.3583679*x+.9335804*y)];
}
const clamp=x=>Math.max(0,Math.min(1,x));
export function applyPose(sk,state,clip,t,page=0) {
  const bone=name=>sk.findBone(name);
  const show=(slot,item)=>sk.setAttachment(slot,item);
  const n=state.products.length;
  if(page>0){
    for(const slot of sk.slots)slot.setAttachment(null);
    if(clip!=='finish')return;
  }
  if(clip==='finish'){
    if(n>=6){show('rest',null);show('restShadow',null)}
    const cols=Math.ceil(Math.sqrt(n*1.72)),rows=Math.ceil(n/cols);
    const size=n>6?Math.min(1.54/(.49*cols),1.02/(.435*rows)):(n>=5?.89:1);
    for(let j=0;j<6;j++){
      const i=page*6+j, node='product'+(j+1),item=state.products[i];
      const time=t-.11-i*(.675/Math.max(5,n-1));
      const on=!!item && time>0;
      show(node,on?item:null);
      show(node+'Shadow',on?item:null);
      if(!on)continue;
      const b=bone(node),[x,y]=position(i,n);
      b.x=x;
      b.y=y+size*34*Math.sin(Math.PI*clamp(time/.29));
      const a=clamp(time/.238),s=size*((1-Math.pow(1-a,3))+.06*Math.sin(Math.PI*a));
      b.scaleX=s;
      b.scaleY=s*(1-.08*Math.sin(Math.PI*clamp((time-.19)/.14)));
      sk.findSlot(node+'Shadow').color.a=clamp((time-.19)/.1);
    }
    return;
  }
  const full=clip==='overflow',level=full?32:Math.round(32*state.level);
  show('wax',level?'level'+String(level).padStart(2,'0'):null);
  if(!['pour_start','pour_loop','pour_stop','overflow'].includes(clip))return;
  const rise=layout.height[state.form],from=layout.spout[1],empty=layout.empty;
  const run=from-empty-rise*(full?1:15/32);
  const length=state.length ?? (from-empty-rise*level/32);
  const stream=bone('stream'),hit=bone('hit');
  const f=clip==='pour_stop'?clamp((from-stream.y)/(from-empty-layout.height.Hex*15/32)):0;
  stream.y=from-length*f;
  stream.scaleY*=length/run;
  const adjust=run-length;
  hit.y=hit.data.y+adjust;
  // Anchor the ripple to the surface even when the alternate skin has a higher rim.
  const rings=bone('rings'),offset=from-run-hit.data.y;
  rings.y=offset*(1/hit.scaleY-rings.scaleY);
  if(!Number.isFinite(rings.y))rings.y=0;
  if(clip==='pour_stop')for(const k of ['drop1','drop2']){
    const drop=bone(k);
    drop.y=from+(drop.y-from)*length/(from-empty-layout.height.Hex*15/32);
  }
  if(!length){show('splash',null);show('ripple',null);show('stream',null);}
}
