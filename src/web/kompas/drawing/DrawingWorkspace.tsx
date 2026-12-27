import {ConstraintEditor} from './ConstraintEditor';
import {ChainBuilder} from './ChainBuilder';
import { steps,isExtra } from './extraTools';
import { construction,isConstruction } from './construction';
import { SheetTabs } from './SheetTabs';
import { editing,isEdit,type EditOp } from './operations';
import { useDrawingSolid } from './DrawingSolidDialog';
import { useSheetSections } from './SheetSections';
import { useModelViews } from './ModelViews';
import { useDrawingFiles } from './DrawingFiles';
import { StampEditor } from './StampEditor';
import { useEffect, useRef, useState } from 'react';
import type { CadSheetId } from '../../../contracts/ids';
import { type Fields, PanelDivider, ViewControls, showPosition } from './ViewControls';
import { type DraftDocument, type DraftType } from '../../../contracts/drafting';
import type { CadUiActionBinding } from '../../CadUiAction';
import { DocIcon, run, DocumentBar, actionsFor, Tool } from '../DocumentBar';
import type { WorkspaceProps } from '../WorkspaceProps';
import { DraftCanvas, type DraftView } from './DraftCanvas';
import { DraftPanel } from './DraftPanel';
import { useModelLink } from './ModelLinkControls';
import { DraftRibbon, menus } from './DraftRibbon';
import { toolIds } from './geometry';
import { useDraftCommands, type DraftMode } from './useDraftCommands';
import './drawing.css';
import './adaptive.css';
import { compactScreen } from '../usePortable';

const modes:Record<string,DraftMode> = {
  ...Object.fromEntries(Object.keys(steps).map(key=>['draft.'+key,key as DraftMode])),
  ...Object.fromEntries(Object.keys(construction).map(key=>['draft.'+key,key as DraftMode])),
  ...Object.fromEntries(Object.keys(editing).map(key=>['draft.'+key,key as EditOp])),
  'draft.distance':'distance','drawing.layer':'layers','draft.select':'select','draft.pan':'pan','draft.trim':'trim','draft.extend':'extend','draft.offset':'offset',
  'drawing.annotation.centerMark':'centerMark','drawing.hatch':'hatch','drawing.sheet':'sheet',
  ...Object.fromEntries(Object.entries(toolIds).map(([type,id])=>[id,type as DraftType])),
};

