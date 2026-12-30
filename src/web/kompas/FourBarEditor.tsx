import { useEffect,useLayoutEffect,useMemo,useRef,useState } from 'react';
import { editComponent } from '../../application/commands/AssemblyComponent';
import type { CadAssemblyDocument } from '../../contracts/document';
import { jointFrame,type Joint,type JointEdit } from '../../contracts/assemblyJoints';
import { barSpec,solveLoop,type FourBarSpec } from '../../contracts/fourBar';
import { composePose as pose } from '../../contracts/jointTransforms';
import type { JointPreview } from './AssemblyView';
import type { WorkspaceProps } from './WorkspaceProps';
import { Numeric } from './JointFields';
import { axisChange,initialBars,LoopAxes,type PickAxis } from './LoopAxes';
import './four-bar.css';

type Props=Pick<WorkspaceProps,'setPendingEdit'>&{
  doc:CadAssemblyDocument;disabled:boolean;apply(p:JointEdit):Promise<boolean>;
  joint?:Joint;close():void;preview(p?:JointPreview):void;
};

export function FourBarEditor({doc,disabled,apply,joint,preview,close,setPendingEdit}:Props){
  const [s,update]=useState<FourBarSpec>(()=>joint?barSpec(doc,joint):initialBars(doc));
  const [target,pick]=useState<PickAxis>(),[hint,say]=useState(''),[playing,play]=useState(false);
  const dirty=useRef(false);
  const [lo,hi]=s.limit??[-180,180];
  const command=useMemo<JointEdit>(()=>({op:'fourBar',spec:s,id:joint?.id}),[s,joint]);
  const result=useMemo(()=>{
    try{
      const answer=solveLoop(doc,s,jointFrame);
      const draft={...doc};
      editComponent(draft,command);
      const base=draft.occurrences.find(o=>o.id===s.bars[0].id)!;
      const origin=pose(base.transform,jointFrame(base,s.bars[0].start));
      return {...answer,marks:answer.marks.map(x=>pose(origin,x)),poses:draft.occurrences.map(o=>o.transform)};
    }catch(error){return {error:(error as Error).message};}
  },[s,command,doc.occurrences,doc.mates]);
  function set(spec:FourBarSpec){dirty.current=true;play(false);pick(undefined);say('');update(spec);}
  async function commit(){
    play(false);
    if(!!result.error||target||disabled||!await apply(command))return false;
    dirty.current=false;setPendingEdit(null);close();return true;
  }
  useLayoutEffect(()=>{
    if(!dirty.current)return;
    setPendingEdit({apply:commit});
    return ()=>setPendingEdit(null);
  },[command,result,target,disabled]);
  useLayoutEffect(()=>{
    if(!target)preview({
      poses:'poses' in result?result.poses:undefined,
      marks:!joint?.suppressed&&'marks' in result?result.marks:undefined,
      label:joint?.suppressed?'Механизм отключён':result.error?'Исходное положение':'A · стойка   B · кривошип   C · шатун   D · коромысло',
    });
    else{
      const item=doc.occurrences.find(o=>o.id===s.bars[target.index].id)!;
      preview({label:'Укажите точку на «'+item.name+'»',pick:hit=>{
        if(!hit||doc.occurrences[hit.occurrence]!==item){say('Укажите грань на выбранном звене.');return;}
        set(axisChange(s,target,{origin:hit.origin,axis:hit.axis}));
      }});
    }
    return ()=>preview();
  },[preview,target,result,s]);
  useEffect(()=>{
    if(!playing)return;
    if(result.error||target||disabled){play(false);return;}
    const timer=setTimeout(()=>{
      const step=Math.min(3,(hi-lo)/60);
      let angle=+(s.angle+step).toFixed(6);
      if(angle>=hi&&s.limit){angle=hi;play(false);}
      else if(angle>180&&!s.limit)angle-=360;
      dirty.current=true;update({...s,angle});
    },50);
    return ()=>clearTimeout(timer);
  },[playing,s,target,disabled,result]);

  return <fieldset className="kd-jeditor kd-loop" disabled={disabled}>
    <header><h2>Четырёхзвенник</h2><button onClick={close}>Отмена</button></header>
    <div className="kd-loop-drive">
      <label>Угол AB к AD, °<Numeric label="Угол кривошипа" value={s.angle} update={angle=>set({...s,angle})}/></label>
      <button disabled={!!target||!!result.error||!!joint?.suppressed} aria-pressed={playing} onClick={()=>play(!playing)}>
        {playing?'Пауза':'Пуск'}
      </button>
    </div>
    <input type="range" min={Number.isFinite(lo)?lo:-180} max={Number.isFinite(hi)?hi:180}
      aria-label="Угол кривошипа · ползунок" step="any" value={Number.isFinite(s.angle)?s.angle:0}
      onChange={e=>set({...s,angle:+e.target.valueAsNumber.toFixed(2)})}/>
    <div className="kd-drive-limit">
      <label><input type="checkbox" checked={!!s.limit}
        onChange={e=>set({...s,limit:e.target.checked?[-180,180]:undefined})}/>Пределы</label>
      {s.limit&&<><Numeric label="Минимальный угол" value={lo} update={n=>set({...s,limit:[n,hi]})}/>
        <Numeric label="Максимальный угол" value={hi} update={n=>set({...s,limit:[lo,n]})}/></>}
    </div>
    <label>Положение C<select aria-label="Ветвь замыкания" value={s.side}
      onChange={e=>set({...s,side:e.target.value==='1'?1:-1})}>
      <option value="1">Слева от B → D</option><option value="-1">Справа от B → D</option></select></label>
    {'lengths' in result&&<output>{result.spherical?'Сферический · ':''}AD · AB · BC · DC = {result.lengths.map(x=>+x.toFixed(2)).join(' · ')} {result.spherical?'°':doc.units==='mm'?'мм':doc.units}
      <br/>Шарнир B {+result.rod.toFixed(2)}° · D {+result.rocker.toFixed(2)}°</output>}
    {(hint||result.error)&&<p role="alert">{hint||result.error}</p>}
    <button className="kd-jsave" disabled={!!target||!!result.error} onClick={()=>void commit()}>
      {joint?'Применить':'Замкнуть механизм'}
    </button>
    <LoopAxes doc={doc} locked={!!joint} s={s} set={set} target={target} pick={v=>{say('');play(false);pick(v);}}/>
  </fieldset>;
}
