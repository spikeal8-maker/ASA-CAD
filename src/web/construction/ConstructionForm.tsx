import type {ConstructionProps} from './ConstructionPanel';
import {useConstructionDraft,errorText} from './useConstructionDraft';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ruleSlots} from '../../contracts/construction/hardware';
import {RecipeSelector} from './RecipeSelector';
import {ConstructionHeader} from './ConstructionHeader';
import {modelTools} from '../../contracts/construction/model';
import {meshSource} from '../fusion/FusionMeshExport';
import {formats} from '../../contracts/construction/files';
import {images} from '../../contracts/construction/images';
import {ConstructionFields} from './ConstructionFields';
import {useConstructionSources} from './useConstructionSources';
import {ShellActions} from './ShellActions';
import {shellMembers} from '../../contracts/construction/seam';
import {SurfaceFields,surfaceFields} from './SurfaceFields';
import {bodySections} from '../../contracts/construction/sectionBody';
import {initialValues,smoothValues} from '../../contracts/construction/parametric';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {makesBody,constructionTools,type Construction,type ConstructionChange} from '../../contracts/construction';
import {objectsOf} from '../../contracts/objects';
import type {CadSketchId} from '../../contracts/ids';
import {pickMode,readPick} from './values';
export function ConstructionForm({app,part,workspace:w,tool,show,close,modify}:ConstructionProps&{modify?():void}){
  const sketch=w.activeWorkspace==='sketch'?w.sketch:null;
  const list=useMemo(()=>part.constructions?.filter(c=>c.sketchId===sketch?.id),[part.constructions,sketch?.id]);
  const [selected,select]=useState<Construction|undefined>(()=>tool==='placeDimensions'?
    part.constructions?.find(o=>o.tool==='dimensions'||o.tool===tool):undefined);
  const model=useMemo(()=>meshSource()?.model,[part,part.bodies]);
  const key=selected?.tool??tool;
  const mate=useMemo(()=>selected?.shellMate&&list?.includes(selected)?shellMembers(list,selected).slice(1):undefined,[selected,list]);
  const defaults=()=>initialValues(tool,constructionTools[tool].fields.map(f=>f[2]));
  const [raw,set]=useState<string[]>(()=>selected?.values??defaults());
  const count=bodySections(key)?raw.length:smoothValues(key,raw)?raw.length-2:0;
  const def=useMemo(()=>surfaceFields(key,constructionTools[key],count),[key,count]);
  const [name,rename]=useState(selected?.name??def.title);
  const [error,warn]=useState('');
  const [stock,chooseStock]=useState('');
  const [partner,pair]=useState('');
  const [busy,lock]=useState(false);
  const [target,pick]=useState<number>();
  const token=useRef(0);
  const stop=()=>{token.current++;pick(undefined);w.clearTransientSelection();};
  function open(item?:Construction){
    stop();chooseStock('');pair('');select(item);rename(item?.name??constructionTools[tool].title);
    set(item?.values??defaults());warn('');
  }
  const change=(v:string[])=>{stop();set(v);warn('');};
  function update(i:number,s:string){warn('');set(prev=>prev.map((v,j)=>j===i?s:v));}
  const draft=useConstructionDraft(key,raw,model,sketch,stock,partner,part,mate,selected);
  useEffect(()=>{
    show(draft.geometry?{geometry:draft.geometry,tool:key,id:selected?.id}:null);
  },[draft,key,selected,show]);
  useEffect(()=>()=>{token.current++;w.clearTransientSelection();},[part]);
  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'&&!busy){e.preventDefault();e.stopPropagation();target!==undefined?stop():close();}
    }
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  });
  const point=w.selectedPick;
  useEffect(()=>{
    if(!point||target===undefined)return;
    const i=target,session=++token.current;
    const kind=def.fields[i][1];
    readPick(part,point,kind).then(s=>{
      if(session!==token.current)return;
      update(i,kind==='path'&&raw[i]?raw[i]+'; '+s:s);stop();
    }).catch(e=>{if(session===token.current){warn(errorText(e));stop();}});
  },[point,target]);
  async function commit(change:ConstructionChange){
    if(busy||app.getDocument()!==part)return;
    if(selected&&!part.constructions?.includes(selected)){warn('Построение изменилось. Выберите его заново');return;}
    stop();lock(true);warn('');
    try{
      if(change.op!=='sketch'){
        if(await commitPartEdit(app,part,{id:'feature.construction',payload:change}))close();
        return;
      }
      const result=await app.execute({id:'feature.construction',payload:change});
      if(!result.ok)throw Error(result.error?.message??'Построение не выполнено');
      if(app.getDocument()!==part)return;
      if(change.op==='sketch')w.enterSketch(result.createdIds![0] as CadSketchId);
      close();
    }catch(e){warn(errorText(e));}finally{lock(false);}
  }
  const {profiles,options}=useConstructionSources(def,part,sketch,list,model);
  const rules=list?.filter(o=>ruleSlots[o.tool]?.[key]);
  const blocked=busy||!draft.geometry||!name.trim()||target!==undefined;
  return <form className="cad-construction" role="dialog" aria-label={def.title} onKeyDown={e=>e.stopPropagation()}
    onSubmit={e=>{e.preventDefault();if(!blocked)void commit(selected?{op:'edit',item:{...selected,name,values:raw}}:
      {op:'create',sketchId:sketch?.id,tool:key,name,values:draft.values??raw,target:stock,partner});}}>
    <ConstructionHeader title={def.title} busy={busy} close={close}/>
    <div className="construct-fields">
      {modify&&!selected&&<button type="button" disabled={busy} onClick={modify}>Обработать гладкую поверхность</button>}
      {selected?.link&&<button type="button" disabled={busy} onClick={()=>{
        const item={...selected};delete item.link;void commit({op:'edit',item});
      }}>Разорвать связь кривой</button>}
      {sketch&&<small>Координаты в эскизе. Используйте X Y 0 для точек на плоскости.</small>}
      {!!list?.length&&<select disabled={busy} aria-label="Сохранённые построения" value={selected?.id??''}
        onChange={e=>open(part.constructions?.find(o=>o.id===e.target.value))}>
        <option value="">＋ {constructionTools[tool].title}</option>
        {list.map((o,i)=><option key={o.id} value={o.id}>{i+1}. {o.name}{o.hidden?' · скрыто':''}</option>)}
      </select>}
      {Object.hasOwn(ruleSlots,key)&&<>
        <label htmlFor="rule-name">Имя правила</label>
        <input id="rule-name" maxLength={96} value={name} onChange={e=>rename(e.target.value)}/>
        <small>Правило доступно в параметрах операций этой детали. Сделанные раньше фигуры не изменятся.</small>
      </>}
      {!!rules?.length&&<select value="" aria-label="Загрузить правило" onChange={e=>{
        const item=rules.find(o=>o.id===e.target.value);if(!item)return;
        ruleSlots[item.tool][key].forEach((i,j)=>{if(i>=0)update(i,item.values[j]);});
      }}>
        <option value="">Загрузить правило…</option>
        {rules.map(r=><option key={r.id} value={r.id}>{r.name} · {r.values.join(' / ')}</option>)}
      </select>}
      {makesBody(key)&&!key.startsWith('cut')&&<RecipeSelector update={update} key={key} tool={key} part={part}
        onChange={(id,v,title,other)=>{stop();chooseStock(id);pair(other??'');set(v);rename(title);warn('');}}/>}
      {key.startsWith('cut')&&<select aria-label="Исходное тело" value={stock} onChange={e=>chooseStock(e.target.value)}>
        <option value="">Тело для выреза</option>
        {objectsOf(part)?.filter(o=>!o.locked&&!o.hidden&&!o.shape?.cut).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
      </select>}
      {Object.hasOwn(modelTools,key)&&<small>{key==='outlineBody'?'Контур по треугольникам модели':'Габаритные размеры X, Y, Z'} обновляется после перестроения.</small>}
      {makesBody(key)&&<small>Гранёное тело. Параметры можно снова открыть этой командой. Размеры и положение доступны в ASA 3D.</small>}
      <SurfaceFields key={'surface:'+(selected?.id??tool)} tool={key} raw={raw} geometry={draft.geometry} change={change} busy={busy} other={mate}/>
      {selected&&mate&&draft.shell&&<ShellActions key={'shell:'+selected.id} {...{app,part,selected,mate,raw,busy,lock,close}}
        topology={draft.shell}/>}
      <ConstructionFields tool={key} {...{def,raw,draft,profiles,options,update,lock,warn,busy,target,partner,change}}
        canPick={!sketch&&part.bodies.length>0} begin={i=>{
          stop();if(i!==target){pick(i);w.beginPartSelection(pickMode(def.fields[i][1]));}
        }}/>
      <details><summary>Имя и опоры</summary>
        <input aria-label="Имя построения" value={name} onChange={e=>rename(e.target.value)} maxLength={96}/>
        <small>Выбор переносит текущие координаты в мм. Изменения исходной грани их не обновляют.</small>
      </details>
      {selected&&<div className="construct-actions">
        <button type="button" disabled={busy} onClick={()=>commit({op:'edit',item:{...selected,hidden:!selected.hidden}})}>{selected.hidden?'Показать':'Скрыть'}{mate?' оболочку':''}</button>
        {!mate&&<button type="button" disabled={busy} onClick={()=>commit({op:'delete',id:selected.id})}>Удалить</button>}
        {draft.geometry?.plane&&<button type="button" disabled={busy||raw!==selected.values||name!==selected.name}
          onClick={()=>commit({op:'sketch',id:selected.id})}>Эскиз на плоскости</button>}
      </div>}
    </div>
    {(error||(draft.message&&((!formats[key]&&!Object.hasOwn(images,key))||raw[0])))&&<div role="alert">{error||draft.message}</div>}
    {target!==undefined&&<small>Выберите {pickMode(def.fields[target][1])==='face'?'грань':'ребро'} на модели</small>}
    <footer><button type="button" onClick={close} disabled={busy}>Отмена</button>
      <button type="submit" disabled={blocked}>{selected||stock&&!key.startsWith('cut')?'Применить':'Создать'}</button></footer>
  </form>;
}
