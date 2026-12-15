import type { DraftGeometry, Point } from './drafting';
import { tipLength } from './boreBottom';

const close=(x:number,y:number)=>Math.abs(x-y)<1e-5;

/** Two parallel walls, with either a straight end or a centred drill point.
 * Depth always measures the cylindrical part, never the tip. */
export function boreSection(points:Point[]){
  if(points.length!==4&&points.length!==5)return;
  const [a,b]=points,c=points.at(-2)!,d=points.at(-1)!;
  const axis=close(a[0],b[0])?1:0,other=1-axis;
  if(!close(a[other],b[other])||!close(c[other],d[other])||!close(a[axis],d[axis])||
    !close(b[axis],c[axis])||close(a[axis],b[axis])||close(a[other],d[other]))return;
  const length=b[axis]-a[axis],sign=Math.sign(length);
  const mid=(b[other]+c[other])/2,radius=Math.abs(mid-b[other]);
  let coneAngle:number|undefined;
  if(points.length===5){
    const apex=points[2],height=(apex[axis]-b[axis])*sign;
    if(!close(apex[other],mid)||height<1e-5)return;
    coneAngle=2*Math.atan2(radius,height)*180/Math.PI;
  }
  return {depth:Math.abs(length),coneAngle,resize:(p:Point,depth:number,angle:number|null=coneAngle??null):Point[]=>{
    if(!(depth>0&&Number.isFinite(depth)))throw Error('Глубина должна быть положительной.');
    const at=(u:number,v:number):Point=>axis===1?[u,v]:[v,u];
    const left=p[other],right=left+d[other]-a[other],end=p[axis]+sign*depth;
    const result=[p,at(left,end)];
    if(angle!==null)result.push(at((left+right)/2,end+sign*tipLength(radius,'cone',angle)));
    return [...result,at(right,end),at(right,p[axis])];
  }};
}
export function hiddenBore(g:DraftGeometry){
  if(g.type==='polyline'&&g.style==='dashed')return boreSection(g.points);
}