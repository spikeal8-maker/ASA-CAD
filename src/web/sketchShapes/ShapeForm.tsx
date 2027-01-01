import React, { useState } from 'react';
import { shapeSteps, isSampled, type SketchShape } from '../../contracts/sketchShapes';
import type { CadPoint2 as P } from '../../contracts/sketch';
import type { LetterStyle } from '../vassalite/Lettering';
import registry from '../../../spec/ui/command-registry.v1.json';
import './shapeForm.css';

const diameter = 'Укажите ширину паза';
const prompts:Record<SketchShape,string[]> = {
  'sketch.project':[], 'sketch.section':[], 'sketch.include':[], 'sketch.spun':[],
  'sketch.text':['Центр контуров текста'], 'sketch.point':['Опорная точка · крест'],
  'sketch.midpointLine':['Середина отрезка','Конец отрезка'],
  'sketch.polyline':['Начало ломаной','Следующая вершина или Готово'],
  'sketch.ellipse':['Центр эллипса','Конец главной полуоси','Точка на эллипсе'],
  'sketch.spline':['Первая точка','Узел сплайна или Готово'],
  'sketch.controlSpline':['Первая точка','Полюс сплайна или Готово'],
  'sketch.conic':['Начало кривой','Конец кривой','Вершина касательных'],
  'sketch.rectangleCenter':['Центр прямоугольника','Угол прямоугольника'],
  'sketch.rectangle3':['Первый угол','Конец стороны','Высота и сторона от ребра'],
  'sketch.circle2':['Начало диаметра','Конец диаметра'],
  'sketch.circle3':['Первая точка','Вторая точка','Третья точка окружности'],
  'sketch.circleTan2':['Первый отрезок у касания','Второй отрезок у касания'],
  'sketch.circleTan3':['Первый отрезок у касания','Второй отрезок у касания','Третий отрезок у касания'],
  'sketch.arc3':['Начало дуги','Конец дуги','Точка на дуге'],
  'sketch.arcTangent':['Конец исходного отрезка','Конец касательной дуги'],
  'sketch.polygon':['Центр','Вершина многоугольника'],
  'sketch.polygonOutside':['Центр','Середина стороны'],
  'sketch.polygonEdge':['Начало ребра','Конец ребра','Сторона от ребра'],
  'sketch.slot':['Первый центр','Второй центр',diameter],
  'sketch.slotOverall':['Начало продольной оси','Конец продольной оси',diameter],
  'sketch.slotCenter':['Середина паза','Центр торцевой дуги',diameter],
  'sketch.arcSlot3':['Начало дуги','Конец дуги','Точка на дуге',diameter],
  'sketch.arcSlotCenter':['Центр дуги','Начало дуги','Конец дуги',diameter],
};
const labels = new Map(registry.commands.map(c=>[c.id,c.labelRu]));
export const titleFor = (id: string) => labels.get(id) ?? 'Построение';

type Props = {
  mode:SketchShape; count:number; busy:boolean; error:string; size:string; canAccept:boolean;
  setSize(v:string):void; cursor:P|null; back():void; cancel():void;
  segments:string; setSegments(v:string):void;
  letters:string;setLetters(v:string):void;font:LetterStyle['font'];setFont(v:LetterStyle['font']):void;
  pick(p:P):Promise<void>; accept():Promise<void>;
};

export function ShapeForm(p:Props){
  const [coords,setCoords]=useState(false),[x,setX]=useState(''),[y,setY]=useState('');
  const {mode,count}=p, first=prompts[mode];
  const hint = first[Math.min(count,first.length-1)];
  const value = mode==='sketch.conic' ? 'ρ' : mode.startsWith('sketch.polygon') ? 'Сторон' :
    mode==='sketch.circleTan2' ? 'R, мм' : mode==='sketch.text'?'Высота, мм': /slot/i.test(mode) ? 'Ширина, мм' : '';
  const pick = async () => {
    if (x==='' || y==='') return;
    await p.pick([Number(x),Number(y)]);
    setX(''); setY('');
  };
  return <section className="shape-entry" aria-label={titleFor(mode)} data-shape={mode}
    onKeyDown={e=>{
      if(e.key==='Escape'){ e.stopPropagation(); p.cancel(); }
      if(e.key==='Enter' && e.target instanceof HTMLInputElement){
        e.stopPropagation();e.preventDefault();
        if (coords&&x&&y) void pick(); else void p.accept();
      }
    }}>
    <header>
      <strong title={titleFor(mode)}>{hint}</strong>
      <button type="button" aria-label="Ввести координаты" aria-pressed={coords} onClick={()=>setCoords(!coords)}>XY</button>
      <button type="button" aria-label="Убрать последнюю точку" disabled={!count||p.busy} onClick={p.back}>↶</button>
      <button type="button" aria-label="Отменить построение" disabled={p.busy} onClick={p.cancel}>×</button>
    </header>
    {mode==='sketch.text'&&<>
      <div>
        <input type="text" aria-label="Текст" placeholder="Текст" maxLength={32}
          value={p.letters} onChange={e=>p.setLetters(e.target.value)}/>
        <select aria-label="Шрифт" value={p.font} onChange={e=>p.setFont(e.target.value as LetterStyle['font'])}>
          <option value="sans">Arial</option>
          <option value="serif">Georgia</option>
          <option value="mono">Consolas</option>
        </select>
      </div>
      <small>После вставки редактируются отрезки</small>
    </>}
    {isSampled(mode)&&<div>
      <label title="Для расчёта связей в эскизе. Точность поверхности не меняется.">Разбиение для связей<input type="number" aria-label="Число отрезков" min="12" max="96"
        value={p.segments} onChange={e=>p.setSegments(e.target.value)}/></label>
    </div>}
    {(value || !shapeSteps[mode])&&<div>
      {value&&<label>{value}<input aria-label={value} type="number" step={value==='Сторон'?1:'any'}
        value={p.size} placeholder="На поле" onChange={e=>p.setSize(e.target.value)}/></label>}
      {!shapeSteps[mode]&&<small>Точек {count}</small>}
      {(!shapeSteps[mode] || /slot/i.test(mode))&&<button type="button" disabled={!p.canAccept||p.busy}
        onClick={()=>void p.accept()}>Готово</button>}
    </div>}
    {coords&&<div>
      <label>X<input type="number" step="any" aria-label="X" value={x} placeholder={p.cursor?.[0].toFixed(2)} onChange={e=>setX(e.target.value)}/></label>
      <label>Y<input type="number" step="any" aria-label="Y" value={y} placeholder={p.cursor?.[1].toFixed(2)} onChange={e=>setY(e.target.value)}/></label>
      <button type="button" aria-label="Добавить точку" onClick={()=>void pick()} disabled={!x||!y||p.busy}>✓</button>
    </div>}
    {p.error&&<span role="alert">{p.error}</span>}
  </section>;
}
