import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createCadId } from '../../../contracts/ids';
import { sectionAnchor } from '../../../application/DrawingSolidRecipe';
import { previewSolid } from '../../../browser/projectDrawing';
import { sameSolid } from '../../../host/LocalDrawingLinks';
import { sectionPlanes } from '../../../application/meshSection';
import { checkedSection, type SectionLayout } from '../../../contracts/sheetSection';
import type { CadPartDocument } from '../../../contracts/document';
import type { CadRenderModel } from '../../../contracts/render';
import type { DraftEntity } from '../../../contracts/drafting';
import type { Props } from './SheetSections';
import { sections } from './SectionPreview';
import { SectionPlacement, usePlacement } from './SectionPlacement';
import { paperFor, replaceSections, savedPart, sectionItems } from './sectionLinks';

export function SectionEditor({c,local,app,seed,current,views,close}:Props&{current?:DraftEntity;views:DraftEntity[]}){
  const prior=current?.sectionView,group=current?.sectionKey??'';
  const [{owner,doc,parts}]=useState(()=>({owner:local?.session.active??'',doc:app.getDocument(),
    parts:local?.projects().filter(p=>p.kind==='part'&&!p.legacy)??[]}));
  const paper=paperFor(c),s=paper.scale;
  const [id,choose]=useState(seed?.target?.id??prior?.part?.id??(seed?'':parts[0]?.id??''));
  const part=parts.find(p=>p.id===id);
  const [sources]=useState(()=>local&&(doc.kind==='fragment'||doc.kind==='drawing')?local.session.associated(doc,c.sheet?.id):[]);
  const recipe=seed?.recipe??sources.find(p=>p.id===id)?.link.recipe;
  const [link,connect]=useState(!!id);
  const [busy,work]=useState(false),[error,warn]=useState('');
  const [built,set]=useState<{part:CadPartDocument;model:CadRenderModel}|undefined>(seed);
  const [plan,change]=useState<SectionLayout>(()=>{
    const letter=[...'АБВГДЕЖЗИКЛМНПРСТУФХЦЧШЩ'].find(l=>!views.some(v=>v.sectionView?.layout?.letter===l))??'А';
    const blank=!c.list.length;
    return prior?.layout??{axis:seed?.axis??2,offset:seed?.offset??5,letter,
      origin:blank?[Math.round(paper.width*(paper.width<250 ? .78 : .7)/s),Math.round(paper.height*.64/s)]:[64/s,36/s],
      reference:blank||recipe?.kind==='views',hatch:true,flip:false,angle:45,pitch:3};
  });
  const [raw,edit]=useState<Record<string,string>>({});
  const op=useRef(0);
  useLayoutEffect(()=>()=>{op.current++;},[]);
  const anchor=useMemo(()=>{
    try{return sectionAnchor(recipe,c.list,plan.axis);}catch{return;}
  },[recipe,c.list,plan.axis]);
  const [useOriginal,reuse]=useState(prior?!!prior.layout.anchor:true);
  const layout=useMemo(()=>({...plan,anchor:plan.reference&&useOriginal?anchor:undefined}),[plan,useOriginal,anchor]);
  const {items,warning}=usePlacement(c,built?.model,layout);
  const options=useMemo(()=>built?sections(built.model,built.part):[],[built]);
  const patch=(data:Partial<SectionLayout>)=>{change({...plan,...data});warn('');};
  const field=(title:string,key:'x'|'y'|'pitch'|'angle'|'offset')=>{
    const v=key==='x'?plan.origin[0]:key==='y'?plan.origin[1]:plan[key];
    return <label>{title}<input inputMode="decimal" value={raw[key]??String(+v.toFixed(5)).replace('.',',')}
      onChange={e=>{
        const text=e.target.value,n=text.trim()?Number(text.trim().replace(',','.')):NaN;
        edit({...raw,[key]:text});
        patch(key==='x'?{origin:[n,plan.origin[1]]}:key==='y'?{origin:[plan.origin[0],n]}:{[key]:n});
      }}/></label>;
  };
  const duplicate=views.some(v=>v.sectionKey!==group&&v.sectionView?.layout?.letter===plan.letter);
  const failed=error||(duplicate?'Такое обозначение уже есть на листе.':warning);
  const unavailable=!seed&&!part;
  async function submit(deleting=false,explode=false){
    const job=++op.current;
    try{
      work(true);warn('');
      const old=group?checkedSection(c.list,group).group:[];
      if(!deleting&&!built&&part&&local){
        const source=await savedPart(local,part);
        const model=await previewSolid(source);
        if(job===op.current)set({part:source,model});
        return;
      }
      const ref={id:'',documentId:'',revision:0};
      if(!deleting&&link&&local){
        if(!part||!built)throw Error('Выберите сохранённую деталь.');
        const source=await savedPart(local,part);
        if(!sameSolid(source,built.part))throw Error('Модель изменена. Сначала обновите деталь или снимите флажок связи.');
        ref.id=part.id;ref.documentId=part.documentId;ref.revision=part.revision;
      }
      if(job!==op.current||app.getDocument()!==doc||owner!==(local?.session.active??''))throw Error('Лист изменился. Откройте сечение заново.');
      if(!deleting&&(!items||duplicate))throw Error('Проверьте параметры сечения.');
      const add=explode?old.map(({id,sectionKey,sectionView,...g})=>g):deleting?[]:sectionItems(items!,current?current.layer:c.layer,group||createCadId('section'),
        {layout,part:ref,owner,scale:s});
      await replaceSections(app,c,old,add);
      if(job===op.current){c.start();close();seed?.done();}
    }catch(e){if(job===op.current)warn((e as Error).message);}
    finally{if(job===op.current)work(false);}
  }
  if(!local&&current)return <div>
    <p style={{padding:18}}>В этом проекте доступна геометрия листа. Чтобы редактировать линии по отдельности, разрушьте сечение.</p>
    {error&&<p role="alert">{error}</p>}
    <footer><button disabled={busy} onClick={()=>void submit(true,true)}>Разрушить сечение</button>
      <button disabled={busy} onClick={()=>void submit(true)}>Удалить сечение</button>
      <button onClick={close}>Отмена</button></footer>
  </div>;
  return <form onSubmit={e=>{e.preventDefault();void submit();}}>
    <div className="kd-section-controls">
      <fieldset disabled={busy}>
        {seed?<b>{seed.part.title}</b>:<label>Деталь<select value={id} onChange={e=>{
          choose(e.target.value);set(undefined);connect(true);warn('');
        }}>
          {!part&&<option value={id}>Выберите деталь</option>}
          {parts.map(p=><option key={p.id} value={p.id}>{p.title} · ред. {p.revision}</option>)}
        </select></label>}
        {unavailable&&<p>Выберите сохранённую деталь в этом браузере или постройте её командой 3D.</p>}
        {part&&<label><input type="checkbox" checked={link} onChange={e=>{connect(e.target.checked);warn('');}}/>Связать с деталью</label>}
        <small>{link&&part?'При открытии и после сохранения чертежа сечение обновится из местной детали.':'Независимая копия. Для перестроения потребуется снова выбрать деталь.'}</small>
        <div>
          <label>Плоскость<select value={plan.axis} onChange={e=>patch({axis:+e.target.value as 0|1|2})}>
            {sectionPlanes.map((p,i)=><option value={i} key={p}>{p}</option>)}</select></label>
          {field('XYZ'[plan.axis]+' сечения, мм','offset')}
        </div>
        {!!options.length&&<label>Быстрый выбор<select value="" onChange={e=>{
          const sel=options[+e.target.value];
          const {offset,...rest}=raw;edit(rest);patch({axis:sel.axis,offset:sel.value});
        }}>
          <option value="" disabled>По центру или отверстию</option>
          {options.map((p,i)=><option value={i} key={i}>{p.name}</option>)}
        </select></label>}
        <div>{field('Центр X, мм','x')}{field('Центр Y, мм','y')}</div>
        <label>Обозначение<input maxLength={2} value={plan.letter} onChange={e=>patch({letter:e.target.value.toUpperCase()})}/></label>
        <label><input type="checkbox" checked={plan.reference} onChange={e=>patch({reference:e.target.checked})}/>Линия сечения и стрелки</label>
        {plan.reference&&<small>{layout.anchor?'На исходном виде '+(plan.axis===1?'сверху':'спереди')+'.':'Добавится отдельный вид слева. Показаны все рёбра модели.'}</small>}
        {plan.reference&&anchor&&<label><input type="checkbox" checked={useOriginal} onChange={e=>reuse(e.target.checked)}/>На исходной проекции</label>}
        <label><input type="checkbox" checked={plan.flip} onChange={e=>patch({flip:e.target.checked})}/>Обратить направление взгляда</label>
        <label><input type="checkbox" checked={plan.hatch} onChange={e=>patch({hatch:e.target.checked})}/>Штриховка</label>
        {plan.hatch&&<div>{field('Угол, °','angle')}{field('Шаг, мм','pitch')}</div>}
        {current&&<button type="button" onClick={()=>void submit(true,true)}>Разрушить сечение</button>}
      </fieldset>
      <SectionPlacement {...{c,items,group}} move={origin=>{const {x,y,...rest}=raw;edit(rest);patch({origin});}}/>
    </div>
    {failed&&<p role="alert">{failed}</p>}
    <footer>
      {current&&<button type="button" disabled={busy} onClick={()=>void submit(true)}>Удалить сечение</button>}
      <button type="button" onClick={close}>Отмена</button>
      <button className="kd-accept" disabled={busy||unavailable||duplicate||!!built&&!items}>
        {busy?'Построение…':!built?'Построить вид':current?'Перестроить':'Вставить на лист'}</button>
    </footer>
  </form>;
}
