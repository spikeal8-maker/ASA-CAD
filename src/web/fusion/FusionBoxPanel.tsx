import {primitiveFields,primitiveError} from './FusionRound';
import React,{useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import type { CadDocument } from '../../contracts/document';
import { focusCadEditor } from '../CadKeyboardHandler';
import {action} from './liveActions';
import {
  BOX_SIZE_MAX,BOX_SIZE_MIN,boxSizeError,closeFusionBox,commitFusionBox,
  setPrimitiveField,getFusionBoxStateFor,resetFusionBoxForDocument,setFusionBoxField,subscribeFusionBox,
  syncFusionBoxContext,type FusionBoxField,type FusionBoxWorkspace,
} from './FusionBox';

const fields:ReadonlyArray<{key:FusionBoxField;name:string}>= [
 {key:'sizeX',name:'Длина'},{key:'sizeY',name:'Ширина'},{key:'sizeZ',name:'Высота'},
];
const invalid=(value:number)=>!Number.isFinite(value)||value<BOX_SIZE_MIN||value>BOX_SIZE_MAX;

interface Props {
 document:Readonly<CadDocument>|null;
 activeCommand?:string|null;
 workspace?:FusionBoxWorkspace;
}

export function FusionBoxPanel({document:doc,activeCommand=null,workspace='solid'}:Props){
 const state=useSyncExternalStore(subscribeFusionBox,()=>getFusionBoxStateFor(doc),()=>getFusionBoxStateFor(doc));
 const [collapsed,setCollapsed]=useState(false);
 const panel=useRef<HTMLElement|null>(null);
 const editorRoot=useRef<HTMLElement|null>(null);
 const firstField=useRef<HTMLInputElement|null>(null);
 const wasVisible=useRef(false);
 const docRef=useRef(doc);
 docRef.current=doc;
 const visible=state.open&&!!doc&&doc.kind==='part'&&workspace==='solid'&&!activeCommand;
 const draft=state.draft;
 const sizeError=draft?primitiveError(draft):boxSizeError(state.sizeX,state.sizeY,state.sizeZ);
 const error=sizeError??state.error;

 useEffect(()=>{syncFusionBoxContext(doc,{activeCommand,workspace});},[doc,activeCommand,workspace]);
 useEffect(()=>()=>{resetFusionBoxForDocument(docRef.current);},[]);
 useEffect(()=>{if(visible)setCollapsed(false);},[visible,draft?.kind]);

 useLayoutEffect(()=>{
  if(visible){
   if(!editorRoot.current||!editorRoot.current.isConnected)editorRoot.current=panel.current?.closest<HTMLElement>('.cad-app')??null;
   if(!wasVisible.current){
    wasVisible.current=true;
    firstField.current?.focus();
    firstField.current?.select();
   }
  }
  return ()=>{
   if(wasVisible.current){
    wasVisible.current=false;
    focusCadEditor(editorRoot.current);
   }
  };
 },[visible]);

 useEffect(()=>{
  if(!visible)return;
  const key=(event:KeyboardEvent)=>{
   if(event.key!=='Escape'||event.defaultPrevented)return;
   if((event.target as Element|null)?.closest?.('.live-menu,.live-marking,.live-hole-wizard'))return;
   event.preventDefault();event.stopPropagation();
   if(state.busy)return;
   focusCadEditor(panel.current);
   closeFusionBox(docRef.current);
  };
  document.addEventListener('keydown',key,true);
  return()=>document.removeEventListener('keydown',key,true);
 },[visible,state.busy]);

 if(!visible)return null;
 const title=draft?.name||action('part.box')?.label||'Брусок';
 const cancel=()=>{
  if(state.busy)return;
  focusCadEditor(panel.current);
  closeFusionBox(docRef.current);
 };
 const submit=()=>{
  if(sizeError||state.busy)return;
  focusCadEditor(panel.current);
  void commitFusionBox(docRef.current);
 };
 return <section ref={panel} className="live-parameters live-box-parameters" role="dialog" aria-label={title} data-command={draft?draft.free?'feature.objects':'feature.primitive':'part.box'} data-primitive-kind={draft?.kind}
  onKeyDown={event=>{
   if(event.key==='Enter'&&(event.target as Element).matches('input')&&!event.defaultPrevented){event.preventDefault();event.stopPropagation();submit();}
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancel();}
  }}>
  <header style={{cursor:'default'}}>
   <button type="button" aria-label={collapsed?'Развернуть параметры':'Свернуть параметры'} aria-expanded={!collapsed} onClick={()=>setCollapsed(value=>!value)}>{collapsed?'+':'−'}</button>
   <strong>{title}</strong>
   <button type="button" aria-label="Отменить команду" onClick={cancel}>×</button>
  </header>
  {!collapsed&&<>
   <div className="live-param-body">
    {draft?primitiveFields(draft).map(({name,key,coordinate},index)=>{
     const value=draft[key],min=coordinate?-BOX_SIZE_MAX:BOX_SIZE_MIN;
     return <label className="live-param-row" key={key}><span>{name}</span><div>
      <input ref={index===0?firstField:undefined} type="number" aria-label={name}
       aria-invalid={!Number.isFinite(value)||value<min||value>BOX_SIZE_MAX} min={min} max={BOX_SIZE_MAX}
       step="any" value={Number.isFinite(value)?value:''} disabled={state.busy}
       onChange={event=>setPrimitiveField(docRef.current,key,event.target.valueAsNumber)}/>
      <small>мм</small>
     </div></label>;
    }):fields.map((field,index)=><label className="live-param-row" key={field.key}><span>{field.name}</span><div>
     <input ref={index===0?firstField:undefined} type="number" aria-label={field.name} aria-invalid={invalid(state[field.key])} min={BOX_SIZE_MIN} max={BOX_SIZE_MAX} step="any"
      value={Number.isFinite(state[field.key])?state[field.key]:''} disabled={state.busy}
      onChange={event=>setFusionBoxField(docRef.current,field.key,event.target.value===''?NaN:Number(event.target.value))}/>
     <small>мм</small>
    </div></label>)}
    {draft?<p className="live-param-note">
     {draft.kind==='tube'&&'Прямая труба вдоль оси Z. '}
     {draft.free?'Самостоятельный объект. Размеры и положение можно менять в ASA 3D.':
       draft.kind==='sphere'||draft.kind==='torus'?'Вращение в плоскости XZ. Центр Y = 0.':'Выдавливание от плоскости XY вдоль оси Z.'}
    </p>:<p className="live-param-note">Брусок строится на плоскости XY с центром в начале координат. В существующей детали он объединяется с телом.</p>}
    {error&&<p role="alert" className="live-param-error">{error}</p>}
   </div>
   <footer>
    <small>мм</small>
    <button type="button" className="live-commit" disabled={!!sizeError||state.busy} onClick={submit}>{state.busy?'Расчёт…':'ОК'}</button>
    <button type="button" disabled={state.busy} onClick={cancel}>Отмена</button>
   </footer>
  </>}
 </section>;
}
