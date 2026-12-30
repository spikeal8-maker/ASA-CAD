import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { drawingContours, interiorLoops, type DrawingLoop } from '../../../application/DrawingContours';
import { drawingSolid, type SolidOptions } from '../../../application/DrawingSolid';
import { restoreSolid, selectedProfile, selectedViews, type SolidRecipe,regionRoles,selectedRegions } from '../../../application/DrawingSolidRecipe';
import { projectionSolid } from '../../../application/ProjectionSolid';
import { useCutFields } from './DrawingCutFields';
import type { LinkedPart } from '../../../browser/LinkedDrawingHost';
import { useViewProfiles } from './ViewProfiles';
import { previewSolid } from '../../../browser/projectDrawing';
import { serializeCadDocument, type CadPartDocument } from '../../../contracts/document';
import type { DraftDocument } from '../../../contracts/drafting';
import type { CadRenderModel } from '../../../contracts/render';
import type { Seed } from './sectionLinks';
import { SolidInspection } from './SolidInspection';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';
import { DocIcon } from '../DocumentBar';
import { SolidDestination, SolidNotice } from './SolidDestination';
import { mm, size } from './ContourDiagram';
import type { DraftController } from './useDraftCommands';
import './solid.css';

export function useDrawingSolid(doc:DraftDocument,c:DraftController,prepare:(open:()=>void)=>Promise<void>,onSheet:(seed:Seed)=>void){
  const [visible,show]=useState(false);
  return {commands:{'draft.toPart':{execute:()=>prepare(()=>show(true))}},
    dialog:visible&&<SolidWorkspace onSheet={onSheet} doc={doc} c={c} close={()=>show(false)}/>};
}
type Props={onSheet:(seed:Seed)=>void;doc:DraftDocument;c:DraftController;close:()=>void};
function SolidWorkspace(props:Props){
  const session=useContext(LocalEditorContext)?.session;
  const [targets]=useState(()=>session?.associated(props.doc,props.c.sheet?.id)??[]);
  const [target,pick]=useState<LinkedPart>();
  return <SolidDialog {...props} key={target?.id??'new'} target={target} targets={targets} pick={pick}/>;
}
function SolidDialog({doc,c,onSheet,close,target,targets,pick}:Props&{
  target?:LinkedPart;targets:LinkedPart[];pick:(p?:LinkedPart)=>void;
}){
  const session=useContext(LocalEditorContext)?.session;
  const ref=useRef<HTMLDialogElement>(null),job=useRef(0);
  const [source]=useState(()=>({list:c.list.filter(g=>!g.sectionKey),selected:c.selected?.id,name:c.sheet?.name??'Фрагмент'}));
  const saved=target?.link.recipe,options=saved?.kind==='single'?saved.options:undefined;
  const [thin,include]=useState(saved?.thin??false),[bridge,repair]=useState(saved?.bridge??false);
  const [direction,direct]=useState<SolidOptions['direction']>(options?.direction??'forward');
  const [plane,orient]=useState<SolidOptions['plane']>(options?.plane??'XY');
  const [centered,center]=useState(options?.centered??true),[depth,change]=useState(String(options?.distance??10));
  const [title,rename]=useState(()=>target?.title??doc.title.slice(0,106)+' — Деталь');
  const [busy,work]=useState(false),[error,warn]=useState('');
  const [multi,combine]=useState(saved?.kind==='views'),[linked,connect]=useState(true);
  const [regions,collect]=useState(saved?.kind==='single'&&!!saved.regions);
  const batch=regions&&!multi;
  const [preview,set]=useState<{part:CadPartDocument;model:CadRenderModel;recipe:SolidRecipe}>();
  useLayoutEffect(()=>{const el=ref.current!;el.showModal();return ()=>{job.current++;el.close();};},[]);
  const {loops,excluded,issues,gaps}=useMemo(()=>{
    try{return drawingContours(source.list,thin,bridge);}
    catch(e){return {loops:[],excluded:[],issues:[(e as Error).message],gaps:[]};}
  },[source,thin,bridge]);
  const [restored]=useState(()=>restoreSolid(loops,saved));
  const [index,select]=useState(restored.index),[omit,exclude]=useState<DrawingLoop[]>(restored.omit);
  const outer=loops[index]??loops.find(l=>[...l.sources].some(e=>e.id===source.selected))??loops[0];
  const projections=useViewProfiles(loops,omit,reset,restored.views);
  const single=useMemo(()=>outer?interiorLoops(loops,outer):{holes:[],conflicts:[]},[loops,outer]);
  const chosen=useMemo(()=>batch?loops.filter(l=>!omit.includes(l)):[],[loops,batch,omit]);
  const roles=useMemo(()=>regionRoles(chosen),[chosen]);
  const material=new Map(roles.filter(r=>r.material).map(r=>[r.loop,'Тело '+(loops.indexOf(r.loop)+1)] as const));
  const {holes,conflicts}=multi?projections:batch?{holes:[],conflicts:[]}:single;
  const active=holes.filter(h=>!omit.includes(h));
  const {cuts,fields,invalid,clear}=useCutFields({loops,holes,active,toggle,plane,views:multi?projections.views:undefined,
    initial:restored.cuts,editing:!!target,list:source.list});
  const distance=Number(depth.trim().replace(',','.'));
  const ready=!restored.error&&!invalid&&!!outer&&!!title.trim()&&(!batch||chosen.length>0)&&(multi?!projections.error:Number.isFinite(distance)&&distance>0);
  function reset(){job.current++;set(undefined);warn('');}
  function choose(i:number){if(target)return;reset();clear();projections.clear();select(i);exclude([]);}
  function toggle(h:DrawingLoop){reset();exclude(omit.includes(h)?omit.filter(e=>e!==h):[...omit,h]);}
  async function build(){
    const key=++job.current;
    try{
      work(true);warn('');
      const options={title,distance,plane,direction,centered},base={sheet:c.sheet?.id,thin,bridge};
      const recipe:SolidRecipe=multi?{...base,kind:'views',views:selectedViews(projections.views,cuts)}:
        {...base,kind:'single',profile:selectedProfile({outer:batch?chosen[0]:outer,holes:active},cuts),options,
          regions:batch?selectedRegions(chosen):undefined};
      const part=multi?projectionSolid(title,projections.views,cuts):drawingSolid(outer,active,options,cuts,batch?chosen:undefined);
      serializeCadDocument(part);
      const model=await previewSolid(part);
      if(key===job.current){set({part,model,recipe});ref.current?.scrollTo(0,0);}
    }catch(e){if(key===job.current)warn((e as Error).message);}
    finally{if(key===job.current)work(false);}
  }
  return <dialog ref={ref} className="kd-stamp-dialog kd-solid" aria-label="Создать 3D-деталь" onCancel={close}>
    <header><DocIcon id="draft.toPart" size={22}/><strong>{multi?'Деталь по проекциям':'Элемент выдавливания'}</strong>
      <button aria-label="Закрыть" onClick={close}>×</button></header>
    <div className="kd-solid-main">
      <SolidInspection onSheet={(axis,offset)=>{if(preview&&!busy)onSheet({...preview,axis,offset,target,done:close});}} {...{loops,outer,excluded,cuts,busy,issues,conflicts}} model={preview?.model} part={preview?.part}
        selected={multi?projections.selected:batch?material:undefined} dimensions={batch?'Областей материала '+material.size:projections.dimensions}
        active={batch?chosen.filter(l=>!material.has(l)):active}
        choose={l=>{if(!busy){if(batch||holes.includes(l))toggle(l);else if(multi&&!target)projections.pick(l);else choose(loops.indexOf(l));}}}/>
      <fieldset disabled={busy} onChange={reset}>
        <legend>{source.name} · Параметры</legend>
        {!!targets.length&&<label>Деталь<select aria-label="Связанная деталь" value={target?.id??''}
          onChange={e=>pick(targets.find(t=>t.id===e.target.value))}>
          <option value="">Создать новую</option>
          {targets.map(t=><option key={t.id} value={t.id}>{t.title} · ред. {t.revision}</option>)}
        </select></label>}
        {!target&&<div className="kd-solid-method">
          <button aria-pressed={!multi} onClick={()=>{combine(false);clear();reset();exclude([]);}}>Выдавливание</button>
          <button aria-pressed={multi} onClick={()=>{combine(true);clear();reset();exclude([]);}}>По проекциям</button>
        </div>}
        {!target&&<label>Название детали<input maxLength={120} value={title} onChange={e=>rename(e.target.value)}/></label>}
        {!multi&&loops.length>1&&<label><input type="checkbox" checked={regions} onChange={e=>{
          collect(e.target.checked);clear();exclude([]);reset();
        }}/>Несколько контуров</label>}
        {multi?projections.fields:batch?<details open>
          <summary>Контуры · {chosen.length} из {loops.length}</summary>
          {loops.map((l,i)=><label key={i}><input type="checkbox" checked={chosen.includes(l)} onChange={()=>toggle(l)}/>
            № {i+1} · {size(l)} мм {material.has(l)?' · тело':chosen.includes(l)?' · сквозной вырез':''}</label>)}
        </details>:<label>Внешний контур<select aria-label="Внешний контур" disabled={!outer||!!target} value={loops.indexOf(outer)} onChange={e=>choose(+e.target.value)}>
          {loops.map((l,i)=><option key={i} value={i}>№ {i+1} · {size(l)} мм</option>)}</select></label>}
        <label><input type="checkbox" disabled={!!target} checked={thin} onChange={e=>{include(e.target.checked);choose(-1);}}/>Тонкие и штриховые линии</label>
        {!!gaps.length&&<label><input type="checkbox" disabled={!!target} checked={bridge} onChange={e=>{repair(e.target.checked);choose(-1);}}/>
          Замкнуть зазоры в эскизе ({gaps.length}, до {mm(Math.max(...gaps.map(g=>g.length)))} мм)</label>}
        {fields}
        {!multi&&<><label>Плоскость эскиза<select aria-label="Плоскость эскиза" value={plane} onChange={e=>orient(e.target.value as typeof plane)}>
          <option>XY</option><option>XZ</option><option>YZ</option></select></label>
        <label><input type="checkbox" checked={centered} onChange={e=>center(e.target.checked)}/>Центрировать на начале координат</label>
        <label>Расстояние, мм<input inputMode="decimal" value={depth} aria-invalid={!Number.isFinite(distance)||distance<=0} onChange={e=>change(e.target.value)}/></label>
        <label>Направление<select aria-label="Направление" value={direction} onChange={e=>direct(e.target.value as typeof direction)}>
          <option value="forward">Прямое</option><option value="reverse">Обратное</option><option value="symmetric">Симметрично</option></select></label></>}
        {session&&!target&&<label><input type="checkbox" checked={linked} onChange={e=>connect(e.target.checked)}/>Связать с чертежом</label>}
        <SolidNotice {...{target,session,linked}}/>
      </fieldset>
    </div>
    {(error||restored.error||invalid)&&<div role="alert">{error||restored.error||invalid}</div>}
    <footer>
      <button onClick={close}>Отмена</button>
      {preview?<SolidDestination {...{doc,session,linked,busy,work,warn,reset,target}} part={preview.part} recipe={preview.recipe}/>:
        <button className="primary" disabled={busy||!ready} onClick={build}>{busy?'Построение…':'Построить 3D'}</button>}
    </footer>
  </dialog>;
}
