import { useRef, type PointerEvent } from 'react';
import type { PerspectiveCamera } from 'three';
import { round, turned, type Primitive } from '../../contracts/primitive';
import {fitDetails} from '../../contracts/ShapeDetails';
import type { Draft } from './Inspector';

type Axis = 'width'|'length'|'height';
type Drag = (x: number, y: number) => number | null;
const axes: Axis[] = ['width','length','height'];
function enabled(p: Primitive, axis: Axis, free:boolean) {
  if(p.independent)return true;
  if (axis === 'height') return p.kind === 'cone' || ((free||!p.cut) && !turned(p.kind));
  return axis === 'width' || !round(p.kind);
}

/** Project the three dimension grips in the live camera. One scene, no second render loop. */
export function createGrips() {
  let root: HTMLDivElement | null = null;
  const distances = new Map<Axis, Drag>();
  function project(T: typeof import('three'), camera: PerspectiveCamera, p: Primitive,z?:number) {
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const angle = p.angle * Math.PI / 180;
    const origin = new T.Vector3(p.x, p.y, z??0);
    const eye = 'isOrthographicCamera' in camera&&camera.isOrthographicCamera
      ? camera.getWorldDirection(new T.Vector3()).negate() : camera.position.clone().sub(origin);
    const ray = new T.Raycaster();
    for (const axis of axes) {
      const control = root.querySelector<HTMLElement>('[data-grip="' + axis + '"]');
      if (!control) continue;
      const direction = axis === 'height' ? new T.Vector3(0,0,1) : axis === 'width'
        ? new T.Vector3(Math.cos(angle),Math.sin(angle),0) : new T.Vector3(-Math.sin(angle),Math.cos(angle),0);
      if(p.basis){
        const [x,y,z]=p.basis.map(v=>new T.Vector3(...v));
        direction.applyMatrix4(new T.Matrix4().makeBasis(x,y,z));
      }
      const factor = axis === 'height' ? 1 : 2;
      const grip = origin.clone().addScaledVector(direction,p[axis]/factor).project(camera);
      const normal = eye.clone().addScaledVector(direction, -eye.dot(direction));
      const hidden = !enabled(p,axis,z!==undefined) || Math.abs(grip.z)>1 || normal.length() < .12 * eye.length();
      control.style.display = hidden ? 'none' : 'flex';
      if (hidden) continue;
      control.style.left = (1+grip.x)*50+'%';
      control.style.top = (1-grip.y)*50+'%';
      // Intersect the plane containing this axis and facing the camera. Relative travel
      // preserves the grab offset on large touch targets, even under perspective.
      const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal.normalize(),origin);
      distances.set(axis,(x,y)=>{
        ray.setFromCamera(new T.Vector2((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2),camera);
        const point = ray.ray.intersectPlane(plane,new T.Vector3());
        return point && point.sub(origin).dot(direction) * factor;
      });
    }
    root.style.visibility = 'visible';
  }
  return {
    project, ref(el: HTMLDivElement | null) { root=el; },
    hide() { if (root) root.style.visibility = 'hidden'; distances.clear(); },
    distance(axis: Axis) { return distances.get(axis); },
  };
}

interface Props {
  grips: ReturnType<typeof createGrips>;
  draft: Draft;
  step: number;
  modify(value: Draft): void;
}
export function ResizeHandles({grips, draft, step, modify}: Props) {
  const drag = useRef<{distance: Drag; offset: number} | undefined>(undefined);
  const p = draft.value;
  function start(e: PointerEvent<HTMLButtonElement>, axis: Axis) {
    if (e.button !== 0 || !e.isPrimary) return;
    const distance = grips.distance(axis);
    const initial = distance?.(e.clientX,e.clientY);
    if (!distance || initial == null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {distance, offset: p[axis] - initial};
  }
  function resize(axis: Axis, n: number) {
    const limit = (p.kind === 'torus' || p.kind === 'tube') && axis === 'width' ? p.wall * 2 + .01 : step;
    const size = +Math.min(100000, Math.max(limit, Math.round(n / step) * step)).toFixed(3);
    modify({...draft,value:fitDetails({...p,[axis]:size})});
  }
  return <div className="a3-grips" ref={grips.ref}>
    {axes.map((axis,i)=>{
      const label = axis==='width' && round(p.kind) ? 'Диаметр' : ['Ширина','Длина','Высота'][i];
      return <button type="button" key={axis} data-grip={axis} title={label + ' · ' + p[axis] + ' мм'}
        aria-label={'Изменить размер · '+label} onPointerDown={e=>start(e,axis)}
        onPointerMove={e=>{
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const n = drag.current.distance(e.clientX,e.clientY);
          if (n != null) resize(axis,n + drag.current.offset);
        }} onLostPointerCapture={()=>{drag.current=undefined;}}
        onKeyDown={e=>{
          if (['ArrowUp','ArrowRight','ArrowLeft','ArrowDown'].includes(e.key)) {
            e.preventDefault();
            resize(axis,p[axis]+(/Up|Right/.test(e.key)?step:-step));
          }
        }}><span>{p[axis]} мм</span></button>;
    })}
  </div>;
}
