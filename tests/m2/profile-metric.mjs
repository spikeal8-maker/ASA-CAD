const diff=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const d=(a,b)=>Math.hypot(...diff(a,b));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const tau=2*Math.PI;
const angle=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
const ccw=(o,a,b)=>(angle(o,b)-angle(o,a)+tau)%tau;
export function curve({points:[a,b,c]}){
  return c?{a:b,b:c,center:a,s:ccw(a,b,c)}:{a,b};
}
function at({a,b,center:o,s},k){
  if(!o)return [a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])];
  const r=d(o,a),t=angle(o,a)+k*s;
  return [o[0]+r*Math.cos(t),o[1]+r*Math.sin(t)];
}
function gap({a,b,center:o,s},p){
  if(o){
    if(ccw(o,s<0?b:a,p)<=Math.abs(s))return Math.abs(d(o,p)-d(o,a));
    return Math.min(d(a,p),d(b,p));
  }
  const v=diff(b,a);
  const k=Math.max(0,Math.min(1,dot(diff(p,a),v)/dot(v,v)));
  return d(at({a,b},k),p);
}
export function worst(source,target){
  let error=0;
  for(const seg of source){
    const steps=seg.s?60:Math.ceil(d(seg.a,seg.b)/2);
    for(let i=0;i<=steps;i++){
      const p=at(seg,i/steps);
      error=Math.max(error,Math.min(...target.map(e=>gap(e,p))));
    }
  }
  return error;
}