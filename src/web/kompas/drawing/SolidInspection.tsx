import type { DrawingLoop } from '../../../application/DrawingContours';
import type { DrawingCuts } from '../../../application/DrawingCuts';
import type { Point } from '../../../contracts/drafting';
import type { CadRenderModel } from '../../../contracts/render';
import { useState } from 'react';
import { CadViewport, type CadViewportViewCommand } from '../../CadViewport';

const orientations={isometric:'Изометрия',front:'Спереди',back:'Сзади',top:'Сверху',bottom:'Снизу',left:'Слева',right:'Справа'};

function Preview({model}:{model:CadRenderModel}){
  const [pose,set]=useState<CadViewportViewCommand>({sequence:0,view:'isometric'});
  return <>
    <CadViewport model={model} viewCommand={pose}/>
    <div className="kd-inspect-view">
      <select aria-label="Ориентация модели" value={pose.view}
        onChange={e=>set({sequence:pose.sequence+1,view:e.target.value as keyof typeof orientations})}>
        {Object.entries(orientations).map(([v,label])=><option key={v} value={v}>{label}</option>)}
      </select>
      <button title="Вернуть выбранный вид" aria-label="Вернуть выбранный вид"
        onClick={()=>set({...pose,sequence:pose.sequence+1})}>↶</button>
    </div>
  </>;
}
import { ContourDiagram, mm, size } from './ContourDiagram';

export function SolidInspection({model,selected,dimensions,choose,loops,outer,excluded,cuts,active,busy,issues,conflicts}:{
  model?:CadRenderModel;selected?:Map<DrawingLoop,string>;dimensions:string;choose:(l:DrawingLoop)=>void;
  loops:DrawingLoop[];outer?:DrawingLoop;excluded:Point[][];cuts:DrawingCuts;active:DrawingLoop[];busy:boolean;
  issues:string[];conflicts:DrawingLoop[];
}){
  const b=model?.bounds;
  const approximate=[...(selected?selected.keys():[outer]),...active].some(l=>l&&[...l.sources].some(e=>e.type==='ellipse'));
  return <div className="kd-solid-inspect">
    <div className="kd-solid-stage" aria-busy={busy}>
      {model?<Preview model={model}/>:<ContourDiagram {...{loops,outer,excluded,cuts}} holes={active} selected={selected}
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
