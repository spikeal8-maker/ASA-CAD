import type {CadRenderMesh,CadRenderBounds} from '../contracts/render';
import {shapeBounds} from './ShapeAnalysis';

const axes=['X','Y','Z'] as const;
const contains=(a:CadRenderBounds,b:CadRenderBounds)=>axes.every(k=>
  a[`min${k}` as const]<=b[`min${k}` as const]+1e-6&&a[`max${k}` as const]>=b[`max${k}` as const]-1e-6);
const overlaps=(a:CadRenderBounds,b:CadRenderBounds)=>axes.every(k=>
  a[`min${k}` as const]<=b[`max${k}` as const]+1e-6&&a[`max${k}` as const]>=b[`min${k}` as const]-1e-6);

/** Partition the accepted display triangles for colour only. Require a
 * one-to-one assignment of isolated solids. Joined, split, or intersecting
 * stock keeps one evaluated material. No reference is derived from this. */
export function isolatedMaterials(oc:any,shape:any,whole:CadRenderMesh,sources:CadRenderMesh[]){
  if(sources.length<2||sources.some(s=>!s.objectBounds))return;
  const {TopAbs_SOLID,TopAbs_FACE,TopAbs_SHAPE}=oc.TopAbs_ShapeEnum;
  const solids=new oc.TopExp_Explorer_2(shape,TopAbs_SOLID,TopAbs_SHAPE);
  const seen=new Set<string>(),parts:CadRenderMesh[]=[];
  let face=0,i=0,index=0;
  try{
    for(;solids.More();solids.Next()){
      const solid=solids.Current();
      let bounds:CadRenderBounds;
      try{
        bounds=shapeBounds(oc,solid);
        const faces=new oc.TopExp_Explorer_2(solid,TopAbs_FACE,TopAbs_SHAPE);
        try{for(;faces.More();faces.Next())face++;}
        finally{faces.delete();}
      }finally{solid.delete();}
      const hits=sources.filter(s=>overlaps(s.objectBounds!,bounds));
      const source=hits[0];
      if(hits.length!==1||!contains(source.objectBounds!,bounds)||seen.has(source.meshId))return;
      seen.add(source.meshId);
      const start=index,faceGroups=[];
      // Keep global OCC face indices for picking, rebase only local buffers.
      while(i<whole.faceGroups.length&&whole.faceGroups[i].faceIndex<face){
        const group=whole.faceGroups[i++];
        if(group.start!==index)return;
        faceGroups.push({...group,start:group.start-start});
        index+=group.count;
      }
      if(start===index)return;
      const indices=whole.indices.slice(start,index);
      let first=Infinity,last=-Infinity;
      for(const v of indices){first=Math.min(first,v);last=Math.max(last,v);}
      for(let j=0;j<indices.length;j++)indices[j]-=first;
      parts.push({...whole,meshId:source.meshId,faceGroups,indices,objectBounds:bounds,
        positions:whole.positions.slice(3*first,3*(last+1)),normals:whole.normals.slice(3*first,3*(last+1))});
    }
  }finally{solids.delete();}
  if(parts.length===sources.length&&index===whole.indices.length&&i===whole.faceGroups.length)return parts;
}
