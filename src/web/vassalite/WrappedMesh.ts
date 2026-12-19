import type {Primitive} from '../../contracts/primitive';
import {plus,minus,times,type V3} from '../../contracts/spatial';

/** Transient mesh during editing. Split triangles at common longitude lines
 * before bending them, so even long straight strokes follow the cylinder. */
export function bendPreview(T:typeof import('three'),mesh:import('three').BufferGeometry,p:Primitive){
  const attr=mesh.getAttribute('position'),r=p.wrapRadius!;
  const count=Math.ceil(p.width/(r*.095));
  const step=p.width/count;
  const vertices:number[]=[];
  function write([x,y,z]:V3){
    const radius=r+z-(p.cut?p.height:0);
    vertices.push(radius*Math.sin(x/r),y,radius*Math.cos(x/r)-r);
  }
  function slice(poly:V3[],x:number,sign:number){
    const out:V3[]=[];
    for(let j=0;j<poly.length;j++){
      const a=poly[j],b=poly[(j+1)%poly.length];
      if((a[0]-x)*sign>=0)out.push(a);
      if((b[0]-x)*(a[0]-x)<0)out.push(plus(a,times(minus(b,a),(x-a[0])/(b[0]-a[0]))));
    }
    return out;
  }
  const point=(i:number):V3=>[attr.getX(i),attr.getY(i),attr.getZ(i)];
  for(let i=0;i<attr.count;i+=3){
    const tri=[point(i),point(i+1),point(i+2)];
    const indices=tri.map(t=>Math.max(0,Math.min(count-1,Math.floor((t[0]+p.width/2)/step))));
    const low=Math.min(...indices),high=Math.max(...indices);
    for(let j=low;j<=high;j++){
      let poly=tri;
      if(j>low)poly=slice(poly,j*step-p.width/2,1);
      if(j<high)poly=slice(poly,(j+1)*step-p.width/2,-1);
      for(let t=2;t<poly.length;t++){write(poly[0]);write(poly[t-1]);write(poly[t]);}
    }
  }
  mesh.dispose();
  const bent=new T.BufferGeometry();
  bent.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  bent.computeVertexNormals();
  return bent;
}
