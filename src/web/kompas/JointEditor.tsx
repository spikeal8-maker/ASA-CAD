import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isPassive } from '../../contracts/fourBar';
import { editComponent } from '../../application/commands/AssemblyComponent';
import { isJoint, jointFrame, moves, type Joint, type JointEdit, type JointFrame, type JointKind, type JointSpec } from '../../contracts/assemblyJoints';
import type { CadAssemblyDocument } from '../../contracts/document';
import type { CadOccurrenceId } from '../../contracts/ids';
import { composePose, samePose, neutral } from '../../contracts/jointTransforms';
import type { V3 } from '../../contracts/spatial';
import { MotionLinkFields } from './MotionLink';
import { Drives, Numeric, Port, types } from './JointFields';
import type { JointPreview } from './AssemblyView';
import type { WorkspaceProps } from './WorkspaceProps';
import './joints.css';

type Common={doc:CadAssemblyDocument;disabled:boolean; apply(p:JointEdit):Promise<boolean>};
const frame=():JointFrame=>({origin:[0,0,0],axis:[0,0,1]});
export function JointList({doc,disabled,apply,open}:Common&{open(joint?:Joint):void}){
  const joints=doc.mates.filter(isJoint).filter(m=>!isPassive(doc,m.id));
  const number=(id:CadOccurrenceId)=>doc.occurrences.findIndex(o=>o.id===id)+1;
  return <section className="kd-joints">
    <header><h2>Сопряжения</h2><button disabled={disabled} onClick={()=>open()}>Создать соединение</button></header>
    {joints.map(j=><div key={j.id} className="kd-component-buttons">
      <button disabled={disabled} onClick={()=>open(j)}>
        {j.parameters.loop?'Четырёхзвенник · '+j.parameters.values.angle+'°':
          types[j.parameters.kind]+' · '+j.occurrenceIds.map(number).join(' → ')}
      </button>
      <button disabled={disabled} onClick={()=>void apply({op:'suppressJoint',id:j.id,suppressed:!j.suppressed})}>
        {j.suppressed?'Включить':'Отключить'}
      </button>
      <button disabled={disabled} onClick={()=>void apply({op:'detach',id:j.id})}>Разъединить</button>
    </div>)}
  </section>;
}
type Props=Common&Pick<WorkspaceProps,'setPendingEdit'>&{
  joint?:Joint; close():void; preview(p?:JointPreview):void;
};
const rounded=(v:V3):V3=>[+v[0].toFixed(7),+v[1].toFixed(7),+v[2].toFixed(7)];

