import type { Block } from '../../contracts/objects';
import { GroupMembers } from './GroupMembers';
import { pivot } from './arrange';
import { useEffect,useState } from 'react';
import { ToolIcon, type Icon } from './ToolIcon';
import { Swatches } from './Inspector';
import { TransformPanel } from './TransformPanel';
import type { Objects } from './useObjects';
import './objects.css';

interface Props {o:Objects; busy:boolean;edit(member?:Block):void}

export function ObjectBar({o,busy,edit}:Props){
  const many=o.chosen.length>1&&o.allowed;
  const combine=()=>o.group('union');
  useEffect(()=>{
    function handle(e:KeyboardEvent){
      if(busy||e.defaultPrevented||e.isComposing||e.altKey||document.querySelector('dialog[open]')||
        (e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable]')))return;
      const ctrl=e.ctrlKey||e.metaKey;
      const actions:Record<string,()=>void>=ctrl?{
        KeyC:o.copyTo,KeyV:o.paste,KeyA:o.selectAll,KeyD:()=>o.copy(),KeyG:e.shiftKey?o.ungroup:combine,KeyB:()=>o.group('group'),KeyI:()=>o.group('common')
      }:{Escape:()=>o.pick(),Delete:o.remove,Backspace:o.remove,KeyD:o.drop,KeyH:o.hide,
        ArrowUp:()=>o.move({y:1}),ArrowDown:()=>o.move({y:-1}),ArrowLeft:()=>o.move({x:-1}),ArrowRight:()=>o.move({x:1})};
      if(actions[e.code]){
        e.preventDefault();
        if(!e.repeat)actions[e.code]();
      }
    }
    window.addEventListener('keydown',handle);
    return ()=>window.removeEventListener('keydown',handle);
  });
  function button(icon:Icon,label:string,action:()=>void,allow=true,pressed?:boolean){
    return <button aria-label={label} title={label} aria-pressed={pressed} disabled={busy||!allow}
      data-command-id="feature.objects" onClick={action}><ToolIcon name={icon}/></button>;
  }
  return <>
    {button('list','Список объектов',()=>{o.tab('move');o.open(!o.panel);},true,o.panel)}
    {button('multi','Выбор нескольких',()=>o.multiple(!o.multi),true,o.multi)}
    {button('edit','Изменить фигуру',()=>edit(),!!o.one&&o.allowed)}
    {button('copy','Копировать',o.copyTo,!!o.chosen.length)}
    {button('paste','Вставить',o.paste,o.clipboard)}
    {button('duplicate','Дублировать',()=>o.copy(),o.allowed)}
    {button('trash','Удалить объекты',o.remove,o.allowed)}
    <hr/>
    {button('group','Сгруппировать',()=>o.group('group'),many)}
    {button('union','Слияние',combine,many)}
    {button('common','Пересечение',()=>o.group('common'),many)}
    {button('apart','Разгруппировать',o.ungroup,!!o.one?.children&&o.allowed)}
    {button('align','Выровнять',()=>{o.open(true);o.tab('align');},many)}
    {button('array','Создать массив',()=>{o.open(true);o.tab('array');},o.allowed)}
    {button('down','Опустить на плоскость',o.drop,o.allowed)}
  </>;
}

export function ObjectPanel({o,busy,edit}:Props){
  const {one,chosen,items}=o;
  const [expanded,expand]=useState(false);
  return <section className="a3-inspector a3-objects" data-compact={!!one?.shape&&!expanded&&o.page==='move'}>
    <header>{one?.shape&&<button className="a3-more" type="button" aria-expanded={expanded}
      onClick={()=>expand(!expanded)} title={expanded?'Сократить панель':'Развернуть свойства'}>
      <ToolIcon name="show"/></button>}{one?.name??'Выбрано · '+chosen.length}
      {one&&<div className="a3-quick">
        <button title={o.locked?'Снять блокировку':'Блокировка'} disabled={busy} onClick={o.lock}>
          <ToolIcon name={o.locked?'lock':'unlock'}/></button>
        <button title="Скрыть выделение" disabled={!o.allowed} onClick={o.hide}><ToolIcon name="hideBody"/></button>
      </div>}
      <button aria-label="Свернуть объекты" onClick={()=>o.open(false)}><ToolIcon name="close"/></button>
    </header>
    {o.page==='members'&&one?.children?<GroupMembers o={o} group={one} edit={edit}
      disabled={!o.allowed} back={()=>o.tab('move')}/>:<fieldset disabled={busy}>
      {one&&<div className="a3-appearance">
        {one.shape?<div className="a3-kind">
          <button disabled={!o.allowed} aria-pressed={!one.shape.cut} onClick={()=>o.kind(false)}>
            <i style={{background:one.color}}/>Тело</button>
          <button disabled={!o.allowed} aria-pressed={one.shape.cut} onClick={()=>o.kind(true)}>
            <i className="a3-stripe"/>Отверстие</button>
        </div>:one.pattern?<button onClick={()=>o.tab('array')}>Связанный массив · {one.pattern.count}</button>:<>
          <small>Тип группы</small><div className="a3-row">
          {(['group','union','common'] as const).map((mode,k)=>{
            const label=['Группа','Слияние','Пересечение'][k];
            return <button key={mode} aria-label={'Тип группы · '+label} title={label} disabled={!o.allowed}
              aria-pressed={one.mode===mode} onClick={()=>o.combine(mode)}><ToolIcon name={mode}/>{label}</button>;
          })}</div></>}
      </div>}
      <div className="a3-row a3-selection-buttons">
        <button onClick={o.selectAll}>Все</button>
        <button onClick={()=>{o.pick();o.open(true);}}>Снять выбор</button>
        {items.some(c=>c.hidden)&&<button onClick={o.reveal}>Показать</button>}
      </div>
      {one?.note&&<p className="a3-comment">{one.note}</p>}
      <div className="a3-tree" aria-label="Состав модели">
        {!items.length&&<p>Выберите первую фигуру в каталоге</p>}
        {items.map(c=><button key={c.id} title={c.name} aria-label={'Выбрать · '+c.name}
          aria-pressed={chosen.includes(c)} onClick={()=>{o.pick(c.id,true);o.open(true);}}>
          <i style={{backgroundColor:c.color}} className={c.shape?.cut?'a3-stripe':''}/>
          <span>{c.name}</span>{c.children&&<small>{c.children.length}</small>}
          {c.locked&&<small>Замок</small>}{c.hidden&&<small>Скрыт</small>}
        </button>)}
      </div>
      {!!chosen.length&&<>
        {one?.shape&&<div className="a3-row"><button onClick={()=>edit()} disabled={!o.allowed}>Изменить</button></div>}
        {one?.children&&<div className="a3-row">
          <button disabled={!o.allowed} onClick={()=>edit()}>Состав группы</button>
          <button onClick={o.ungroup} disabled={!o.allowed}>Разгруппировать</button>
        </div>}
        <div className="a3-row">
          <button onClick={o.lock}>{o.locked?'Разблокировать':'Закрепить'}</button>
          <button onClick={o.hide} disabled={!o.allowed}>Скрыть</button>
        </div>
        {chosen.length>1&&<div className="a3-row">
          <button onClick={()=>o.group('group')} disabled={!o.allowed}>Группа</button>
          <button onClick={()=>o.group('union')} disabled={!o.allowed}>Слить</button>
          <button onClick={()=>o.group('common')} disabled={!o.allowed}>Пересечь</button>
        </div>}
        <fieldset disabled={!o.allowed}>
          <TransformPanel o={o} key={chosen.map(c=>c.id).join(',')+o.page+JSON.stringify(pivot(chosen,o.exact))+o.one?.name}/>
          <Swatches persisted color={chosen[0].color} paint={o.paint}/>
          <div className="a3-row">
            <button onClick={o.transparent} aria-pressed={!!chosen[0].transparent}>Прозрачность</button>
            <button onClick={()=>o.copy()}>Копия</button><button onClick={o.remove}>Удалить</button>
          </div>
        </fieldset>
      </>}
    </fieldset>}
  </section>;
}

export function ConstructionMode({o,busy}:Omit<Props,'edit'>){
  return <div className="a3-mode" role="group" aria-label="Способ построения">
    <button className="a3-switch" disabled={busy} aria-pressed={o.active} title="Отдельные фигуры, выравнивание и группы"
      onClick={()=>{o.toggle(true);o.pick();}}>Объекты</button>
    <button className="a3-switch" disabled={busy} aria-pressed={!o.active} title="Единое тело с эскизами и размерами"
      onClick={()=>{o.toggle(false);o.pick();}}>Деталь</button>
  </div>;
}
