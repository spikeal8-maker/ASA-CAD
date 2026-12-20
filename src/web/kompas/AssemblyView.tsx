import { useEffect, useRef, useState } from 'react';
import type { CadAssemblyDocument } from '../../contracts/document';
import { assemblyKey, shareAssemblyView } from '../viewport/DocumentCard';
import mount from '../preview/entry';
import './assembly-view.css';

const messages={
  pending:'Строим сборку…',empty:'В выбранных деталях пока нет объёмных тел.',
  failed:'Не удалось построить сборку. Состав и координаты сохранены в документе.',
  ready:'',
};

export function AssemblyView({doc}:{doc:CadAssemblyDocument}){
  const host=useRef<HTMLDivElement>(null);
  const [state,report]=useState<keyof typeof messages>('pending');
  const [attempt,retry]=useState(0);
  // CadApplication edits the document in place. Coordinates, visibility and
  // pinned source revision are what invalidate the geometry, not form inputs.
  const key=assemblyKey(doc);
  const empty=!doc.occurrences.some(o=>o.visible&&!o.suppressed);
  useEffect(()=>{
    const node=host.current;
    if(!node||empty)return;
    let active=true;
    report('pending');
    let resolve!:(value:HTMLCanvasElement|undefined)=>void;
    const canvas=new Promise<HTMLCanvasElement|undefined>(done=>{resolve=done;});
    const detach=shareAssemblyView(key,canvas);
    let dispose:(()=>void)|undefined;
    function failed(reason:'empty'|'failed') {
      if(active){resolve(undefined);report(reason);}
    }
    const timer=window.setTimeout(()=>{
      try {
        const handle=mount(node,doc,{passive:false,snapshot:true,unavailable:failed,
          ready(){
            if(!active)return;
            resolve(node.querySelector('canvas')??undefined);
            report('ready');
          }});
        dispose=()=>handle.dispose();
      } catch {failed('failed');}
    },160);
    return ()=>{
      active=false;window.clearTimeout(timer);detach();resolve(undefined);
      dispose?.();node.replaceChildren();
    };
  },[key,empty,attempt]);
  return <figure className="kd-assembly-view" aria-label="Модель сборки" data-state={empty?'empty':state}>
    <div ref={host} className="kd-assembly-stage"/>
    {(empty||state!=='ready') && <div className="kd-assembly-info" role="status">
      {empty?(doc.occurrences.length?'Все компоненты скрыты или исключены из расчёта.':'Добавьте первую деталь, чтобы увидеть сборку.'):messages[state]}
      {!empty&&state==='failed'&&<button onClick={()=>retry(n=>n+1)}>Повторить</button>}
    </div>}
  </figure>;
}
