import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { PreviewMesh } from '../../browser/PreviewWorker';
import type { PreviewHandle, PreviewOptions } from './entry';
import {finish,frameModel,lightModel,previewContours} from './modelView';

export function solid(host: HTMLElement, meshes: PreviewMesh[], options: PreviewOptions): PreviewHandle {
  const scene = new T.Scene();
  lightModel(T,scene);
  const contours=previewContours(T);
  const materials=new Map<string,T.MeshStandardMaterial>();
  const geometries:T.BufferGeometry[]=[];
  const shapes=meshes.map(mesh=>{
    const {color,opacity,positions,normals,indices,edges,transform}=mesh;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(positions,3));
    geometry.setAttribute('normal',new T.BufferAttribute(normals,3));
    geometry.setIndex(new T.BufferAttribute(indices,1));
    const key=color+':'+opacity;
    let material=materials.get(key);
    if(!material)materials.set(key,material=finish(T,color,opacity));
    const body = new T.Mesh(geometry,material);
    geometries.push(geometry);
    if(opacity===1){
      const lines=edges.length?new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(edges,3)):undefined;
      contours.add(body,lines);
      if(lines)geometries.push(lines);
    }
    if (transform) {
      body.quaternion.fromArray(transform.rotationQuaternion).normalize();
      body.position.fromArray(transform.translation);
      body.updateMatrix();
    }
    scene.add(body);
    return {positions,transform:transform?body.matrix:undefined};
  });
  const {camera,center,pose,fit}=frameModel(T,shapes);
  const renderer = new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:options.snapshot===true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,options.passive?1.25:2));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label','Трёхмерная модель');
  canvas.style.cssText='display:block;width:100%;height:100%;outline-offset:-3px';
  host.replaceChildren(canvas);
  let width=0,height=0;
  const controls = options.passive ? null : new OrbitControls(camera, canvas);
  if (controls) {
    controls.target.copy(center);
    controls.minZoom=.2;
    controls.maxZoom=30;
    controls.zoomSpeed=1.2;
    canvas.tabIndex=0;
    canvas.style.cursor='grab';
    controls.update();
  }
  const initial=camera.quaternion.clone();
  function show() {
    fit(width,height,Math.abs(camera.quaternion.dot(initial))<.999999);
    renderer.render(scene,camera);
  }
  let lastX=0,lastY=0;
  function point(x:number,y:number) {
    if(x===lastX&&y===lastY&&options.passive)return;
    lastX=x;lastY=y;
    pose(x,y);
    if(controls){
      controls.target.copy(center);
      controls.update();
    }else show();
  }
  function home() {
    camera.zoom=1;
    camera.updateProjectionMatrix();
    point(0,0);
    show();
  }
  function resize() {
    const w=Math.max(1,host.clientWidth), h=Math.max(1,host.clientHeight);
    if(width===w&&height===h)return;
    width=w;height=h;
    renderer.setSize(w,h,false);
    show();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(host);
  function keyboard(event:KeyboardEvent) {
    const {key}=event;
    if (key==='Home'||key==='0') home();
    else if (key==='+' || key==='-' || key==='=') {
      camera.zoom=T.MathUtils.clamp(camera.zoom*(key==='-'?1/1.16:1.16),controls!.minZoom,controls!.maxZoom);
      camera.updateProjectionMatrix();
      show();
    } else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key)) {
      const axis = key==='ArrowLeft'||key==='ArrowRight'?camera.up:new T.Vector3(1,0,0).applyQuaternion(camera.quaternion);
      camera.position.sub(controls!.target).applyAxisAngle(axis, key==='ArrowLeft'||key==='ArrowUp' ? .22 : -.22).add(controls!.target);
      controls?.update();
    } else return;
    event.preventDefault();
  }
  controls?.addEventListener('change',show);
  if (controls) {
    canvas.addEventListener('dblclick',home);
    canvas.addEventListener('keydown',keyboard);
  }
  function lost() { options.unavailable('failed'); }
  canvas.addEventListener('webglcontextlost',lost);
  resize();
  const frame=requestAnimationFrame(()=>options.ready());
  return {point,dispose(){
    observer.disconnect();
    cancelAnimationFrame(frame);
    controls?.dispose();
    canvas.removeEventListener('webglcontextlost',lost);
    canvas.removeEventListener('keydown',keyboard);
    canvas.removeEventListener('dblclick',home);
    for(const item of [...geometries,...materials.values(),contours])item.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }};
}
