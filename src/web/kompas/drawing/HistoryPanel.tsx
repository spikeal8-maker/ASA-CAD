import {isDriver,type DrawingTrack,type DrawingRule} from '../../../contracts/drawingRules';

import type {CadDraftId} from '../../../contracts/ids';
type Props={showFeature:(key:CadDraftId)=>void;keys:CadDraftId[];track?:DrawingTrack;rules:DrawingRule[];edit:(i:number)=>void;go:(i:number)=>void};
export function HistoryPanel({track,rules,go,edit,keys,showFeature}:Props){
  const cursor=track?.cursor??0,length=track?.steps.length??0;
  // A past value is only editable at the tip via a unique live driver.
  // Never identify a geometry reference by a display number.
  function driver(i:number){
    const step=track?.steps[i-1];
    if(!step||cursor!==length)return -1;
    const before=step.before.equations?.rules??[];
    const changed=step.after.equations?.rules.filter((r,k)=>
      isDriver(r.kind)&&JSON.stringify(r)!==JSON.stringify(before[k]));
    if(changed?.length!==1)return -1;
    const [r]=changed;
    const matches=rules.map((x,k)=>x.kind===r.kind&&x.ids.length===r.ids.length&&
      x.ids.every((id,j)=>r.ids[j]===id)?k:-1).filter(k=>k>=0);
    return matches.length===1?matches[0]:-1;
  }
  return <section className="kd-rel-track">
    <div className="kd-rel-line">
      <button disabled={!cursor} onClick={()=>go(cursor-1)}>← Назад</button>
      <button disabled={cursor===length} onClick={()=>go(cursor+1)}>Вперёд →</button>
    </div>
    <small>Выберите шаг, чтобы вернуть состояние листа. «Изменить размер» открывает действующий параметр с сохранением последующих связей.</small>
    {['Исходное состояние',...(track?.steps??[]).map(s=>s.label)].map((t,i)=>{
      const index=driver(i);
      const step=track?.steps[i-1];
      const changed=step?.after.features?.filter(f=>keys.includes(f.key)&&
        !step.before.features?.some(b=>b.key===f.key&&JSON.stringify(f.plan)===JSON.stringify(b.plan)));
      const key=step?.after.append?.key??(changed?.length===1?changed[0].key:undefined);
      const feature=cursor===length&&key&&keys.includes(key)?key:undefined;
      return <div key={i} className="kd-rel-step">
        <button aria-pressed={cursor===i} disabled={i===cursor} onClick={()=>go(i)}>{i}　{t}</button>
        {feature&&<button onClick={()=>showFeature(feature)}>Параметры</button>}
        {index>=0&&<button onClick={()=>edit(index)}>Изменить размер</button>}
      </div>;
    })}
  </section>;
}