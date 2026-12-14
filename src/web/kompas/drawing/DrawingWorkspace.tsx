import { editing,isEdit,type EditOp } from './operations';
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
import { DraftRibbon, menus } from './DraftRibbon';
import { toolIds } from './geometry';
import { useDraftCommands, type DraftMode } from './useDraftCommands';
import './drawing.css';

const modes:Record<string,DraftMode> = {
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
  const [collapsed,collapse]=useState(()=>window.innerWidth<760);
  const files=useDrawingFiles(props.doc,c);
  const views=useModelViews(props.app,c,files.prepare);
  const [stamp,editStamp]=useState('');
  const [removing,remove]=useState<CadSheetId>();
  useEffect(()=>{
    const size = matchMedia('(max-width:759px)');
    const update=()=>collapse(size.matches);
    size.addEventListener('change',update);
    return ()=>size.removeEventListener('change',update);
  },[]);
  useEffect(()=>{ remove(undefined); },[c.sheet?.id]);
  const editable=!!c.selected && c.mode==='select';
  const bindings:Record<string,CadUiActionBinding>={...files.commands,...views.commands,
    'draft.delete':{enabled:editable,execute:c.remove}, 'draft.copy':{enabled:editable,execute:c.copy},
    'draft.edit':{enabled:editable,execute:()=>{c.showPanel('props');collapse(false);}},
    'draft.svg':{execute:()=>files.prepare(()=>view.current?.output(false))}, 'draft.print':{execute:()=>files.prepare(()=>view.current?.output(true))},
    'view.fit':{execute:()=>view.current?.fit()},'draft.zoomIn':{execute:()=>view.current?.zoom(1.25)},
    'draft.zoomOut':{execute:()=>view.current?.zoom(.8)},
    'draft.tree':{execute:()=>{collapse(false);c.showPanel('tree');}},
    'draft.properties':{execute:()=>{collapse(false);c.showPanel('props');}},
    'draft.horizontalSize':{execute:()=>{c.start('linear');c.setDirection('horizontal');}},
    'draft.verticalSize':{execute:()=>{c.start('linear');c.setDirection('vertical');}},
    'draft.aux':{checked:c.style==='auxiliary'&&c.type==='line',execute:()=>{c.start('line');c.setStyle('auxiliary');}},
    'draft.autoline':{checked:c.auto,execute:()=>{c.start('line');c.setAuto(true);}},
    'draft.printPreview':{execute:()=>files.prepare(()=>view.current?.output('preview'))},
    'command.cancel':{execute:()=>c.start()},
  };
  if(c.sheet)bindings['draft.newSheet']={execute:()=>files.prepare(()=>void changeSheet())};
  if(c.sheet)bindings['drawing.stamp']={execute:()=>files.prepare(()=>editStamp('designation'))};
  if(c.mode==='polyline') bindings['draft.finish']={enabled:c.points.length>=2,execute:c.finish};
  for (const [id,mode] of Object.entries(modes)) {
    if(mode==='sheet' && !c.sheet)continue;
    bindings[id]={checked:c.mode===mode,execute:()=>{
      c.start(mode,isEdit(mode)&&['move','mirror','rotate','scale','array','length'].includes(mode)?c.selected:undefined);
      if(mode==='linear')c.setDirection('aligned');
      if(isEdit(mode)||mode==='distance' || mode==='layers' || mode==='sheet' || mode==='text' || mode==='leader' || mode==='offset')collapse(false);
    }};
  }
  for(const key of ['grid','snap','ortho'] as const) {
    bindings['draft.'+key]={checked:settings[key],execute:()=>set({...settings,[key]:!settings[key]})};
  }
  const actions=actionsFor(props,bindings);
  const active=Object.keys(modes).find(id=>modes[id]===c.mode)!;
  const a=c.points.at(-1);
  async function changeSheet(id?:CadSheetId) {
    const r=await props.app.execute({id:'drawing.sheet',payload:id?{op:'remove',sheetId:id}:{op:'add'}});
    if (r.ok)c.changeSheet(r.createdIds?.[0] as CadSheetId | undefined);
    else c.warn(r.error?.message ?? 'Не удалось изменить лист');
    remove(undefined);
  }
  return <DocumentBar info={props} actions={actions} menus={menus} shortcuts={{
    Escape:'command.cancel',Delete:'draft.delete', Enter:'draft.finish', F8:'draft.ortho', F7:'draft.grid', Home:'view.fit',
  }}>
    <DraftRibbon actions={actions}/>
    {files.dialog}{views.dialog}
    {stamp && c.sheet && <StampEditor setPendingEdit={props.setPendingEdit} app={props.app} sheet={c.sheet} index={c.sheets.indexOf(c.sheet)} count={c.sheets.length}
      initial={stamp} close={()=>editStamp('')} save={()=>run(actions,'system.save')}/>}
    <div className="kd-body" data-active={active}>
      <div className="kd-rail">
        <button aria-label={collapsed?'Развернуть панель':'Свернуть панель'} onClick={()=>collapse(!collapsed)}>{collapsed?'›':'‹'}</button>
        {(['tree','props'] as const).map(tab=><button key={tab} aria-pressed={!collapsed && c.panel===tab}
          onClick={()=>{collapse(!collapsed && c.panel===tab);c.showPanel(tab);}} aria-label={tab==='tree'?'Дерево':'Параметры'} title={tab==='tree'?'Дерево':'Параметры'}><DocIcon id={tab==='tree'?'draft.tree':'draft.properties'} size={18}/></button>)}
      </div>
      {!collapsed && <DraftPanel app={props.app} actions={actions} c={c} active={active}/>}
      {!collapsed && <PanelDivider/>}
      <main className="kd-board">
        <div className="kd-viewbar">
          {['view.fit','draft.zoomIn','draft.zoomOut','draft.pan'].map(id=><Tool key={id} action={actions.get(id)!}/>)}
          <i/>
          <Tool action={actions.get('draft.grid')!} label="Сетка"/>
          <select aria-label="Шаг сетки" value={settings.step} onChange={e=>set({...settings,step:Number(e.target.value)})}>
            {[.5,1,2,5,10,20].map(v=><option key={v} value={v}>{v} мм</option>)}</select>
          <Tool action={actions.get('draft.snap')!} label="Привязки"/>
          <Tool action={actions.get('draft.ortho')!} label="Орто"/>
          <i/>
          <Tool action={actions.get('drawing.layer')!} label={c.layer}/>
          <ViewControls ref={fields} c={c} view={view}/>
          {c.mode!=='select' && <button className="kd-stop" onClick={()=>c.start()}>× Завершить</button>}
          {c.type==='polyline' && <Tool action={actions.get('draft.finish')!} label="Готово"/>}
        </div>
        <DraftCanvas editStamp={key=>void files.prepare(()=>editStamp(key))} ref={view} c={c} title={props.doc.title} settings={settings} fields={fields} position={(p,label)=>{fields.current?.point(p);showPosition(readout.current,a,p,label);}}/>
        {c.sheet && <div className="kd-sheets">
          {c.sheets.map(s=><button key={s.id} aria-pressed={s===c.sheet} onClick={()=>void files.prepare(()=>c.changeSheet(s.id))}
            onDoubleClick={()=>{c.start('sheet');collapse(false);}}>{s.name} · {s.format}</button>)}
          <button title="Добавить лист" aria-label="Добавить лист" onClick={()=>void files.prepare(()=>void changeSheet())}>＋</button>
          {c.sheets.length>1 && <button title="Удалить текущий лист" aria-label="Удалить текущий лист" onClick={()=>remove(c.sheet?.id)}>−</button>}
          {removing && removing===c.sheet.id && <span>Удалить «{c.sheet.name}» с объектами? <button onClick={()=>void changeSheet(removing)}>Удалить лист</button>
            <button onClick={()=>remove(undefined)}>Отмена</button></span>}
        </div>}
      </main>
    </div>
    <footer className="kd-status">
      <strong>{actions.get(active)?.label}</strong><span className={c.error?'kd-error':''}>{c.error||c.hint}</span>
      <span className="kd-readout" ref={readout}/>
    </footer>
  </DocumentBar>;
}
