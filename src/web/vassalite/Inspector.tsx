import { TextControls } from './TextControls';
import { ShapeParameters } from './ShapeParameters';
import { fitDetails } from '../../contracts/ShapeDetails';
import { useState } from 'react';
import { round, turned, type Primitive } from '../../contracts/primitive';
import { colors, titleFor } from './catalog';
import { ToolIcon } from './ToolIcon';
import { BoxDimensions } from './BoxDimensions';
import type { ShapeProps } from './ShapePanel';
import './inspector.css';

export type Draft = { planeSupport?:string; value: Primitive; color: string; painted?:boolean; z?:number; edit?:string; source?:string; name?:string };
interface Props extends ShapeProps {
  draft?: Draft;
  tint: string;
  paint(color: string): void;
  modify(next: Draft): void;
  close(): void;
  submit(): void;
}

export function Swatches({ color, paint }: { color: string; paint(hex: string): void }) {
  const [open, toggle] = useState(false);
  return <div className="a3-colors">
    <button type="button" aria-label="Цвет тела" aria-expanded={open} onClick={()=>toggle(!open)}
      title="Выбрать цвет тела"><i style={{background:color}}/>Цвет тела</button>
    {open && <div>
      {colors.map(c=><button key={c} type="button" aria-label={c} aria-pressed={color === c}
        style={{background:c}} onClick={()=>paint(c)}/>)}
      <label>Свой цвет · {color.toUpperCase()}<input aria-label="Свой цвет" type="color" value={color} onChange={e=>paint(e.target.value)}/></label>
      <small>Цвет сохранится вместе с проектом</small>
    </div>}
  </div>;
}

type Field = 'x'|'y'|'width'|'length'|'height'|'angle'|'wall';
export function Inspector(props: Props) {
  const { draft, model, busy, modify } = props;
  const b = model?.bounds;
  const close = <button type="button" disabled={busy} aria-label="Закрыть параметры" onClick={props.close}><ToolIcon name="close"/></button>;
  if (!draft) return <section className="a3-inspector">
    <header>Деталь{close}</header>
    <Swatches color={props.tint} paint={props.paint}/>
    {b && <div className="a3-measure">{[b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ]
      .map(n=>+n.toFixed(2)).join(' × ')} мм</div>}
    <BoxDimensions {...props}/>
  </section>;
  const { value: p, color } = draft;
  const { kind, cut } = p;
  const lathe = turned(kind);
  const free=draft.z!==undefined;
  const patch = (next: Partial<Primitive>) => modify({ ...draft, value: fitDetails({ ...p, ...next }) });
  const field = (key: Field, label: string, min = .01) => <label>{label}
    <input type="number" aria-label={label} name={key} min={min} max={100000} step="any" required
      value={Number.isFinite(p[key]) ? p[key] : ''} onChange={e=>patch({[key]:e.target.valueAsNumber})}/>
  </label>;
  return <form className="a3-inspector" onSubmit={e=>{e.preventDefault();props.submit();}}>
    <header>{titleFor(p)}{close}</header>
    <fieldset disabled={busy}>
      <div className="a3-kind">
        <button type="button" aria-pressed={!cut} onClick={()=>patch({cut:false})}>
          <i style={{ background: color }}/>Тело</button>
        <button type="button" aria-pressed={cut} onClick={()=>patch({cut:true})}>
          <i className="a3-stripe"/>Отверстие</button>
      </div>
      {kind==='text'&&<TextControls p={p} change={patch}/>}
      {p.source?.format==='step'&&<small>Форма STEP обновится после применения.</small>}
      {!cut && <Swatches color={color} paint={hex=>modify({...draft, color:hex,painted:true})}/>}
      {free && <label className="a3-name">Имя объекта<input aria-label="Имя объекта" required maxLength={80}
        value={draft.name} onChange={e=>modify({...draft,name:e.target.value})}/></label>}
      {(free||kind==='hexagon'||kind==='octagon')&&p.width>0&&p.length>0&&p.height>0&&
        <ShapeParameters p={p} locked={busy} change={patch}/>}
      <div className="a3-fields">
        {field('width', round(kind)&&!p.independent ? 'Диаметр' : 'Ширина X')}
        {(!round(kind)||p.independent) && field('length','Длина Y')}
        {(free || !cut || lathe) && (!lathe || p.independent || kind === 'cone') && field('height','Высота Z')}
        {(kind === 'tube' || kind === 'torus') && field('wall','Толщина')}
        {(!round(kind)||p.independent) && field('angle','Поворот, °',-100000)}
        {field('x','Центр X',-100000)}
        {(!lathe || free) && field('y','Центр Y',-100000)}
        {kind==='parapet' && field('wall','Число зубцов',1)}
        {free && <label>Подъём Z<input aria-label="Подъём Z" type="number" min={-100000} max={100000}
          required step="any" value={Number.isFinite(draft.z)?draft.z:''}
          onChange={e=>modify({...draft,z:e.target.valueAsNumber})}/></label>}
      </div>
      <div className="a3-origin"><small>{free ? 'Размеры в мм' : lathe ? 'Ось XZ · Y = 0 мм' : cut ? 'Насквозь · мм' : 'Размеры в мм'}</small>
        <button type="button" onClick={()=>patch({x:0,y:0})}><ToolIcon name="focus"/>В центр</button>
      </div>
      {!free && cut && !props.doc.bodies.length && <small>Сначала добавьте тело</small>}
      <div className="a3-apply">
        <button type="button" onClick={props.close}>Отмена</button>
        <button type="submit" disabled={!free && cut && !props.doc.bodies.length}>{draft.edit ? 'Применить' : !free && cut ? 'Вырезать' : 'Добавить'}</button>
      </div>
    </fieldset>
  </form>;
}
