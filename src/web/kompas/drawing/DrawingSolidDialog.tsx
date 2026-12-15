import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { drawingContours, interiorLoops, type DrawingLoop } from '../../../application/DrawingContours';
import { drawingSolid, type SolidOptions } from '../../../application/DrawingSolid';
import { selectedProfile, selectedViews, type SolidRecipe } from '../../../application/DrawingSolidRecipe';
import { projectionSolid } from '../../../application/ProjectionSolid';
import { useViewProfiles } from './ViewProfiles';
import { previewSolid } from '../../../browser/projectDrawing';
import { serializeCadDocument, type CadPartDocument } from '../../../contracts/document';
import type { DraftDocument } from '../../../contracts/drafting';
import type { CadRenderModel } from '../../../contracts/render';
import { CadViewport } from '../../CadViewport';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';
import { DocIcon } from '../DocumentBar';
import { SolidDestination } from './SolidDestination';
import { ContourDiagram, mm, size } from './ContourDiagram';
import type { DraftController } from './useDraftCommands';
import './solid.css';

export function useDrawingSolid(doc:DraftDocument,c:DraftController,prepare:(open:()=>void)=>Promise<void>){
  const [visible,show]=useState(false);
  return {commands:{'draft.toPart':{execute:()=>prepare(()=>show(true))}},
    dialog:visible&&<SolidDialog doc={doc} c={c} close={()=>show(false)}/>};
}
function SolidDialog({doc,c,close}:{doc:DraftDocument;c:DraftController;close:()=>void}){
  const session=useContext(LocalEditorContext)?.session;
  const ref=useRef<HTMLDialogElement>(null),job=useRef(0);
  const [source]=useState(()=>({list:c.list,selected:c.selected?.id,name:c.sheet?.name??'Фрагмент'}));
  const [thin,include]=useState(false),[bridge,repair]=useState(false);
  const [index,select]=useState(-1),[omit,exclude]=useState<DrawingLoop[]>([]);
  const [direction,direct]=useState<SolidOptions['direction']>('forward');
  const [plane,orient]=useState<SolidOptions['plane']>('XY');
  const [centered,center]=useState(true),[depth,change]=useState('10');
  const [title,rename]=useState(()=>doc.title.slice(0,106)+' — Деталь');
  const [busy,work]=useState(false),[error,warn]=useState('');
  const [multi,combine]=useState(false),[linked,connect]=useState(true);
  const [preview,set]=useState<{part:CadPartDocument;model:CadRenderModel;recipe:SolidRecipe}>();
  useLayoutEffect(()=>{const el=ref.current!;el.showModal();return ()=>{job.current++;el.close();};},[]);
  const {loops,excluded,issues,gaps}=useMemo(()=>{
    try{return drawingContours(source.list,thin,bridge);}
    catch(e){return {loops:[],excluded:[],issues:[(e as Error).message],gaps:[]};}
  },[source,thin,bridge]);
  const outer=loops[index]??loops.find(l=>[...l.sources].some(e=>e.id===source.selected))??loops[0];
  const projections=useViewProfiles(loops,omit,reset);
  const single=useMemo(()=>outer?interiorLoops(loops,outer):{holes:[],conflicts:[]},[loops,outer]);
  const {holes,conflicts}=multi?projections:single;
  const active=holes.filter(h=>!omit.includes(h));
  const approximate=[...(multi?projections.selected.keys():[outer]),...active].some(l=>l&&[...l.sources].some(e=>['ellipse','polyline'].includes(e.type)));
  const distance=Number(depth.trim().replace(',','.'));
  const ready=!!outer&&!!title.trim()&&(multi?!projections.error:Number.isFinite(distance)&&distance>0);
  function reset(){job.current++;set(undefined);warn('');}
  function choose(i:number){reset();projections.clear();select(i);exclude([]);}
  function toggle(h:DrawingLoop){reset();exclude(omit.includes(h)?omit.filter(e=>e!==h):[...omit,h]);}
  async function build(){
    const key=++job.current;
    try{
      work(true);warn('');
      const options={title,distance,plane,direction,centered},base={sheet:c.sheet?.id,thin,bridge};
      const recipe:SolidRecipe=multi?{...base,kind:'views',views:selectedViews(projections.views)}:
        {...base,kind:'single',profile:selectedProfile({outer,holes:active}),options};
      const part=multi?projectionSolid(title,projections.views):drawingSolid(outer,active,options);
      serializeCadDocument(part);
      const model=await previewSolid(part);
      if(key===job.current){set({part,model,recipe});ref.current?.scrollTo(0,0);}
    }catch(e){if(key===job.current)warn((e as Error).message);}
    finally{if(key===job.current)work(false);}
  }
  const b=preview?.model.bounds;
  return <dialog ref={ref} className="kd-stamp-dialog kd-solid" aria-label="Создать 3D-деталь" onCancel={close}>
    <header><DocIcon id="draft.toPart" size={22}/><strong>{multi?'Деталь по проекциям':'Элемент выдавливания'}</strong>
      <button aria-label="Закрыть" onClick={close}>×</button></header>
    <div className="kd-solid-main">
      <div className="kd-solid-inspect">
        <div className="kd-solid-stage" aria-busy={busy}>
          {preview?<CadViewport model={preview.model} viewCommand={{sequence:0,view:'isometric'}}/>:<ContourDiagram {...{loops,outer,excluded}} holes={active} selected={multi?projections.selected:undefined}
            choose={l=>{if(!busy){if(holes.includes(l))toggle(l);else if(multi)projections.pick(l);else choose(loops.indexOf(l));}}}/>}
        </div>
        <div className="kd-solid-info">{b?<><b>Габариты XYZ, мм</b> {[b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ].map(mm).join(' × ')}</>:
          outer?<><b>{multi?projections.dimensions||'Задайте виды':size(outer)+' мм'}</b> · Отверстий {active.length} · Синий — профиль, белый — вырез</>:
          'Нужен замкнутый контур. Соедините концы отрезков и дуг или начертите окружность, прямоугольник либо многоугольник.'}</div>
        {!!excluded.length&&<div className="notice">Открытые рёбра не входят в тело ({excluded.length}). На схеме они показаны оранжевым.</div>}
        {!!issues.length&&<div className="notice">{issues[0]}</div>}
        {!!conflicts.length&&<div className="notice">Пересекающиеся контуры исключены ({conflicts.length}).</div>}
        {approximate&&<div>Эллипсы и ломаные переносятся отрезками.</div>}
      </div>
      <fieldset disabled={busy} onChange={reset}>
        <legend>{source.name} · Параметры</legend>
        <div className="kd-solid-method">
          <button aria-pressed={!multi} onClick={()=>{combine(false);reset();exclude([]);}}>Выдавливание</button>
          <button aria-pressed={multi} onClick={()=>{combine(true);reset();exclude([]);}}>По проекциям</button>
        </div>
        <label>Название детали<input maxLength={120} value={title} onChange={e=>rename(e.target.value)}/></label>
        {multi?projections.fields:<label>Внешний контур<select aria-label="Внешний контур" disabled={!outer} value={loops.indexOf(outer)} onChange={e=>choose(+e.target.value)}>
          {loops.map((l,i)=><option key={i} value={i}>№ {i+1} · {size(l)} мм</option>)}</select></label>}
        <label><input type="checkbox" checked={thin} onChange={e=>{include(e.target.checked);choose(-1);}}/>Тонкие и штриховые линии</label>
        {!!gaps.length&&<label><input type="checkbox" checked={bridge} onChange={e=>{repair(e.target.checked);choose(-1);}}/>
          Замкнуть зазоры в эскизе ({gaps.length}, до {mm(Math.max(...gaps.map(g=>g.length)))} мм)</label>}
        {!!holes.length&&<details><summary>Сквозные отверстия · {active.length} из {holes.length}</summary>
          {holes.map((h,i)=><label key={i}><input type="checkbox" checked={active.includes(h)} onChange={()=>toggle(h)}/>№ {loops.indexOf(h)+1} · {size(h)} мм</label>)}</details>}
        {!multi&&<><label>Плоскость эскиза<select aria-label="Плоскость эскиза" value={plane} onChange={e=>orient(e.target.value as typeof plane)}>
          <option>XY</option><option>XZ</option><option>YZ</option></select></label>
        <label><input type="checkbox" checked={centered} onChange={e=>center(e.target.checked)}/>Центрировать на начале координат</label>
        <label>Расстояние, мм<input inputMode="decimal" value={depth} aria-invalid={!Number.isFinite(distance)||distance<=0} onChange={e=>change(e.target.value)}/></label>
        <label>Направление<select aria-label="Направление" value={direction} onChange={e=>direct(e.target.value as typeof direction)}>
          <option value="forward">Прямое</option><option value="reverse">Обратное</option><option value="symmetric">Симметрично</option></select></label></>}
        {session&&<label><input type="checkbox" checked={linked} onChange={e=>connect(e.target.checked)}/>Связать с чертежом</label>}
        <small>{session&&linked?'После сохранения листа деталь в этом браузере перестроится. Ручная правка детали с сохранением разорвёт связь.':'Будет создана независимая копия.'} Скачанный файл всегда независим.</small>
      </fieldset>
    </div>
    {error&&<div role="alert">{error}</div>}
    <footer>
      <button onClick={close}>Отмена</button>
      {preview?<SolidDestination {...{doc,session,linked,busy,work,warn,reset}} part={preview.part} recipe={preview.recipe}/>:
        <button className="primary" disabled={busy||!ready} onClick={build}>{busy?'Построение…':'Построить 3D'}</button>}
    </footer>
  </dialog>;
}
