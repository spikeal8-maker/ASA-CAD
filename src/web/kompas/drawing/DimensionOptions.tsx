import type { MeasureFormat } from '../../../contracts/drawingText';
import type { DraftGeometry } from '../../../contracts/drafting';
import { angle, distance, polar } from '../../../contracts/drafting';
import { add, delta, dot, fmt } from './geometry';
import type { DraftController } from './useDraftCommands';

export function offsetDimension(g:DraftGeometry, gap:number, scale:number) {
  const [a,b,c]=g.points;
  const t=g.direction==='vertical'?Math.PI/2:g.direction==='horizontal'?0:angle(a,b);
  const normal=polar([0,0],1,t+Math.PI/2);
  const before=dot(delta(a,c),normal);
  const by=gap/scale-before;
  return add(c,[normal[0]*by,normal[1]*by]);
}
export function dimensionGap(g:DraftGeometry,scale:number) {
  const [a,b,c]=g.points;
  const t=g.direction==='vertical'?Math.PI/2:g.direction==='horizontal'?0:angle(a,b);
  return dot(delta(a,c),polar([0,0],1,t+Math.PI/2))*scale;
}
export function DistancePanel({c}:{c:DraftController}) {
  const [a,b]=c.points;
  if(!a||!b)return <small>Привязки учитываются. Alt отключает их на время выбора.</small>;
  const [dx,dy]=delta(a,b);
  return <div className="kd-form">
    <strong>Расстояние {fmt(distance(a,b))} мм</strong>
    <div>ΔX {fmt(dx)} мм　 ΔY {fmt(dy)} мм</div><div>Угол {fmt(angle(a,b)*180/Math.PI)}°</div>
    <button onClick={()=>c.toDimension()}>Поставить линейный размер</button>
    <button onClick={()=>c.start('distance')}>Измерить ещё</button>
  </div>;
}
export function DimensionOptions({v,set,linear}:{v:MeasureFormat;set:(v:MeasureFormat)=>void;linear:boolean}) {
  return <>
    <label>Точность<select value={v.decimals??'auto'} onChange={e=>set({...v,decimals:e.target.value==='auto'?undefined:+e.target.value})}>
      <option value="auto">Авто</option>{[0,1,2,3,4,5,6].map(n=><option key={n} value={n}>{(1).toFixed(n).replace('.',',')}</option>)}
    </select></label>
    <label>До значения<input maxLength={36} value={v.prefix??''} onChange={e=>set({...v,prefix:e.target.value})}/></label>
    <label>После значения<input maxLength={36} value={v.suffix??''} onChange={e=>set({...v,suffix:e.target.value})}/></label>
    {(['upper','lower'] as const).map((key,i)=><label key={key}>{i?'Нижнее откл.':'Верхнее откл.'}
      <input type="number" step="any" defaultValue={v[key]} placeholder="—"
        onChange={e=>set({...v,[key]:e.target.value===''?undefined:e.target.valueAsNumber})}/></label>)}
    {linear && <>
      <label>Стрелки<select value={v.placement??'auto'} onChange={e=>set({...v,placement:e.target.value as MeasureFormat['placement']})}>
        <option value="auto">Авто</option><option value="inside">Внутри</option><option value="outside">Снаружи</option>
      </select></label>
      <label>Надпись<select value={v.position??'middle'} onChange={e=>set({...v,position:e.target.value as MeasureFormat['position']})}>
        <option value="middle">Посередине</option><option value="start">У начала</option><option value="end">У конца</option>
      </select></label>
    </>}
  </>;
}
