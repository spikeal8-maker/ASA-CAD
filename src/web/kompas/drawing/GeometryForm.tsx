import { hiddenBore } from '../../../contracts/hiddenBore';
import { LetteringForm } from './LetteringForm';
import { dimensionGap, DimensionOptions, offsetDimension } from './DimensionOptions';
import { baseLayer } from '../../../contracts/draftLayers';
import { useEditForm } from './useEditForm';
import { useState } from 'react';
import { angle, canHatch, distance, isRound, polar, strokes, type DraftGeometry, type Point, type Stroke } from '../../../contracts/drafting';
import { add, delta, fmt, hints, isLinear, styleNames } from './geometry';
import type { DraftController } from './useDraftCommands';

function Numeric({name,label,value}: { name:string;label:string;value?:number }) {
  return <label>{label}<input type="text" name={name} inputMode="decimal" autoComplete="off"
    defaultValue={value===undefined?'':String(+value.toFixed(9))} required/></label>;
}
function XY({i,p}: {i:number;p?:Point}) {
  return <div className="kd-pair">
    <Numeric label={'X'+(i+1)} name={'x'+i} value={p?.[0]}/>
    <Numeric label={'Y'+(i+1)} name={'y'+i} value={p?.[1]}/>
  </div>;
}
export function lineStyle(value:Stroke, change:(value:Stroke)=>void) {
  return <label>Стиль линии<select value={value} onChange={e=>change(e.target.value as Stroke)}>
    {strokes.map(key=><option key={key} value={key}>{styleNames[key]}</option>)}
  </select></label>;
}

