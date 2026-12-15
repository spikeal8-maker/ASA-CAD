import type { DraftGeometry, Point } from './drafting';

/** A dashed U represents two parallel walls and a flat floor. Its first
 * and last vertices stay on the rim while the bottom moves as one edge. */
export function hiddenBore(g:DraftGeometry){
  if(g.type!=='polyline'||g.style!=='dashed'||g.points.length!==4)return;
  const [a,b,c,d]=g.points;
  const same=(x:number,y:number)=>Math.abs(x-y)<1e-5;
  const axis=same(a[0],b[0])?1:0,other=1-axis;
  if(!same(a[other],b[other])||!same(c[other],d[other])||!same(a[axis],d[axis])||
    !same(b[axis],c[axis])||same(a[axis],b[axis])||same(a[other],d[other]))return;
  const length=b[axis]-a[axis];
  return {depth:Math.abs(length),resize:(p:Point,depth:number):Point[]=>{
    if(!(depth>0&&Number.isFinite(depth)))throw Error('Глубина должна быть положительной.');
    const move=(q:Point):Point=>[p[0]+q[0]-a[0],p[1]+q[1]-a[1]];
    const bottom=p[axis]+Math.sign(length)*depth;
    const floor=(q:Point):Point=>axis===1?[move(q)[0],bottom]:[bottom,move(q)[1]];
    return [p,floor(b),floor(c),move(d)];
  }};
}
