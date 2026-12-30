import {add,cross,dot,length,scale,sub,unit,type V,type Values,type Geometry} from './geometry';
import {planarLoop} from './sheets';
import {checkLoft} from './loftChecks';

export const bodySections=(key:string)=>key==='loft'||key==='cutLoft';
const eps=1e-8;

function row(points:V[]){
  const {pts}=planarLoop(points);
  const c=scale(pts.reduce(add),1/pts.length);
  const n=unit(pts.map((a,i)=>cross(sub(a,c),sub(pts[(i+1)%pts.length],c))).reduce(add));
  const turn=(a:V,b:V,p:V)=>dot(cross(sub(b,a),sub(p,a)),n);
  const ring=pts.concat([pts[0]]);
  for(let i=0;i<pts.length;i++){
    const a=pts[i],b=ring[i+1];
    if(Math.abs(turn(a,b,pts[(i+2)%pts.length]))<eps)throw Error('Удалите повторные или промежуточные точки прямого отрезка');
    for(let j=i+2;j<pts.length;j++){
      if(!i&&j===pts.length-1)continue;
      const p=pts[j],q=ring[j+1];
      if([0,1,2].some(k=>Math.min(a[k],b[k])>Math.max(p[k],q[k])+eps||
          Math.max(a[k],b[k])+eps<Math.min(p[k],q[k])))continue;
      if(turn(a,b,p)*turn(a,b,q)<=0&&turn(p,q,a)*turn(p,q,b)<=0)
        throw Error('Сечение пересекает само себя');
    }
  }
  // Triangulate simple non-convex end profiles; a fan would fill notches.
  function cap(){
    const remaining=pts.slice(),out:V[][]=[];
    while(remaining.length>3){
      const size=remaining.length;
      const i=remaining.findIndex((a,k)=>{
        const b=remaining[(k+1)%size],p=remaining[(k+2)%size];
        if(turn(a,b,p)<eps)return false;
        return !remaining.some(q=>q!==a&&q!==b&&q!==p&&turn(a,b,q)>=-eps&&turn(b,p,q)>=-eps&&turn(p,a,q)>=-eps);
      });
      if(i<0)throw Error('Не удалось замкнуть торец. Проверьте обход контура');
      out.push([remaining[i],remaining[(i+1)%size],remaining[(i+2)%size]]);
      remaining.splice((i+1)%size,1);
    }
    out.push(remaining);
    return out;
  }
  const arc=[0];
  for(let i=1;i<ring.length;i++)arc.push(arc[i-1]+length(sub(ring[i],ring[i-1])));
  return {c,n,cap,ring,arc:arc.map(v=>v/arc.at(-1)!)};
}

// Corresponding starts are user-defined. Advance in normalized arc length,
// using each boundary edge once even when corner counts differ.
export function sectionBody(f:Values):Geometry{
  const rows=f.raw.map((_,i)=>row(f.list(i,3)));
  const faces:V[][]=rows[0].cap().map(v=>v.reverse());
  const paths=rows.map(r=>r.ring);
  const direction=unit(sub(rows.at(-1)!.c,rows[0].c));
  const sign=Math.sign(dot(direction,rows[0].n));
  for(let k=1;k<rows.length;k++){
    const a=rows[k-1],b=rows[k],d=sub(b.c,a.c);
    if(dot(a.n,b.n)<eps||dot(d,direction)<eps||Math.min(dot(d,a.n)*sign,dot(d,b.n)*sign)<=eps)
      throw Error('Укажите сечения по порядку, с одинаковым обходом');
    if(a.ring.some(p=>dot(sub(b.c,p),b.n)*sign<eps)||b.ring.some(p=>dot(sub(p,a.c),a.n)*sign<eps))
      throw Error('Сечения должны располагаться последовательно и не пересекаться');
    const m=a.ring.length-1,n=b.ring.length-1;
    let i=0,j=0;
    while(i<m||j<n){
      const p=a.ring[i],q=b.ring[j];
      paths.push([p,q]);
      const moveA=i<m&&(j===n||(m===n?i<j:
        Math.abs(a.arc[i+1]-b.arc[j])<=Math.abs(a.arc[i]-b.arc[j+1])));
      faces.push(moveA?[p,a.ring[++i],q]:[p,b.ring[++j],q]);
    }
  }
  faces.push(...rows.at(-1)!.cap());
  if(faces.length>2048)throw Error('Уменьшите число точек на сечениях');
  checkLoft(faces);
  return {paths,faces};
}
