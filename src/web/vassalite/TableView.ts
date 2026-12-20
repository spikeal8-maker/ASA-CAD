import type { SceneTool } from '../ViewportPresentation';
import type { Mat } from './Workplane';
import type { FusionProjectionCamera } from '../fusion/ProjectionCamera';
import {modelFrame} from './ModelFrame';

/** Home frames the sheet, or the visible solids if they overflow it. Fit and the six face buttons can still
 * zoom to a model without moving it or changing the saved drawing. */
export function tableView(args:Parameters<SceneTool>,read:()=>Mat){
  const [T,scene,camera,canvas,records,,orbit]=args;
  const cam=camera as FusionProjectionCamera;
  const controls=orbit as typeof orbit & {zoomSpeed:number;maxDistance:number;minDistance:number};
  camera.fov=45;
  camera.updateProjectionMatrix();
  const minLimit=controls.maxDistance;
  const frame=()=>{
    const {width,depth}=read();
    const h=canvas.clientHeight||1;
    const w=canvas.clientWidth||1;
    const a=Math.max(.01,w/h);
    const pitch=w<610&&h>w ? .98 : h<450&&a>1.65 ? .63 : Math.PI/4;
    const c=Math.cos(pitch),s=Math.sin(pitch);
    const length=depth*.5125;
    const focal=.5/Math.tan(camera.fov*Math.PI/360);
    const inset=.5-Math.max(.035,Math.min(36/h,.1));
    const min=focal*Math.max(width*1.025/(a*(w<610?.94:.99)),s*length/inset);
    const ortho=cam.projectionMode==='orthographic';
    const sheet=min+(ortho?0:c*length);
    const model=modelFrame(T,records,a,.5/focal,pitch,sheet,ortho);
    const d=model?.offset.length()??sheet;
    if(model){
      controls.target.copy(model.target);
      camera.position.copy(model.target).add(model.offset);
    }else{
      controls.target.set(0,0,0);
      camera.position.set(0,-d*c,d*s);
    }
    camera.up.set(0,0,1);
    controls.minDistance=Math.min(controls.minDistance,d*.1);
    camera.near=Math.min(camera.near,d*.01);
    controls.maxDistance=Math.max(controls.maxDistance,2*d);
    camera.far=Math.max(camera.far,2*controls.maxDistance);
    cam.fitScale(d);
    camera.lookAt(controls.target);
    controls.update();
  };
  camera.userData.workplaneView=(view:string)=>{
    const home=view==='isometric'||(view==='fit'&&!records.length);
    if(home)frame();
    return home;
  };
  const sun=new T.DirectionalLight(0xffffff,.035);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.bias=-.00007;
  sun.shadow.normalBias=.14;
  sun.shadow.radius=3;
  const shade=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShadowMaterial({opacity:.23,depthWrite:false}));
  // Composite only on the mat, before any solid. A negative-Z face is still opaque.
  shade.material.transparent=false;
  shade.material.blending=T.CustomBlending;
  shade.material.blendSrc=T.SrcAlphaFactor;
  shade.material.blendDst=T.OneMinusSrcAlphaFactor;
  shade.receiveShadow=true;shade.renderOrder=-1;shade.position.z=.006;
  scene.add(sun,shade);
  const background=new T.Color();
  let shadows=false,previous='';
  return {
    before(renderer:import('three').WebGLRenderer){
      renderer.shadowMap.enabled=shadows;
      renderer.shadowMap.type=T.PCFShadowMap;
    },
    apply(mat:Mat){
      const {width,depth,background:color}=mat;
      const size=Math.max(width,depth);
      if(previous!==width+'x'+depth){
        controls.maxDistance=Math.max(minLimit,20*size,camera.position.distanceTo(controls.target)*2);
        camera.far=Math.max(camera.far,2*controls.maxDistance);
        camera.updateProjectionMatrix();
      }
      if(previous&&previous!==width+'x'+depth)frame();
      previous=width+'x'+depth;
      scene.background=background.set(color);
      controls.zoomSpeed=mat.speed;
      sun.position.set(-size*.44,size*.32,size*2);
      const span=size*.68;
      Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:1,far:size*6});
      sun.shadow.camera.updateProjectionMatrix();
      shade.scale.set(width,depth,1);
      shadows=shade.visible=sun.castShadow=mat.shadows&&!mat.economy&&records.length>0;
      for(const r of records)r.mesh.castShadow=shadows&&!r.materials[0].transparent;
    },
    dispose(){
      scene.remove(sun,shade);
      sun.shadow.dispose();shade.geometry.dispose();shade.material.dispose();
      delete camera.userData.workplaneView;
    }
  };
}
