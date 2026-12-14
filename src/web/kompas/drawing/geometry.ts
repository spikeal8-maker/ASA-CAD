import { angle, distance, polar, type DraftEntity, type DraftGeometry, type DraftType, type Point } from '../../../contracts/drafting';

export const toolIds: Record<DraftType, string> = {
  point:'draft.point', line:'draft.line', polyline:'draft.polyline', rectangle:'draft.rectangle',
  circle:'draft.circle', arc:'draft.arc', polygon:'draft.polygon', ellipse:'draft.ellipse',
  axis:'drawing.annotation.centerline', text:'draft.text', leader:'drawing.annotation.leader',
  linear:'draft.dimension.linear', angular:'draft.dimension.angular', radius:'draft.dimension.radius', diameter:'draft.dimension.diameter',
};
export const hints: Record<DraftType, string[]> = {
  point:['Укажите точку'], line:['Начальная точка','Конечная точка'], axis:['Начальная точка оси','Конечная точка оси'],
  circle:['Укажите центр','Укажите точку на окружности'], rectangle:['Первый угол','Противоположный угол'],
  polygon:['Укажите центр','Первая вершина'], ellipse:['Укажите центр','Угол габаритной рамки'],
  arc:['Укажите центр дуги','Начало дуги','Конец дуги против часовой стрелки'],
  polyline:['Первая вершина','Следующая вершина','Следующая вершина · Enter завершает ломаную'],
  text:['Введите текст и укажите точку вставки'], leader:['Начало выноски','Положение полки'],
  linear:['Первая точка размера','Вторая точка размера','Положение размерной линии'],
  angular:['Вершина угла','Точка первой стороны','Точка второй стороны','Положение размерной дуги'],
  diameter:['Положение надписи'], radius:['Положение надписи'],
};
export const styleNames = { main:'Основная', thin:'Тонкая', dashed:'Штриховая', center:'Осевая', auxiliary:'Вспомогательная' };
export const fmt = (n: number) => String(+n.toFixed(3));
export const tau = 2 * Math.PI;
export const delta = (a: Point, b: Point): Point => [b[0]-a[0], b[1]-a[1]];
export const add = (a: Point, b: Point): Point => [a[0]+b[0], a[1]+b[1]];
export const midpoint = (a: Point,b: Point): Point => [(a[0]+b[0])/2,(a[1]+b[1])/2];
export const dot = (a: Point,b: Point) => a[0]*b[0]+a[1]*b[1];
export const isLinear = (g: DraftGeometry) => g.type === 'line' || g.type === 'axis';

export function vertices(g: DraftGeometry): Point[] {
  const [a,b] = g.points;
  if (g.type === 'rectangle') return [a,[b[0],a[1]],b,[a[0],b[1]],a];
  if (g.type === 'polygon') {
    const n = g.sides!;
    return Array.from({length:n+1},(_,i) => polar(a, distance(a,b), angle(a,b)+i*tau/n));
  }
  if (isLinear(g) || g.type === 'polyline') return g.points;
  return [];
}

export function translated(g: DraftGeometry, by: Point): DraftGeometry {
  if (g.links?.some(Boolean)) return { ...g, points:g.points.map((p,i) => i===g.points.length-1 ? add(p,by) : p) };
  return { ...g, points:g.points.map(p => add(p,by)) };
}

function segments(g:DraftGeometry):Point[] {
  if(!isLinear(g)||g.style!=='auxiliary')return vertices(g);
  const [a,b]=g.points,t=angle(a,b);
  return [polar(a,-50000,t),polar(a,50000,t)];
}
function cross(a: Point, b: Point) { return a[0]*b[1]-b[0]*a[1]; }
function intersections(a: Point, b: Point, e: DraftEntity) {
  const r = delta(a,b), v = segments(e);
  const hits: number[] = [];
  for (let i=1;i<v.length;i++) {
    const s = delta(v[i-1],v[i]), q = delta(a,v[i-1]), m = cross(r,s);
    if (Math.abs(m)<1e-8) continue;
    const u = cross(q,r)/m;
    if (u>=-1e-8 && u<=1+1e-8) hits.push(cross(q,s)/m);
  }
  if (e.type === 'circle'||e.type==='arc') {
    const [center,edge] = e.points, q = delta(center,a);
    const t = -dot(q,r)/dot(r,r), disc = t*t-(dot(q,q)-distance(center,edge)**2)/dot(r,r);
    if(disc>=0)for(const d of [t-Math.sqrt(disc),t+Math.sqrt(disc)]){
      const offset=(p:Point)=>(angle(center,p)-angle(center,edge)+tau)%tau;
      if(e.type==='circle'||offset(polar(a,d*distance(a,b),angle(a,b)))<=offset(e.points[2])+1e-8)hits.push(d);
    }
  }
  return hits;
}

