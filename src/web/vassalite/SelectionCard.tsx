import {EditText} from './TextControls';
import type {Draft} from './Inspector';
import {useState} from 'react';
import {colors,titleFor} from './catalog';
import {dimensionsOf} from '../../contracts/primitive';
import type {Objects} from './useObjects';
import {ToolIcon} from './ToolIcon';
import './selectionCard.css';

export function SelectionCard({o,edit,busy,preview,wrap}:{wrap(p:Draft['value']):void;o:Objects;busy:boolean;edit():void;preview(d?:Draft):void}){
  const [fold,toggle]=useState(()=>matchMedia('(max-width:1059px),(max-height:679px)').matches);
  const [swatches,color]=useState(false);
  const [properties,expand]=useState(false);
  const item=o.one,p=item?.shape;
  const title=p?titleFor(p):item?.name??'Фигуры ('+o.chosen.length+')';
  const cut=!!p?.cut;
  return <fieldset disabled={busy} className="a3-info" aria-label="Выделенная фигура">
    <div className="a3-info-head">
      <button aria-expanded={!fold} aria-label="Показать параметры фигуры" onClick={()=>toggle(!fold)}><ToolIcon name="show"/></button>
      <button aria-label="Свойства выделения" title="Свойства выделения" onClick={()=>o.open(true)}>{title}</button>
      <button title={o.locked?'Разблокировать':'Заблокировать'} aria-label={o.locked?'Разблокировать выделение':'Заблокировать выделение'}
        onClick={o.lock}><ToolIcon name={o.locked?'lock':'unlock'}/></button>
      {o.chosen.some(c=>c.hidden)?<button title="Показать все" aria-label="Показать скрытые" onClick={()=>o.reveal()}><ToolIcon name="reveal"/></button>:
        <button title="Скрыть" aria-label="Скрыть выделение" disabled={o.locked} onClick={o.hide}><ToolIcon name="hideBody"/></button>}
    </div>
    <div className="a3-kind-select">
        <button data-mode="solid" aria-label="Цвет и материал" disabled={o.locked} aria-pressed={!cut}
          onClick={()=>{if(cut)o.kind(false);else color(!swatches);}}>
          <i style={{backgroundColor:item?.color??o.chosen[0].color}}/>Тело
        </button>
        {p&&<button data-mode="cut" aria-label="Сделать отверстием" disabled={o.locked} aria-pressed={cut} onClick={()=>o.kind(true)}>
          <i className="a3-stripe"/>Отверстие
        </button>}
      </div>
      {swatches&&!cut&&<div className="a3-paints">
        {colors.slice(12,36).map(c=><button key={c} aria-label={'Цвет '+c} disabled={o.locked}
          style={{background:c}} onClick={()=>{color(false);o.paint(c);}}/>)}
      </div>}
    {item?.shape&&item.shape.kind==='text'&&!o.locked&&<EditText item={item} preview={preview} commit={o.setText} wrap={wrap}/>}
    {o.cylinder&&!o.locked&&<div className="a3-basic a3-diameter">
      <Measure key={'d'+o.cylinder.width} i={3} n={o.cylinder.width} change={o.diameter}/>
    </div>}
    {!fold&&<div className="a3-info-body">
      {!o.locked&&<div className="a3-basic">
        <button aria-expanded={properties} onClick={()=>expand(!properties)}>Свойства<ToolIcon name="show"/></button>
        {properties&&p&&dimensionsOf(p).map((n,i)=>o.cylinder?.linked&&i<2?null:<Measure key={i+':'+n} i={i} n={n} change={next=>{
          o.profile(i,next);
        }}/>)}
        {properties&&<button onClick={()=>item?edit():o.open(true)}>{p?'Изменить фигуру…':'Состав группы…'}</button>}
      </div>}
    </div>}
  </fieldset>;
}

function Measure({n,i,change}:{n:number;i:number;change(value:number):void}){
  const [value,set]=useState(n);
  const label=['Ширина','Длина','Высота','Диаметр'][i];
  function apply(){
    if(value!==n&&value>=.01&&value<=100000)change(value);
    else set(n);
  }
  return <label>{label}<span>
    <input aria-label={label+' ползунком'} type="range" min="0.1" max={Math.max(100,n*2)} step="0.1"
      value={value} onChange={e=>set(e.currentTarget.valueAsNumber)} onPointerUp={apply} onKeyUp={apply}/>
    <input aria-label={label+' в свойствах'} type="number" step="any" value={Number.isFinite(value)?value:''}
      onChange={e=>set(e.currentTarget.valueAsNumber)} onBlur={apply} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/>
  </span></label>;
}
