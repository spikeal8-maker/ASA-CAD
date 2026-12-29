import { useEffect, useRef, useState } from 'react';
import type { CadAssemblyDocument, CadTransform } from '../../contracts/document';
import { assemblyKey, shareAssemblyView } from '../viewport/DocumentCard';
import mount, {type AssemblyHit,type PreviewHandle} from '../preview/entry';
import './assembly-view.css';

const messages={
  pending:'Строим сборку…',empty:'В выбранных деталях пока нет объёмных тел.',
  failed:'Не удалось построить сборку. Состав и координаты сохранены в документе.',
  ready:'',
};
export type JointPreview={poses?:CadTransform[];marks?:CadTransform[];highlight?:number[]; label:string; pick?:(hit?:AssemblyHit)=>void};

export function AssemblyView({doc,preview}:{doc:CadAssemblyDocument;preview?:JointPreview}){
  const host=useRef<HTMLDivElement>(null);
  const handle=useRef<PreviewHandle>();
  const pointer=useRef<[number,number]>();
  const [state,report]=useState<keyof typeof messages>('pending');
  const [attempt,retry]=useState(0);
  const key=assemblyKey(doc);
  const empty=!doc.occurrences.some(o=>o.visible&&!o.suppressed);
  useEffect(()=>{
    const node=host.current;
    if(!node||empty)return;
    let active=true;
    report('pending');
    function failed(reason:'empty'|'failed') {if(active)report(reason);}
    const timer=window.setTimeout(()=>{
      try {
        handle.current=mount(node,doc,{passive:false,snapshot:true,unavailable:failed,
          ready(){if(active)report('ready');}});
      } catch {failed('failed');}
    },160);
    return ()=>{
      active=false;window.clearTimeout(timer);
      handle.current?.dispose();handle.current=undefined;node.replaceChildren();
    };
  },[key,empty,attempt]);
  useEffect(()=>{
    if(state!=='ready'||empty||!handle.current)return;
    // Keep uncommitted previews out of saved project cards. Moving a joint
    // reuses the loaded geometry and the user's current orbit and zoom.
    handle.current.pose?.(preview?.poses??doc.occurrences.map(o=>o.transform),preview?.marks,preview?.highlight);
    const canvas=host.current?.querySelector('canvas');
    if(!preview&&canvas)return shareAssemblyView(key,Promise.resolve(canvas));
  },[preview,key,state,empty]);
  return <figure className="kd-assembly-view" aria-label="Модель сборки" data-state={empty?'empty':state}>
    <div ref={host} className="kd-assembly-stage" data-picking={!!preview?.pick}
      onPointerDown={e=>{pointer.current=[e.clientX,e.clientY];}}
      onPointerCancel={()=>{pointer.current=undefined;}}
      onPointerUp={e=>{
        const start=pointer.current;pointer.current=undefined;
        if(!start||e.button!==0||Math.hypot(start[0]-e.clientX,start[1]-e.clientY)>5)return;
        preview?.pick?.(handle.current?.pick?.(e.clientX,e.clientY));
      }}/>
    {preview&&state==='ready'&&<figcaption>{preview.marks&&preview.marks.length===2?<><span>● Ведущая ось</span> · <span>● Подвижная ось</span></>:preview.label}</figcaption>}
    {(empty||state!=='ready') && <div className="kd-assembly-info" role="status">
      {empty?(doc.occurrences.length?'Все компоненты скрыты или исключены из расчёта.':'Добавьте первую деталь, чтобы увидеть сборку.'):messages[state]}
      {!empty&&state==='failed'&&<button onClick={()=>retry(n=>n+1)}>Повторить</button>}
    </div>}
  </figure>;
}
