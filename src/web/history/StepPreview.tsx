import {useEffect,useRef,useState} from 'react';
import type {CadPartDocument} from '../../contracts/document';
import {historySnapshot} from '../fusion/HistorySnapshot';
import mount from '../preview/entry';

export function StepPreview({part,depth,edit}:{part:Readonly<CadPartDocument>;depth?:number;
  edit?:import('../../contracts/commands').CadCommandMap['feature.editParameter']}){
  const host=useRef<HTMLDivElement>(null);
  const [state,set]=useState('pending');
  useEffect(()=>{
    const target=host.current!;
    set('pending');
    let preview:ReturnType<typeof mount>|undefined;
    // Dragging the history slider should not queue a series of OCC jobs.
    const timer=setTimeout(()=>{
      try{
        const model=edit?{kind:'operation-preview',part,edit}:depth===undefined?part:historySnapshot(part,depth);
        preview=mount(target,model,{passive:false,snapshot:true,ready:()=>set('ready'),unavailable:set});
      }catch{set('failed');}
    },110);
    return ()=>{clearTimeout(timer);preview?.dispose();};
  },[part,depth,edit,part.features,part.sketches,part.dimensions]);
  return <div className="cad-step-preview" data-state={state}>
    <div ref={host}/>{state!=='ready'&&<output>{state==='pending'?'Построение…':state==='empty'?
      'На этом шаге нет видимых тел':'Не удалось построить предпросмотр'}</output>}
  </div>;
}
