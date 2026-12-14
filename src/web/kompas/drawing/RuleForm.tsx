import {useState} from 'react';
import {angle,distance,type DraftEntity} from '../../../contracts/drafting';
import {arity,isDriver,ruleNames,type DrawingRule,type Port,type RuleKind} from '../../../contracts/drawingRules';
import {fmt} from './geometry';

const ports={a:'Начало',b:'Конец',c:'Центр'};
const names={line:'Отрезок',circle:'Окружность',arc:'Дуга'};
function measure(k:RuleKind,[a,b]:DraftEntity[]){
  if(!a)return '';
  const [p,q]=a.points;
  if(k==='angle')return b?fmt(((angle(b.points[0],b.points[1])-angle(p,q))*180/Math.PI+360)%360):'';
  if(k==='dx'||k==='dy'){const i=k==='dx'?0:1;return fmt(Math.abs(p[i]-q[i]));}
  return fmt(distance(p,q)*(k==='diameter'?2:1));
}
function path(e:DraftEntity){
  const [o,a,b]=e.points;
  if(e.type==='polyline')return 'M'+e.points.join('L');
  if(e.type==='line')return 'M'+o+'L'+a;
  const r=distance(o,a);
  const arc=' A'+r+' '+r+' 0 ';
  if(e.type==='circle')return 'M'+a+arc+'1 1 '+[2*o[0]-a[0],2*o[1]-a[1]]+arc+'1 1 '+a;
  return 'M'+a+arc+(Math.sin(angle(o,b)-angle(o,a))<0?1:0)+' 1 '+b;
}
export function preview(list:DraftEntity[],chosen:DraftEntity[],pick:(e:DraftEntity)=>void){
  const pts=list.flatMap<readonly number[]>(e=>{
    const [[x,y],p]=e.points;
    const r=distance([x,y],p);
    return e.type==='line'||e.type==='polyline'?e.points:[[x-r,y-r],[x+r,y+r]];
  });
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x=Math.min(...xs),y=Math.max(...ys);
  const w=Math.max(...xs)-x,h=y-Math.min(...ys),d=Math.max(w,h)*.045;
  return <svg viewBox={[x-d,-y-d,w+2*d,h+2*d].join(' ')} aria-label="Выбор геометрии">
    <g transform="scale(1,-1)" fill="none">{list.map(e=><g key={e.id} onClick={()=>pick(e)}>
      <path d={path(e)} stroke={['#166ccb','#d25a13','#267940'][chosen.indexOf(e)]??'#657888'}
        strokeWidth={chosen.includes(e)?3:1.3} vectorEffect="non-scaling-stroke"/>
      <path d={path(e)} stroke="transparent" strokeWidth="10" vectorEffect="non-scaling-stroke"/>
    </g>)}</g></svg>;
}

type Props={list:DraftEntity[];initial?:DraftEntity;rule?:DrawingRule;label:(e:DraftEntity)=>string;
  submit:(r:DrawingRule)=>void};
export function RuleForm({list,initial,rule,label,submit}:Props){
  const [kind,change]=useState<RuleKind>(rule?.kind??(initial&&initial.type!=='line'?'radius':'length'));
  const [ids,set]=useState<string[]>(rule?.ids??[initial?.id??'']);
  const [slot,focus]=useState(0);
  const [refs,ref]=useState<Port[]>(rule?.ports??[]);
  const [size,edit]=useState(rule?.value?.toString());
  if(!list.length)return <p>Постройте отрезок, окружность или дугу. Объекты связанного массива редактируются в дереве.</p>;
  const n=arity(kind);
  const items=Array.from({length:n},(_,i)=>list.find(e=>e.id===ids[i])!);
  function pick(i:number,id:string){
    const next=ids.slice();next[i]=id;set(next);
    focus((i+1)%n);edit(undefined);
  }
  const points=items.slice(0,kind==='pointOnCurve'?1:['coincident','symmetric'].includes(kind)?2:0)
    .map((e,i):Port=>e?.type==='circle'?'c':e?.type==='line'&&refs[i]==='c'?'a':refs[i]??'a');
  const value=size??measure(kind,items);
  return <form onSubmit={event=>{
    event.preventDefault();
    submit({kind,ids:items.map(e=>e.id),...(points.length?{ports:points}:{}),
      ...(isDriver(kind)?{value:Number(value.replace(',','.'))}:{}),
      ...(kind==='fixed'?{lock:structuredClone(items[0].points)}:{})});
  }}>
    {preview(list,items,e=>pick(slot,e.id))}
    <small>Нажмите на контур или выберите объект из списка.</small>
    <select aria-label="Вид ограничения" value={kind} onChange={e=>{change(e.target.value as RuleKind);focus(0);edit(undefined);}}>
      {Object.entries(ruleNames).map(([k,name])=><option value={k} key={k}>{name}</option>)}
    </select>
    {items.map((e,i)=><div className="kd-rel-line" key={i}>
      <button type="button" aria-pressed={slot===i} onClick={()=>focus(i)}>{i===2?'Ось':i+1}</button>
      <select aria-label={'Объект '+(i+1)} required value={e?.id??''} onChange={ev=>pick(i,ev.target.value)}>
        <option value="">Выберите объект</option>
        {list.map(x=><option value={x.id} key={x.id}>{label(x)} · {names[x.type as keyof typeof names]} {x.type==='line'?'':'R'}{measure('length',[x])}</option>)}
      </select>
      {points[i]&&<select aria-label={'Точка '+(i+1)} value={points[i]} onChange={ev=>{
        const next=refs.slice();next[i]=ev.target.value as Port;ref(next);}}>
        {Object.entries(ports).map(([k,t])=><option key={k} value={k}
          disabled={k==='c'?e?.type==='line':e?.type==='circle'}>{t}</option>)}
      </select>}
    </div>)}
    {isDriver(kind)&&<label className="kd-rel-line">{kind==='angle'?'Угол, °':'Размер, мм'}
      <input required inputMode="decimal" aria-label="Значение ограничения" value={value} onChange={e=>edit(e.target.value)}/>
    </label>}
    <button className="kd-rel-run" type="submit">{rule?'Перестроить':'Добавить ограничение'}</button>
  </form>;
}