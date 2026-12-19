import type { SceneTool } from '../ViewportPresentation';
import type { Mat } from './Workplane';
import type { FusionProjectionCamera } from '../fusion/ProjectionCamera';

/** The home view frames the physical sheet. Fit and the six face buttons can still
 * zoom to a model without moving it or changing the saved drawing. */
export function tableView(args:Parameters<SceneTool>,read:()=>Mat){
  const [T,scene,camera,canvas,records,,orbit]=args;
  const cam=camera as FusionProjectionCamera;
  const controls=orbit as typeof orbit & {zoomSpeed:number};
  camera.fov=45;
  camera.updateProjectionMatrix();
  let first=true;
  const frame=()=>{
    const {width,depth}=read();
    const h=canvas.clientHeight||1;
    const w=canvas.clientWidth||1;
    const a=Math.max(.01,w/h);
    const pitch=w<610&&h>w?.98:Math.PI/4;
    const c=Math.cos(pitch),s=Math.sin(pitch);
    const length=depth*.5125;
    const focal=.5/Math.tan(camera.fov*Math.PI/360);
    const inset=.5-Math.max(.035,Math.min(36/h,.1));
    const min=focal*Math.max(width*1.025/(a*(w<610?.94:.99)),s*length/inset);
    const d=min+(cam.projectionMode==='orthographic'?0:c*length);
    camera.position.set(0,-d*c,d*s);
    camera.up.set(0,0,1);
    controls.target.set(0,0,0);
    camera.far=Math.max(camera.far,4*d);
    cam.fitScale(d);
    camera.lookAt(controls.target);
    controls.update();
  };
  camera.userData.workplaneView=(view:string)=>{
    const home=view==='isometric'||(view==='fit'&&(!records.length||first));
    first=false;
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
      if(previous&&previous!==width+'x'+depth)frame();
      previous=width+'x'+depth;
      scene.background=background.set(color);
      controls.zoomSpeed=mat.speed;
      const size=Math.max(width,depth);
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
