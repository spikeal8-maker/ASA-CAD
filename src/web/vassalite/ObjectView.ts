import {fieldGhost} from './FieldGhost';
import { identity,minus,plus,faceFrame, type Frame, type V3 } from '../../contracts/spatial';
import type { SceneTool } from '../ViewportPresentation';
import type { appearances } from './arrange';

export type Motion=(point:V3)=>V3;
const still:Motion=p=>p;
export type ObjectPaint=ReturnType<typeof appearances>;

export function createObjectView(){
  let normal:V3=[0,0,1];
  type Pick={id:string;frame:Frame;offset:(x:number,y:number)=>{x:number;y:number;z:number}|undefined};
  let inside:((l:number,t:number,w:number,h:number)=>string[])|undefined;
  let over:((x:number,y:number)=>boolean)|undefined;
  let hit:((x:number,y:number,skip?:string[])=>Pick|undefined)|undefined;
  let show:((colors?:ObjectPaint,edit?:string)=>void)|undefined;
  let move:((ids:string[],pose:Motion)=>void)|undefined;
  let ghost:ReturnType<typeof fieldGhost>|undefined;
  let pose=still;
  let restore=()=>{};
  const bind:SceneTool=(T,scene,camera,canvas,records,render,controls)=>{
    // Don't let a gesture that is moving a shape start browser kinetic scrolling.
    const prevent=(e:TouchEvent)=>{if(e.cancelable)e.preventDefault();};
    canvas.addEventListener('touchmove',prevent,{passive:false});
    let map:ObjectPaint|undefined;
    ghost=fieldGhost([T,scene,camera,canvas,records,render,controls],()=>map);
    const ray=new T.Raycaster();
    const ids=new Map(records.map(r=>[r.mesh,r.source.meshId]));
    // Test the visible projected mesh, not the workplane under a tilted face.
    inside=(l,t,w,h)=>{
      const found=new Set<string>();
      const halfW=canvas.clientWidth/2,halfH=canvas.clientHeight/2;
      const region=new T.Box3(new T.Vector3(l/halfW-1,1-(t+h)/halfH,-1),
        new T.Vector3((l+w)/halfW-1,1-t/halfH,1));
      const clip=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      const worldToClip=new T.Matrix4(),tri=new T.Triangle(),box=new T.Box3();
      for(const r of records){
        const root=map?.get(r.source.meshId)?.root;
        if(!root||!r.mesh.visible||found.has(root))continue;
        const g=r.mesh.geometry;
        worldToClip.multiplyMatrices(clip,r.mesh.matrixWorld);
        if(!g.boundingBox)g.computeBoundingBox();
        box.copy(g.boundingBox!).applyMatrix4(worldToClip);
        if(!box.intersectsBox(region))continue;
        // Check actual triangles so a rectangle in a through hole cannot select the ring.
        const v=g.getAttribute('position'),index=g.index;
        const count=index?.count??v.count;
        for(let i=0;i<count;i+=3){
          tri.a.fromBufferAttribute(v,index?index.getX(i):i).applyMatrix4(worldToClip);
          tri.b.fromBufferAttribute(v,index?index.getX(i+1):i+1).applyMatrix4(worldToClip);
          tri.c.fromBufferAttribute(v,index?index.getX(i+2):i+2).applyMatrix4(worldToClip);
          if(region.intersectsTriangle(tri)){found.add(root);break;}
        }
      }
      return [...found];
    };
    const halos=new Map<typeof records[number],import('three').Mesh>();
    const edge=new T.MeshBasicMaterial({color:'#00bde8',side:T.BackSide,depthWrite:false});
    function outline(r:typeof records[number],selected:boolean){
      let rim=halos.get(r);
      if(!rim&&!selected)return;
      if(!rim){
        rim=new T.Mesh(r.mesh.geometry,edge);
        rim.renderOrder=1;
        const sphere=r.mesh.geometry.boundingSphere!;
        const point=new T.Vector3();
        rim.onBeforeRender=()=>{
          const distance=point.copy(sphere.center).applyMatrix4(r.mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
          const scale=8*(camera.projectionMatrix.elements[15]===1?1:Math.abs(distance))/
            Math.max(1,canvas.clientHeight*camera.projectionMatrix.elements[5]*sphere.radius);
          rim!.scale.setScalar(1+scale);
          rim!.position.copy(sphere.center).multiplyScalar(-scale);
          rim!.updateMatrixWorld(true);
        };
        r.mesh.add(rim);halos.set(r,rim);
      }
      rim.visible=selected;
    }
    function cast(x:number,y:number,skip?:string[]){
      const rect=canvas.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height),camera);
      const visible=records.filter(r=>r.mesh.visible&&!skip?.includes(map?.get(r.source.meshId)?.root??''));
      const hits=ray.intersectObjects(visible.map(r=>r.mesh),false);
      if(!hits.length)return;
      const style=(h:typeof hits[number])=>map?.get(ids.get(h.object as typeof records[number]['mesh'])!);
      // A fresh duplicate is exactly on top of the source. Break depth ties
      // in favour of the selection, never pick through an intervening solid.
      const target=hits.find(h=>h.distance-hits[0].distance<1e-7&&style(h)?.selected)??hits[0];
      const id=style(target)?.root;
      if(target&&id)return {target,id,rect};
    }
    over=(x,y)=>!!cast(x,y);
    hit=(x,y,skip)=>{
      const found=cast(x,y,skip);
      if(!found)return;
      const {target,id,rect}=found;
      // Drag on the plane of the picked face point, keeping the initial camera and viewport.
      const frozen=(camera as any).isOrthographicCamera?new T.OrthographicCamera():camera.clone();
      frozen.matrixWorld.copy(camera.matrixWorld);
      frozen.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      const n=target.face!.normal.clone().transformDirection(target.object.matrixWorld);
      if(n.dot(ray.ray.direction)>0)n.negate();
      const frame=faceFrame(target.point.toArray() as V3,n.toArray() as V3);
      const plane=new T.Plane().setFromNormalAndCoplanarPoint(new T.Vector3(...normal),target.point);
      return {id,frame,offset:(px,py)=>{
        ray.setFromCamera(new T.Vector2(2*(px-rect.left)/rect.width-1,1-2*(py-rect.top)/rect.height),frozen);
        if(Math.abs(ray.ray.direction.dot(plane.normal))<.02)return;
        const point=ray.ray.intersectPlane(plane,new T.Vector3());
        if(point)return {x:point.x-target.point.x,y:point.y-target.point.y,z:point.z-target.point.z};
      }};
    };
    move=(selected,transform)=>{
      const origin=transform([0,0,0]);
      const [u,v,w]=identity.map(a=>new T.Vector3(...minus(transform(a),origin)));
      const matrix=new T.Matrix4().makeBasis(u,v,w).setPosition(...origin);
      pose=still;
      restore=transform===still?()=>{}:()=>move?.(selected,still);
      for(const r of records){
        const paint=map?.get(r.source.meshId);
        if(!paint||!selected.includes(paint.root))continue;
        if(paint.selected)pose=transform;
        for(const part of [r.mesh,r.edges]){
          part.matrixAutoUpdate=transform===still;
          part.matrix.copy(matrix);
          part.matrixWorldNeedsUpdate=true;
        }
      }
      render();
    };
    show=(colors,edit)=>{
      pose=still;
      map=colors;
      for(const r of records){
        const style=map?.get(r.source.meshId);
        if(!style)continue;
        r.mesh.visible=r.edges.visible=!style.hidden&&style.root!==edit;
        r.mesh.matrixAutoUpdate=r.edges.matrixAutoUpdate=true;
        r.mesh.position.set(0,0,0);
        r.edges.position.set(0,0,0);
        const mat=r.materials[0];
        mat.color.set(style.color);
        mat.emissive.copy(mat.color).multiplyScalar(.105);
        mat.roughness=.74;mat.metalness=.015;
        mat.transparent=style.alpha<1;
        mat.opacity=style.alpha;
        mat.depthWrite=!mat.transparent;
        outline(r,style.selected&&!mat.transparent);
        r.edgeMaterial.color.set(style.selected?'#00badd':'#263849');
        r.edgeMaterial.opacity=style.selected?1:.49;
        if(style.selected)mat.emissive.multiplyScalar(1.3);
      }
    };
    return ()=>{
      for(const [record,rim] of halos)record.mesh.remove(rim);
      ghost?.dispose();ghost=undefined;edge.dispose();
      canvas.removeEventListener('touchmove',prevent);pose=still;show=hit=move=inside=over=undefined;
    };
  };
  return {bind,ghost:(p?:import("./FieldGeometry").Preview)=>ghost?.show(p),over(x:number,y:number){return !!over?.(x,y);},
    inside(l:number,t:number,w:number,h:number){return inside?.(l,t,w,h)??[];},plane(n:V3){normal=n;},select(x:number,y:number,skip?:string[]){return hit?.(x,y,skip);},
    paint(colors?:ObjectPaint,edit?:string){show?.(colors,edit);},
    pose:()=>pose,restore(){if(pose!==still)restore();},
    preview(ids:string[],change:Motion=still){move?.(ids,change);},
    slide(ids:string[],x:number,y:number,z=0){move?.(ids,x||y||z?p=>plus(p,[x,y,z]):still);}};
}
