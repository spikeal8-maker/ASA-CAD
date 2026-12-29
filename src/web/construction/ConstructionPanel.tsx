import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ruleSlots} from '../../contracts/construction/hardware';
import {RecipeSelector} from './RecipeSelector';
import {ConstructionHeader} from './ConstructionHeader';
import {modelTools} from '../../contracts/construction/model';
import {meshSource} from '../fusion/FusionMeshExport';
import {formats} from '../../contracts/construction/files';
import {images} from '../../contracts/construction/images';
import {ConstructionFields,hints} from './ConstructionFields';
import {checkImage} from './ImageMesh';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {profilePaths} from '../viewport/FinishedProfilePaths';
import {xyz,Values} from '../../contracts/construction/geometry';
import {jointFields} from '../../contracts/construction/metalJoints';
import {construct,makesBody,constructionTools,type Construction,type ConstructionChange} from '../../contracts/construction';
import {objectsOf} from '../../contracts/objects';
import type {CadApplication} from '../../contracts/application';
import type {CadSketchId} from '../../contracts/ids';
import type {CadPartDocument} from '../../contracts/document';
import type {PartSketchWorkspace} from '../PartCadUiActionCatalogTypes';
import type {Preview} from './ConstructionView';
import {pickMode,readPick,sourceValue} from './values';
import './panel.css';

type Props={app:CadApplication;part:CadPartDocument;workspace:PartSketchWorkspace;tool:string;show(p:Preview):void;close():void};
const errorText=(e:unknown)=>e instanceof Error?e.message:'Проверьте параметры';
export function ConstructionPanel({app,part,workspace:w,tool,show,close}:Props){
  const sketch=w.activeWorkspace==='sketch'?w.sketch:null;
  const list=useMemo(()=>part.constructions?.filter(c=>c.sketchId===sketch?.id),[part.constructions,sketch?.id]);
  const [selected,select]=useState<Construction|undefined>(()=>tool==='placeDimensions'?
    part.constructions?.find(o=>o.tool==='dimensions'||o.tool===tool):undefined);
  const model=useMemo(()=>meshSource()?.model,[part,part.bodies]);
  const key=selected?.tool??tool,def=constructionTools[key];
  const [raw,set]=useState<string[]>(()=>selected?.values??def.fields.map(f=>f[2]));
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
    set(item?.values??constructionTools[tool].fields.map(f=>f[2]));warn('');
  }
  function update(i:number,s:string){warn('');set(prev=>prev.map((v,j)=>j===i?s:v));}
  const draft=useMemo(()=>{
    try{
      if(Object.hasOwn(modelTools,key)&&!model)throw Error('Покажите тело и дождитесь перестроения');
      let values=raw;
      if(partner&&key==='joinBend'){
        const objects=objectsOf(part);
        const a=objects?.find(o=>o.id===stock),b=objects?.find(o=>o.id===partner);
        if(!a||!b||a===b)throw Error('Выберите полку XY и полку YZ с одинаковой шириной.');
        const fields=new Values(raw);
        values=jointFields(a,b,fields.pos(3),fields.n(7));
      }
      const geometry=construct(key,values,model);
      if(geometry.image)checkImage(geometry.image,part,sketch,model);
      return {geometry,values};}catch(e){return {message:errorText(e)};}
  },[key,raw,model,sketch,stock,partner,part]);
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
  const hasPath=def.fields.some(([,kind])=>kind==='path');
  const profiles=useMemo(()=>!hasPath?[]:(sketch?[sketch]:part.sketches).flatMap(source=>{
    const g=profilePaths(part,sketch?{...source,support:'XY'}:source,model??null);
    return (g?.paths??[]).flatMap((line,i)=>line.length>1&&line.length<=128?
      [{name:source.name+' · '+(i+1),value:line.map(xyz).join('; ')}]:[]);
  }),[hasPath,part,part.sketches,part.constructions,sketch,model]);
  const options=useMemo(()=>{
    const kinds=new Set(def.fields.map(([,kind])=>kind).filter(k=>!!hints[k]&&k!=='circle'));
    const byKind=new Map(Array.from(kinds,k=>[k,[] as {item:Construction;value:string}[]]));
    if(kinds.size)for(const item of list??[]){
      if(item.tool in images||item.tool in ruleSlots||item.tool in modelTools)continue;
      const g=construct(item.tool,item.values);
      for(const [kind,rows] of byKind){
        const value=sourceValue(g,kind);
        if(value)rows.push({item,value});
      }
    }
    return def.fields.map(([,kind])=>byKind.get(kind)??[]);
  },[def,list]);
  const rules=list?.filter(o=>ruleSlots[o.tool]?.[key]);
  const blocked=busy||!draft.geometry||!name.trim()||target!==undefined;
  return <form className="cad-construction" role="dialog" aria-label={def.title} onKeyDown={e=>e.stopPropagation()}
    onSubmit={e=>{e.preventDefault();if(!blocked)void commit(selected?{op:'edit',item:{...selected,name,values:raw}}:
      {op:'create',sketchId:sketch?.id,tool:key,name,values:draft.values??raw,target:stock,partner});}}>
    <ConstructionHeader title={def.title} busy={busy} close={close}/>
    <div className="construct-fields">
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
      <ConstructionFields tool={key} {...{def,raw,draft,profiles,options,update,lock,warn,busy,target,partner}}
        canPick={!sketch&&part.bodies.length>0} begin={i=>{
          stop();if(i!==target){pick(i);w.beginPartSelection(pickMode(def.fields[i][1]));}
        }}/>
      <details><summary>Имя и опоры</summary>
        <input aria-label="Имя построения" value={name} onChange={e=>rename(e.target.value)} maxLength={96}/>
        <small>Выбор переносит текущие координаты в мм. Изменения исходной грани их не обновляют.</small>
      </details>
      {selected&&<div className="construct-actions">
        <button type="button" disabled={busy} onClick={()=>commit({op:'edit',item:{...selected,hidden:!selected.hidden}})}>{selected.hidden?'Показать':'Скрыть'}</button>
        <button type="button" disabled={busy} onClick={()=>commit({op:'delete',id:selected.id})}>Удалить</button>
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
