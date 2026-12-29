import React, {useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {mmPerUnit} from '../../application/drawingViews';
import {meshSection,sectionPlanes,type SectionAxis} from '../../application/meshSection';
import type {CadPartDocument} from '../../contracts/document';
import {meshSource} from '../fusion/FusionMeshExport';
import {inspector} from './kompasInspectionBindings';
import {sharedAnalysis,isSurface,surfaceLabels} from './inspectionLabels';
import {SolidReport} from './SolidReport';
import './section-analysis.css';

export function InspectionDialog({title,children}:React.PropsWithChildren<{title:string}>){
  const node=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=node.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return createPortal(<dialog className="cad-inspection" ref={node} aria-label={title}
    onCancel={e=>{e.preventDefault();inspector.close();}}>
    <header><strong>{title}</strong>
      <button type="button" aria-label="Закрыть" onClick={inspector.close}>×</button></header>
    {children}
  </dialog>,document.body);
}

function Slice({axis}:{axis:SectionAxis}){
  const source=useMemo(meshSource,[]);
  const [offset,setOffset]=useState<number>();
  const [input,edit]=useState<string>();
  const pattern=React.useId().replace(/\W/g,'');
  const model=useMemo(()=>source&&({...source.model,meshes:source.entries.map(e=>e.mesh)}),[source]);
  const mm=source?mmPerUnit[source.part.units]:1;
  const section=useMemo(()=>{
    if(!model)return;
    const b=model.bounds;
    const middle=([b.minX,b.minY,b.minZ][axis]+[b.maxX,b.maxY,b.maxZ][axis])/2;
    const current=offset??middle;
    return {...meshSection(model,axis,current),current};
  },[model,axis,offset]);
  if(!section)return <p role="alert">Покажите тело и дождитесь завершения перестроения.</p>;
  const {box,paths,open,current,low,high}=section;
  const pitch=Math.max(box[2],box[3])*.028;
  const value=Number(input?.trim().replace(',','.'))/mm;
  const valid=input===undefined||!!input.trim()&&value>=low&&value<=high;
  const label='XYZ'[axis];
  return <>
    <svg role="img" aria-label={'Сечение '+sectionPlanes[axis]+' · '+label+' = '+(current*mm).toFixed(3)+' мм'}
      viewBox={box.join(' ')}>
      <defs><pattern id={pattern} width={pitch} height={pitch} viewBox="0 0 20 20" patternUnits="userSpaceOnUse">
        <rect width="20" height="20" fill="#e1effc"/>
        <path d="M0 20L20 0" stroke="#4688b6" strokeWidth="1.8"/>
      </pattern></defs>
      <path d={paths} fill={'url(#'+pattern+')'} fillRule="evenodd" stroke="#122d46" vectorEffect="non-scaling-stroke" strokeWidth="1.6"/>
      {open&&<path d={open} fill="none" stroke="#c07306" vectorEffect="non-scaling-stroke" strokeWidth="1.5"/>}
    </svg>
    <div className="cad-inspection-input">
      <label>{label} <input aria-label="Положение сечения, мм" aria-invalid={!valid} inputMode="decimal"
        value={input??String(+(current*mm).toFixed(5)).replace('.',',')}
        onChange={e=>{
          const s=e.currentTarget.value,n=Number(s.trim().replace(',','.'))/mm;
          edit(s);
          if(s.trim()&&n>=low&&n<=high)setOffset(n);
        }} onBlur={()=>edit(undefined)}/> мм</label>
      <input type="range" aria-label="Смещение сечения" step="any" min={low} max={high} value={current}
        onChange={e=>{edit(undefined);setOffset(e.currentTarget.valueAsNumber);}}/>
      <button type="button" aria-label="В центр" onClick={()=>{edit(undefined);setOffset(undefined);}}>↶</button>
    </div>
    <p role="status">{!valid?'От '+(low*mm).toFixed(3)+' до '+(high*mm).toFixed(3)+' мм':
      open?'Есть незамкнутые контуры':paths?'Замкнутых контуров — '+section.contours.length:'Плоскость вне материала'}</p>
  </>;
}

export function SectionAnalysis({part,blocked}:{part:Readonly<CadPartDocument>|null;blocked:boolean}){
  const request=useSyncExternalStore(inspector.subscribe,inspector.snapshot);
  const [axis,set]=useState<SectionAxis>(2);
  const relevant=request&&sharedAnalysis(request.id);
  const visible=relevant&&part===request.part&&!blocked;
  useLayoutEffect(()=>{
    if(relevant&&!visible)inspector.close();
    return ()=>{if(relevant&&inspector.snapshot()===request)inspector.close();};
  },[request,relevant,visible]);
  if(!visible)return null;
  if(isSurface(request.id)||request.id==='part.interference'){
    const id=request.id,title=isSurface(id)?surfaceLabels[id]:'Проверка пересечений';
    return <InspectionDialog title={title}><SolidReport key={id} part={request.part} id={id}/></InspectionDialog>;
  }
  return <InspectionDialog title="Сечение модели">
    <nav>{sectionPlanes.map((plane,i)=><button type="button" key={plane} aria-pressed={i===axis}
      onClick={()=>set(i as SectionAxis)}>{plane}</button>)}</nav>
    <Slice key={axis} axis={axis}/>
  </InspectionDialog>;
}
