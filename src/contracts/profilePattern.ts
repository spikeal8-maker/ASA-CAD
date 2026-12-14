import type {DraftEntity,Point} from './drafting';
import type {CadDraftId} from './ids';

/** Sharp vertices of the master, fillets in mm and stable entity ids per instance. */
export interface ProfilePattern {
  vertices:Point[];
  radii:number[];
  rows:CadDraftId[][];
  pitch:number;
  height:number;
}
export type PatternAction={op:'bind';pattern:ProfilePattern}|
  {op:'resize';id:CadDraftId;pitch:number;height:number}|{op:'detach';id:CadDraftId};

export const gap=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const close=(a:Point,b:Point)=>gap(a,b)<1e-6;
export const minus=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]];
export const cross=(a:Point,b:Point)=>a[0]*b[1]-a[1]*b[0];
export const step=(p:Point,v:Point,d:number):Point=>[p[0]+v[0]*d,p[1]+v[1]*d];
const invalid=()=>{throw Error('Проверьте высоту, радиусы и шаг массива. Стороны не должны пересекаться.');};

export function master(p:ProfilePattern){
  const {vertices:v,radii,height,pitch}=p;
  if(!Array.isArray(v)||v.length<4||v.length>250||!Array.isArray(radii)||radii.length!==v.length-2||
    !Number.isFinite(height)||height<1e-4||!Number.isFinite(pitch)||
    v.some(q=>!Array.isArray(q)||q.length!==2||!q.every(Number.isFinite)))invalid();
  const base=v[0][1],width=v.at(-1)![0]-v[0][0];
  const h=Math.max(...v.map(q=>Math.abs(q[1]-base)));
  if(h<1e-5||Math.abs(width)>=Math.abs(pitch)-1e-6||Math.abs(v.at(-1)![1]-base)>1e-6)invalid();
  if(Math.abs(v[1][1]-base)>1e-6||Math.abs(v.at(-2)![1]-base)>1e-6||
    !v.some((q,i)=>i>0&&Math.abs(Math.abs(q[1]-base)-h)<1e-6&&Math.abs(q[1]-v[i-1][1])<1e-6))invalid();
  const points=v.map(([x,y]):Point=>[x,base+(y-base)*height/h]);
  const shapes:Point[][]=[];
  let start=points[0];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],c=points[i+1];
    if((b[0]-a[0])*Math.sign(width)<=1e-6)invalid();
    if(!c){
      if((b[0]-start[0])*Math.sign(width)<1e-6)invalid();
      shapes.push([start,b]);break;
    }
    const u=minus(a,b),w=minus(c,b),r=radii[i-1];
    const t=Math.atan2(u[1],u[0]),s=Math.atan2(cross(u,w),u[0]*w[0]+u[1]*w[1]);
    const d=r/Math.tan(Math.abs(s)/2);
    if(!Number.isFinite(r)||r<=0||!(d>1e-6&&d<gap(start,b)-1e-6&&d<gap(b,c)-1e-6))invalid();
    const x=step(b,u,d/gap(a,b)),y=step(b,w,d/gap(b,c));
    const o=step(b,[Math.cos(t+s/2),Math.sin(t+s/2)],r/Math.sin(Math.abs(s)/2));
    shapes.push([start,x],s>0?[o,y,x]:[o,x,y]);
    start=y;
  }
  return shapes;
}

export function instances(p:ProfilePattern){
  const original=master(p);
  if(!Array.isArray(p.rows)||p.rows.length<2||p.rows.length*original.length>1000)invalid();
  return p.rows.flatMap((row,i)=>{
    if(!Array.isArray(row)||row.length!==original.length)invalid();
    return row.map((id,k)=>({id,points:original[k].map(([x,y]):Point=>[x+i*p.pitch,y])}));
  });
}

export function checkPatterns(entities:DraftEntity[],patterns?:ProfilePattern[]){
  if(patterns===undefined)return;
  if(!Array.isArray(patterns)||patterns.length>entities.length)invalid();
  const byId=new Map(entities.map(e=>[e.id,e])),seen=new Set<CadDraftId>();
  for(const p of patterns){
    for(const {id,points} of instances(p)){
      const e=byId.get(id);
      if(!e||seen.has(id)||e.type!==(points.length===2?'line':'arc')||points.some((q,i)=>!close(q,e.points[i])))
        throw Error('Связанный профиль изменён. Используйте параметры массива или разорвите связь.');
      seen.add(id);
    }
  }
}