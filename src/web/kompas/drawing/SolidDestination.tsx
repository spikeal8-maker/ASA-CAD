import { useState } from 'react';
import { serializeCadDocument, type CadPartDocument } from '../../../contracts/document';
import type { DraftDocument } from '../../../contracts/drafting';
import type { SolidRecipe } from '../../../application/DrawingSolidRecipe';
import type { LocalCadProject } from '../../../host/LocalCadProjects';
import type { ProjectTabs } from '../../launcher/useProjectTabs';
import { download } from './DrawingFiles';
import { useLabCopy } from '../../launcher/useLabCopy';

type Props={
  target?:import('../../../browser/LinkedDrawingHost').LinkedPart;
  doc:DraftDocument;session?:ProjectTabs;linked:boolean;part:CadPartDocument;recipe:SolidRecipe;
  busy:boolean;work:(value:boolean)=>void;warn:(error:string)=>void;reset:()=>void;
};
export function SolidDestination({doc,session,linked,part,recipe,busy,work,warn,reset,target}:Props){
  const [choices,show]=useState<LocalCadProject[]>(),[index,select]=useState(0);
  const copy=useLabCopy();
  async function run(action:()=>Promise<void>){
    try{work(true);warn('');await action();}
    catch(e){warn((e as Error).message);}
    finally{work(false);}
  }
  if(target&&session)return <>
    <button disabled={busy} onClick={reset}>К параметрам</button>
    <button className="primary" disabled={busy}
      onClick={()=>run(()=>session.revise(target,doc,recipe,part))}>Обновить деталь</button>
  </>;
  if(choices&&session)return <>
    <button disabled={busy} onClick={()=>{show(undefined);warn('');}}>Назад</button>
    <label>Совпадающая деталь <select value={index} onChange={e=>select(Number(e.target.value))}>
      {choices.map((p,i)=><option key={p.id} value={i}>{p.title} · ред. {p.revision}</option>)}
    </select></label>
    <button className="primary" disabled={busy}
      onClick={()=>run(()=>session.attach(part,choices[index],doc,recipe))}>Связать и открыть</button>
  </>;
  return <>
    <button disabled={busy} onClick={reset}>К контурам</button>
    <button disabled={busy} onClick={()=>download(part.title+'.asa-cad.json',serializeCadDocument(part),'application/json')}>Скачать деталь</button>
    {session&&linked&&<button disabled={busy} onClick={()=>run(async()=>{
      const matches=await session.matching(part);
      if(!matches.length)throw Error('Совпадающих деталей нет. Для привязки нужны те же контуры, плоскости и параметры выдавливания без ручных правок.');
      select(0);show(matches);
    })}>Связать существующую</button>}
    {session&&<button className="primary" disabled={busy}
      onClick={()=>run(()=>session.copy(part,part.title,true,linked?{doc,recipe}:undefined))}>Создать в новой вкладке</button>}
    {copy&&<button className="primary" disabled={busy}
      onClick={()=>run(()=>copy(part,part.title))}>Создать деталь в ASA Lab</button>}
  </>;
}
