import {useContext} from 'react';
import {construct} from '../../contracts/construction';
import {dot,sub,type V} from '../../contracts/construction/geometry';
import type {CadPartDocument} from '../../contracts/document';
import {resolveSketchWorkplaneProjection} from '../viewport/SketchWorkplaneProjection';
import {useFusionMeasureHost} from '../fusion/FusionMeasureState';
import {SketchImage} from './ImageField';
import {ConstructionPreview} from './ConstructionView';

export function SketchUnderlays({id,doc}:{id:string;doc:CadPartDocument}){
  const preview=useContext(ConstructionPreview);
  const items=doc.constructions?.filter(c=>c.tool==='canvas'&&!c.hidden&&c.id!==preview?.id&&(!c.sketchId||c.sketchId===id))??[];
  const sketch=doc.sketches.find(s=>s.id===id);
  if(!sketch||!items.length&&preview?.tool!=='canvas')return null;
  const frame=resolveSketchWorkplaneProjection(sketch.support,doc);
  return <g pointerEvents="none">
    {items.map(item=>{
      let image=construct('canvas',item.values).image!;
      if(!item.sketchId){
        // A globally placed canvas is a reference for coplanar sketches only.
        if(!frame.modelContextReady)return null;
        const offsets=image.corners.map(p=>sub(p,frame.origin));
        if(offsets.some(d=>Math.abs(dot(d,frame.normal))>1e-6))return null;
        image={...image,corners:offsets.map((d):V=>[dot(d,frame.u),dot(d,frame.v),0])};
      }
      return <g key={item.id} data-annotation={item.id}><SketchImage image={image}/></g>;
    })}
    {preview?.tool==='canvas'&&preview.geometry.image&&<g data-annotation="preview"><SketchImage image={preview.geometry.image}/></g>}
  </g>;
}

export function ActiveUnderlays({id}:{id:string}){
  const doc=useFusionMeasureHost()?.app.getDocument();
  return doc?.kind==='part'?<SketchUnderlays id={id} doc={doc}/>:null;
}
