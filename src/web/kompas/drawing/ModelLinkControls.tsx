import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { modelLink } from '../../../application/ModelProjection';
import { reportCadFailure } from '../../../browser/LabDiagnostics';
import { watchModel } from '../../../browser/ModelChanges';
import type { CadApplication } from '../../../contracts/application';
import type { ViewLayout } from '../../../contracts/partProjection';
import type { LabPartChoice } from '../../../host/LabAssemblyParts';
import { CadNavigationContext } from '../../launcher/CadNavigation';
import { LabMode } from '../../launcher/LabMode';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';
import type { CadUiActionBinding } from '../../CadUiAction';
import { DocIcon,run as invoke,type Actions } from '../DocumentBar';
import { LinkDialog } from './LinkDialog';
import { projectionSource } from './ProjectionSource';
import type { DraftController } from './useDraftCommands';
import '../../launcher/part-sheet.css';
import './modelLink.css';

type Props={app:CadApplication;c:DraftController;dirty:boolean;prepare:(open:()=>void)=>Promise<void>};
export function useModelLink({app,c,dirty,prepare}:Props){
  const lab=useContext(LabMode),local=useContext(LocalEditorContext),navigation=useContext(CadNavigationContext);
  const repo=projectionSource(lab,local,navigation);
  const doc=app.getDocument(),link=modelLink(doc);
  const [rows,choose]=useState<LabPartChoice[]>(),[note,say]=useState(''),[error,warn]=useState('');
  const [busy,wait]=useState(false),running=useRef(false),live=useRef(false);
  const applied=useRef(new Set<string>());
  const idle=useRef(false);
  useLayoutEffect(()=>{live.current=true;return ()=>{live.current=false;};},[]);
  useLayoutEffect(()=>{idle.current=!dirty&&c.mode==='select'&&!rows;});
  function ready(){
    return idle.current&&!document.hidden&&!document.querySelector('dialog[open],[aria-modal="true"]');
  }
  async function run(action:()=>Promise<void>){
    if(running.current||!live.current)return;
    running.current=true;wait(true);warn('');say('');
    try{await action();}
    catch(e){
      if(lab)reportCadFailure('source');
      if(live.current)warn(e instanceof Error?e.message:'Не удалось получить модель.');
    }
    finally{running.current=false;if(live.current)wait(false);}
  }
  async function update(auto:boolean,id=link?.projectId,layout=link?.layout){
    const sheetId=link?.sheetId??c.sheet?.id;
    if(!repo||doc.kind!=='drawing'||!id||!layout||!sheetId||auto&&!ready())return;
    const sheets=doc.sheets;
    const active=()=>live.current&&app.getDocument()===doc&&doc.sheets===sheets&&(!auto||ready());
    const {part,source}=await repo.read(id,link);
    if(!active())return;
    const token=[repo.owner,id,source.documentId,source.revision].join('|');
    if(auto&&(link?.revision===source.revision||applied.current.has(token)))return;
    if(doc.sheets.some(s=>s.track&&s.track.cursor<s.track.steps.length)){
      warn('В истории остались более поздние шаги. Вернитесь к последнему шагу на листах и нажмите «Обновить виды».');
      return;
    }
    say('Построение видов…');
    const {previewSolid}=await import('../../../browser/projectDrawing');
    // Match the source viewport mesh used by PartSheetDialog, including
    // the number of segments on circular edges of pre-link drawings.
    const model=await previewSolid(part,.1);
    if(!active()){say('Обновите виды после завершения правок.');return;}
    const latest=await repo.read(id,link);
    if(latest.source.revision!==source.revision||latest.source.documentId!==source.documentId)
      throw Error('Во время построения модель изменилась. Обновите виды ещё раз.');
    if(!active()){say('Обновите виды после завершения правок.');return;}
    const result=await app.execute({id:'drawing.sheet',payload:{op:'modelViews',owner:repo.owner,model,source,sheetId,layout}});
    if(!result.ok)throw Error(result.error?.message??'Виды не обновлены.');
    applied.current.add(token);choose(undefined);
    say(link?'Виды обновлены · версия '+source.revision:'Виды связаны с моделью «'+source.title+'»');
  }
  const check=useRef(()=>{});
  useLayoutEffect(()=>{check.current=()=>{if(ready()&&!running.current)void run(()=>update(true));};});
  const owner=repo?.owner;
  useEffect(()=>{
    if(!owner||!link)return;
    let timer:number;
    const schedule=()=>{clearTimeout(timer);timer=window.setTimeout(()=>check.current(),180);};
    schedule();
    const stop=watchModel(link.projectId,link.revision,schedule);
    return ()=>{stop();clearTimeout(timer);};
  },[owner,link?.projectId,link?.revision,dirty]);
  useEffect(()=>{
    if(note&&!busy){const t=setTimeout(()=>say(''),4800);return ()=>clearTimeout(t);}
  },[note,busy]);
  const commands:Record<string,CadUiActionBinding>={};
  if(!repo||doc.kind!=='drawing'||!c.sheet)return {commands,controls:(_actions:Actions)=>null};
  const command=(fn:()=>Promise<void>)=>({enabled:!busy,execute:()=>prepare(()=>void run(fn))});
  if(link){
    commands['draft.openSource']=command(()=>repo.open(link));
    commands['draft.rebuildViews']=command(()=>update(false));
  }else commands['draft.linkViews']=command(async()=>choose(await repo.choices()));
  return {commands,controls:(actions:Actions)=><>
    {link?<><button className="kd-tool kd-origin" type="button" disabled={busy} title={link.title+' · версия '+link.revision}
      data-command-id="draft.openSource" onClick={()=>invoke(actions,'draft.openSource')}>
      <DocIcon id="draft.openSource"/>К модели</button>
      <button className="kd-tool kd-rebuild" type="button" disabled={busy} data-command-id="draft.rebuildViews"
        onClick={()=>invoke(actions,'draft.rebuildViews')} aria-label="Обновить виды" title="Обновить виды и сечения">
        <DocIcon id="draft.rebuildViews"/><span>Обновить виды</span></button></>:
      <button className="kd-tool kd-origin" disabled={busy} type="button" data-command-id="draft.linkViews"
        onClick={()=>invoke(actions,'draft.linkViews')}>Связать с моделью</button>}
    {rows&&<LinkDialog rows={rows} submit={(id,views)=>void run(()=>update(false,id,views))}
      busy={busy} close={()=>{choose(undefined);warn('');}} error={error}/>}
    {!rows&&(error||note)&&<div className="kd-source-message" role={error?'alert':'status'}>
      {error||note}<button type="button" aria-label="Закрыть сообщение" onClick={()=>{say('');warn('');}}>×</button></div>}
  </>};
}
