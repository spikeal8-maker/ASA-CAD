import type {CadApplication} from '../../contracts/application';
import type {CadSketchOffsetSide} from '../../contracts/commands';
import type {CadDocument,CadSketchEntity} from '../../contracts/document';
import type {CadSketchEntityId,CadSketchId} from '../../contracts/ids';
import {buildSketchOffset,sketchOffsetEntity,type SketchOffsetErrorCode} from '../../application/SketchOffsetGeometry';
export type FusionOffsetEntityType='line'|'circle'|'arc';
export type FusionOffsetWorkspace='solid'|'sketch';
export interface FusionOffsetState{open:boolean;sketchId:CadSketchId|null;entityId:CadSketchEntityId|null;entityType:FusionOffsetEntityType|null;distance:number;side:CadSketchOffsetSide|null;preview:CadSketchEntity|null;error:string|null;busy:boolean}
export const FUSION_OFFSET_DEFAULT_DISTANCE=5;
const CLOSED:FusionOffsetState={open:false,sketchId:null,entityId:null,entityType:null,distance:FUSION_OFFSET_DEFAULT_DISTANCE,side:null,preview:null,error:null,busy:false};
export interface OpenedOffset{app:CadApplication;document:Readonly<CadDocument>;documentId:string;sketchId:CadSketchId;entityId:CadSketchEntityId}
export interface FusionOffsetSession{app:CadApplication;state:FusionOffsetState;opened:OpenedOffset|null;lastDocument:Readonly<CadDocument>|null;pending:symbol|null;owners:Set<symbol>}
export interface FusionOffsetContext{workspace:FusionOffsetWorkspace;activeSketchId:CadSketchId|null;selectedEntityId:CadSketchEntityId|null;activeCommand:string|null}
const sessions=new Map<CadApplication,FusionOffsetSession>(),registrations:Array<{token:symbol;app:CadApplication}>=[] ,subscribers=new Set<()=>void>();
const ERROR_TEXT:Record<SketchOffsetErrorCode,string>={
 DISTANCE:'Расстояние должно быть больше 0',TYPE:'Смещение доступно для отрезка, окружности и дуги',SIDE:'Выберите сторону смещения',
 COLLAPSE:'Радиус должен остаться больше нуля',DEGENERATE:'Нельзя сместить нулевой элемент',NONFINITE:'Результат смещения недопустим',
};
function notify(){for(const listener of [...subscribers])listener();}
export function defaultOffsetSide(type:FusionOffsetEntityType):CadSketchOffsetSide{return type==='line'?'left':'outside';}
function validSide(type:FusionOffsetEntityType,side:CadSketchOffsetSide){return type==='line'?side==='left'||side==='right':side==='inside'||side==='outside';}
export function updateSession(session:FusionOffsetSession,patch:Partial<FusionOffsetState>){
 const next={...session.state,...patch};
 if(JSON.stringify(next)===JSON.stringify(session.state))return;
 session.state=next;notify();
}
export function resetSession(session:FusionOffsetSession){session.opened=null;updateSession(session,CLOSED);}
function getSession(app:CadApplication){
 let session=sessions.get(app);
 if(!session){session={app,state:CLOSED,opened:null,lastDocument:null,pending:null,owners:new Set()};sessions.set(app,session);}
 return session;
}
export function activeSession(){
 for(let i=registrations.length-1;i>=0;i--){const session=sessions.get(registrations[i].app);if(session&&session.owners.size>0)return session;}
 return null;
}
export function sessionForDocument(document:Readonly<CadDocument>|null|undefined){
 if(!document)return null;
 for(const session of sessions.values()){if(session.app.getDocument()===document){session.lastDocument=document;return session;}}
 for(const session of sessions.values())if(session.lastDocument===document)return session;
 return null;
}
export function matchesOpened(session:FusionOffsetSession,document:Readonly<CadDocument>|null){
 return !!document&&document.kind==='part'&&session.opened!==null&&session.opened.app===session.app&&
  session.opened.document===document&&session.opened.documentId===document.documentId&&session.app.getDocument()===document;
}
/** Registers one mounted application session; document replacement resets the transient tool. */
export function registerFusionOffsetApplication(app:CadApplication):()=>void{
 const token=Symbol('fusion-offset-owner'),session=getSession(app);
 session.owners.add(token);registrations.push({token,app});
 session.lastDocument=app.getDocument();resetSession(session);
 let lastDocument=app.getDocument();
 const unsubscribe=app.subscribe(()=>{
  const document=app.getDocument();
  if(document===lastDocument)return;
  lastDocument=document;session.lastDocument=document;
  if(!session.pending)resetSession(session);
 });
 notify();let released=false;
 return()=>{
  if(released)return;released=true;
  try{unsubscribe();}catch{/* disposed application */}
  session.owners.delete(token);
  const index=registrations.findIndex(entry=>entry.token===token);
  if(index>=0)registrations.splice(index,1);
  if(session.owners.size===0){resetSession(session);if(sessions.get(app)===session)sessions.delete(app);}
  notify();
 };
}
function geometryPatch(document:Readonly<CadDocument>,sketchId:CadSketchId,entityId:CadSketchEntityId,
 distance:number,requestedSide:CadSketchOffsetSide|null):Partial<FusionOffsetState>{
 if(document.kind!=='part')return{preview:null,error:'Документ не является деталью',entityType:null};
 const sketch=document.sketches.find(item=>item.id===sketchId);
 const entity=sketch?.entities.find(item=>item.id===entityId);
 if(!sketch||!entity)return{preview:null,error:'Выбранный элемент эскиза недоступен',entityType:null};
 const side=requestedSide??defaultOffsetSide(entity.type);
 const built=buildSketchOffset(entity,distance,side);
 return{sketchId,entityId,entityType:entity.type,side,
  preview:built.ok?sketchOffsetEntity(built.geometry,'offset-preview' as CadSketchEntityId):null,
  error:built.ok?null:ERROR_TEXT[built.code]};
}
export function getFusionOffsetStateFor(document:Readonly<CadDocument>|null):FusionOffsetState{
 const session=sessionForDocument(document);
 if(!session)return CLOSED;
 if(session.state.open&&!matchesOpened(session,document))return CLOSED;
 return session.state;
}
/** Stable store snapshot for the mounted sketch preview layer. */
export function activeFusionOffsetState():FusionOffsetState|null{
 const session=activeSession();
 if(!session)return null;
 if(session.state.open&&!matchesOpened(session,session.app.getDocument()))return null;
 return session.state.open?session.state:null;
}
export function subscribeFusionOffset(listener:()=>void){subscribers.add(listener);return()=>{subscribers.delete(listener);};}
export function openFusionOffset(sketchId:CadSketchId|null|undefined,entityId:CadSketchEntityId|null|undefined):boolean{
 const session=activeSession();
 if(!session||session.pending||!sketchId||!entityId)return false;
 const current=session.app.getDocument();
 if(current.kind!=='part')return false;
 const sketch=current.sketches.find(item=>item.id===sketchId),entity=sketch?.entities.find(item=>item.id===entityId);
 if(!sketch||!entity||(entity.type!=='line'&&entity.type!=='circle'&&entity.type!=='arc'))return false;
 session.lastDocument=current;
 session.opened={app:session.app,document:current,documentId:current.documentId,sketchId,entityId};
 const geometry=geometryPatch(current,sketchId,entityId,FUSION_OFFSET_DEFAULT_DISTANCE,defaultOffsetSide(entity.type));
 updateSession(session,{...CLOSED,...geometry,open:true,distance:FUSION_OFFSET_DEFAULT_DISTANCE,busy:false});
 return true;
}
export function closeFusionOffset(document?:Readonly<CadDocument>|null){
 const session=document===undefined?activeSession():sessionForDocument(document);
 if(!session||!session.state.open||session.pending||session.state.busy)return;
 resetSession(session);
}
export function resetFusionOffsetForDocument(document:Readonly<CadDocument>|null|undefined){
 const session=sessionForDocument(document);
 if(session&&!session.pending)resetSession(session);
}
export function syncFusionOffsetContext(document:Readonly<CadDocument>|null|undefined,context:FusionOffsetContext){
 if(!document)return;
 const session=sessionForDocument(document);
 if(!session||!session.state.open||!session.opened||session.pending||session.state.busy)return;
 const current=session.app.getDocument();
 if(!matchesOpened(session,document)||document!==current||document.kind!=='part'||context.workspace!=='sketch'||
  !context.activeSketchId||context.activeSketchId!==session.opened.sketchId||context.activeCommand){resetSession(session);return;}
 const sketch=document.sketches.find(item=>item.id===session.opened!.sketchId);
 if(!sketch){resetSession(session);return;}
 let entityId=session.opened.entityId;
 if(context.selectedEntityId&&context.selectedEntityId!==entityId){
  const selected=sketch.entities.find(entity=>entity.id===context.selectedEntityId);
  if(selected){entityId=selected.id;session.opened={...session.opened,entityId};}
 }
 const entity=sketch.entities.find(item=>item.id===entityId);
 if(!entity){resetSession(session);return;}
 const side=session.state.side&&validSide(entity.type,session.state.side)?session.state.side:null;
 updateSession(session,{open:true,...geometryPatch(document,sketch.id,entityId,session.state.distance,side),busy:false});
}
function editableSession(document:Readonly<CadDocument>|null|undefined){
 const session=document===undefined?activeSession():sessionForDocument(document);
 if(!session||!session.state.open||!session.opened||session.pending||session.state.busy)return null;
 return matchesOpened(session,session.app.getDocument())?session:null;
}
export function setFusionOffsetDistance(document:Readonly<CadDocument>|null|undefined,distance:number){
 const session=editableSession(document),opened=session?.opened;
 if(!session||!opened)return;
 updateSession(session,{distance,...geometryPatch(session.app.getDocument(),opened.sketchId,opened.entityId,distance,session.state.side)});
}
export function setFusionOffsetSide(document:Readonly<CadDocument>|null|undefined,side:CadSketchOffsetSide){
 const session=editableSession(document),opened=session?.opened;
 if(!session||!opened)return;
 updateSession(session,{...geometryPatch(session.app.getDocument(),opened.sketchId,opened.entityId,session.state.distance,side)});
}