export function JointEditor({doc,joint,preview,close,apply,disabled,setPendingEdit}:Props){
  const items=doc.occurrences;
  const [base,setBase]=useState(joint?.occurrenceIds[0]??items[0].id);
  const [tip,setTip]=useState(joint?.occurrenceIds[1]??items.at(-1)!.id);
  const [s,update]=useState<JointSpec>(joint?.parameters??{kind:'revolute',base:frame(),tip:frame(),values:{angle:0}});
  const [keep,retain]=useState(joint?!samePose(joint.parameters.offset,neutral()):true);
  const [target,pick]=useState<'base'|'tip'>();
  const [hint,say]=useState('');
  const dirty=useRef(false);
  const parent=items.find(o=>o.id===base),child=items.find(o=>o.id===tip);
  function set(v:JointSpec){dirty.current=true;update(v);}
  const edit=useMemo<JointEdit>(()=>joint?
    {op:'adjust',id:joint.id,spec:s,align:!keep}:{op:'attach',parent:base,child:tip,spec:s,asBuilt:keep},[joint,base,tip,s,keep]);
  const result=useMemo(()=>{
    try{
      const draft={...doc};
      editComponent(draft,edit);
      const a=draft.occurrences.find(o=>o.id===base)!,b=draft.occurrences.find(o=>o.id===tip)!;
      const marks=[composePose(a.transform,jointFrame(a,s.base)),composePose(b.transform,jointFrame(b,s.tip))];
      return {poses:draft.occurrences.map(o=>o.transform),marks};
    }catch(error){return {error:(error as Error).message};}
  },[edit,items,doc.mates]);
  useLayoutEffect(()=>{
    say('');
    if(!target)preview({poses:result.poses,marks:result.marks,label:result.error?'Исходное положение':'Предпросмотр соединения'});
    else{
      const item=target==='base'?parent:child;
      preview({label:'Укажите точку на детали «'+item?.name+'»',pick:hit=>{
        if(!hit||items[hit.occurrence]!==item){say('Укажите видимую грань выбранного компонента.');return;}
        set({...s,[target]:{origin:rounded(hit.origin),axis:rounded(hit.axis)}});
        retain(false);pick(undefined);
      }});
    }
    return ()=>preview();
  },[target,preview,result]);
  async function commit(){
    if(result.error||target||disabled||!await apply(edit))return false;
    dirty.current=false;setPendingEdit(null);close();return true;
  }
  useLayoutEffect(()=>{
    if(!dirty.current)return;
    setPendingEdit({apply:commit});
    return ()=>setPendingEdit(null);
  },[edit,result,target,disabled]);
  if(!parent||!child)return <button onClick={close}>Закрыть соединение</button>;
  const swapped=()=>{setBase(tip);setTip(base);set({...s,base:s.tip,tip:s.base});pick(undefined);};
  function port(which:'base'|'tip',title:string){
    const value=which==='base'?parent!:child!;
    return <div>
      <label>{title}<select aria-label={title} value={value.id} disabled={!!joint}
        onChange={e=>{
          const id=e.target.value as CadOccurrenceId;
          if(id===(which==='base'?tip:base))return swapped();
          if(which==='base')setBase(id);else setTip(id);
          set({...s,[which]:frame()});pick(undefined);
        }}>{items.map((item,i)=><option key={item.id} value={item.id}>{i+1}. {item.name}</option>)}</select></label>
      <Port title={title} item={value} frame={s[which]} set={v=>{set({...s,[which]:v});retain(false);}}
        picking={target===which} pick={()=>pick(target===which?undefined:which)}/>
    </div>;
  }
  return <fieldset disabled={disabled} className="kd-jeditor">
    <header><h2>{joint?'Изменить соединение':'Соединение'}</h2><button onClick={close}>Отмена</button></header>
    {joint?.suppressed&&<small>Отключено. Включите соединение после правки для пересчёта.</small>}
    <label>Тип<select aria-label="Тип соединения" value={s.kind} onChange={e=>{
      const kind=e.target.value as JointKind;
      const values=Object.fromEntries(moves[kind].map(k=>[k,s.values[k]??0]));
      set({base:s.base,tip:s.tip,kind,values,gap:s.gap,clock:s.clock,...kind==='screw'?{lead:2}:{}});
    }}>{Object.entries(types).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
    {port('base','Ведущая деталь')}
    {port('tip','Подвижная деталь')}
    {(!joint||!samePose(joint.parameters.offset,neutral()))&&<label className="kd-jkeep">
      <input type="checkbox" checked={keep} onChange={e=>{dirty.current=true;retain(e.target.checked);}}/>
      Сохранить исходное взаимное положение
    </label>}
    <details className="kd-jport">
      <summary>Установка · {s.gap||0} мм · {s.clock||0}°</summary>
      <label>Зазор по оси, мм<Numeric label="Зазор по оси, мм" value={s.gap??0} update={gap=>set({...s,gap})}/></label>
      <label>Угол установки, °<Numeric label="Угол установки, °" value={s.clock??0} update={clock=>set({...s,clock})}/></label>
    </details>
    <MotionLinkFields doc={doc} joint={joint} s={s} set={set}/>
    <Drives s={s} set={set}/>
    {(hint||result.error)&&<p role="alert">{hint||result.error}</p>}
    <button className="kd-jsave" disabled={!!target||!!result.error} onClick={()=>void commit()}>
      {joint?'Применить':'Соединить'}
    </button>
  </fieldset>;
}
