import React,{useContext} from 'react';
import {construct,sketchAnnotations} from '../../contracts/construction';
import type {V} from '../../contracts/construction/geometry';
import type {SketchDisplayFrame} from '../viewport/SketchViewportGeometry';
import {useSketchCameraPresentationValue} from '../fusion/useSketchCameraPresentation';
import {getFusionMeasureHost} from '../fusion/FusionMeasureState';
import {ConstructionPreview} from './ConstructionView';
import {SketchImage} from './ImageField';

export function SketchAnnotations({id,frame}:{id?:string;frame:SketchDisplayFrame}){
  const preview=useContext(ConstructionPreview);
  const c=useSketchCameraPresentationValue();
  const camera=c.mode==='camera'&&c.ready?c:null;
  const doc=getFusionMeasureHost()?.app.getDocument();
  if(!id||doc?.kind!=='part')return null;
  const saved=doc.constructions?.filter(s=>!s.hidden&&s.tool!=='canvas'&&s.sketchId===id&&s.id!==preview?.id)??[];
  const items=saved.map(s=>({g:construct(s.tool,s.values),id:String(s.id)}));
  if(preview&&preview.tool!=='canvas'&&sketchAnnotations.has(preview.tool))items.push({g:preview.geometry,id:'preview'});
  if(!items.length)return null;
  const convert=(p:V[])=>p.map(([x,y])=>x+','+(-y)).join(' ');
  return <svg viewBox={camera?'0 0 '+camera.width+' '+camera.height:frame.viewBox}
    preserveAspectRatio={camera?'none':'xMidYMid meet'} aria-hidden="true"
    style={{position:'absolute',inset:0,zIndex:4,width:'100%',height:'100%',pointerEvents:'none'}}>
    <g transform={camera?.matrix}>
      {items.map(({g,id})=><g key={id} color={id==='preview'?'#bc6009':'#225371'} data-annotation={id}>
        {g.image&&<SketchImage image={g.image}/>}
        {[...g.paths,...g.tips??[]].map((line,i)=><polyline key={i} points={convert(line)} fill="none"
          stroke="currentColor" strokeWidth="1.25" vectorEffect="non-scaling-stroke"/>)}
        {g.labels?.map(([[x,y],s],i)=><text key={i} x={x} y={-y} dy="-.3em" fontSize={frame.width/40}
          textAnchor="middle" fill="currentColor">{s}</text>)}
      </g>)}
    </g>
  </svg>;
}
