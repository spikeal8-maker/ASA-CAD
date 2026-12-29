import type {Geometry} from '../../contracts/construction/geometry';
import {imageScenes} from '../viewport/ProjectCard';

type Display=Geometry&{id:string};
function attach(canvas:HTMLCanvasElement,surfaces:Display[]){
  const live=imageScenes.get(canvas);
  if(!live)return;
  const {scene,three:T,render}=live,group=new T.Group();
  scene.add(group);
  const cleanup:(()=>void)[]=[];
  for(const sheet of surfaces){
    const g=sheet.surface!;
    const preview=sheet.id==='preview',body=new T.BufferGeometry();
    body.setAttribute('position',new T.Float32BufferAttribute(g.points.flat(),3));
    body.setIndex(g.indices);
    body.computeVertexNormals();
    const normals=body.getAttribute('normal');
    // Keep distinct seam points in UV space for sections and projection,
    // but do not shade the seam of a periodic surface as a sharp edge.
    const blend=(a:number,b:number)=>{
      const v=new T.Vector3().fromBufferAttribute(normals,a);
      v.add(new T.Vector3().fromBufferAttribute(normals,b)).normalize();
      normals.setXYZ(a,v.x,v.y,v.z);normals.setXYZ(b,v.x,v.y,v.z);
    };
    if(g.loopU)for(let k=0;k<g.points.length;k+=g.columns)blend(k,k+g.columns-1);
    if(g.loopV)for(let i=0;i<g.columns;i++)blend(i,g.points.length-g.columns+i);
    const material=new T.MeshStandardMaterial({color:preview?0xf9ae4a:0x36a1cb,metalness:.1,roughness:.36,
      side:T.DoubleSide,depthTest:true,depthWrite:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
    const mesh=new T.Mesh(body,material);
    mesh.name='sheet-'+sheet.id;group.add(mesh);
    const grid=new T.BufferGeometry(),lines:number[]=[];
    for(const line of sheet.paths)for(let i=1;i<line.length;i++)lines.push(...line[i-1],...line[i]);
    grid.setAttribute('position',new T.Float32BufferAttribute(lines,3));
    const stroke=new T.LineBasicMaterial({color:preview?0x974510:0x075674,depthTest:true,
      transparent:true,opacity:.6,depthWrite:false});
    group.add(new T.LineSegments(grid,stroke));
    for(const seam of g.seams??[]){
      const points=new T.BufferGeometry().setFromPoints(seam.map(p=>new T.Vector3(...p)));
      const pen=new T.LineBasicMaterial({color:0x087748,depthWrite:false,depthTest:true});
      const line=new T.Line(points,pen);
      line.renderOrder=2;
      group.add(line);
      cleanup.push(()=>{points.dispose();pen.dispose();});
    }
    cleanup.push(()=>{body.dispose();material.dispose();grid.dispose();stroke.dispose();});
  }
  canvas.dataset.surfaceCount=String(surfaces.length);
  canvas.dataset.surfaceTriangles=String(surfaces.reduce((n,g)=>n+g.surface!.indices.length/3,0));
  render();
  return ()=>{
    delete canvas.dataset.surfaceCount;delete canvas.dataset.surfaceTriangles;
    scene.remove(group);cleanup.forEach(fn=>fn());
    if(canvas.isConnected&&imageScenes.get(canvas)===live)render();
  };
}

/** Borrow the viewport's depth buffer and live camera. No extra WebGL
 * context or per-frame SVG projection for curved surface meshes. */
export function mountSurfaces(host:HTMLElement,surfaces:Display[]){
  let current:HTMLCanvasElement|null=null,cleanup:(()=>void)|undefined;
  const sync=()=>{
    const canvas=host.querySelector<HTMLCanvasElement>('canvas.cad-viewport-canvas');
    if(canvas===current&&cleanup)return;
    cleanup?.();current=canvas;
    cleanup=canvas?attach(canvas,surfaces):undefined;
  };
  const observer=new MutationObserver(sync);
  observer.observe(host,{childList:true});
  sync();
  return ()=>{observer.disconnect();cleanup?.();};
}
