import type { PerspectiveCamera, Vector2 } from 'three';
import type { SceneTool } from '../ViewportPresentation';
import type { DisplayProfile } from './FinishedProfilePaths';
import { strokeGeometry, strokeMaterial } from './ViewportStroke';

type Three = typeof import('three');

function profileMesh(three:Three, size:Vector2, item:DisplayProfile, active:boolean) {
  const {paths,plane,closed}=item;
  const pairs:number[]=[];
  for(const path of paths){
    for(let i=1;i<path.length;i++) pairs.push(...path[i-1],...path[i]);
    if(closed && path.length) pairs.push(...path[path.length-1],...path[0]);
  }
  const ink=strokeMaterial(three,size,0x136fba,2);
  const line=new three.Mesh(strokeGeometry(three,pairs),ink);
  line.renderOrder=active?16:14;
  const group=new three.Group();
  group.add(line);
  const face=new three.MeshBasicMaterial({
    transparent:true,side:three.DoubleSide,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  });
  const u=new three.Vector3(...plane.u), v=new three.Vector3(...plane.v);
  const origin=new three.Vector3(...plane.origin);
  const normal=new three.Vector3(...plane.normal);
  const loops=closed ? paths.map(path=>path.map(p=>{
    const d=new three.Vector3(...p).sub(origin);
    return new three.Vector2(d.dot(u),d.dot(v));
  })) : [];
  const shape=new three.Shape(loops[0]);
  shape.holes=loops.slice(1).map(loop=>new three.Path(loop));
  const fill=closed?new three.ShapeGeometry(shape):null;
  if(fill){
    fill.applyMatrix4(new three.Matrix4().makeBasis(u,v,normal).setPosition(origin));
    const mesh=new three.Mesh(fill,face);
    mesh.renderOrder=line.renderOrder-1;
    group.add(mesh);
  }
  function highlight(over:boolean){
    ink.uniforms.ink.value.setHex(over?0x004587:active?0x005cc8:0x136fba);
    ink.uniforms.width.value=over?3:active?2.8:2;
    face.color.setHex(active?0x0075ff:over?0x45a7ff:0x65c6f6);
    face.opacity=active ? .39 : over ? .38 : .18;
  }
  highlight(false);
  return {group,highlight,dispose(){
    group.removeFromParent();
    ink.dispose(); line.geometry.dispose(); face.dispose(); fill?.dispose();
  }};
}

function createDepthLayer(three:Three,scene:import('three').Scene,camera:PerspectiveCamera,
  canvas:HTMLCanvasElement, bodies:import('three').Mesh[],render:()=>void) {
  const size=new three.Vector2(), pointer=new three.Vector2();
  const raycaster=new three.Raycaster();
  let shown:DisplayProfile[]=[];
  let graphics:ReturnType<typeof profileMesh>[]=[];
  let hovered:DisplayProfile|undefined;
  function clear(){
    for(const g of graphics)g.dispose();
    shown=[];graphics=[];hovered=undefined;
  }
  return {
    show(data:DisplayProfile[],current:string|null){
      size.set(canvas.clientWidth,canvas.clientHeight);
      if(shown===data)return;
      clear();
      shown=data;
      graphics=data.map(p=>profileMesh(three,size,p,p.sketch.id===current));
      for(const g of graphics)scene.add(g.group);
      render();
    },
    hover(item?:DisplayProfile){
      if(hovered===item)return;
      hovered=item;
      graphics.forEach((g,i)=>g.highlight(shown[i]===item));
      render();
    },
    // Raycast once, only when an SVG hit actually exists. Keep coplanar
    // profiles selectable and use the true tessellation through holes.
    visibility(x:number,y:number){
      raycaster.setFromCamera(pointer.set(2*x/size.x-1,1-2*y/size.y),camera);
      // KOMPAS may be set to wireframe while Fusion still draws solids.
      // Test the material in this viewport, not the other editor's setting.
      const first=raycaster.intersectObjects<import('three').Mesh>(bodies,false).find(hit=>{
        const m=hit.object.material;
        return (Array.isArray(m)?m[hit.face?.materialIndex??0]:m)?.depthWrite;
      });
      if(!first)return ()=>true;
      const ray=raycaster.ray;
      return ({plane,paths,closed}:DisplayProfile,stroke=false)=>{
        const n=new three.Vector3(...plane.normal);
        const origin=new three.Vector3(...plane.origin);
        const incidence=ray.direction.dot(n);
        const side=first.point.clone().sub(origin).dot(n);
        // A filled area lies on the plane. A stroke also includes a few
        // pixels on either side, so casting to the plane there can miss the
        // real segment by an arbitrary distance when the view is edge-on.
        if(!stroke)return Math.abs(incidence)>1e-8 && (Math.abs(side)<1e-4 || side*incidence>0);
        if(Math.abs(side)<1e-4 && first.face && Math.abs(first.face.normal.dot(n))>1-1e-6)return true;
        const a=new three.Vector3(), b=new three.Vector3(), onRay=new three.Vector3();
        let best=Infinity, depth=Infinity;
        for(const path of paths){
          const count=path.length;
          for(let i=1;i<count+(closed?1:0);i++){
            a.set(...path[i-1]); b.set(...path[i%count]);
            if(a.distanceToSquared(b)<1e-16)continue;
            const gap=ray.distanceSqToSegment(a,b,onRay);
            if(gap<best-1e-8){best=gap;depth=Infinity;}
            if(gap<=best+1e-8)depth=Math.min(depth,onRay.distanceTo(ray.origin));
          }
        }
        return depth<=first.distance+1e-4;
      };
    },
    reset(){if(graphics.length){clear();render();}},
    dispose:clear,
  };
}

// One resource owner per live viewport, independent of document persistence.
const layers=new WeakMap<PerspectiveCamera,ReturnType<typeof createDepthLayer>>();
export const depthForCamera=(camera:PerspectiveCamera)=>layers.get(camera);
export const profileDepth:SceneTool=(three,scene,camera,canvas,records,render)=>{
  if(!records.length)return ()=>{};
  const layer=createDepthLayer(three,scene,camera,canvas,records.map(r=>r.mesh),render);
  layers.set(camera,layer);
  return ()=>{layers.delete(camera);layer.dispose();};
};
