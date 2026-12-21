import {bendPreview} from './WrappedMesh';
import {solidFacets} from '../../contracts/formProfiles';
import {elevation} from '../../contracts/objects';
import {axialScale,heightOf,polygon,type Primitive} from '../../contracts/primitive';

type Three=typeof import('three');
/** Display-only geometry for the placement tool and read-only viewer. */
export function previewShape(T: Three, p: Primitive):import('three').BufferGeometry {
  if(p.deform){
    const [u,v,w]=p.deform.map(axis=>new T.Vector3(...axis));
    return previewShape(T,{...p,deform:undefined,angle:0})
      .applyMatrix4(new T.Matrix4().makeBasis(u,v,w)).rotateZ(p.angle*Math.PI/180);
  }
  if(p.independent)return previewShape(T,{...p,independent:undefined,angle:0})
    .scale(...axialScale(p)).rotateZ(p.angle*Math.PI/180);
  const r = p.width / 2;
  const facets=solidFacets(p);
  if(facets){
    const mesh=new T.BufferGeometry();
    const vertices=new Float32Array(facets.reduce((size,f)=>size+(f.length-2)*9,0));
    let cursor=0;
    for(const f of facets)for(let i=1;i+1<f.length;i++){
      vertices.set(f[0],cursor);
      vertices.set(f[i],cursor+3);
      vertices.set(f[i+1],cursor+6);
      cursor+=9;
    }
    mesh.setAttribute('position',new T.BufferAttribute(vertices,3));
    mesh.computeVertexNormals();return mesh.rotateZ(p.angle*Math.PI/180);
  }
  if(p.kind==='text'){
    const xy=([x,y]:[number,number])=>new T.Vector2(x*p.width*(p.flip?-1:1),y*p.length);
    const letters=p.outlines!.map(g=>{
      const shape=new T.Shape(g.outline.map(xy));
      for(const hole of g.holes)shape.holes.push(new T.Path(hole.map(xy)));
      return shape;
    });
    const mesh=new T.ExtrudeGeometry(letters,{depth:p.height,bevelEnabled:false});
    return (p.wrapRadius?bendPreview(T,mesh,p):mesh).rotateZ(p.angle*Math.PI/180);
  }
  switch (p.kind) {
    case 'roundRoof':case 'quarter':case 'trapezoid':case 'roof':case 'wedge':case 'arch':case 'lancet':case 'parapet':{
      const shape=new T.Shape(elevation(p).map(([x,y])=>new T.Vector2(x,y)));
      return new T.ExtrudeGeometry(shape,{depth:p.length,bevelEnabled:false})
        .rotateX(Math.PI/2).translate(0,p.length/2,0).rotateZ(p.angle*Math.PI/180);
    }
    case 'sphere': return new T.SphereGeometry(r, 48, 32).translate(0, 0, r);
    case 'cone': return new T.ConeGeometry(r, p.height, 48).rotateX(Math.PI/2).translate(0, 0, p.height / 2);
    case 'torus': return new T.TorusGeometry(r - p.wall/2, p.wall/2, 24, 64).translate(0, 0, p.wall/2);
    case 'dome': {
      const profile = Array.from({length:33}, (_,i) =>
        new T.Vector2(r * Math.cos(i*Math.PI/64), r * Math.sin(i*Math.PI/64)));
      return new T.LatheGeometry([new T.Vector2(0,0), ...profile], 48).rotateX(Math.PI/2);
    }
    default: {
      const shape = new T.Shape();
      if (p.kind === 'cylinder' || p.kind === 'tube') {
        shape.absarc(0, 0, r, 0, 2*Math.PI, false);
        if (p.kind === 'tube') {
          const inner = new T.Path();
          inner.absarc(0, 0, r-p.wall, 0, 2*Math.PI, true);
          shape.holes.push(inner);
        }
      } else shape.setFromPoints(polygon(p).map(([x,y]) => new T.Vector2(x,y)));
      return new T.ExtrudeGeometry(shape, { depth: heightOf(p), bevelEnabled: false, curveSegments: 32 });
    }
  }
}
