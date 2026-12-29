import {useMemo} from 'react';
import {ruleSlots} from '../../contracts/construction/hardware';
import {modelTools} from '../../contracts/construction/model';
import {images} from '../../contracts/construction/images';
import {construct,type Construction} from '../../contracts/construction';
import {length,mix,sample,sub,xyz,type Tool,type V} from '../../contracts/construction/geometry';
import {readSurface,smoothValues} from '../../contracts/construction/parametric';
import type {CadPartDocument,CadSketch} from '../../contracts/document';
import type {CadRenderModel} from '../../contracts/render';
import {profilePaths} from '../viewport/FinishedProfilePaths';
import {hints,sourceValue} from './values';

export type SourceChoice={item:Construction;value:string;edge?:string};

/** Boundary choices do not require triangulating an entire surface or
 * rebuilding its interior grid while a user edits a different feature. */
function addBoundaries(item:Construction,paths?:SourceChoice[],lines?:SourceChoice[]){
  if(!paths&&!lines)return;
  const {surface:s}=readSurface(item.tool,item.values);
  const edge=(label:string,n:number,evaluate:(t:number)=>V)=>{
    const points=sample(Math.min(96,Math.max(8,4*n)),evaluate);
    const a=points[0],b=points.at(-1)!;
    if(points.every(p=>length(sub(p,a))<1e-8))return;
    if(points.every((p,i)=>length(sub(p,mix(a,b,i/(points.length-1))))<1e-7)){
      const option={item,edge:label,value:[a,b].map(xyz).join('; ')};
      lines?.push(option);paths?.push(option);
    }else paths?.push({item,edge:label,value:points.map(xyz).join('; ')});
  };
  for(const t of [0,1]){
    if(!s.loopV)edge('V = '+t,s.nu,q=>s.at(q,t));
    if(!s.loopU)edge('U = '+t,s.nv,q=>s.at(t,q));
  }
}

export function useConstructionSources(def:Tool,part:CadPartDocument,sketch:CadSketch|null|undefined,
  list:Construction[]|undefined,model:CadRenderModel|null|undefined){
  const hasPath=def.fields.some(([,kind])=>kind==='path');
  const profiles=useMemo(()=>!hasPath?[]:(sketch?[sketch]:part.sketches).flatMap(source=>{
    const g=profilePaths(part,sketch?{...source,support:'XY'}:source,model??null);
    return (g?.paths??[]).flatMap((line,i)=>line.length>1&&line.length<=128?
      [{name:source.name+' · '+(i+1),value:line.map(xyz).join('; ')}]:[]);
  }),[hasPath,part,part.sketches,part.constructions,sketch,model]);
  const options=useMemo(()=>{
    const kinds=new Set(def.fields.map(([,kind])=>kind).filter(k=>!!hints[k]&&k!=='circle'));
    const byKind=new Map(Array.from(kinds,k=>[k,[] as SourceChoice[]]));
    if(kinds.size)for(const item of list??[]){
      if(item.tool in images||item.tool in ruleSlots||item.tool in modelTools)continue;
      if(smoothValues(item.tool,item.values)){
        addBoundaries(item,byKind.get('path'),byKind.get('line'));
        continue;
      }
      const g=construct(item.tool,item.values);
      for(const [kind,rows] of byKind){
        const value=sourceValue(g,kind);
        if(value)rows.push({item,value});
      }
    }
    return def.fields.map(([,kind])=>byKind.get(kind)??[]);
  },[def,list]);
  return {profiles,options};
}
