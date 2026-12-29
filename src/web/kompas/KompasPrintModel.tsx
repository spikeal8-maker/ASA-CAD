import React, {useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import {mmPerUnit,projectDrawing} from '../../application/drawingViews';
import type {CadSketch,CadPartDocument} from '../../contracts/document';
import {meshSource} from '../fusion/FusionMeshExport';
import {InspectionDialog} from './SectionAnalysis';
import './kompas-print-model.css';

const views={iso:'Изометрия',standard:'Три вида',front:'Спереди',left:'Слева',top:'Сверху'};
type View=keyof typeof views;
function drawing(part:Readonly<CadPartDocument>,sketch:Readonly<CadSketch>|null,view:View){
  let xMin=Infinity,xMax=-Infinity,yMin=Infinity,yMax=-Infinity;
  function point(x:number,y:number){
    xMin=Math.min(xMin,x);
    xMax=Math.max(xMax,x);
    yMin=Math.min(yMin,-y);
    yMax=Math.max(yMax,-y);
    return x+' '+(-y);
  }
  const lines:{d:string;dashed:boolean}[]=[];
  if(sketch){
    const mm=mmPerUnit[part.units];
    for(const entity of sketch.entities){
      if(entity.type==='line'){
        const {from:a,to:b,construction}=entity.data;
        lines.push({d:'M'+point(a[0]*mm,a[1]*mm)+'L'+point(b[0]*mm,b[1]*mm),dashed:!!construction});
      }else{
        const circle=entity.type==='circle';
        const [x,y]=entity.data.center;
        const r=circle?entity.data.diameter/2:entity.data.radius;
        const start=circle?0:entity.data.startAngle;
        const end=circle?Math.PI*2:entity.data.endAngle;
        const at=(t:number)=>point((x+r*Math.cos(t))*mm,(y+r*Math.sin(t))*mm);
        const mid=(end+start)/2;
        for(let i=Math.ceil(start*2/Math.PI);i<=end*2/Math.PI;i++)at(i*Math.PI/2);
        const a='A'+r*mm+' '+r*mm+' 0 0 0 ';
        lines.push({d:'M'+at(start)+a+at(mid)+a+at(end),dashed:false});
      }
    }
  }else{
    const source=meshSource();
    if(!source||source.part!==part)throw Error('Покажите тело и дождитесь завершения перестроения.');
    const model={...source.model,meshes:source.entries.map(e=>e.mesh)};
    for(const line of projectDrawing(model,view,[0,0],0,18,part.units)){
      lines.push({d:'M'+line.points.map(p=>point(p[0],p[1])).join('L'),dashed:line.style==='dashed'});
    }
  }
  if(!lines.length)throw Error('Нет геометрии для печати.');
  const w=xMax-xMin,h=yMax-yMin;
  const stroke=Math.max(w,h,1)/460;
  const pad=stroke*15;
  return {lines,box:[xMin-pad,yMin-pad,w+2*pad,h+2*pad].join(' '),stroke};
}

export function KompasPrintModel({part,sketch,direct}:{
  part:Readonly<CadPartDocument>;sketch:Readonly<CadSketch>|null;direct:boolean;
}){
  const [view,setView]=useState<View>('iso');
  const [hidden,toggle]=useState(false);
  const model=useMemo(()=>{
    try{return drawing(part,sketch,view);}
    catch(e){return e instanceof Error?e.message:'Не удалось подготовить вид.';}
  },[part,sketch,view]);
  const sheet=typeof model!=='string'&&<div className="k-print-sheet">
    <strong>{part.title} · {sketch?sketch.name:views[view]}</strong>
    <svg role="img" aria-label="Лист печати" viewBox={model.box}
      stroke="#152232" strokeWidth={model.stroke} strokeLinejoin="round" fill="none">
      {model.lines.map(({d,dashed},i)=>!dashed||hidden||sketch?
        <path key={i} d={d} strokeDasharray={dashed?model.stroke*6+' '+model.stroke*3:undefined}/>:null)}
    </svg>
    <p>Вписано в лист · без масштаба</p>
  </div>;
  React.useEffect(()=>{
    if(!direct||typeof model==='string')return;
    const frame=requestAnimationFrame(()=>window.print());
    return ()=>cancelAnimationFrame(frame);
  },[direct]);
  return <InspectionDialog title={direct?'Печать':'Предварительный просмотр'}>
    <nav>
      {!sketch&&<select aria-label="Вид" value={view} onChange={e=>setView(e.currentTarget.value as View)}>
        {Object.entries(views).map(([v,label])=><option key={v} value={v}>{label}</option>)}
      </select>}
      <button type="button" disabled={!sheet} onClick={()=>window.print()}>Печать / PDF</button>
    </nav>
    {!sketch&&<p><label><input type="checkbox" checked={hidden} onChange={e=>toggle(e.currentTarget.checked)}/> Скрытые линии</label></p>}
    {typeof model==='string'?<p role="alert">{model}</p>:sheet}
    {sheet&&createPortal(<div id="k-print-part">{sheet}</div>,document.body)}
  </InspectionDialog>;
}
