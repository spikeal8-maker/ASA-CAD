import type {PerspectiveCamera} from 'three';
import type {CadPoint3} from '../../contracts/sketchWorkplane';

type Scene={camera:PerspectiveCamera;publish?:()=>void};
const scenes=new WeakMap<HTMLElement,Scene>();

const overlays = new WeakMap<HTMLElement, Set<(camera: PerspectiveCamera) => void>>();
export function observeModelCamera(host: HTMLElement, update: (camera:PerspectiveCamera) => void) {
  const listeners=overlays.get(host)??new Set<(camera:PerspectiveCamera)=>void>();
  listeners.add(update);overlays.set(host,listeners);
  const scene=scenes.get(host);
  if(scene) update(scene.camera);
  return () => { listeners.delete(update); if(!listeners.size) overlays.delete(host); };
}

// Camera ownership stays with CadViewport. Deferring the read until after
// render also catches an orbit change before Three updates its view matrix.
export function rememberCamera(host:HTMLElement,camera:PerspectiveCamera){
  overlays.get(host)?.forEach(f=>f(camera));
  const scene=scenes.get(host);
  if(!scene)scenes.set(host,{camera});
  else {scene.camera=camera;scene.publish?.();}
}

export function observeAxis(host:HTMLElement,point:CadPoint3,direction:CadPoint3,side:number,
  receive:(projection:ProjectedAxis|null)=>void){
  const scene=scenes.get(host);
  if(!scene)return;
  let frame=0;
  const refresh=()=>{
    frame=0;
    const {camera}=scene;
    const clip=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    const m=clip.elements;
    const apply=(i:number,v:CadPoint3,k:number)=>m[i]*v[0]+m[4+i]*v[1]+m[8+i]*v[2]+m[12+i]*k;
    const w=apply(3,point,1);
    if(w<=0||Math.abs(apply(2,point,1))>w)return receive(null);
    const x=apply(0,point,1)/w,y=apply(1,point,1)/w;
    const depth=apply(3,direction,0)*side/w;
    const width=host.clientWidth,height=host.clientHeight;
    const dx=(apply(0,direction,0)*side/w-x*depth)*width/2;
    const dy=(y*depth-apply(1,direction,0)*side/w)*height/2;
    const density=camera.projectionMatrix.elements[5]*height/(2*w);
    const scale=Math.hypot(dx,dy);
    if(!(density>0)||Math.abs(x)>1||Math.abs(y)>1)return receive(null);
    const v=camera.matrixWorldInverse.elements;
    const facing=v[2]*direction[0]+v[6]*direction[1]+v[10]*direction[2];
    const vertical=Math.abs(facing)>.999||scale<density*.18;
    receive({x:(1+x)*width/2,y:(1-y)*height/2,vertical,
      ux:vertical?0:dx/scale,uy:vertical?-1:dy/scale,
      scale:vertical?density:scale,depth:vertical?0:depth});
  };
  const publish=()=>{if(!frame)frame=requestAnimationFrame(refresh);};
  scene.publish=publish;
  const resize=new ResizeObserver(publish);
  resize.observe(host);
  publish();
  return ()=>{
    cancelAnimationFrame(frame);
    resize.disconnect();
    if(scene.publish===publish)delete scene.publish;
  };
}

export type ProjectedAxis={
  x:number;y:number;ux:number;uy:number;scale:number;depth:number;vertical:boolean;
};

// Along a projected 3D line s(t)=scale*t/(1+depth*t). Depth is zero
// for an orthographic view, or when moving along the camera-facing fallback.
export function draggedOffset(axis:ProjectedAxis,start:number,pixels:number){
  const s=axis.scale*start/(1+axis.depth*start)+pixels;
  const divisor=axis.scale-axis.depth*s;
  if(divisor<=1e-8)return;
  const offset=s/divisor;
  if(Number.isFinite(offset))return Math.round(offset*100)/100;
}