/** Keep the opposite end of the selected line. Never guess a boundary outside the requested ray. */
export function editEnd(g: DraftEntity, click: Point, list: DraftEntity[], extend: boolean): DraftGeometry {
  if (!isLinear(g)) throw Error('Выберите отрезок у нужного конца');
  const [a,b] = g.points, fromStart = distance(a,click)<distance(b,click);
  const origin = fromStart ? b : a, end = fromStart ? a : b;
  const hits = list.filter(e => e.id !== g.id).flatMap(e => intersections(origin,end,e))
    .filter(t => extend ? t > 1+1e-6 : t > 1e-6 && t < 1-1e-6);
  if (!hits.length) throw Error('Нет пересечения с отрезком, контуром или окружностью');
  const t = extend ? Math.min(...hits) : Math.max(...hits);
  const p = polar(origin,t*distance(a,b),angle(origin,end));
  return { ...g,points:fromStart ? [p,b] : [a,p] };
}

export function parallel(g: DraftEntity, click: Point, gap: number): DraftGeometry {
  const [a,b] = g.points;
  if (gap <= 0 || !Number.isFinite(gap)) throw Error('Задайте положительное расстояние');
  if (isLinear(g)) {
    const side = cross(delta(a,b),delta(a,click))<0 ? -1 : 1;
    return translated(g,polar([0,0],side*gap,angle(a,b)+Math.PI/2));
  }
  if (g.type === 'circle'||g.type==='arc') {
    const r = distance(a,b)+(distance(a,click)<distance(a,b) ? -gap : gap);
    if (r <= 0) throw Error('Радиус должен быть положительным');
    return { ...g,points:[a,...g.points.slice(1).map(p=>polar(a,r,angle(a,p)))] };
  }
  throw Error('Выберите отрезок или окружность');
}

export function snapPoint(p: Point, list: DraftEntity[], tolerance: number, grid: number, snap: boolean,
  origin?: Point, ortho?: boolean): { point: Point; label?: string } {
  let best = tolerance, point: Point = grid ? [Math.round(p[0]/grid)*grid,Math.round(p[1]/grid)*grid] : p;
  let label = '';
  const consider = (q: Point, name: string) => {
    const dist = distance(p,q);
    if (dist < best) { point = q; label = name; best = dist; }
  };
  if (snap) {
    // Limit intersection tests to straight segments within the cursor aperture.
    const near: Array<[Point, Point]> = [];
    for (const e of list) {
      const [a,b,c] = e.points, v = segments(e);
      if(e.style==='auxiliary'&&isLinear(e))consider(a,'Опорная точка');
      else v.forEach((q,i) => { consider(q,'Конец'); if (i) consider(midpoint(v[i-1],q),'Середина'); });
      for (let i=1;i<v.length;i++) {
        const a=v[i-1], b=v[i], r=delta(a,b);
        if (Math.abs(cross(delta(a,p),r))<=tolerance*distance(a,b)
          && p.every((x,j)=>x>Math.min(a[j],b[j])-tolerance && x<Math.max(a[j],b[j])+tolerance)) near.push([a,b]);
      }
      if (e.type === 'circle' || e.type === 'ellipse' || e.type === 'arc' || e.type === 'polygon') consider(a,'Центр');
      if (e.type === 'rectangle') consider(midpoint(a,b),'Центр');
      if (e.type === 'point') consider(a,'Точка');
      if (e.type === 'arc') { consider(b,'Начало дуги'); consider(polar(a,distance(a,b),angle(a,c)),'Конец дуги'); }
      if (e.type === 'circle' || e.type === 'ellipse') {
        for (let i=0;i<4;i++) consider(polar(a,e.type === 'circle' ? distance(a,b) : Math.abs(b[i%2]-a[i%2]),i*tau/4),'Квадрант');
      }
    }
    for (const [a,b] of near) for (const entity of list) {
      for (const t of intersections(a,b,entity)) {
        if (t>0 && t<1) consider(polar(a,distance(a,b)*t,angle(a,b)),'Пересечение');
      }
    }
  }
  if (origin && ortho) {
    point = Math.abs(point[0]-origin[0]) > Math.abs(point[1]-origin[1]) ? [point[0],origin[1]] : [origin[0],point[1]];
    label = 'Орто';
  }
  return {point,label};
}
