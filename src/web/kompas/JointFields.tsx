import { construct } from '../../contracts/construction';
import type { CadAssemblyOccurrence } from '../../contracts/document';
import { jointDatums, moves, type JointKind, type JointFrame, type Dof, type JointSpec } from '../../contracts/assemblyJoints';
import { identity, times, vectorOK, type V3 } from '../../contracts/spatial';

export const types:Record<JointKind,string>={
  rigid:'Жёсткое',revolute:'Вращательное',slider:'Поступательное',cylindrical:'Цилиндрическое',
  screw:'Винтовое',planar:'Плоское',ball:'Шаровое',slot:'Палец в пазу',
};
export const labels:Record<Dof,string>={angle:'Поворот, °',distance:'Ход, мм',side:'Поперёк, мм',tilt:'Наклон X, °',swing:'Наклон Y, °'};
const axes=['X','Y','Z'];
export function Numeric({label,value,update}:{label:string;value:number;update:(x:number)=>void}){
  return <input type="number" step="any" aria-label={label} value={Number.isFinite(value)?value:''}
    onChange={e=>update(e.target.valueAsNumber)}/>;
}

type PortProps={
  item:CadAssemblyOccurrence; title:string; frame:JointFrame;set:(v:JointFrame)=>void;
  pick():void; picking:boolean;
};
export function Port({item,title,frame,set,pick,picking}:PortProps){
  const anchors=jointDatums(item);
  const selected=anchors.find(c=>c.id===frame.anchor);
  const geometry=selected&&construct(selected.tool,selected.values);
  const oriented=!!(geometry?.plane||geometry?.axis);
  const idx=identity.findIndex(z=>z.every((v,i)=>v===frame.axis[i]));
  function vector(k:'origin'|'axis',i:number,x:number){
    const value:V3=[...frame[k]];value[i]=x;
    set({...frame,[k]:value});
  }
  return <details className="kd-jport" open={picking||undefined}>
    <summary>{title} · {frame.anchor?anchors.find(c=>c.id===frame.anchor)?.name:
      frame.origin.map(n=>Number.isFinite(n)?+n.toFixed(3):'—').join(', ')} · {oriented?(frame.flip?'встречно':'по опоре'):(idx>=0?axes[idx]:'своя ось')}</summary>
    {anchors.length>0&&<label>Привязка<select aria-label={title+' · привязка'} value={frame.anchor??''}
      onChange={e=>{
        const anchor=anchors.find(c=>c.id===e.target.value);
        set({origin:vectorOK(frame.origin)?frame.origin:[0,0,0],
          axis:vectorOK(frame.axis)&&Math.hypot(...frame.axis)>1e-9?frame.axis:[0,0,1],
          anchor:anchor?.id,anchorTool:anchor?.tool,flip:false});
      }}>
      <option value="">По координатам детали</option>
      {anchors.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </select></label>}
    {!frame.anchor&&<div className="kd-jvector">Точка
      {axes.map((a,i)=><Numeric key={a} label={title+' · '+a} value={frame.origin[i]} update={x=>vector('origin',i,x)}/>)}
    </div>}
    {!oriented&&<div className="kd-jvector">Ось
      {axes.map((a,i)=><Numeric key={a} label={title+' · ось '+a} value={frame.axis[i]} update={x=>vector('axis',i,x)}/>)}
    </div>}
    <div className="kd-component-buttons">
      {!oriented&&axes.map((a,i)=><button key={a} type="button" aria-pressed={i===idx}
        onClick={()=>set({...frame,axis:[...identity[i]]})}>{a}</button>)}
      <button type="button" onClick={()=>set(oriented?{...frame,flip:!frame.flip}:{...frame,axis:times(frame.axis,-1)})}>Обратить ось</button>
      {item.visible&&!item.suppressed&&item.part&&<button type="button" aria-pressed={picking} onClick={pick}>
        {picking?'Отменить выбор':'Точка на модели'}</button>}
    </div>
  </details>;
}

export function Drives({s,set}:{s:JointSpec;set(v:JointSpec):void}){
  return <>
    {s.kind==='screw'&&<label>Шаг, мм/оборот
      <Numeric label="Шаг, мм/оборот" value={s.lead!} update={lead=>set({...s,lead})}/></label>}
    {moves[s.kind].map(k=>{
      const driven=s.drive?.output===k;
      const x=s.values[k]!,limit=s.limits?.[k],initial=k==='distance'||k==='side'?50:180;
      const label=labels[k],range=Number.isFinite(x)?Math.max(Math.abs(x),initial):initial;
      const [min,max]=limit??[-range,range];
      const change=(n:number)=>set({...s,values:{...s.values,[k]:n}});
      const limits=(pair?:[number,number])=>{
        const next={...s.limits};
        if(pair)next[k]=pair;else delete next[k];
        set({...s,limits:next});
      };
      return <div key={k} className="kd-drive">
        {driven?<output>{label} · {Number.isFinite(x)?+x.toFixed(5):'—'} по передаче</output>:<>
        <label>{label}<Numeric label={label} value={x} update={change}/></label>
        <input aria-label={label+' · ползунок'} type="range" min={Number.isFinite(min)?min:-range}
          max={Number.isFinite(max)?max:range} step="any" value={Number.isFinite(x)?x:0}
          onChange={e=>change(Math.min(max,Math.max(min,Math.round(e.target.valueAsNumber*100)/100)))}/></>}
        <div className="kd-drive-limit">
          <label><input type="checkbox" checked={!!limit} aria-label={label+' · пределы'}
            onChange={()=>limits(limit?undefined:[min,max])}/>Пределы</label>
          {limit&&<><Numeric label={label+' · минимум'} value={min} update={v=>limits([v,max])}/>
            <Numeric label={label+' · максимум'} value={max} update={v=>limits([min,v])}/></>}
        </div>
      </div>;
    })}
    {s.kind==='screw'&&Number.isFinite(s.lead!+s.values.angle!)&&<output>Ход по оси · {+(s.lead!*s.values.angle!/360).toFixed(4)} мм</output>}
  </>;
}
