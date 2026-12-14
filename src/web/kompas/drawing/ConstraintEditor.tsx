import {outputs} from '../../../contracts/drawingFeatures';
import {FeatureEditor} from './FeatureEditor';
import {HistoryPanel} from './HistoryPanel';
import {generated} from '../../../contracts/drawingRepeats';
import {RepeatEditor} from './RepeatEditor';
import {useEffect,useRef,useState} from 'react';
import {inferRules} from '../../../contracts/drawingInference';
import {ruleNames,supported,type DrawingState,type DrawingRule,type ParamAction} from '../../../contracts/drawingRules';
import type {CadApplication} from '../../../contracts/application';
import type {DraftController} from './useDraftCommands';
import {RuleForm} from './RuleForm';
import './constraints.css';

type Props={state:DrawingState;c:DraftController;app:CadApplication;close:()=>void};
export function ConstraintEditor({state,c,app,close}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const d=dialog.current!;d.showModal();return ()=>d.close();
  },[]);
  const [busy,lock]=useState(false),[message,warn]=useState('');
  const [index,choose]=useState(-1),[query,filter]=useState('');
  const [featureKey,focus]=useState<string>();
  const [tab,show]=useState(c.selected&&outputs(state).has(c.selected.id)?3:0);
  const {equations:eq,track}=state;
  const rules=eq?.rules??[],current=rules[index];
  const excluded=new Set(state.patterns?.flatMap(p=>p.rows.flat()));
  for(const id of outputs(state))excluded.add(id);
  for(const id of generated(state))excluded.add(id);
  const list=c.list.filter(e=>supported(e)&&!excluded.has(e.id));
  const order=new Map(state.entities.map((e,i)=>[e.id,'№'+(i+1)]));
  const [candidate,offer]=useState<DrawingRule[]>();
  const cursor=track?.cursor??0,length=track?.steps.length??0;
  async function run(param:ParamAction,next=-1){
    if(busy)return;
    warn('');lock(true);
    if(param.op==='modify')focus(param.key);
    if(param.op==='build')focus(undefined);
    try{
      const result=await app.execute({id:'draft.batch',payload:{sheetId:c.sheet?.id,add:[],remove:[],param}});
      if(result.ok){
        choose(next);offer(undefined);filter('');
      }
      else warn(result.error?.message??'Ошибка перестроения');
    }finally{lock(false);}
  }
  const go=(index:number)=>run({op:'replay',index});
  const solve=(rules:DrawingRule[],next=-1)=>run({op:'solve',rules},next);
  function select(i:number){
    choose(i);warn('');
    dialog.current?.scrollTo({top:0});
  }
  const curves=(state.features??[]).flatMap((f,i)=>f.plan.kind==='curve'&&f.plan.rules?.length?
    [{key:f.key,label:(i+1)+' · '+f.name,count:f.plan.rules.length}]:[]);
  const rows=rules.map((r,i)=>({i,title:ruleNames[r.kind]+' '+r.ids.map(id=>order.get(id)).join(' / ')+
    (r.value?' = '+r.value+(r.kind==='angle'?'°':' мм'):'')+(r.off?' · откл.':'')})).reverse();
  return <dialog className="kd-rel" ref={dialog} aria-label="Параметрика и история" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <fieldset disabled={busy}>
      <div className="kd-rel-line">
        <button aria-pressed={tab===0} onClick={()=>show(0)}>Ограничения · {rules.filter(r=>!r.off).length+curves.reduce((n,f)=>n+f.count,0)}</button>
        <button aria-pressed={tab===3} onClick={()=>show(3)}>Построения · {state.features?.length??0}</button>
        <button aria-pressed={tab===1} onClick={()=>show(1)}>Массивы · {state.repeats?.length??0}</button>
        <button aria-pressed={tab===2} onClick={()=>show(2)}>История · {cursor}/{length}</button>
        <button onClick={close} aria-label="Закрыть параметрику">✕</button>
      </div>
      {cursor<length&&<p>Следующее изменение заменит шаги после №{cursor}.</p>}
      {message&&<p role="alert">{message}</p>}
      {tab===3?<FeatureEditor key={cursor} state={state} selected={state.features?.find(f=>f.key===featureKey)?.ids[0]??c.selected?.id} run={run} style={c.style} layer={c.layer}/>:tab===1?<RepeatEditor features={state.repeats??[]} order={order} run={run}/>:tab===2?<HistoryPanel keys={state.features?.map(f=>f.key)??[]} showFeature={key=>{focus(key);show(3);dialog.current?.scrollTo({top:0});}} track={track} rules={rules} go={go} edit={i=>{choose(i);show(0);warn('');}}/>:<div className="kd-rel-grid">
        <div>
          <RuleForm key={index+'-'+cursor} list={list} rule={current} initial={c.selected} label={e=>order.get(e.id)!}
            submit={r=>solve(current?rules.map((x,i)=>i===index?r:x):[...rules,r])}/>
          {current&&<div className="kd-rel-line">
            <button onClick={()=>solve(rules.map((r,i)=>index===i?{...r,off:!r.off}:r),index)}>{current.off?'Включить':'Отключить'}</button>
            <button onClick={()=>solve(rules.filter((_,i)=>i!==index))}>Удалить связь</button>
          </div>}
        </div>
        <section>
          {curves.map(f=><button key={f.key} onClick={()=>{focus(f.key);show(3);dialog.current?.scrollTo({top:0});}}>
            {f.label} · Связи точек ({f.count})
          </button>)}
          <strong>PlaneGCS · {eq?.dof==null?'нет оценки':eq.dof+' степ. свободы'}</strong>
          <small>Для связанных объектов{eq?.redundant?' · избыточные связи':''}</small>
          {candidate?<div>
            <p>Найдено связей · {candidate.length-rules.length}. Концы, горизонтали, вертикали и касания на видимых слоях.</p>
            <div className="kd-rel-line">
              <button disabled={candidate.length===rules.length} onClick={()=>solve(candidate)}>Применить связи</button>
              <button onClick={()=>offer(undefined)}>Отмена</button>
            </div>
          </div>:<button disabled={!list.length} onClick={()=>offer(inferRules(list,rules))}>Распознать связи</button>}
          <button aria-pressed={!current} onClick={()=>{select(-1);}}>＋ Новая связь</button>
          <input type="search" aria-label="Поиск связи" placeholder="Название или № объекта" value={query} onChange={e=>filter(e.target.value)}/>
          <div className="kd-rel-list">{rows.filter(row=>row.title.toLowerCase().includes(query.toLowerCase())).map(({i,title})=>
            <button key={i} aria-pressed={index===i} onClick={()=>select(i)}>{title}</button>)}</div>
        </section>
      </div>}
    </fieldset>
  </dialog>;
}