import type { FusionProjectionCamera } from '../fusion/ProjectionCamera';
import { useRef } from 'react';
import type { PerspectiveCamera, Vector3 } from 'three';
import type { CadViewportViewName } from '../CadViewport';
import './cube.css';

type Orbit = { target: Vector3; update(): unknown };
export function createCube() {
  let node: HTMLDivElement | null = null;
  let aim:((v:number[])=>void)|undefined;
  let projection:((on:boolean)=>void)|undefined;
  let ortho=false;
  let capture:(()=>ReturnType<FusionProjectionCamera['captureScale']>)|undefined;
  let saved:ReturnType<FusionProjectionCamera['captureScale']>|undefined;
  let rotate: ((dx: number,dy: number)=>void) | null = null;
  return {
    ref(el: HTMLDivElement | null) { node=el; },
    drag(dx: number,dy: number) { rotate?.(dx,dy); },
    aim(v:number[]){aim?.(v);},
    ortho(){return ortho;},
    toggle(){ortho=!ortho;projection?.(ortho);},
    bind(camera: PerspectiveCamera, controls: Orbit,render:()=>void) {
      const cam=camera as FusionProjectionCamera;
      projection=on=>{
        cam.setProjection(on?'orthographic':'perspective',controls.target);
        controls.update();render();
      };
      capture=()=>cam.captureScale();
      if(ortho){
        cam.setProjection('orthographic',controls.target);
        if(saved?.actualProjection==='orthographic')cam.restoreScale(saved,cam.position.distanceTo(controls.target));
        controls.update();render();
      }
      aim=([x,y,z])=>{
        const r=camera.position.distanceTo(controls.target);
        camera.position.set(x,y,z).setLength(r).add(controls.target);
        camera.up.set(0,0,1);
        camera.lookAt(controls.target);controls.update();render();
      };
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
    unbind() { saved=capture?.();capture=undefined;rotate=null;aim=projection=undefined; },
    sync(camera: PerspectiveCamera) {
      if (!node) return;
      const m=camera.matrixWorldInverse.elements;
      // Keep text readable when the perspective compresses a face. Hit testing
      // stays on the rotated 3x3 grid underneath the screen-space labels.
      const captions=node.nextElementSibling?.children;
      if(captions)for(let i=0;i<captions.length;i++){
        const el=captions[i] as HTMLElement;
        const [x,y,z]=sides[i][2];
        const depth=x*m[2]+y*m[6]+z*m[10];
        el.hidden=depth<.46;
        if(el.hidden)continue;
        const k=26/(1-depth*26/262);
        const dx=k*(x*m[0]+y*m[4]+z*m[8]);
        const dy=-k*(x*m[1]+y*m[5]+z*m[9]);
        el.style.transform='translate('+dx+'px,'+dy+'px)';
      }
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
// Right, down and outward directions in the six face-local coordinate systems.
const sides=[
  [[1,0,0],[0,-1,0],[0,0,1]],[[1,0,0],[0,1,0],[0,0,-1]],
  [[1,0,0],[0,0,-1],[0,-1,0]],[[-1,0,0],[0,0,-1],[0,1,0]],
  [[0,-1,0],[0,0,-1],[-1,0,0]],[[0,1,0],[0,0,-1],[1,0,0]]
];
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
    <div ref={cube.ref}>{faces.map(([view,title,rotation],i)=>
      <button key={view} title={title} aria-label={title} style={{transform:rotation+' translateZ(26px)'}}
        onPointerUp={e=>{
          // On touch screens the first synthetic click after a drag can be suppressed.
          if (e.isPrimary && e.button===0 && !last.current.moved &&
              Math.hypot(e.clientX-last.current.x,e.clientY-last.current.y)<3) {
            const zone=Number((e.target as HTMLElement).dataset.zone??4);
            if(zone===4){request(view);return;}
            const [right,down,out]=sides[i];
            cube.aim(out.map((n,k)=>n+right[k]*(zone%3-1)+down[k]*(Math.floor(zone/3)-1)));
          }
        }}
        onClick={e=>{if (!e.detail) request(view);}}>{Array.from({length:9},(_,j)=>
          <i key={j} data-zone={j} title={j===4?title:j%2?'Ребро':'Угол'}/>)}</button>)}</div>
    <section className="a3-captions" aria-hidden="true">
      {['Сверху','Снизу','Спереди','Сзади','Слева','Справа'].map(title=><span key={title}>{title}</span>)}
    </section>
  </div>;
}
