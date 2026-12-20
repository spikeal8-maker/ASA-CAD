import type {CadLengthUnit} from '../../contracts/document';
import type {CadRenderMesh} from '../../contracts/render';

// Binary STL carries no unit metadata. Export world coordinates in millimetres.
export const millimetres:Record<CadLengthUnit,number>={mm:1,cm:10,m:1000,inch:25.4};
const invalid='Некорректная триангуляция. Перестройте деталь.';

export function binaryStl(meshes:readonly CadRenderMesh[],unit:CadLengthUnit):Blob{
  const header=new ArrayBuffer(84);
  new Uint8Array(header).set(new TextEncoder().encode('ASA CAD | mesh in millimetres'));
  const parts:BlobPart[]=[header];
  const scale=millimetres[unit];
  let triangles=0;
  for(const {indices,positions} of meshes){
    if(!indices.length||indices.length%3||positions.length%3)throw new Error(invalid);
    const before=triangles;
    const buffer=new ArrayBuffer(indices.length/3*50);
    const view=new DataView(buffer);
    let offset=0;
    const write=(x:number,y:number,z:number)=>{
      view.setFloat32(offset,x,true);
      view.setFloat32(offset+4,y,true);
      view.setFloat32(offset+8,z,true);
      offset+=12;
    };
    const coord=(index:number)=>Math.fround(positions[index]*scale);
    for(let i=0;i<indices.length;i+=3){
      const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
      const ax=coord(a),ay=coord(a+1),az=coord(a+2);
      const bx=coord(b),by=coord(b+1),bz=coord(b+2);
      const cx=coord(c),cy=coord(c+1),cz=coord(c+2);
      const ux=bx-ax,uy=by-ay,uz=bz-az;
      const vx=cx-ax,vy=cy-ay,vz=cz-az;
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      const norm=Math.hypot(nx,ny,nz);
      if(!Number.isFinite(norm))throw new Error(invalid);
      if(!norm)continue; // Coincident pole vertices on a surface of revolution.
      write(nx/norm,ny/norm,nz/norm);
      write(ax,ay,az);write(bx,by,bz);write(cx,cy,cz);
      offset+=2; // Zero attribute bytes in the pre-initialized buffer.
      triangles++;
    }
    if(triangles===before||triangles>0xffffffff)throw new Error(invalid);
    parts.push(new Uint8Array(buffer,0,offset));
  }
  if(!triangles)throw new Error('Нет тел для экспорта');
  new DataView(header).setUint32(80,triangles,true);
  return new Blob(parts,{type:'model/stl'});
}

export function stlBaseName(name:string){
  return name.trim().replace(/\.(stl|obj|step|stp)$/i,'').replace(/[\\/:*?"<>|\x00-\x1F]/g,'_').slice(0,128).replace(/[. ]+$/g,'');
}
