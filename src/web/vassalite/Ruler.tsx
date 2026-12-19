import { floor, minus, world, type Frame } from '../../contracts/spatial';
import { useState, type PointerEvent } from 'react';
import type { PerspectiveCamera } from 'three';
import { ToolIcon } from './ToolIcon';

type Point = {x:number;y:number;plane?:Frame};
function distance(a:Point,b:Point){
  const position=(p:Point)=>world(p.plane??floor,[p.x,p.y,0]);
  const label=a.plane!==b.plane?'3D':a.plane===floor?'XY':'Грань';
  return label+' · '+ +Math.hypot(...minus(position(a),position(b))).toFixed(3)+' мм';
}
export function createRuler() {
  let element: SVGSVGElement | null = null;
  let camera: PerspectiveCamera | undefined;
  let points: Point[] = [];
  function draw() {
    if (!element || !camera) return;
    const positions = points.map(({x,y,plane})=>{
      const v = camera!.position.clone().set(...world(plane??floor,[x,y,0])).project(camera!);
      return { x:(v.x+1)*50+'%', y:(1-v.y)*50+'%' };
    });
    const [a,b] = positions;
    const marks = element.querySelectorAll('circle');
    const line = element.querySelector('line')!;
    for (let i=0;i<2;i++) {
      const pt = positions[i];
      marks[i].style.visibility = pt?'visible':'hidden';
      if (pt) { marks[i].setAttribute('cx',pt.x);marks[i].setAttribute('cy',pt.y); }
    }
    line.style.visibility=b?'visible':'hidden';
    if(b) {
      line.setAttribute('x1',a.x);line.setAttribute('y1',a.y);
      line.setAttribute('x2',b.x);line.setAttribute('y2',b.y);
    }
  }
  return {
    ref(el: SVGSVGElement|null) { element=el;draw(); },
    sync(cam?: PerspectiveCamera) { camera=cam;draw(); },
    change(value: Point[]) { points=value;draw(); },
  };
}
export function useRuler(guide:ReturnType<typeof createRuler>,
  pick:(x:number,y:number,step:number)=>Point|null|undefined, step:number, plane:Frame,free:boolean) {
  const [datum,pin]=useState<Frame>();
  const [points,update] = useState<Point[] | null>(null);
  const set = (p:Point[]|null)=>{pin(undefined);update(p);guide.change(p??[]);};
  const [a,b] = points??[];
  function measure(e:PointerEvent) {
    if (!points || !e.isPrimary || e.button!==0 || !(e.target instanceof HTMLCanvasElement)) return;
    e.stopPropagation();
    const hit = pick(e.clientX,e.clientY,step);
    if (hit) set(!a||b?[{...hit,plane}]:[a,{...hit,plane}]);
  }
  const overlay=(points||datum) && <>
    <svg className="a3-distance" ref={guide.ref} aria-hidden="true"><line/><circle r="5"/><circle r="5"/></svg>
    {points&&<button type="button" className="a3-reading" aria-label="Закрыть линейку" onClick={()=>set(null)}>
      {b?distance(a,b):a?'Укажите вторую точку':'Укажите первую точку на сетке'}
      <ToolIcon name="close"/>
    </button>}
    {free&&points&&a&&!b&&<button className="a3-zero" onClick={()=>{
      const p=a.plane??floor;
      pin({origin:world(p,[a.x,a.y,0]),axes:p.axes});update(null);
    }}>Установить ноль здесь</button>}
  </>;
  return {overlay,datum,clear:()=>set(null),active:!!points,measure,stop:()=>{if(points)set(null);}, toggle:()=>set(points?null:[])};
}
