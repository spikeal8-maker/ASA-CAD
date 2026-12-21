import {useState,useEffect,useRef} from 'react';
import {EditText} from './TextControls';
import type {Item} from '../../contracts/objects';
import type {Draft} from './Inspector';
import {colors} from './catalog';
import {SelectionSizes} from './SelectionSizes';
import {ShapeParameters} from './ShapeParameters';
import type {Objects} from './useObjects';
import {ToolIcon} from './ToolIcon';
import './selectionCard.css';

type Props={wrap(p:Draft['value']):void;o:Objects;busy:boolean;edit():void;preview(d?:Draft):void};

function commonColor(items:Item[]){
  const first=items[0].color;
  const matches=(item:Item):boolean=>item.color===first&&(!item.children||item.children.every(matches));
  return items.every(matches)?first:undefined;
}

export function SelectionCard({o,edit,busy,preview,wrap}:Props){
  const [fold,toggle]=useState(false);
  const [swatches,color]=useState(false);
  const item=o.one;
  const title=item?.name??'Фигуры ('+o.chosen.length+')';
  const solid=o.chosen.every(c=>!c.shape?.cut);
  const cut=o.chosen.every(c=>c.shape?.cut);
  const paint=commonColor(o.chosen);
  const trigger=useRef<HTMLButtonElement>(null);
  const [name,rename]=useState<string>();
  const group=item?.children;
  return <fieldset disabled={busy} className="a3-info" data-fold={fold} aria-label="Выделенная фигура">
    <div className="a3-info-head">
      <button aria-expanded={!fold} aria-label={fold?'Развернуть параметры':'Свернуть параметры'}
        title={fold?'Развернуть параметры':'Свернуть параметры'} onClick={()=>{color(false);toggle(!fold);}}>
        <ToolIcon name="show"/>
      </button>
      {item?<input className="a3-title" aria-label="Название фигуры" title={title} readOnly={o.locked} maxLength={80}
        value={name??title} onFocus={e=>e.currentTarget.select()} onChange={e=>rename(e.target.value)}
        onKeyDown={e=>{
          if(e.key==='Enter')e.currentTarget.blur();
          if(e.key==='Escape'){e.stopPropagation();rename(undefined);}
        }}
        onBlur={()=>{if(name?.trim()&&name.trim()!==title)o.rename(name);rename(undefined);}}/>:
        <span className="a3-title" title={title}>{title}</span>}
      <button ref={trigger} data-mode="solid" aria-label="Цвет и материал" disabled={o.locked}
        aria-pressed={solid} aria-expanded={swatches} title={solid?'Тело · выбрать цвет':'Сделать телом'}
        onClick={()=>{if(!solid)o.kind(false);else color(!swatches);}}>
        <i style={paint?{backgroundColor:paint}:{background:'conic-gradient(#e91d2d 25%,#ffdd1a 25% 50%,#46b749 50% 75%,#009fd7 75%)'}}/>
      </button>
      {o.chosen.every(c=>!!c.shape)&&<button data-mode="cut" aria-label="Сделать отверстием" title="Отверстие"
        disabled={o.locked} aria-pressed={cut} onClick={()=>o.kind(true)}><i className="a3-stripe"/></button>}
      <button title={o.locked?'Разблокировать':'Заблокировать'} aria-label={o.locked?'Разблокировать выделение':'Заблокировать выделение'}
        onClick={o.lock}><ToolIcon name={o.locked?'lock':'unlock'}/></button>
      {o.chosen.some(c=>c.hidden)?<button title="Показать все" aria-label="Показать скрытые" onClick={()=>o.reveal()}><ToolIcon name="reveal"/></button>:
        <button title="Скрыть" aria-label="Скрыть выделение" disabled={o.locked} onClick={o.hide}><ToolIcon name="hideBody"/></button>}
    </div>
    {swatches&&solid&&!o.locked&&<Paints current={paint} choose={o.paint} trigger={trigger.current} close={()=>color(false)}/>}
    {!fold&&<div className="a3-info-body">
      {item?.shape&&item.shape.kind==='text'&&!o.locked&&<EditText item={item} preview={preview} commit={o.setShape} wrap={wrap}/>}
      {item?.shape&&<ShapeParameters p={item.shape} locked={o.locked} change={o.setShape}
        preview={value=>preview(value?{value,edit:item.id,z:item.z,color:item.color}:undefined)}/>}
      <SelectionSizes o={o}/>
      {group&&<button className="a3-edit-members" disabled={o.locked} onClick={edit}>Состав группы · {group.length}<ToolIcon name="show"/></button>}
    </div>}
  </fieldset>;
}

function Paints({current,choose,close,trigger}:{current:string|undefined;choose(hex:string):void;close():void;trigger:HTMLElement|null}){
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    function outside(e:PointerEvent){
      if(e.target instanceof Node&&!root.current?.contains(e.target)&&!trigger?.contains(e.target))close();
    }
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'){e.stopPropagation();close();trigger?.focus();}
    }
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',escape,true);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('keydown',escape,true);
    };
  },[close,trigger]);
  return <div ref={root} className="a3-paints">
    {colors.map(c=><button key={c} aria-label={'Цвет '+c} aria-pressed={c===current}
      style={{background:c}} onClick={()=>{close();if(c!==current)choose(c);}}/>)}
  </div>;
}
