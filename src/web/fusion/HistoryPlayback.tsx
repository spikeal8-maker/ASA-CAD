import React from 'react';
import type {CadPartDocument} from '../../contracts/document';
import mount from '../preview/entry';
import {historySnapshot} from './HistorySnapshot';

const controls=[
  ['start','В начало истории','M2.5 3h2v10h-2zM13 3 5 8l8 5z'],
  ['back','Предыдущий элемент','M10.5 3 3.5 8l7 5z'],
  ['play','Воспроизвести историю','M4.5 3 13 8l-8.5 5z'],
  ['forward','Следующий элемент','M5.5 3 12.5 8l-7 5z'],
  ['end','В конец истории','M3 3l8 5-8 5zM11.5 3h2v10h-2z'],
];

export function HistoryPlayback({part,blocked,edit}:{part:Readonly<CadPartDocument>|null;blocked?:boolean;edit?:(id:string)=>void}){
  const [step,go]=React.useState(0);
  const [playing,play]=React.useState(false);
  const [state,status]=React.useState('pending');
  const dialog=React.useRef<HTMLDialogElement>(null),view=React.useRef<HTMLDivElement>(null);
  const count=part?.features.length??0;
  const active=!!part&&!blocked&&step>0&&step<=count;
  const close=()=>{play(false);go(0);};
  function show(n:number,auto=false){play(auto);if(n!==step){status('pending');go(n);}}
  function click(key:string){
    if(key==='play'){
      if(playing)play(false);
      else show(step&&step<count?step:1,true);
    }else if(key==='start')show(1);
    else if(key==='end')show(count);
    else if(key==='back')show(Math.max(1,(step||count)-1));
    else show(Math.min(step+1,count));
  }
  React.useLayoutEffect(()=>{
    const d=dialog.current;
    if(!active||!d){close();return;}
    d.showModal();
    return ()=>d.close();
  },[active,part?.documentId]);
  React.useLayoutEffect(()=>{
    if(!active||!view.current)return;
    status('pending');
    const handle=mount(view.current,historySnapshot(part,step),{passive:false,snapshot:true,
      ready:()=>status('ready'),unavailable:reason=>{status(reason);if(reason==='failed')play(false);}});
    return ()=>handle.dispose();
  },[active,part,step]);
  React.useEffect(()=>{
    if(!active||!playing||state==='pending')return;
    if(step===count){play(false);return;}
    const timer=setTimeout(()=>show(step+1,true),1200);
    return ()=>clearTimeout(timer);
  },[active,playing,step,count,state]);

  const buttons=<div className="live-timeline-playback" role="group" aria-label="Прокрутка истории">
    {controls.map(([key,label,path])=>{
      const pause=key==='play'&&playing;
      const title=pause?'Приостановить историю':label;
      const limit=step>0&&(step===1&&key==='back'||step===count&&key==='forward');
      return <button key={key} type="button" disabled={!count||blocked||limit}
        data-timeline-control={key} title={title} aria-label={title} onClick={()=>click(key)}>
        <svg viewBox="0 0 16 16" width="19" height="19" aria-hidden="true">
          <path d={pause?'M4 3h3v10H4zm5 0h3v10H9z':path} fill="currentColor"/>
        </svg>
      </button>;
    })}
  </div>;
  if(!active)return buttons;
  return <dialog ref={dialog} className="fu-history" aria-label="Просмотр истории построения"
    onCancel={e=>{e.preventDefault();close();}} onKeyDown={e=>e.stopPropagation()}>
    <header><strong>Шаг {step} из {count} · {part.features[step-1].name}</strong>
      {edit&&<button type="button" className="fu-history-edit" onClick={()=>{
        close();edit(part.features[step-1].id);
      }}>Изменить шаг</button>}
      <button type="button" className="fu-history-close" onClick={close}>К модели</button></header>
    <div key={step} ref={view} className="fu-history-view" data-status={state}/>
    {state!=='ready'&&<output>{state==='pending'?'Построение…':state==='empty'?'Нет видимых тел':'Не удалось построить шаг'}</output>}
    <input type="range" min={1} max={count} value={step} aria-label="Шаг истории" onChange={e=>show(+e.target.value)}/>
    {buttons}
  </dialog>;
}
