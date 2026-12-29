import type { CadPoint2 as P, CadSketchArcData, CadSketchLineData, CadSketchCircleData } from '../contracts/sketch';

export type Edge = { type: 'line'; data: CadSketchLineData } |
  { type: 'circle'; data: CadSketchCircleData } | { type: 'arc'; data: CadSketchArcData };
export const eps = 1e-6;
export const tau = 2 * Math.PI;
export const minus = (a: P, b: P): P => [a[0]-b[0], a[1]-b[1]];
export const plus = (a: P, b: P, k = 1): P => [a[0]+k*b[0], a[1]+k*b[1]];
export const dot = (a: P, b: P) => a[0]*b[0]+a[1]*b[1];
export const left = (a: P): P => [-a[1], a[0]];
export const cross = (a: P, b: P) => dot(left(a), b);
export const dist = (a: P, b: P) => Math.hypot(...minus(b, a));
export const mid = (a: P, b: P) => plus(a, minus(b, a), .5);
export const reflect = (a: P, p: P) => plus(a, minus(a, p));
export const angle = (a: P, b: P) => (Math.atan2(b[1]-a[1], b[0]-a[0])+tau)%tau;
export const polar = (a: P, r: number, t: number) => plus(a, [Math.cos(t), Math.sin(t)], r);
export function length(d: number, label = 'Размер') {
  if (!Number.isFinite(d) || d <= eps) throw new Error(label+' должен быть положительным');
  return d;
}
export function unit(a: P, b: P): P {
  return plus([0,0], minus(b, a), 1/length(dist(a,b),'Отрезок'));
}
export function line(from: P, to: P): Edge {
  length(dist(from,to), 'Отрезок');
  return { type:'line', data:{from,to} };
}
export function circle(center: P, radius: number): Edge {
  return { type:'circle', data:{center,diameter:length(radius,'Радиус')*2} };
}
export function chain(points: readonly P[], closed = true) {
  const edges = points.slice(1).map((b,i) => line(points[i], b));
  if (closed) edges.push(line(points[points.length-1], points[0]));
  return edges;
}
/** Sketch arcs store a positive sweep. Reversing endpoints preserves the chosen branch. */
export function arcData(center: P, start: P, end: P): CadSketchArcData {
  const radius = length(dist(center,start),'Радиус');
  length(dist(center,end),'Радиус');
  const startAngle = angle(center,start), sweep = (angle(center,end)-startAngle+tau)%tau;
  if (sweep < 1e-8 || tau-sweep < 1e-8) throw new Error('Укажите разные направления дуги');
  return {center,radius,startAngle,endAngle:startAngle+sweep};
}
export function through(a: P, b: P, p: P) {
  const u = minus(b,a), v = minus(p,a), d = 2*cross(u,v);
  if (Math.abs(d) <= eps*Math.max(eps,dist(a,b),dist(a,p),dist(p,b)))
    throw new Error('Укажите три разные точки вне одной прямой');
  const center = plus(plus(a,left(u),dot(v,v)/d),left(v),-dot(u,u)/d);
  const arc = arcData(center,a,b);
  return (angle(center,p)-arc.startAngle+tau)%tau < arc.endAngle-arc.startAngle
    ? arc : arcData(center,b,a);
}
export function arc(center: P, start: P, end: P): Edge {
  return {type:'arc', data:arcData(center,start,end)};
}
