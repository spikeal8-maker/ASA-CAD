import {Measure} from './Measure';
import type {Item} from '../../contracts/objects';
import {stretching} from './Stretch';
import {dimensionsOf} from '../../contracts/primitive';
import type {Objects} from './useObjects';

const labels=['Ширина','Длина','Высота'];

function linkedCircle(item:Item):boolean{
  return !!item.children&&(item.pattern?.kind==='circular'||item.children.some(linkedCircle));
}

export function SelectionSizes({o}:{o:Objects}){
  const p=o.one?.shape;
  const cylinder=o.cylinder;
  const wall=p&&(p.kind==='tube'||p.kind==='torus');
  const sizes=p?dimensionsOf(p):o.selection?.size;
  if(!sizes)return null;
  const ids=o.chosen.map(c=>c.id);
  const circular=o.chosen.some(linkedCircle);
  // Scale the existing mesh while dragging. The kernel receives just the final value.
  // Wrapped and skewed profiles, teeth and walls need an actual rebuild.
  function preview(i:number){
    if(p?.wrapRadius||p?.deform||circular)return;
    return (v?:number)=>{
      if(v===undefined){o.preview(ids);return;}
      const frame=p?o.localFrame():o.selection!;
      const next:[number,number,number]=[...frame.size];
      next[i]=v;
      o.preview(ids,stretching(frame,4+i,next).move);
    };
  }
  return <div className="a3-basic">
    {cylinder&&<Measure label="Диаметр" n={cylinder.width} change={o.diameter} locked={o.locked}/>}
    {sizes.map((n,i)=>{
      if(p&&((cylinder&&i<2)||(p.kind==='text'&&i===2)||(p.kind==='torus'&&!p.independent&&i===2)))return null;
      return <Measure key={i} label={labels[i]} n={n} preview={preview(i)}
        locked={o.locked||circular} change={value=>{
        if(p)o.profile(i,value);
        else{
          const target:[number,number,number]=[...sizes];
          target[i]=value;
          o.stretch(4+i,target);
        }
      }}/>;
    })}
    {circular&&<small>Размеры кругового массива меняются через исходную фигуру в составе группы.</small>}
    {wall&&<Measure label="Стенка" n={p.wall} locked={o.locked} change={wall=>o.setShape({...p,wall})} max={Math.ceil(p.width*50-1)/100}/>}
    {p?.kind==='parapet'&&<Measure label="Зубцы" n={p.wall} locked={o.locked} change={wall=>o.setShape({...p,wall})} max={60} count/>}
  </div>;
}
