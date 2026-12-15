import { tipLength, type BoreBottom } from '../../../contracts/boreBottom';
import { useMemo, useState } from 'react';
import { sideNames, type DrawingCuts, type SurfaceCut } from '../../../application/DrawingCuts';
import type { DrawingLoop } from '../../../application/DrawingContours';
import { planes, viewNames, type FaceView, type ProjectionSet } from '../../../application/ProjectionSolid';
import { projectedDepths, sameTrace } from '../../../application/ProjectedDepths';
import type { CadPlaneName } from '../../../contracts/commands';
import type { DraftEntity } from '../../../contracts/drafting';
import { mm, size } from './ContourDiagram';

type DraftCut={side:SurfaceCut['entrySide'];text:string;bottom:BoreBottom;angle:string;source?:SurfaceCut};
type Config={loops:DrawingLoop[];holes:DrawingLoop[];active:DrawingLoop[];toggle:(h:DrawingLoop)=>void;
  plane:CadPlaneName;views?:ProjectionSet;initial:DrawingCuts;editing:boolean;list:readonly DraftEntity[]};

function draft(cut:SurfaceCut):DraftCut{
  return {side:cut.entrySide,text:String(cut.depth),bottom:cut.bottom??'flat',
    angle:String(cut.coneAngle?+cut.coneAngle.toFixed(8):120),source:cut.trace?cut:undefined};
}
export function useCutFields({loops,holes,active,toggle,plane,views,initial,editing,list}:Config){
  const [values,set]=useState<Map<DrawingLoop,DraftCut|null>>(()=>new Map([...initial].map(([h,v])=>[h,draft(v)])));
  const {candidates,ambiguous}=useMemo(()=>{
    const ambiguous=new Set<DrawingLoop>();
    const candidates=views?projectedDepths(views,list,ambiguous):new Map<DrawingLoop,SurfaceCut>();
    return {candidates,ambiguous};
  },[views,list]);
  const cuts=new Map<DrawingLoop,SurfaceCut>();
  const invalid=new Set<DrawingLoop>();
  const totals=new Map<DrawingLoop,number>();
  let badAngle=false;
  function put(h:DrawingLoop,value:DraftCut|null){
    set(new Map(values).set(h,value));
  }
  const unresolved=(h:DrawingLoop)=>!editing&&!values.has(h)&&ambiguous.has(h);
  function setting(h:DrawingLoop){
    const value=values.get(h),match=candidates.get(h);
    if(value?.source&&sameTrace(value.source,match))return draft(match!);
    if(!editing&&value===undefined&&match)return draft(match);
    return value;
  }
  for(const h of active){
    const v=setting(h);
    if(unresolved(h))invalid.add(h);
    if(!v)continue;
    const depth=Number(v.text.trim().replace(',','.'));
    if(!Number.isFinite(depth)||depth<=0||(v.source&&!sameTrace(v.source,candidates.get(h))))invalid.add(h);
    const coneAngle=v.bottom==='cone'?Number(v.angle.trim().replace(',','.')):undefined;
    const edge=h.entities[0];
    if(edge.type==='circle'){
      try{totals.set(h,depth+tipLength(edge.data.diameter/2,v.bottom,coneAngle));}
      catch{invalid.add(h);badAngle=true;}
    }
    cuts.set(h,v.source??{entrySide:v.side,depth,...(v.bottom==='flat'?{}:{bottom:v.bottom,coneAngle})});
  }
  const fields=!!holes.length&&<details className="kd-cuts" open={editing||active.some(unresolved)||undefined}>
    <summary>Вырезы · {active.length} из {holes.length}{!!cuts.size&&' · На глубину '+cuts.size}</summary>
    {holes.map(h=>{
      const n=loops.indexOf(h)+1,checked=active.includes(h),v=setting(h),match=candidates.get(h);
      const role=views&&(Object.keys(views) as FaceView[]).find(k=>views[k]?.holes.includes(h));
      const support=role?planes[role]:plane;
      const sides=sideNames[support],first=h.entities[0];
      return <div key={n} className="kd-cut" data-hole={n}>
        <label><input type="checkbox" checked={checked} onChange={()=>toggle(h)}/>
          № {n} · {role?viewNames[role]:plane} · {first.type==='circle'?'Ø'+mm(first.data.diameter):size(h)} мм</label>
        {checked&&<select aria-label={'Способ выреза № '+n} value={unresolved(h)?'choose':v?.source?'trace':v?'blind':'through-all'} onChange={e=>{
          const mode=e.target.value;
          if(mode==='trace'&&match)put(h,draft(match));
          else put(h,mode==='blind'?{side:v?.side??(support==='XY'?'max':'min'),text:v?.text??'5',
            bottom:v?.bottom??'flat',angle:v?.angle??'120'}:null);
        }}>
          {unresolved(h)&&<option value="choose" disabled>Выберите способ</option>}
          <option value="through-all">Насквозь</option>
          <option value="blind">На глубину</option>
          {(match||v?.source)&&<option value="trace" disabled={!match}>{match?'По штриховым линиям':'Связь с видом нарушена'}</option>}
        </select>}
        {checked&&ambiguous.has(h)&&<small>Штриховые линии неоднозначны. Проверьте способ выреза.</small>}
        {checked&&match&&!v?.source&&<small>Ручной выбор меняет только деталь. Для связи с глубиной на листе выберите «По штриховым линиям».</small>}
        {checked&&v&&<div className="kd-cut-params">
          <label>Со стороны<select aria-label={'Сторона выреза № '+n} value={v.side} disabled={!!v.source}
            onChange={e=>put(h,{...v,side:e.target.value as DraftCut['side']})}>
            <option value="min">{sides.min}</option><option value="max">{sides.max}</option>
          </select></label>
          <label>Глубина, мм<input inputMode="decimal" aria-label={'Глубина выреза № '+n+', мм'}
            aria-invalid={invalid.has(h)} readOnly={!!v.source} value={v.text} onChange={e=>put(h,{...v,text:e.target.value})}/></label>
        </div>}
        {checked&&v&&first.type==='circle'&&<>
          <div className="kd-cut-params">
            <label>Дно<select aria-label={'Дно отверстия № '+n} disabled={!!v.source} value={v.bottom}
              onChange={e=>put(h,{...v,bottom:e.target.value as BoreBottom})}>
              <option value="flat">Плоское</option>
              <option value="cone">Коническое</option>
              <option value="sphere">Сферическое</option>
            </select></label>
            {v.bottom==='cone'&&<label>Угол, °<input aria-label={'Угол конуса № '+n+', °'} inputMode="decimal"
              aria-invalid={invalid.has(h)} readOnly={!!v.source} value={v.angle} onChange={e=>put(h,{...v,angle:e.target.value})}/></label>}
          </div>
          {v.bottom!=='flat'&&!invalid.has(h)&&<small>Цилиндр {mm(cuts.get(h)!.depth)} мм · Полная глубина {mm(totals.get(h)!)} мм</small>}
        </>}
        {checked&&v?.source?.trace&&<small>{invalid.has(h)?'Проверьте штриховые линии или задайте глубину вручную.':
          'Глубина с вида «'+viewNames[v.source.trace.view]+'» · '+mm(v.source.depth)+' мм'}</small>}
      </div>;
    })}
    {!!cuts.size&&<small>Глубина отсчитывается от плоской поверхности под контуром. Под вырезом должно остаться дно.</small>}
  </details>;
  const message=[...invalid].some(h=>setting(h)?.source)?'Проверьте штриховые линии на соседнем виде.':
    active.some(unresolved)?'В разделе «Вырезы» выберите способ для неоднозначных отверстий.':
    badAngle?'Проверьте угол конуса. Введите значение между 0° и 180°.':
    invalid.size?'Укажите положительную глубину каждого выреза.':'';
  return {cuts,fields,invalid:message,clear:()=>set(new Map())};
}
