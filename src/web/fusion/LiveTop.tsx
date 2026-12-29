import {bodyAction,type BodySource} from './FusionBodyAction';
import {FusionBodyDialog} from './FusionBodyDialog';
import {isObjectTool} from './FusionObjectOps';
import {isSelectionTool,useFusionSelectionActions} from './SelectionTools';
import {isSelectionEdit} from './SelectionIds';
import {useSelectionEdits} from './SelectionEdits';
import {useBodyExchange} from '../exchange/useBodyExchange';
import {useCallback,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import type {CadShellTopProps} from '../CadShellTop';
import {LiveIcon} from './LiveIcon';
import {ref,tr,bindActions,run,action} from './liveActions';
import {holeWizard} from './HoleWizard';
import {SketchRibbon} from './SketchRibbon';
import {registerSketchWorkspaceExit} from './sketchView';
import {contextualDimension} from './sketchCommands';
import {LiveQuickBar} from './LiveQuickBar';
import {modelMenu,ribbonCommand,ribbonPanels} from './ribbonCommands';
import {moveMenuFocus,useRibbonMenus} from './RibbonMenus';
import {RibbonSearch} from './RibbonSearch';

export function CadShellTop(p:CadShellTopProps){
 const [tab,setTab]=useState('SolidTab'),[search,setSearch]=useState('');
 const root=useRef<HTMLDivElement>(null);
 const hasSketch=p.getAction('sketch.finish').enabled;
 const sketchWorkspace=p.activeWorkspace==='sketch'&&hasSketch;
 useSyncExternalStore(holeWizard.subscribe,holeWizard.snapshot);
 const exchange=useBodyExchange(p.getAction,sketchWorkspace);
 const [bodySource,setBodySource]=useState<BodySource|null>(null);
 const closeBodies=useCallback(()=>setBodySource(null),[]);
 const selection=useFusionSelectionActions(sketchWorkspace);
 const edits=useSelectionEdits(sketchWorkspace||!p.getAction('part.box').enabled,exchange.action);
 const command=(id:string)=>isSelectionTool(id)?selection(id):
   isSelectionEdit(id)?edits.action(id):
   isObjectTool(id)?bodyAction(id,p.getAction('part.box'),setBodySource):exchange.action(id);
 const menus=useRibbonMenus(command,sketchWorkspace);
 useLayoutEffect(()=>bindActions(p.getAction));
 useLayoutEffect(()=>registerSketchWorkspaceExit(()=>p.setActiveWorkspace('solid')),[p.setActiveWorkspace]);
 useEffect(()=>{if(p.activeWorkspace==='sketch'&&!hasSketch)p.setActiveWorkspace('solid');},[p.activeWorkspace,hasSketch,p.setActiveWorkspace]);
 useEffect(()=>{
   setTab(sketchWorkspace?'SketchTab':'SolidTab');
   menus.close();setSearch('');
 },[sketchWorkspace]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
  if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||!(e.target instanceof Element)
   ||e.target.closest('input,textarea,select,[contenteditable],[role="dialog"],[role="menu"]'))return;
  if(e.key.toLowerCase()==='h'&&holeWizard.snapshot().eligible&&holeWizard.snapshot().stage==='idle'){e.preventDefault();holeWizard.start();return;}
  if(e.key.toLowerCase()==='d'&&document.querySelector('.live-sketch-ribbon')){const a=contextualDimension(id=>action(id)!);if(a?.enabled){e.preventDefault();run(a.id);}return;}
  const id=({e:'part.extrude',f:'part.fillet',r:'sketch.rectangle',c:'sketch.circle',l:'sketch.line'} as Record<string,string>)[e.key.toLowerCase()];
  if(id&&action(id)?.enabled){e.preventDefault();run(id);}if(e.key.toLowerCase()==='s'){e.preventDefault();root.current?.querySelector<HTMLInputElement>('.live-search')?.focus();}

  };
  document.addEventListener('keydown',key);
  return()=>document.removeEventListener('keydown',key);
 },[]);
 useEffect(()=>{
   if(!search)return;
   const outside=(e:Event)=>{
     if(!(e.target instanceof Element)||!e.target.closest('.live-search,.live-search-results'))setSearch('');
   };
   const keys=(e:KeyboardEvent)=>{
     if(e.isComposing)return;
     const results=root.current?.querySelector<HTMLElement>('.live-search-results');
     const input=root.current?.querySelector<HTMLInputElement>('.live-search');
     if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();setSearch('');input?.focus();return;}
     if(!results)return;
     if(e.target===input&&e.key==='Enter'){
       e.preventDefault();results.querySelector<HTMLButtonElement>('button:enabled')?.click();
     }else if((e.target!==input||e.key.startsWith('Arrow'))&&moveMenuFocus(results,e.key))e.preventDefault();
     else if(e.key==='Tab')setSearch('');
   };
   document.addEventListener('pointerdown',outside);
   document.addEventListener('focusin',outside);
   window.addEventListener('keydown',keys,true);
   return()=>{
     document.removeEventListener('pointerdown',outside);
     document.removeEventListener('focusin',outside);
     window.removeEventListener('keydown',keys,true);
   };
 },[!!search]);

 const active=ref.tabs.find(t=>t.id===tab)||ref.tabs[0];
 const tabButton=(id:string,name:string)=><button key={id} type="button" role="tab" data-native-tab={id}
   aria-selected={tab===id} onClick={()=>{setTab(id);menus.close();}}>{name}</button>;
 const workspace=modelMenu(sketchWorkspace);
 return <div className="live-top" ref={root} data-sketch-active={sketchWorkspace}>
  <LiveQuickBar shell={p} search={search} setSearch={setSearch} invoke={id=>{menus.close();run(id);}}/>
  <section className="live-ribbon" aria-label="Лента инструментов">
   <button type="button" className="live-workspace" {...menus.trigger('workspace',workspace)}>
    МОДЕЛЬ <span aria-hidden="true">⌄</span>
   </button>
   <div className="live-ribbon-content">
    <div className="live-tabs">
     <button type="button" className="live-workspace-compact" aria-label="Модель" {...menus.trigger('compact',workspace)}>
      <LiveIcon id="PrimitiveBox" size={22}/><span aria-hidden="true">⌄</span>
     </button>
     <div role="tablist" style={{display:'contents'}}>
      {ref.tabs.map(t=>tabButton(t.id,tr(t.name).toLocaleUpperCase('ru')))}
      {sketchWorkspace&&tabButton('SketchTab','ЭСКИЗ')}
     </div>
    </div>
    <div className="live-groups" onScroll={menus.close}>
     {sketchWorkspace&&tab==='SketchTab'?<SketchRibbon getAction={command}/>:active.panels.map(id=>{
      const panel=ribbonPanels[id];
      return <section className="live-group" data-native-panel={id} key={id}>
       <div className="live-tools">{panel.promoted.map(item=>{
        const cmd=ribbonCommand(item,command,sketchWorkspace,true);
        return <button key={item.id} type="button" className="live-tool" data-native-command={item.commandId}
          data-command-id={cmd.id} aria-label={cmd.name} disabled={!cmd.enabled} title={cmd.title}
          onClick={()=>{menus.close();cmd.execute();}}>
          <LiveIcon id={item.commandId!} size={32}/>
        </button>;
       })}</div>
       <button className="live-group-title" data-native-group={id} type="button" {...menus.trigger(id,panel.menu)}>
        {tr(panel.name)} <span aria-hidden="true">⌄</span>
       </button>
      </section>;
     })}
    </div>
   </div>
  </section>
  {menus.layers}
  {bodySource&&<FusionBodyDialog context={bodySource} close={closeBodies}/>}
  {exchange.dialogs}
  {edits.dialog}
  {search&&<RibbonSearch search={search} get={command} sketch={sketchWorkspace} close={()=>setSearch('')}/>}
 </div>;
}
