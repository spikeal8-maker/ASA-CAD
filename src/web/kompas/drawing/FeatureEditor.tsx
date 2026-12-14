import {useState} from 'react';
import {geometry,profiles,type Feature,type Plan} from '../../../contracts/drawingFeatures';
import type {DrawingState,ParamAction} from '../../../contracts/drawingRules';
import type {CadDraftId} from '../../../contracts/ids';
import type {Stroke} from '../../../contracts/drafting';
import {controlPreview} from './ControlPreview';
import {curveShape} from '../../../contracts/curvePlan';
import {segments} from '../../../contracts/curveClip';
import {CurveControls} from './CurveControls';
import {Numeric,Pair,PathFields} from './PathFields';
import {preview} from './RuleForm';
import './features.css';

type Props={state:DrawingState;selected?:CadDraftId;run:(a:ParamAction)=>void;style:Stroke;layer:string};
export function FeatureEditor(props:Props){
  const features=props.state.features??[];
  const active=features.find(f=>props.selected&&f.ids.includes(props.selected));
  const [key,select]=useState<string>(active?.key??features.at(-1)?.key??'');
  const current=features.find(f=>f.key===key);
  return <section className="kd-features">
    <div className="kd-rel-line">
      <select aria-label="Построение" value={current?.key??''} onChange={e=>{select(e.target.value);e.target.closest('dialog')?.scrollTo({top:0});}}>
        <option value="">Новый контур</option>
        {features.map((f,i)=><option value={f.key} key={f.key}>{i+1} · {f.name}</option>)}
      </select>
      <button onClick={()=>select('')}>＋ Контур</button>
    </div>
    <FeatureForm {...props} key={current?.key??'new'} f={current}/>
  </section>;
}
function FeatureForm({f,state,run,style,layer}:Props&{f?:Feature}){
  const [name,rename]=useState(f?.name??'Контур '+((state.features?.length??0)+1));
  const [p,set]=useState<Plan>(f?.plan??{kind:'path',origin:[0,0],steps:[]});
  const [grid,change]=useState({kind:'grid' as const,nx:2,ny:1,x:50,y:0});
  let error='',view=null;
  try{
    const map=new Map(state.entities.map(e=>[e.id,e]));
    const curves=profiles(state.features??[],map);
    if(p.kind==='curve'){
      const parts=segments(p,map,curves),active=parts[0];
      view=controlPreview({...p,controls:active.controls},curveShape({...active,lo:0,hi:1}).points,parts.map(c=>curveShape(c).points));
    }else{
      const list=geometry(p,map,curves).map((g,i)=>({...g,id:String(i) as CadDraftId}));
      view=preview(list,[],()=>{});
    }
  }catch(e){error=(e as Error).message;}
  return <div className="kd-rel-grid">
    <form onSubmit={e=>{e.preventDefault();
      run(f?{op:'modify',key:f.key,plan:p,name}:{op:'build',plan:p,name,layer,style});
    }}>
      <input aria-label="Имя построения" required maxLength={100} value={name} onChange={e=>rename(e.target.value)}/>
      {p.kind==='path'&&<PathFields plan={p} set={set} list={state.entities} edit={!!f}/>}
      {p.kind==='curve'&&<>
        {(p.mode==='bezier'||p.mode.startsWith('spline'))&&<>
          {(['entry','exit'] as const).map((k,i)=><select key={k} value={p[k]??''}
            aria-label={i?'Касание в конце':'Касание в начале'} onChange={e=>set({...p,[k]:e.target.value||undefined})}>
            <option value="">{i?'Свободный конец':'Свободное начало'}</option>
            {state.entities.map((e,j)=>e.type==='line'?<option key={e.id} value={e.id}>{i?'К началу':'От конца'} отрезка №{j+1} по касательной</option>:null)}
          </select>)}
        </>}
        {p.clip&&<small>Границы усечения · {[p.clip,p.secondClip].map(c=>c&&
          (c.start?'начало':'конец')+' по №'+(state.entities.findIndex(e=>e.id===c.id)+1)).filter(Boolean).join(', ')}</small>}
        {(p.gap||p.loop)&&<button type="button" onClick={()=>set({...p,clip:undefined,secondClip:undefined,gap:undefined,loop:undefined})}>Восстановить вырезанный участок</button>}
        {!p.gap&&!p.loop&&p.clip&&<button type="button" onClick={()=>set({...p,clip:p.secondClip,secondClip:undefined})}>Снять усечение по границе</button>}
        {!p.gap&&!p.loop&&p.secondClip&&<button type="button" onClick={()=>set({...p,secondClip:undefined})}>Снять вторую границу</button>}
        {f&&<CurveControls p={p} set={set} features={state.features??[]} current={f}/>}
        <small>Координаты контрольных точек, мм. Границы участка задаются в процентах параметра кривой.</small>
        {p.controls.map((pt,i)=><div className="kd-f-pair" key={i}>
          <Pair name={'Точка '+(i+1)} p={pt} set={v=>set({...p,controls:p.controls.map((q,j)=>i===j?v:q)})}/>
          {['bezier','conic','splinePoles'].includes(p.mode)&&<Numeric name={'Вес '+(i+1)} value={p.weights?.[i]??1}
            onChange={w=>set({...p,weights:p.controls.map((_,j)=>i===j?w:p.weights?.[j]??1)})}/>}
        </div>)}
        <div className="kd-f-pair">
          <Numeric name="Начало, %" value={p.lo*100} onChange={t=>set({...p,lo:t/100})}/>
          <Numeric name="Конец, %" value={p.hi*100} onChange={t=>set({...p,hi:t/100})}/>
        </div>
        <button type="button" onClick={()=>set({...p,lo:0,hi:1,clip:undefined,secondClip:undefined,gap:undefined,loop:undefined})}>Вся кривая</button>
      </>}
      {p.kind==='round'&&<>
        <Numeric name="Радиус скругления, мм" value={p.radius} onChange={radius=>set({...p,radius})}/>
        {p.sides.map((e,i)=><div key={i}>
          <small>{e.type==='rectangle'?'Прямоугольник':'Сторона '+(i+1)}</small>
          {e.points.map((q,k)=><div className="kd-f-pair" key={k}>
            <Pair name={'Опора '+(i+1)+'.'+(k+1)} p={q} set={pt=>set({...p,sides:p.sides.map(t=>({...t,
              points:t.points.map(x=>x[0]===q[0]&&x[1]===q[1]?pt:x)}))})}/>
          </div>)}
        </div>)}
      </>}
      {p.kind==='trim'&&(p.left||p.right?<>
        <small>Границы · {[p.left,p.right].filter(Boolean).map(b=>'№'+(state.entities.findIndex(e=>e.id===b!.id)+1)).join(', ')}. Положительное смещение увеличивает вырез.</small>
        <Numeric name="Отступ от границы, мм" value={p.offset} onChange={offset=>set({...p,offset})}/>
      </>:<div className="kd-f-pair">
        {p.limits.map((x,i)=><Numeric key={i} name={'Предел '+(i+1)+', %'} value={x*100}
          onChange={v=>set({...p,limits:i?[p.limits[0],v/100]:[v/100,p.limits[1]]})}/>)}
      </div>)}
      <button className="kd-rel-run" type="submit" disabled={!!error}>{f?'Перестроить операцию':'Построить контур'}</button>
    </form>
    <section>
      {view}
      {p.kind==='curve'&&view&&<small>Нажмите номер для ввода координат. Оранжевые точки отмечают усечение.</small>}
      {error&&<small>{error}</small>}
      {f&&p.kind==='path'&&<details>
        <summary>Массив построения</summary>
        <div className="kd-f-pair">
          {(['nx','ny','x','y'] as const).map((k,i)=><Numeric key={k} name={['Столбцы','Строки','Шаг X','Шаг Y'][i]}
            value={grid[k]} onChange={v=>change({...grid,[k]:v})}/>)}
        </div>
        <button onClick={()=>run({op:'repeat',sources:f.ids,layout:grid})}>Создать сетку</button>
      </details>}
      {f&&<details><summary>Отделить геометрию</summary>
        <p>Останутся текущие объекты без параметров построения.</p>
        <button onClick={()=>run({op:'modify',key:f.key})}>Отделить</button>
      </details>}
    </section>
  </div>;
}