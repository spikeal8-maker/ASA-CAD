import {millimetres} from '../fusion/binaryStl';
import type {MeshSource} from '../fusion/FusionMeshExport';
import type {CadLengthUnit} from '../../contracts/document';

/** Preserve the world frame, winding and object boundaries. The format is
 * geometry-only, with no references to external material or texture files. */
export function objFile(entries:MeshSource['entries'],unit:CadLengthUnit){
  const scale=millimetres[unit];
  const chunks:BlobPart[]=['# ASA CAD | millimetres\n'];
  let offset=1;
  for(const {mesh:{positions,indices},name} of entries){
    const invalid=()=>Error('Некорректная триангуляция. Перестройте деталь.');
    if(!positions.length||positions.length%3||!indices.length||indices.length%3)throw invalid();
    const lines=['o '+name.replace(/[\s\\#\x00-\x1f]+/g,'_')];
    let count=0;
    for(let i=0;i<positions.length;i+=3){
      const x=positions[i]*scale,y=positions[i+1]*scale,z=positions[i+2]*scale;
      if(![x,y,z].every(Number.isFinite))throw invalid();
      lines.push('v '+x+' '+y+' '+z);
    }
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      if(Math.max(a,b,c)>=positions.length)throw invalid();
      const x=positions[b]-positions[a],y=positions[b+1]-positions[a+1],z=positions[b+2]-positions[a+2];
      const u=positions[c]-positions[a],v=positions[c+1]-positions[a+1],w=positions[c+2]-positions[a+2];
      if(!Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u))continue;
      lines.push('f '+(offset+indices[i])+' '+(offset+indices[i+1])+' '+(offset+indices[i+2]));
      count++;
    }
    if(!count)throw invalid();
    offset+=positions.length/3;
    chunks.push(lines.join('\n')+'\n');
  }
  return new Blob(chunks,{type:'model/obj'});
}
