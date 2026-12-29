import type {Item} from '../contracts/objects';
import {round,turned,type Primitive} from '../contracts/primitive';
import type {Pattern,V3} from '../contracts/spatial';
import {ShapeParameters} from './vassalite/ShapeParameters';
import {TextControls} from './vassalite/TextControls';
import {PatternCoordinates} from './PatternCoordinates';
import type {PathDraft} from './PathControls';

type Props = {source:Item;value:Item;change(item:Item):void;draft:PathDraft};

function field(name:string,n:number,change:(n:number)=>void,min=-100000,max=100000,step:'any'|1='any') {
  return <label key={name}>{name}
    <input type="number" aria-label={name} step={step} min={min} max={max} required
      value={Number.isFinite(n)?n:''} onChange={e=>change(e.target.valueAsNumber)}
      onFocus={e=>e.currentTarget.select()}/>
  </label>;
}

function patternFields(p:Pattern,change:(next:Pattern)=>void,draft:PathDraft) {
  if(p.kind==='positions'||p.templateId)return <PatternCoordinates value={p} change={change} draft={draft}/>;
  const count=field('Всего фигур',p.count,n=>change(p.kind==='circular' && p.even
    ? {...p,count:n,angle:360/n} : {...p,count:n}),2,64,1);
  const linear=p.kind==='linear',v=linear?p.step:p.origin;
  return <>
    <div className="source-row">
      {count}
      {!linear && field('Шаг, °',p.even?0:p.angle,n=>change({...p,angle:n||360/p.count,even:n===0}),-360,360)}
    </div>
    {!linear && <small>Нулевой шаг распределяет фигуры равномерно по окружности.</small>}
    <div className="source-row">
      {v.map((n,i)=>field((linear?'Шаг ':'Центр ')+'XYZ'[i],n,next=>{
        const vector:V3=[...v];
        vector[i]=next;
        change(linear?{...p,step:vector}:{...p,origin:vector});
      }))}
    </div>
    <small>Чтобы изменить размеры всех копий, выберите исходную фигуру в списке.</small>
  </>;
}

export function SourceObjectFields({source,value,change,draft}:Props) {
  if(value.children)return value.pattern && patternFields(value.pattern,pattern=>change({...value,pattern}),draft);
  const p=value.shape;
  const update=(patch:Partial<Primitive>)=>change({...value,shape:{...p,...patch}});
  const circular=round(p.kind) && !p.independent;
  const fixedHeight=turned(p.kind) && p.kind!=='cone' && !p.independent;
  return <>
    {p.kind==='text' && <TextControls p={p} original={source.shape} change={update}/>}
    <div className="source-row">
      {field(circular?'Диаметр':'Ширина X',p.width,width=>update({width}),.01)}
      {!circular && field('Длина Y',p.length,length=>update({length}),.01)}
      {!fixedHeight && field('Высота Z',p.height,height=>update({height}),.01)}
      {(p.kind==='tube'||p.kind==='torus') && field('Толщина',p.wall,wall=>update({wall}),.01)}
      {p.kind==='parapet' && field('Число зубцов',p.wall,wall=>update({wall}),1,60,1)}
    </div>
    <div className="source-row">
      {field('Центр X',p.x,x=>update({x}))}
      {field('Центр Y',p.y,y=>update({y}))}
      {field('Подъём Z',value.z,z=>change({...value,z}))}
    </div>
    <div className="source-row">
      {!p.wrapLink && !circular && field('Поворот, °',p.angle,angle=>update({angle}))}
      <label>Тип
        <select value={p.cut?'cut':'body'} onChange={e=>update({cut:e.target.value==='cut'})}>
          <option value="body">Тело</option><option value="cut">Отверстие</option>
        </select>
      </label>
      {!p.cut && <label>Цвет<input type="color" value={value.color} onChange={e=>change({...value,color:e.target.value})}/></label>}
    </div>
    {p.width>0 && p.length>0 && p.height>0 && <ShapeParameters p={p} change={update} locked={false}/>}
    <label>Имя фигуры<input required maxLength={96} value={value.name}
      onChange={e=>change({...value,name:e.target.value})}/></label>
    {p.deform && <small>У фигуры есть растяжение. Размеры заданы до растяжения.</small>}
    {p.wrapLink && <small>Положение надписи пересчитается на поверхности после применения.</small>}
  </>;
}
