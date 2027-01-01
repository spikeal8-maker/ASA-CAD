import type { CadPoint2 as P, CadSketch,CadSketchLineEntity } from '../contracts/sketch';
import type {CadSketchEntityId} from '../contracts/ids';
import {patternCurveCopies} from './PatternCurveControls';
import { arc, circle, cross, dist, dot, eps, left, length, minus, plus, unit } from './SketchShapeMath';

export const lineTangentHint='Для касания выберите прямой отрезок. Касание с кривой здесь не поддерживается.';

/** The line tangency solver only knows straight supports. A curve's
 * display/solver chord is not the derivative at the contact point. */
export function requireTangentSupports(sketch:CadSketch,lines:readonly CadSketchEntityId[]){
  if(!sketch.curves?.length)return;
  const curves=[...sketch.curves,...[...patternCurveCopies(sketch).values()].flat()];
  if(curves.some(c=>c.exact&&c.outputs.some(id=>lines.includes(id))))throw Error(lineTangentHint);
}

export function tangentArc(line: CadSketchLineEntity, picked: P, end: P) {
  const {from,to} = line.data;
  const [base,a] = dist(from,picked)<dist(to,picked) ? [to,from] : [from,to];
  const n = left(unit(base,a)), d = minus(end,a), h = dot(d,n);
  if (Math.abs(h)<=eps) throw new Error('Конец дуги должен лежать вне прямой');
  const center = plus(a,n,dot(d,d)/(2*h));
  return h>0 ? arc(center,a,end) : arc(center,end,a);
}

export function tangentCircle(lines: CadSketchLineEntity[], picks: readonly P[], size?: number) {
  // Signed offsets on every supporting line. Obtain intersections in a local
  // frame to avoid cancellation for translated geometry. Choose by pick order.
  const origin = lines[0].data.from;
  const walls = lines.map(({ data:{from,to} },i) => {
    const n = left(unit(from,to));
    return {n,h:dot(n,minus(from,origin)),pick:minus(picks[i],origin)};
  });
  if (lines.length===2) length(size ?? 0,'Радиус');
  if (Math.abs(cross(walls[0].n,walls[1].n)) < eps) walls.reverse();
  const [a,b,c] = walls;
  const d = cross(a.n,b.n);
  if (Math.abs(d)<eps) {
    if (c) throw new Error('Все прямые параллельны');
    const r = Math.abs(b.h-dot(b.n,plus([0,0],a.n,a.h)))/2;
    if (Math.abs(r-size!)>eps) throw new Error('Для параллельных прямых нужен радиус в половину расстояния');
    const center = plus(b.pick,b.n,(b.h+dot(b.n,a.n)*a.h)/2-dot(b.pick,b.n));
    return circle(plus(origin,center),r);
  }
  const intersection = (x:number,y:number) => plus(plus([0,0],left(b.n),-x/d),left(a.n),y/d);
  const base = intersection(a.h,b.h);
  const found:{center:P;r:number;score:number}[]=[];
  for(const s of [-1,1]) for(const t of [-1,1]) for(const u of c?[-1,1]:[1]) {
    const shift = intersection(s,t);
    const r = c ? (c.h-dot(c.n,base))/(dot(c.n,shift)-u) : size!;
    if (!(r>eps && Number.isFinite(r))) continue;
    const center = plus(base,shift,r);
    const score = walls.reduce((sum,w) => sum + dist(w.pick,plus(center,w.n,w.h-dot(w.n,center)))**2,0);
    if (Number.isFinite(score)) found.push({center,r,score});
  }
  const [best,second] = found.sort((x,y)=>x.score-y.score);
  if (!best) throw new Error('Нет окружности с заданными касаниями');
  if (second && Math.abs(best.score-second.score)<eps**2)
    throw new Error('Неоднозначная сторона касания. Выберите линии ближе к точкам касания');
  return circle(plus(origin,best.center),best.r);
}
