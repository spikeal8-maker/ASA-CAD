import type {CurvePlan} from '../../../contracts/curvePlan';
import type {Feature} from '../../../contracts/drawingFeatures';
import {joinEnd,controlKinds,sized,tangentPoint,type ControlRule} from '../../../contracts/curveControls';
import {distance,type Point} from '../../../contracts/drafting';
import {Numeric} from './PathFields';

type Props={p:CurvePlan;set:(p:CurvePlan)=>void;features:Feature[];current:Feature};
function measure(k:string,a:Point,b:Point){
  const n=k==='length'?distance(a,b):k==='dx'?Math.abs(a[0]-b[0]):Math.abs(a[1]-b[1]);
  return +n.toFixed(7);
}
export function CurveControls({p,set,features,current}:Props){
  const rules=p.rules??[];
  const save=(next:ControlRule[])=>set({...p,rules:next.length?next:undefined});
  const targets=features.flatMap((f,i)=>f.plan.kind==='curve'?[{
    id:f.key===current.key?undefined:f.ids[0],name:f.key===current.key?'Эта кривая':(i+1)+' · '+f.name,
    plan:f.key===current.key?p:f.plan
  }]:[]);
  const free=p.controls.map((_,i)=>i).filter(i=>!tangentPoint(p,i));
  const canJoin=free.some(j=>joinEnd(p,j))&&targets.some(t=>t.id&&t.plan.controls.some((_,k)=>joinEnd(t.plan,k)));
  return <details className="kd-control-rules">
    <summary>Связи контрольных точек · {rules.length}</summary>
    <small>Номера соответствуют полям «Точка». Можно выбрать точку другой кривой. Чтобы сохранить положение одной точки при изменении размера, зафиксируйте её.</small>
    {rules.map((r,i)=>{
      const other=targets.find(t=>t.id===r.other);
      const replace=(row:ControlRule)=>save(rules.map((v,k)=>k===i?row:v));
      function change(fields:Partial<ControlRule>){
        let {kind,a,other:id}= {...r,...fields};
        if(kind==='smooth'){
          if(!joinEnd(p,a))a=free.find(j=>joinEnd(p,j))!;
          if(!id)id=targets.find(t=>t.id&&t.plan.controls.some((_,j)=>joinEnd(t.plan,j)))?.id;
        }
        const plan=targets.find(t=>t.id===id)!.plan;
        if(kind==='fixed')return replace({kind,a,lock:[...p.controls[a]]});
        const ok=(j:number)=>(id!==undefined||j!==a)&&!tangentPoint(plan,j)&&(kind!=='smooth'||joinEnd(plan,j));
        const j=fields.b??r.b;
        const b=j!==undefined&&plan.controls[j]&&ok(j)?j:plan.controls.findIndex((_,k)=>ok(k));
        if(b<0)return;
        replace({kind,a,b,other:id,...(sized(kind)?{value:measure(kind,p.controls[a],plan.controls[b])}:{})});
      }
      const point=(plan:CurvePlan,first:boolean)=><select aria-label={(first?'Первая точка ':'Вторая точка ')+(i+1)}
        value={first?r.a:r.b} onChange={e=>change(first?{a:+e.target.value}:{b:+e.target.value})}>
        {plan.controls.map((_,j)=><option key={j} value={j}
          disabled={r.kind==='smooth'&&!joinEnd(plan,j)||tangentPoint(plan,j)||(!first&&!r.other&&j===r.a)}>Точка {j+1}</option>)}
      </select>;
      return <div key={i} className="kd-rule-row">
        <div>
          <select aria-label={'Тип связи точек '+(i+1)} value={r.kind}
            onChange={e=>change({kind:e.target.value as ControlRule['kind']})}>
            {Object.entries(controlKinds).map(([v,t])=><option key={v} value={v} disabled={v==='smooth'&&!canJoin}>{t}</option>)}
          </select>
          <button type="button" aria-label={'Удалить связь точек '+(i+1)} onClick={()=>save(rules.filter(x=>x!==r))}>×</button>
        </div>
        {point(p,true)}
        {r.kind!=='fixed'&&other&&<>
          <select aria-label={'Вторая кривая '+(i+1)} value={r.other??''}
            onChange={e=>change({other:targets[e.target.selectedIndex].id})}>
            {targets.map(t=><option value={t.id??''} key={t.name} disabled={r.kind==='smooth'&&(!t.id||!t.plan.controls.some((_,k)=>joinEnd(t.plan,k)))}>{t.name}</option>)}
          </select>
          {point(other.plan,false)}
        </>}
        {sized(r.kind)&&<Numeric name={'Размер связи '+(i+1)+', мм'} value={r.value!} onChange={value=>replace({...r,value})}/>}
      </div>;
    })}
    <button type="button" disabled={!free.length}
      onClick={()=>save([...rules,{kind:'fixed',a:free[0],lock:[...p.controls[free[0]]]}])}>＋ Связь точек</button>
    <small>Связи решаются при перестроении. Точками у касательного отрезка управляет касание.</small>
  </details>;
}
