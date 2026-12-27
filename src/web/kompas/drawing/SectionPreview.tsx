import { useId, useMemo, useState } from 'react';
import type { CadPartDocument } from '../../../contracts/document';
import type { CadRenderModel } from '../../../contracts/render';
import { mmPerUnit } from '../../../application/drawingViews';
import { meshSection, sectionPlanes, type SectionAxis } from '../../../application/meshSection';
import { mm } from './ContourDiagram';

export function sections(model:CadRenderModel,part:CadPartDocument){
  const b=model.bounds;
  const list=sectionPlanes.map((plane,i)=>({name:'Сечение '+plane,axis:i as SectionAxis,
    value:[b.minX+b.maxX,b.minY+b.maxY,b.minZ+b.maxZ][i]/2}));
  for(const f of part.features){
    if(f.type!=='cut-extrude'||f.parameters.end!=='blind')continue;
    const sketch=part.sketches.find(s=>s.id===f.parameters.sketchId);
    const circle=sketch?.entities[0];
    if(!sketch||sketch.entities.length!==1||circle?.type!=='circle')continue;
    const axis=sketch.support==='XZ'?0:sketch.support==='XY'?1:2;
    const factor=mmPerUnit[part.units],value=circle.data.center[axis===0?0:1]*factor;
    list.push({axis,value,name:'Ø'+mm(circle.data.diameter*factor)+' · '+sectionPlanes[axis]+' · '+mm(value)});
  }
  return list;
}

export function SectionPreview({model,axis,value,onSheet}:{onSheet:(axis:SectionAxis,offset:number)=>void;model:CadRenderModel;axis:SectionAxis;value:number}){
  const [offset,set]=useState(value);
  const [text,edit]=useState<string>();
  const numeric=Number(text?.trim().replace(',','.'));
  const id=useId().replace(/[^\w-]/g,'');
  const {box,low,high,paths,open}=useMemo(()=>meshSection(model,axis,offset),[model,axis,offset]);
  const name='XYZ'[axis];
  const valid=text===undefined||!!text.trim()&&numeric>=low&&numeric<=high;
  const pitch=Math.max(box[2],box[3])*.028;
  function move(to:number){edit(undefined);set(to);}
  return <div className="kd-section">
    <button className="kd-section-place" type="button" disabled={!valid||!paths||!!open}
      onClick={()=>onSheet(axis,offset)}>На лист</button>
    <svg role="img" aria-label={'Сечение '+sectionPlanes[axis]+' · '+name+' = '+mm(offset)+' мм'}
      viewBox={box.join(' ')}>
      <defs><pattern id={id} width={pitch} height={pitch} viewBox="0 0 20 20" patternUnits="userSpaceOnUse">
        <rect width="20" height="20" fill="#ecf5ff"/>
        <path d="M0 20L20 0" stroke="#4688b6" strokeWidth="1.8"/>
      </pattern></defs>
      <path d={paths} fill={'url(#'+id+')'} fillRule="evenodd" stroke="#122d46" vectorEffect="non-scaling-stroke" strokeWidth="1.6"/>
      {open&&<path d={open} fill="none" stroke="#c07306" vectorEffect="non-scaling-stroke" strokeWidth="1.5"/>}
    </svg>
    {!paths&&<span>{open?'Незамкнутое сечение':'Плоскость вне материала'}</span>}
    <div><label>{name}
        <input aria-label="Положение сечения, мм" aria-invalid={!valid} value={text??String(+offset.toFixed(5)).replace('.',',')}
          title={'От '+mm(low)+' до '+mm(high)+' мм'} inputMode="decimal" onChange={e=>{
            const raw=e.target.value,n=Number(raw.trim().replace(',','.'));
            edit(raw);
            if(raw.trim()&&n>=low&&n<=high)set(n);
          }} onBlur={()=>edit(undefined)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/>мм
        <input type="range" min={low} max={high} step="any"
          aria-label="Смещение сечения" value={offset} onChange={e=>move(e.target.valueAsNumber)}/></label>
      <button type="button" onClick={()=>move(value)} aria-label="Вернуть исходное сечение" title="Вернуть исходное сечение">↶</button>
    </div>
  </div>;
}
