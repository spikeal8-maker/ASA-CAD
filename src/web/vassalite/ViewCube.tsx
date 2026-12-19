import { useRef } from 'react';
import type { PerspectiveCamera, Vector3 } from 'three';
import type { CadViewportViewName } from '../CadViewport';
import './cube.css';

type Orbit = { target: Vector3; update(): unknown };
export function createCube() {
  let node: HTMLDivElement | null = null;
  let rotate: ((dx: number,dy: number)=>void) | null = null;
  return {
    ref(el: HTMLDivElement | null) { node=el; },
    drag(dx: number,dy: number) { rotate?.(dx,dy); },
    bind(camera: PerspectiveCamera, controls: Orbit) {
      rotate = (dx,dy)=>{
        const offset = camera.position.clone().sub(controls.target);
        const radius = offset.length();
        const angle = Math.atan2(offset.y,offset.x) - dx * .016;
        const limit = Math.PI/2 - .002;
        const pitch = Math.min(limit,Math.max(-limit,Math.atan2(offset.z,Math.hypot(offset.x,offset.y))+dy*.016));
        const span = radius * Math.cos(pitch);
        camera.position.copy(controls.target).add(offset.set(span*Math.cos(angle),span*Math.sin(angle),radius*Math.sin(pitch)));
        camera.up.set(0,0,1);
        camera.lookAt(controls.target);
        controls.update();
      };
    },
    unbind() { rotate=null; },
    sync(camera: PerspectiveCamera) {
      if (!node) return;
      const m=camera.matrixWorldInverse.elements;
      // CSS right/down/toward viewer correspond to world X/-Z/-Y at the front view.
      node.style.transform='matrix3d('+[m[0],-m[1],m[2],0, -m[8],m[9],-m[10],0,
        -m[4],m[5],-m[6],0, 0,0,0,1].join(',')+')';
    },
  };
}

const faces = [
  ['top','Сверху','rotateX(90deg)'],['bottom','Снизу','rotateX(-90deg)'],
  ['front','Спереди','rotateY(0deg)'],['back','Сзади','rotateY(180deg)'],
  ['left','Слева','rotateY(-90deg)'],['right','Справа','rotateY(90deg)'],
] as const;
export interface ViewProps {
  cube: ReturnType<typeof createCube>;
  request(view: CadViewportViewName):void;
}

export function ViewCube({cube, request}: ViewProps) {
  const last = useRef({x:0,y:0,moved:false});
  return <div className="a3-cube" onPointerDown={e=>{
    if (e.button!==0 || !e.isPrimary) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    last.current = {x:e.clientX,y:e.clientY,moved:false};
  }} onPointerMove={e=>{
    if (!(e.target as HTMLElement).hasPointerCapture(e.pointerId) || !e.isPrimary || !(e.buttons & 1)) return;
    const dx=e.clientX-last.current.x,dy=e.clientY-last.current.y;
    if (!last.current.moved && Math.hypot(dx,dy)<3) return;
    cube.drag(dx,dy);
    last.current={x:e.clientX,y:e.clientY,moved:true};
  }}>
    <div ref={cube.ref}>{faces.map(([view,title,rotation])=>
      <button key={view} title={title} aria-label={title} style={{transform:rotation+' translateZ(26px)'}}
        onPointerUp={e=>{
          // On touch screens the first synthetic click after a drag can be suppressed.
          if (e.isPrimary && e.button===0 && !last.current.moved &&
              Math.hypot(e.clientX-last.current.x,e.clientY-last.current.y)<3) request(view);
        }}
        onClick={e=>{if (!e.detail) request(view);}}>{title}</button>)}</div>
  </div>;
}