export function GeometryForm({c,g,edit}:{c:DraftController;g:DraftGeometry;edit:boolean}) {
  const {type:t,points}=g, [a,b,z]=points;
  const [coords,mode]=useState(false), [style,change]=useState(g.style);
  const [letters,put]=useState(g.lettering??(t==='text'?{align:'start' as const}:{}));
  const [measure,set]=useState(g.measure??{});
  const dimension=['linear','radius','diameter','angular'].includes(t);
  const scale=c.sheet?.scale??1;
  const [diameter,swap]=useState(false);
  const line=isLinear(g), rect=t==='rectangle' || t==='ellipse', circle=t==='circle'||t==='polygon'||t==='arc';
  const bore=edit?hiddenBore(g):undefined;
  const [cone,chooseCone]=useState(!!bore?.coneAngle);
  const direct = !line && !rect && !circle && !bore;
  const length = b && distance(a,b);
  const abs = rect && b ? delta(a,b) : undefined;
  const text = t==='text'||t==='leader';
  const deg = 180/Math.PI;
  const styleEnabled = !['linear','angular','radius','diameter','axis','leader','text'].includes(t);
  const count = t==='polyline' ? Math.max(2,points.length) : hints[t].length;

  const form=useEditForm(c, edit, async element => {
    const data=new FormData(element);
    const num=(key:string) => {
      const field=String(data.get(key)??'').trim().replace(',','.');
      const n=Number(field);
      if(!field || !Number.isFinite(n)) throw Error('Введите число в поле '+key);
      return n;
    };
    const position=(i:number):Point=>[num('x'+i),num('y'+i)];
    try {
      const p=position(0);
      let next:Point[];
      if (direct || coords) next=Array.from({ length:count },(_,i)=>position(i));
      else if (bore) next=bore.resize(p,num('depth'),cone?num('coneAngle'):null);
      else if (rect) {
        const width=num('width'), height=num('height');
        if (width<=0 || height<=0) throw Error('Размеры должны быть положительными');
        next=[p,add(p,[width*Math.sign(abs?.[0] ?? 1),height*Math.sign(abs?.[1] ?? 1)])];
      }
      else {
        const r=num('length')/(diameter?2:1);
        if (r<=0) throw Error('Длина или радиус должны быть положительными');
        next=[p,polar(p,r,t==='circle'?0:num('angle')/deg)];
        if (t==='arc') next.push(polar(p,r,num('end')/deg));
      }
      const result:DraftGeometry={...g,points:next,style:edit?style:g.style};
      if(edit && (text||dimension))result.lettering=letters;
      if(edit && dimension)result.measure=measure;
      if (g.links) result.links=g.links.map((ref,i)=>distance(next[i],points[i])<1e-6 ? ref : null);
      if (edit && data.has('layer')) result.layer=String(data.get('layer'));
      if (text) result.text=String(data.get('text')??'');
      if (t==='polygon') result.sides=num('sides');
      if (t==='linear') result.direction=String(data.get('direction')) as DraftGeometry['direction'];
      if (edit && t==='linear' && data.has('gap') && Math.abs(num('gap')-dimensionGap(g,scale))>1e-6)
        result.points[2]=offsetDimension(result,num('gap'),scale);
      if (edit && isRound(g)) result.centerMark=data.has('mark');
      if(edit&&canHatch(g)){
        result.hatch=data.has('hatch');result.solid=data.has('solid');
        if(result.hatch&&result.solid)throw Error('Выберите заливку или штриховку');
      }
      return c.commit(result, edit?c.selected!.id:undefined);
    } catch (reason) { c.warn((reason as Error).message); return false; }
  });
  return <form className="kd-form" {...form}>
    {text && <label>Содержание<input name="text" aria-label="Текст надписи" maxLength={240} required
      {...(edit?{defaultValue:g.text}:{value:c.text,onChange:(e:React.ChangeEvent<HTMLInputElement>)=>c.setText(e.target.value)})}/></label>}
    {text && <LetteringForm format={edit?letters:c.lettering} change={edit?put:c.setLettering} rotation={t==='text'} align={t==='text'}/>}
    {edit && t==='linear' && <><Numeric name="gap" label="Отступ, мм" value={dimensionGap(g,scale)}/>
      <small>От первой точки на бумаге. До контура от 10 мм, между параллельными размерами от 7 мм.</small></>}
    {dimension && <details><summary>Размерная надпись и допуски</summary><div className="kd-form">
      <DimensionOptions v={edit?measure:c.measure} set={edit?set:c.setMeasure} linear={t==='linear'}/>
      <LetteringForm format={edit?letters:c.lettering} change={edit?put:c.setLettering} align={false}/>
    </div></details>}
    {edit && !!c.layers.length && <label>Слой<select name="layer" defaultValue={g.layer ?? baseLayer}>
      <option>{baseLayer}</option>{c.layers.filter(l=>l.visible).map(l=><option key={l.name}>{l.name}</option>)}
    </select></label>}
    {styleEnabled && lineStyle(edit?style:c.style,edit?change:c.setStyle)}
    {t==='polygon' && <label>Вершины<input type="number" name="sides" min="3" max="120" required
      {...(edit?{defaultValue:g.sides}:{value:c.sides,onChange:(e:React.ChangeEvent<HTMLInputElement>)=>c.setSides(Number(e.target.value))})}/></label>}
    {t==='linear' && <label>Направление<select name="direction" {...(edit ? {defaultValue:g.direction} :
      { value:c.direction, onChange:(e:React.ChangeEvent<HTMLSelectElement>)=>c.setDirection(e.target.value as typeof c.direction) })}>
      <option value="aligned">Параллельно</option><option value="horizontal">Горизонтально</option><option value="vertical">Вертикально</option>
    </select></label>}
    {!direct && <div className="kd-switch">
      <button type="button" aria-pressed={!coords} onClick={()=>mode(false)}>{bore?'Глубина':line?'Длина и угол':rect?'Габариты':'Радиус'}</button>
      <button type="button" aria-pressed={coords} onClick={()=>mode(true)}>По точкам</button>
    </div>}
    <div className="kd-subtitle">{circle || t==='ellipse' ? 'Центр' : count===1 ? 'Положение' : 'Первая точка'} · мм</div>
    <XY i={0} p={a}/>
    {direct || coords ? Array.from({length:count-1},(_,i)=><XY key={i} i={i+1} p={points[i+1]}/>) :
      bore?<>
        <Numeric name="depth" label="Глубина отверстия, мм" value={bore.depth}/>
        <label>Дно отверстия<select aria-label="Дно отверстия" value={cone?'cone':'flat'} onChange={e=>chooseCone(e.target.value==='cone')}>
          <option value="flat">Плоское</option><option value="cone">Коническое</option>
        </select></label>
        {cone&&<><Numeric name="coneAngle" label="Угол конуса, °" value={bore.coneAngle??120}/>
          <small>Глубина задаёт длину цилиндра до начала конуса.</small></>}
      </>:
      rect ? <>
        <Numeric name="width" label={t==='ellipse'?'Полуось X':'Ширина'} value={abs && Math.abs(abs[0])}/>
        <Numeric name="height" label={t==='ellipse'?'Полуось Y':'Высота'} value={abs && Math.abs(abs[1])}/>
      </> : <>
        {t==='circle' && <label>Задать по<select value={diameter?'d':'r'} onChange={e=>swap(e.target.value==='d')}>
          <option value="r">Радиусу</option><option value="d">Диаметру</option></select></label>}
        <Numeric key={String(diameter)} name="length" label={line?'Длина':diameter?'Диаметр':'Радиус'} value={length && length*(diameter?2:1)}/>
        {t!=='circle' && <Numeric name="angle" label={t==='arc'?'Начало, °':'Угол, °'} value={b?angle(a,b)*deg:0}/>}
        {t==='arc' && <Numeric name="end" label="Конец, °" value={z?angle(a,z)*deg:90}/>}
      </>}
    {edit && isRound(g) && <label><input type="checkbox" name="mark" defaultChecked={g.centerMark}/>Обозначить центр</label>}
    {edit&&canHatch(g)&&<label><input type="checkbox" name="solid" defaultChecked={g.solid}/>Заливка</label>}
    {edit && canHatch(g) && <label><input type="checkbox" name="hatch" defaultChecked={g.hatch}/>Штриховка</label>}
    {g.links?.some(Boolean) && <small>Размер связан с геометрией. Ввод других координат разорвёт привязку.</small>}
    {edit && t==='circle' && <small>Диаметр ⌀{fmt(length*2)} мм</small>}
    <div className="kd-switch">
      <button className="kd-primary" type="submit">{edit?'Применить':'Построить'}</button>
      <button type="button" onClick={()=>c.start()}>Отмена</button>
    </div>
    {t==='polyline' && !edit && <button type="button" disabled={points.length<2} onClick={c.finish}>Завершить ломаную ↵</button>}
  </form>;
}
