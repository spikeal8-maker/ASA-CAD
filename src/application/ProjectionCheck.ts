import type { Point } from '../contracts/drafting';
import type { DrawingLoop } from './DrawingContours';
import { loopBox } from './DrawingSolid';
import type { ProjectionSet } from './ProjectionSolid';

const tol=1e-5;

/** Conservative test. For a point on one silhouette there must be at least
 * one possible value of the missing coordinate on BOTH other silhouettes.
 * Bound the sections from outside, keeping all endpoints of collinear sides.
 * A gap proves a contradiction. Overlap alone cannot prove uniqueness. */
function polygon(loop:DrawingLoop,mirror=false){
  const box=loopBox(loop);
  return loop.loop.outline.map(([x,y]):Point=>[(x-box.x-box.width/2)*(mirror?-1:1),y-box.y-box.height/2]);
}
function section(points:Point[],axis:number,value:number){
  let low=Infinity,high=-Infinity;
  function take(n:number){low=Math.min(low,n);high=Math.max(high,n);}
  let a=points.at(-1)!;
  for(const b of points){
    const t=value-a[axis],d=b[axis]-a[axis];
    if(Math.abs(t)<=tol)take(a[1-axis]);
    if(d!==0&&t/d>0&&t/d<1)take(a[1-axis]+t/d*(b[1-axis]-a[1-axis]));
    a=b;
  }
  return {low,high};
}
function check(path:Point[],a:Point[],ax:number,b:Point[],bx:number,label:string){
  function probe(x:number,y:number){
    const p=section(a,ax,x),q=section(b,bx,y);
    if(p.low>q.high+tol||q.low>p.high+tol)
      throw Error('Несовместимые проекции. Проверьте форму и ориентацию вида '+label+' относительно двух других.');
  }
  let prev=path.at(-1)!;
  for(const point of path){
    probe(...point);
    probe((prev[0]+point[0])/2,(prev[1]+point[1])/2);
    prev=point;
  }
}
export function checkSilhouettes({top,front,left}:ProjectionSet){
  if(!top||!front||!left)return;
  // Do not infer conflicts from tessellation of analytic curves.
  if([top,front,left].some(v=>v.outer.entities.some(e=>e.type!=='line')))return;
  const xy=polygon(top.outer),xz=polygon(front.outer),yz=polygon(left.outer,true);
  check(xy,xz,0,yz,0,'сверху');
  check(xz,xy,0,yz,1,'спереди');
  check(yz,xy,1,xz,1,'слева');
}
