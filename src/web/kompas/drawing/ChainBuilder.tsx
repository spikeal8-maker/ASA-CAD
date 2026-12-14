import {useEffect,useRef,useState} from 'react';
import {angle,distance,type Point,type DraftGeometry} from '../../../contracts/drafting';
import {dimensionChain,type Leg} from './dimensionChain';
import {fmt,delta,tau} from './geometry';
import type {DraftController} from './useDraftCommands';
import './chain.css';

function Preview({shapes,first,end}:{shapes:DraftGeometry[];first:Point;end:Point}){
  const pts=shapes.flatMap(g=>g.points).concat([first,end]);
  const [x,y]=[0,1].map(i=>Math.min(...pts.map(p=>p[i])));
  const [w,h]=[0,1].map(i=>Math.max(...pts.map(p=>p[i]))-[x,y][i]);
  const pad=Math.max(w,h,1)*.08;
  return <svg viewBox={[x-pad,-y-h-pad,w+2*pad,h+2*pad].join(' ')} aria-label="Предпросмотр контура">
    <g transform="scale(1 -1)" fill="none" stroke="currentColor">
      {shapes.map(({points:[a,b,c]},i)=>{
        const r=distance(a,b);
        const d=c?'M'+b+' A'+r+' '+r+' 0 '+(+(((angle(a,c)-angle(a,b)+tau)%tau)>Math.PI))+' 1 '+c:'M'+a+' L'+b;
        return <path key={i} d={d} vectorEffect="non-scaling-stroke" strokeWidth="2"/>;
      })}
      <circle cx={end[0]} cy={end[1]} r={pad*.24} fill="#e47722" stroke="none"/>
    </g>
  </svg>;
}

export function ChainBuilder({c,close}:{c:DraftController;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [linked,link]=useState(false);
  const [legs,set]=useState<Leg[]>([]);
  const [edit,change]=useState(-1);
  const [offset,shift]=useState<Point>([0,0]);
  const [polar,mode]=useState(false);
  const [error,warn]=useState('');
  const [busy,lock]=useState(false);
  useEffect(()=>{dialog.current!.showModal();},[]);
  const build=(items:Leg[])=>dimensionChain(c.points[0],offset,items,c.style,c.layer);
  const plan=build(legs);
  function append(step:Leg){
    try{
      const next=edit<0?[...legs,step]:legs.map((s,i)=>i===edit?step:s);
      build(next);set(next);change(-1);warn('');return true;
    }catch(e){warn((e as Error).message);return false;}
  }
  return <dialog ref={dialog} className="kd-chain-editor" aria-label="Контур по размерам" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <header>Автолиния · Контур по размерам<button disabled={busy} onClick={close} aria-label="Закрыть контур без построения">×</button></header>
    <Preview {...plan}/>
    <div>Шагов {legs.length}　Конец X {fmt(plan.end[0])}　Y {fmt(plan.end[1])}</div>
    <fieldset disabled={busy}>
      <div className="kd-chain-fields">
        {['X','Y'].map((axis,i)=><label key={axis}>От базы по {axis}, мм
          <input type="number" step="any" disabled={!!legs.length} defaultValue="0"
            onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))shift(i?[offset[0],n]:[n,offset[1]]);}}/>
        </label>)}
      </div>
      {!!legs.length&&<label>Сторона контура
        <select value={edit} onChange={e=>{
          const i=Number(e.target.value);
          change(i);mode(legs[i]?.polar??false);warn('');
        }}>
          <option value="-1">Добавить в конец</option>
          {legs.map(({polar,u,v,radius},i)=><option key={i} value={i}>
            {i+1} · {polar?u+' мм, '+v+'°':'ΔX '+u+', ΔY '+v} {radius?' · R'+radius:''}
          </option>)}
        </select>
      </label>}
      <form onSubmit={e=>{
        e.preventDefault();
        const f=e.currentTarget;
        const field=(k:string)=>f.elements.namedItem(k) as HTMLInputElement;
        if(append({polar,u:field('u').valueAsNumber,v:field('v').valueAsNumber,radius:field('r').valueAsNumber})){
          field('r').value='0';field('u').focus();field('u').select();
        }
      }}>
        <label>Следующая сторона
          <select value={polar?'polar':'xy'} onChange={e=>mode(e.target.value==='polar')}>
            <option value="xy">По приращениям</option><option value="polar">Длина и угол</option>
          </select>
        </label>
        <div className="kd-chain-fields" key={edit+String(polar)}>
          <label>{polar?'Длина, мм':'ΔX, мм'}<input name="u" type="number" step="any" required defaultValue={legs[edit]?.u??0}/></label>
          <label>{polar?'Угол, °':'ΔY, мм'}<input name="v" type="number" step="any" required defaultValue={legs[edit]?.v??0}/></label>
          <label>Радиус, мм<input name="r" type="number" step="any" min="0" required defaultValue={legs[edit]?.radius??0} disabled={!legs.length||edit===0}/></label>
        </div>
        <small>Радиус скругляет стык с предыдущей стороной. Размеры задаются до пересечения прямых. Угол отсчитывается от +X против часовой стрелки.</small>
        <footer><button type="submit">{edit<0?'Добавить сторону':'Обновить сторону'}</button>
          <button type="button" disabled={!legs.length||edit>=0} onClick={()=>{set(legs.slice(0,-1));warn('');}}>Шаг назад</button>
          <button type="button" disabled={edit>=0||legs.length<2||distance(plan.first,plan.end)<1e-5} onClick={()=>{
            const [u,v]=delta(plan.end,plan.first);append({polar:false,u,v,radius:0});
          }}>Замкнуть</button>
        </footer>
      </form>
      <label><input type="checkbox" checked={linked} onChange={e=>link(e.target.checked)}/> Сохранить размеры в ƒx → Построения</label>
      {error&&<div role="alert">{error}</div>}
      <footer><button disabled={!legs.length||edit>=0} onClick={async()=>{
        lock(true);
        try{
          const ok=linked?await c.ops.buildPlan({kind:'path',origin:plan.first,steps:legs.map(({polar,u,v,radius})=>({
            kind:polar?'line':'delta',u,v,radius
          }))},'Контур '+(c.features.length+1),c.style,c.layer):await c.ops.batch(plan.shapes,[],true);
          if(ok)close();
          else warn('Не удалось создать контур. Проверьте геометрию.');
        }finally{lock(false);}
      }}>Создать контур</button><button onClick={close}>Отмена</button></footer>
    </fieldset>
  </dialog>;
}