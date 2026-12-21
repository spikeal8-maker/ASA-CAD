import type {Primitive} from '../../contracts/primitive';
import {maxRadius,maxBevel} from '../../contracts/ShapeDetails';
import {Measure} from './Measure';

type Field='radius'|'bevel'|'segments'|'steps'|'sides';
type Props={
  p:Primitive;locked:boolean;change(next:Primitive):void;
  preview?(next?:Primitive):void;
};

/** The placement inspector edits a draft. The selection card edits a committed object. */
export function ShapeParameters({p,locked,change,preview}:Props){
  function control(key:Field,label:string,initial:number,min:number,max:number,hint?:string){
    const next=(value:number)=>({...p,[key]:value});
    const n=p[key]??initial;
    return <Measure key={key} label={label} n={n} locked={locked} min={min} max={max}
      count={min>0} hint={hint} change={value=>change(next(value))}
      live={!preview} preview={preview&&((v)=>preview(v===undefined||v===n?undefined:next(v)))}/>;
  }
  let controls;
  switch(p.kind){
    case 'box':
      controls=<>{control('radius','Радиус',0,0,maxRadius(p),'Радиус скругления рёбер, мм')}
        {control('steps','Шаги',5,1,10,'Чем больше шагов, тем плавнее скругление при радиусе больше нуля')}</>;
      break;
    case 'cylinder':
      controls=<>{control('sides','Стороны',64,3,64,'Количество сторон основания')}
        {control('bevel','Скос',0,0,maxBevel(p),'Скос сверху и снизу, мм')}
        {control('segments','Сегменты',1,1,10,'Один сегмент даёт фаску. Несколько сегментов скругляют скос.')}</>;
      break;
    case 'sphere':
      controls=control('steps','Шаги',24,3,24,'Меньше шагов — крупнее грани. При 24 шагах шар гладкий.');
      break;
    case 'hexagon':case 'octagon':
      controls=control('sides','Грани',p.kind==='hexagon'?6:8,3,64,'Количество боковых граней призмы');
      break;
    default:return null;
  }
  return <div className="a3-basic a3-parameters">{controls}</div>;
}
