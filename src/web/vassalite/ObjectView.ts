import type { SceneTool } from '../ViewportPresentation';
import type { appearances } from './arrange';

export type ObjectPaint=ReturnType<typeof appearances>;

export function createObjectView(){
  type Pick={id:string;offset:(x:number,y:number)=>{x:number;y:number}|undefined};
  let hit:((x:number,y:number)=>Pick|undefined)|undefined;
  let show:((colors?:ObjectPaint,edit?:string)=>void)|undefined;
  let slide:((ids:string[],dx:number,dy:number)=>void)|undefined;
  const bind:SceneTool=(T,scene,camera,canvas,records,render)=>{
    // Don't let a gesture that is moving a shape start browser kinetic scrolling.
    const prevent=(e:TouchEvent)=>{if(e.cancelable)e.preventDefault();};
    canvas.addEventListener('touchmove',prevent,{passive:false});
    let map:ObjectPaint|undefined;
    const ray=new T.Raycaster();
    const ids=new Map(records.map(r=>[r.mesh,r.source.meshId]));
    hit=(x,y)=>{
      const rect=canvas.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height),camera);
      const target=ray.intersectObjects(records.filter(r=>r.mesh.visible).map(r=>r.mesh),false)[0];
      const id=target&&map?.get(ids.get(target.object as typeof records[number]['mesh'])!)?.root;
      if(!target||!id)return;
      // Drag on the plane of the picked face point, keeping the initial camera and viewport.
      const frozen=camera.clone();
      const plane=new T.Plane(new T.Vector3(0,0,1),-target.point.z);
      return {id,offset:(px,py)=>{
        ray.setFromCamera(new T.Vector2(2*(px-rect.left)/rect.width-1,1-2*(py-rect.top)/rect.height),frozen);
        if(Math.abs(ray.ray.direction.z)<.02)return;
        const point=ray.ray.intersectPlane(plane,new T.Vector3());
        if(point)return {x:point.x-target.point.x,y:point.y-target.point.y};
      }};
    };
    slide=(selected,x,y)=>{
      for(const r of records){
        const paint=map?.get(r.source.meshId);
        if(!paint||!selected.includes(paint.root))continue;
        r.mesh.position.set(x,y,0);
        r.edges.position.copy(r.mesh.position);
      }
      render();
    };
    show=(colors,edit)=>{
      map=colors;
      for(const r of records){
        const style=map?.get(r.source.meshId);
        if(!style)continue;
        r.mesh.visible=r.edges.visible=!style.hidden&&style.root!==edit;
        r.mesh.position.set(0,0,0);
        r.edges.position.set(0,0,0);
        const mat=r.materials[0];
        mat.color.set(style.color);
        mat.emissive.copy(mat.color).multiplyScalar(.135);
        mat.transparent=style.alpha<1;
        mat.opacity=style.alpha;
        mat.depthWrite=!mat.transparent;
        r.edgeMaterial.color.set(style.selected?'#00b7fd':'#263c55');
        r.edgeMaterial.opacity=style.selected?1:.76;
        if(style.selected)mat.color.lerp(new T.Color('#00b7fd'),.24);
      }
    };
    return ()=>{canvas.removeEventListener('touchmove',prevent);show=hit=slide=undefined;};
  };
  return {bind,select(x:number,y:number){return hit?.(x,y);},
    paint(colors?:ObjectPaint,edit?:string){show?.(colors,edit);},
    slide(ids:string[],x:number,y:number){slide?.(ids,x,y);}};
}