export function DrawingWorkspace(props:WorkspaceProps & {doc:DraftDocument}) {
  const view=useRef<DraftView>(null), fields=useRef<Fields>(null);
  const [settings,set]=useState({snap:true,grid:props.doc.kind==='fragment'||props.doc.sheets[0].orientation!=='portrait',ortho:false,step:5});
  const c=useDraftCommands(props.app,props.doc,props.setPendingEdit,settings.snap);
  const readout=useRef<HTMLSpanElement>(null);
  const [collapsed,collapse]=useState(()=>compactScreen.matches);
  const files=useDrawingFiles(props.doc,c);
  const link=useModelLink({app:props.app,c,dirty:props.dirty,prepare:files.prepare});
  const sections=useSheetSections(props.app,c,props.dirty,files.prepare);
  const solid=useDrawingSolid(props.doc,c,files.prepare,sections.onSheet);
  const views=useModelViews(props.app,c,files.prepare);
  const [rules,showRules]=useState(false);
  const openRules=()=>files.prepare(()=>showRules(true));
  const [builder,openBuilder]=useState(false);
  useEffect(()=>{if(!c.auto||!c.points.length)openBuilder(false);},[c.auto,c.points.length]);
  const [stamp,editStamp]=useState('');
  const [removing,remove]=useState<CadSheetId>();
  useEffect(()=>{
    const size = compactScreen;
    const update=()=>{void files.prepare(()=>collapse(size.matches));};
    size.addEventListener('change',update);
    return ()=>size.removeEventListener('change',update);
  },[files.prepare]);
  useEffect(()=>{ remove(undefined); },[c.sheet?.id]);
  useEffect(()=>{
    if(!compactScreen.matches)return;
    if(c.mode==='select'&&!c.selected)collapse(true);
    if(c.selected&&['rotate','move','scale','mirror','array','divide','explode','length'].includes(c.mode))collapse(false);
  },[c.mode,c.selected?.id]);
  const tree=()=>files.prepare(()=>{collapse(false);c.showPanel('tree');});
  function toggle(tab=c.panel){
    if(!collapsed&&c.panel===tab)void files.prepare(()=>collapse(true));
    else if(tab==='tree')void tree();
    else {collapse(false);c.showPanel('props');}
  }
  const editable=!!c.selected && c.mode==='select';
  const bindings:Record<string,CadUiActionBinding>={...files.commands,...views.commands,...sections.commands,...solid.commands,...link.commands,
    'draft.delete':{enabled:editable&&!c.selected?.sectionKey,execute:c.remove}, 'draft.copy':{enabled:editable&&!c.selected?.sectionKey,execute:c.copy},
    'draft.edit':{enabled:editable,execute:()=>{c.showPanel('props');collapse(false);}},
    'draft.svg':{execute:()=>files.prepare(()=>view.current?.output(false))}, 'draft.print':{execute:()=>files.prepare(()=>view.current?.output(true))},
    'view.fit':{execute:()=>view.current?.fit()},'draft.zoomIn':{execute:()=>view.current?.zoom(1.25)},
    'draft.zoomOut':{execute:()=>view.current?.zoom(.8)},
    'draft.tree':{execute:tree},
    'draft.properties':{execute:()=>{collapse(false);c.showPanel('props');}},
    'draft.horizontalSize':{execute:()=>files.prepare(()=>{c.start('linear');c.setDirection('horizontal');})},
    'draft.verticalSize':{execute:()=>files.prepare(()=>{c.start('linear');c.setDirection('vertical');})},
    'draft.aux':{checked:c.style==='auxiliary'&&c.type==='line',execute:()=>files.prepare(()=>{c.start('line');c.setStyle('auxiliary');})},
    'draft.autoline':{checked:c.auto,execute:()=>files.prepare(()=>{c.start('line');c.setAuto(true);if(compactScreen.matches)collapse(true);})},
    'draft.printPreview':{execute:()=>files.prepare(()=>view.current?.output('preview'))},
    'command.cancel':{execute:()=>c.start()},
  };
  if(c.sheet)bindings['draft.removeSheet']={enabled:c.sheets.length>1,execute:()=>files.prepare(()=>remove(c.sheet?.id))};
  if(c.sheet)bindings['draft.newSheet']={execute:()=>files.prepare(()=>void changeSheet())};
  if(c.sheet)bindings['drawing.stamp']={execute:()=>files.prepare(()=>editStamp('designation'))};
  if(c.mode==='polyline') bindings['draft.finish']={enabled:c.points.length>=2,execute:c.finish};
  for (const [id,mode] of Object.entries(modes)) {
    if(mode==='sheet' && !c.sheet)continue;
    bindings[id]={checked:c.mode===mode&&!(mode==='line'&&(c.auto||c.style==='auxiliary')),execute:()=>files.prepare(()=>{
      c.start(mode,isEdit(mode)&&['move','mirror','rotate','scale','array','length','polarArray','divide','explode','copyVector','reflectLine'].includes(mode)?c.selected:undefined);
      if(mode==='linear')c.setDirection('aligned');
      if(compactScreen.matches)collapse(!(mode==='array'&&c.ops.last.length)&&!['layers','sheet','text','leader','offset'].includes(mode));
      else if(isExtra(mode)||isConstruction(mode)||isEdit(mode)||mode==='distance' || mode==='layers' || mode==='sheet' || mode==='text' || mode==='leader' || mode==='offset')collapse(false);
    })};
  }
  for(const key of ['grid','snap','ortho'] as const) {
    bindings['draft.'+key]={checked:settings[key],execute:()=>set({...settings,[key]:!settings[key]})};
  }
  const actions=actionsFor(props,bindings);
  const active=Object.keys(modes).find(id=>modes[id]===c.mode)!;
  const a=c.points.at(-1);
  async function changeSheet(id?:CadSheetId) {
    const r=await props.app.execute({id:'drawing.sheet',payload:id?{op:'remove',sheetId:id}:{op:'add'}});
    if (r.ok){
      const index=c.sheets.findIndex(s=>s.id===id);
      c.changeSheet(id?(c.sheets[index-1]??c.sheets[index+1])?.id:r.createdIds?.[0] as CadSheetId);
    }
    else c.warn(r.error?.message ?? 'Не удалось изменить лист');
    remove(undefined);
  }
  return <DocumentBar info={props} actions={actions} menus={menus} shortcuts={{
    Escape:'command.cancel',Delete:'draft.delete', Enter:'draft.finish', F8:'draft.ortho', F7:'draft.grid', Home:'view.fit',
  }}>
    <DraftRibbon actions={actions}/>
    {files.dialog}{views.dialog}{solid.dialog}{sections.dialog}
    {rules&&<ConstraintEditor state={props.doc.kind==='fragment'?props.doc:c.sheet} c={c} app={props.app} close={()=>{showRules(false);c.start();}}/>}
    {stamp && c.sheet && <StampEditor setPendingEdit={props.setPendingEdit} app={props.app} sheet={c.sheet} index={c.sheets.indexOf(c.sheet)} count={c.sheets.length}
      initial={stamp} close={()=>editStamp('')} save={()=>run(actions,'system.save')}/>}
    <div className="kd-body" data-active={active}>
      <div className="kd-rail">
        <button aria-label={collapsed?'Развернуть панель':'Свернуть панель'} onClick={()=>toggle()}>{collapsed?'›':'‹'}</button>
        {(['tree','props'] as const).map(tab=><button key={tab} aria-pressed={!collapsed && c.panel===tab}
          onClick={()=>toggle(tab)} aria-label={tab==='tree'?'Дерево':'Параметры'} title={tab==='tree'?'Дерево':'Параметры'}><DocIcon id={tab==='tree'?'draft.tree':'draft.properties'} size={18}/></button>)}
      </div>
      {!collapsed && <DraftPanel openRules={openRules} tree={tree} app={props.app} actions={actions} c={c} active={active}/>}
      {!collapsed && <PanelDivider/>}
      <main className="kd-board">
        <div className="kd-viewbar">
          {link.controls(actions)}
          {['view.fit','draft.zoomIn','draft.zoomOut','draft.pan'].map(id=><Tool key={id} action={actions.get(id)!}/>)}
          <i/>
          <Tool action={actions.get('draft.grid')!} label="Сетка"/>
          <select aria-label="Шаг сетки" value={settings.step} onChange={e=>set({...settings,step:Number(e.target.value)})}>
            {[.5,1,2,5,10,20].map(v=><option key={v} value={v}>{v} мм</option>)}</select>
          <Tool action={actions.get('draft.snap')!} label="Привязки"/>
          <Tool action={actions.get('draft.ortho')!} label="Орто"/>
          <i/>
          <Tool action={actions.get('drawing.layer')!} label={c.layer}/>
          <button className="kd-tool kd-to-part" data-command-id="draft.toPart" aria-label="Создать 3D-деталь" title="Создать 3D-деталь" onClick={()=>run(actions,'draft.toPart')}>3D</button>
          <button className="kd-tool" aria-label="Сечение на листе" title="Сечение на листе" onClick={()=>run(actions,'draft.section')}>А–А</button>
          <button className="kd-tool" aria-label="Параметрика и история" title="Параметрика и история" onClick={openRules}>ƒx <span>Параметрика</span></button>
          <ViewControls ref={fields} c={c} view={view}/>
          {c.mode!=='select' && <button className="kd-stop" onClick={()=>c.start()}>× Завершить</button>}
          {c.type==='polyline' && <Tool action={actions.get('draft.finish')!} label="Готово"/>}
        </div>
        {builder&&c.auto&&c.points.length===1&&<ChainBuilder c={c} close={()=>openBuilder(false)}/>}
        {c.auto&&<div className="kd-chain" role="group" aria-label="Автолиния">
          <button disabled={c.points.length!==1||c.arcStep} title="Укажите начальную точку, затем задайте стороны контура" onClick={()=>openBuilder(true)}>По размерам</button>
          <button aria-pressed={!c.arcStep} onClick={()=>c.arcStep&&c.toggleArc()}>Отрезок</button>
          <button aria-pressed={c.arcStep} onClick={()=>!c.arcStep&&c.toggleArc()}>Дуга</button>
          <button disabled={!c.origin||c.arcStep&&c.points.length!==2} onClick={()=>c.origin&&c.pick(c.origin)}>Замкнуть</button>
          <button disabled={!c.points.length} onClick={()=>{c.start('line');c.setAuto(true);}} aria-label="Начать новый контур">Новый контур</button>
        </div>}
        <DraftCanvas editStamp={key=>void files.prepare(()=>editStamp(key))} ref={view} c={c} title={props.doc.title} settings={settings} fields={fields} position={(p,label)=>{fields.current?.point(p);showPosition(readout.current,a,p,label);}}/>
        {c.sheet && <SheetTabs c={c} actions={actions} removing={removing} cancel={()=>remove(undefined)}
          confirm={changeSheet} focus={id=>void files.prepare(()=>c.changeSheet(id))} edit={()=>{c.start('sheet');collapse(false);}}/>}
      </main>
    </div>
    <footer className="kd-status">
      <button className="kd-parameters" onClick={()=>toggle('props')}>{!collapsed&&c.panel==='props'?'К листу':'Параметры'}</button>
      <strong>{c.auto?'Автолиния':actions.get(active)?.label}</strong><span className={c.error?'kd-error':''}>{c.error||c.hint}</span>
      <span className="kd-readout" ref={readout}/>
    </footer>
  </DocumentBar>;
}
