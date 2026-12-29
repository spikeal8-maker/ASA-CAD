import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {capture,designTable,drivers,resolveRules,type Rule,type Variant} from '../../contracts/configurations';
import {objectsOf} from '../../contracts/objects';
import type {EditContext} from './SelectionContext';
import {nativeLabel} from './liveActions';

const number=(n:number)=>Number.isFinite(n)?n:'';
function suggest(rows:Variant[]){
  let i=rows.length+1;
  while(rows.some(row=>row.name==='Вариант '+i))i++;
  return 'Вариант '+i;
}
export function ConfigurationDialog({context:c,close}:{context:EditContext;close:()=>void}){
  const node=useRef<HTMLDialogElement>(null);
  const title=nativeLabel(c.id),part=c.part;
  const fields=useMemo(()=>drivers(part),[part]);
  const initial=useMemo(()=>designTable(part),[part]);
  const [rows,set]=useState(()=>c.mode==='newConfig'||!initial.rows.length?
    [...initial.rows,capture(fields,suggest(initial.rows))]:initial.rows);
  const [index,focus]=useState(c.mode==='newConfig'?rows.length-1:0);
  const [rules,change]=useState(initial.rules);
  const [rulesOpen,show]=useState(c.mode==='rules');
  const [busy,working]=useState(false),[error,fail]=useState('');
  const current=rows[index];
  const replace=(patch:Partial<Variant>)=>set(rows.map((item,k)=>k===index?{...item,...patch}:item));
  const rule=(i:number,patch:Partial<Rule>)=>change(rules.map((r,j)=>i===j?{...r,...patch}:r));
  const computed=useMemo(()=>{
    try{return {data:current?resolveRules(current,rules):undefined};}
    catch(e){return {message:e instanceof Error?e.message:'Ошибка условия'};}
  },[current,rules]);
  useLayoutEffect(()=>{
    const dialog=node.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const submit=async(activate:boolean)=>{
    if(busy)return;
    working(true);fail('');
    try{
      if(c.items.length&&objectsOf(part)!==c.items)throw Error('Документ изменился. Откройте операцию заново');
      const payload={table:{rows,rules},...activate&&{activate:index}};
      if(!await commitPartEdit(c.app,part,{id:'feature.configure',payload}))throw Error('Документ был заменён');
      close();
    }catch(error){fail(error instanceof Error?error.message:'Не удалось сохранить конфигурации');working(false);}
  };
  const options=fields.map(d=><option key={d.id} value={d.id}>{d.name}</option>);
  return <dialog ref={node} className="fusion-body-dialog" data-edit-selection={c.id} aria-label={title}
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={e=>{e.preventDefault();void submit(!!current);}}>
      <header>{title}</header>
      <div className="fb-fields"><fieldset disabled={busy}>
        <div className="fb-row">
          <label>Конфигурация<select value={index} disabled={!current} onChange={e=>focus(Number(e.target.value))}>
            {rows.map((row,i)=><option value={i} key={i}>{row.name}</option>)}
          </select></label>
          <button type="button" disabled={rows.length>=32} onClick={()=>{
            focus(rows.length);set([...rows,capture(fields,suggest(rows))]);
          }}>Добавить</button>
          <button type="button" disabled={!current} onClick={()=>{
            set(rows.filter((_,k)=>k!==index));focus(Math.max(0,index-1));
          }}>Убрать</button>
        </div>
        {current&&<label>Название варианта<input required value={current.name} maxLength={96}
          onChange={e=>replace({name:e.target.value})}/></label>}
        <div className="fb-row">
          <button type="button" disabled={!rulesOpen} onClick={()=>show(false)}>Параметры</button>
          <button type="button" disabled={rulesOpen} onClick={()=>show(true)}>Правила · {rules.length}</button>
        </div>
        {!fields.length&&<p>Для настройки нужны отдельные исходные фигуры или операции с числовыми параметрами.</p>}
        {rulesOpen?<><p>Условия рассчитываются при применении варианта. Зависимые поля закреплены.</p>
          {rules.map((r,i)=><div key={i} className="fc-rule">
            <label>Если<select value={r.from} onChange={e=>rule(i,{from:e.target.value})}>{options}</select></label>
            <div className="fb-row">
              <label>Условие<select value={r.operator} onChange={e=>rule(i,{operator:e.target.value as Rule['operator']})}>
                {['<','=','>'].map(op=><option key={op}>{op}</option>)}
              </select></label>
              <label>Порог<input required type="number" step="any" value={number(r.threshold)}
                onChange={e=>rule(i,{threshold:e.target.valueAsNumber})}/></label>
            </div>
            <label>То изменить<select value={r.to} onChange={e=>rule(i,{to:e.target.value})}>{options}</select></label>
            <label>Задать значение<input required type="number" step="any" value={number(r.value)}
              onChange={e=>rule(i,{value:e.target.valueAsNumber})}/></label>
            <div className="fb-row">
              <label className="fb-check"><input type="checkbox" checked={r.enabled}
                onChange={e=>rule(i,{enabled:e.target.checked})}/>Включено</label>
              <button type="button" onClick={()=>change(rules.filter((_,k)=>i!==k))}>Убрать правило</button>
            </div>
          </div>)}
          <button type="button" disabled={fields.length<2||rules.length>=64} onClick={()=>{
            change([...rules,{from:fields[0].id,to:fields[1].id,enabled:true,operator:'>',threshold:fields[0].value,value:fields[1].value}]);
          }}>Добавить правило</button></>:current&&<>
          <button type="button" onClick={()=>replace(capture(fields,current.name))}>Снять текущие размеры</button>
          <div className="fc-grid">
            <b>Параметр</b><b>Деталь</b><b>Вариант</b>
            {fields.map(d=>{
              const driven=computed.data?.driven.has(d.id);
              return <label key={d.id}>
                <span>{d.name}, {d.angle?'°':part.units}</span><span>{Number(d.value.toFixed(5))}</span>
                <input type="number" step="any" aria-label={d.name} readOnly={driven} required
                  value={number(computed.data?.values[d.id]??current.values[d.id])}
                  onChange={e=>replace({values:{...current.values,[d.id]:e.target.valueAsNumber}})}/>
              </label>;
            })}
          </div>
        </>}
        {computed.message&&<p role="alert">{computed.message}</p>}
        {error&&<p role="alert">{error}</p>}
      </fieldset></div>
      <footer>
        <button type="submit" disabled={busy||!current||!fields.length}>Применить</button>
        <button type="button" disabled={busy} onClick={()=>void submit(false)}>Сохранить</button>
        <button type="button" disabled={busy} onClick={close}>Отмена</button>
      </footer>
    </form>
  </dialog>;
}
