import type { DrawingLoop } from '../../../application/DrawingContours';
import type { DrawingCuts } from '../../../application/DrawingCuts';
import type { Point } from '../../../contracts/drafting';
import type { CadRenderModel } from '../../../contracts/render';
import { useMemo, useState } from 'react';
import type { CadPartDocument } from '../../../contracts/document';
import { sections, SectionPreview } from './SectionPreview';
import { CadViewport, type CadViewportViewCommand } from '../../CadViewport';

const orientations={isometric:'Изометрия',front:'Спереди',back:'Сзади',top:'Сверху',bottom:'Снизу',left:'Слева',right:'Справа'};

type Send=(axis:0|1|2,offset:number)=>void;
function Preview({model,part,onSheet}:{onSheet:Send;model:CadRenderModel;part:CadPartDocument}){
  const choices=useMemo(()=>sections(model,part),[model,part]);
  const [which,pick]=useState(-1);
  const slice=choices[which];
  const [pose,set]=useState<CadViewportViewCommand>({sequence:0,view:'isometric'});
  return <>
    {slice?<SectionPreview onSheet={onSheet} key={which} model={model} {...slice}/>:<CadViewport model={model} viewCommand={pose}/>}
    <div className="kd-inspect-view">
      <select aria-label="Ориентация модели" value={slice?'section-'+which:pose.view}
        onChange={e=>{
          const name=e.target.value;
          if(name.startsWith('section-'))pick(Number(name.slice(8)));
          else {pick(-1);set({sequence:pose.sequence+1,view:name as keyof typeof orientations});}
        }}>
        {Object.entries(orientations).map(([v,label])=><option key={v} value={v}>{label}</option>)}
        <optgroup label="Сечения модели">
          {choices.map((s,i)=><option key={i} value={'section-'+i}>{s.name}</option>)}
        </optgroup>
      </select>
      {slice?<button onClick={()=>pick(-1)} aria-label="Вернуть модель">3D</button>:<button title="Вернуть выбранный вид" aria-label="Вернуть выбранный вид"
        onClick={()=>set({...pose,sequence:pose.sequence+1})}>↶</button>}
    </div>
  </>;
}
import { ContourDiagram, mm, size } from './ContourDiagram';

export function SolidInspection({model,part,onSheet,selected,dimensions,choose,loops,outer,excluded,cuts,active,busy,issues,conflicts}:{
  onSheet:Send;model?:CadRenderModel;part?:CadPartDocument;selected?:Map<DrawingLoop,string>;dimensions:string;choose:(l:DrawingLoop)=>void;
  loops:DrawingLoop[];outer?:DrawingLoop;excluded:Point[][];cuts:DrawingCuts;active:DrawingLoop[];busy:boolean;
  issues:string[];conflicts:DrawingLoop[];
}){
  const b=model?.bounds;
  const approximate=[...(selected?selected.keys():[outer]),...active].some(l=>l&&[...l.sources].some(e=>e.type==='ellipse'));
  return <div className="kd-solid-inspect">
    <div className="kd-solid-stage" aria-busy={busy}>
      {model&&part?<Preview onSheet={onSheet} model={model} part={part}/>:<ContourDiagram {...{loops,outer,excluded,cuts}} holes={active} selected={selected}
        choose={choose}/>}
    </div>
    <div className="kd-solid-info">{b?<><b>Габариты XYZ, мм</b> {[b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ].map(mm).join(' × ')}</>:
      outer?<><b>{selected?dimensions||'Задайте виды':size(outer)+' мм'}</b> · Вырезов {active.length} · Белый — насквозь{cuts.size>0&&', зелёный — на глубину'}</>:
      'Нужен замкнутый контур. Соедините концы отрезков и дуг или начертите окружность, прямоугольник либо многоугольник.'}</div>
    {[...cuts.values()].some(c=>c.trace)&&<div className="kd-trace-note">Глубина по штриховым линиям. Проверьте раздел «Вырезы».</div>}
    {!!excluded.length&&<div className="notice">Открытые рёбра не входят в тело ({excluded.length}). На схеме они показаны оранжевым.</div>}
    {!!issues.length&&<div className="notice">{issues[0]}</div>}
    {!!conflicts.length&&<div className="notice">Пересекающиеся контуры исключены ({conflicts.length}).</div>}
    {approximate&&<div>Эллипсы аппроксимируются отрезками.</div>}
  </div>;
}
