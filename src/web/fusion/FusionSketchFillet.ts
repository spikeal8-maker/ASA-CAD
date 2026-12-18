import type {CadApplication} from '../../contracts/application';
import type {CadDocument,CadSketchEntity} from '../../contracts/document';
import type {CadSketchEntityId,CadSketchId} from '../../contracts/ids';
import type {SketchFilletGeometry} from '../../application/SketchFilletGeometry';
import {filletPreviewPatch} from './FusionSketchFilletPreview';

export type FusionSketchFilletWorkspace='solid'|'sketch';
export interface FusionSketchFilletState{open:boolean;sketchId:CadSketchId|null;firstEntityId:CadSketchEntityId|null;secondEntityId:CadSketchEntityId|null;radius:number;preview:SketchFilletGeometry|null;error:string|null;notice:string|null;busy:boolean}
export const FUSION_SKETCH_FILLET_DEFAULT_RADIUS=5;
const CLOSED:FusionSketchFilletState={open:false,sketchId:null,firstEntityId:null,secondEntityId:null,radius:FUSION_SKETCH_FILLET_DEFAULT_RADIUS,preview:null,error:null,notice:null,busy:false};
export interface OpenedFillet{app:CadApplication;document:Readonly<CadDocument>;documentId:string;sketchId:CadSketchId}
export interface FusionSketchFilletSession{app:CadApplication;state:FusionSketchFilletState;opened:OpenedFillet|null;lastDocument:Readonly<CadDocument>|null;pending:symbol|null;owners:Set<symbol>}
export interface FusionSketchFilletContext{workspace:string;activeSketchId:CadSketchId|null;activeCommand:string|null}
const sessions=new Map<CadApplication,FusionSketchFilletSession>(),registrations:Array<{token:symbol;app:CadApplication}>=[] ,subscribers=new Set<()=>void>();
function notify(){for(const listener of [...subscribers])listener();}
function getSession(app:CadApplication){
 let session=sessions.get(app);
 if(!session){session={app,state:CLOSED,opened:null,lastDocument:null,pending:null,owners:new Set()};sessions.set(app,session);}
 return session;
}
export function updateSession(session:FusionSketchFilletSession,patch:Partial<FusionSketchFilletState>){
 const next={...session.state,...patch};
 if(JSON.stringify(next)===JSON.stringify(session.state))return;
 session.state=next;notify();
}
export function resetSession(session:FusionSketchFilletSession,notice:string|null=null){session.opened=null;updateSession(session,{...CLOSED,notice});}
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
export function matchesOpened(session:FusionSketchFilletSession,document:Readonly<CadDocument>|null){
 return !!document&&document.kind==='part'&&session.opened!==null&&session.opened.app===session.app&&
  session.opened.document===document&&session.opened.documentId===document.documentId&&session.app.getDocument()===document;
}
export function countFilletLines(sketch:Readonly<{entities:readonly CadSketchEntity[]}>|null|undefined){return sketch?sketch.entities.filter(entity=>entity.type==='line').length:0;}
export function hasFilletEligibleLines(sketch:Readonly<{entities:readonly CadSketchEntity[]}>|null|undefined){return countFilletLines(sketch)>=2;}
/** Registers one mounted application session; document replacement resets the transient tool. */
export function registerFusionSketchFilletApplication(app:CadApplication):()=>void{
 const token=Symbol('fusion-sketch-fillet-owner'),session=getSession(app);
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
export function getFusionSketchFilletStateFor(document:Readonly<CadDocument>|null):FusionSketchFilletState{
 const session=sessionForDocument(document);
 if(!session)return CLOSED;
 if(session.state.open&&!matchesOpened(session,document))return CLOSED;
 return session.state;
}
/** Stable store snapshot for the mounted sketch Fillet layer. */
export function activeFusionSketchFilletState():FusionSketchFilletState|null{
 const session=activeSession();
 if(!session)return null;
 if(session.state.open&&!matchesOpened(session,session.app.getDocument()))return null;
 return session.state.open?session.state:null;
}
export function subscribeFusionSketchFillet(listener:()=>void){subscribers.add(listener);return()=>{subscribers.delete(listener);};}
export function openFusionSketchFillet(sketchId:CadSketchId|null|undefined,firstEntityId?:CadSketchEntityId|null|string|null):boolean{
 const session=activeSession();
 if(!session||session.pending||!sketchId)return false;
 const current=session.app.getDocument();
 if(current.kind!=='part')return false;
 const sketch=current.sketches.find(item=>item.id===sketchId);
 if(!sketch||!hasFilletEligibleLines(sketch))return false;
 const seed=firstEntityId?sketch.entities.find(item=>item.id===firstEntityId&&item.type==='line')?.id??null:null;
 session.lastDocument=current;
 session.opened={app:session.app,document:current,documentId:current.documentId,sketchId};
 updateSession(session,{...CLOSED,open:true,sketchId,firstEntityId:seed,secondEntityId:null,radius:FUSION_SKETCH_FILLET_DEFAULT_RADIUS,
  ...filletPreviewPatch(current,sketchId,seed,null,FUSION_SKETCH_FILLET_DEFAULT_RADIUS),busy:false});
 return true;
}
export function toggleFusionSketchFillet(sketchId:CadSketchId|null|undefined,firstEntityId?:CadSketchEntityId|null|string|null){
 const session=activeSession();
 if(!session||session.pending||session.state.busy)return;
 if(session.state.open&&session.state.sketchId===sketchId){resetSession(session);return;}
 openFusionSketchFillet(sketchId,firstEntityId);
}
export function closeFusionSketchFillet(document?:Readonly<CadDocument>|null){
 const session=document===undefined?activeSession():sessionForDocument(document);
 if(!session||!session.state.open||session.pending||session.state.busy)return;
 resetSession(session);
}
export function resetFusionSketchFilletForDocument(document:Readonly<CadDocument>|null|undefined){
 const session=sessionForDocument(document);
 if(session&&!session.pending)resetSession(session);
}
export function syncFusionSketchFilletContext(document:Readonly<CadDocument>|null|undefined,context:FusionSketchFilletContext){
 if(!document)return;
 const session=sessionForDocument(document);
 if(!session||!session.state.open||!session.opened||session.pending||session.state.busy)return;
 const current=session.app.getDocument();
 if(!matchesOpened(session,document)||document!==current||document.kind!=='part'||context.workspace!=='sketch'||
  !context.activeSketchId||context.activeSketchId!==session.opened.sketchId||context.activeCommand){resetSession(session);return;}
 if(!document.sketches.some(item=>item.id===session.opened!.sketchId))resetSession(session);
}
function editableSession(document?:Readonly<CadDocument>|null){
 const session=document===undefined?activeSession():sessionForDocument(document);
 if(!session||!session.state.open||!session.opened||session.pending||session.state.busy)return null;
 return matchesOpened(session,session.app.getDocument())?session:null;
}
function applySelection(session:FusionSketchFilletSession,firstId:CadSketchEntityId|null,secondId:CadSketchEntityId|null){
 const sketchId=session.opened!.sketchId,current=session.app.getDocument();
 updateSession(session,{firstEntityId:firstId,secondEntityId:secondId,...filletPreviewPatch(current,sketchId,firstId,secondId,session.state.radius)});
}
export function setFusionSketchFilletRadius(document:Readonly<CadDocument>|null|undefined,radius:number){
 const session=editableSession(document);
 if(!session||!session.opened)return;
 const current=session.app.getDocument();
 updateSession(session,{radius,...filletPreviewPatch(current,session.opened.sketchId,session.state.firstEntityId,session.state.secondEntityId,radius)});
}
export function pickFusionSketchFilletEntity(entityId:CadSketchEntityId):boolean{
 const session=editableSession();
 if(!session||!session.opened)return false;
 const current=session.app.getDocument();
 if(current.kind!=='part')return false;
 const sketch=current.sketches.find(item=>item.id===session.opened!.sketchId);
 const entity=sketch?.entities.find(item=>item.id===entityId);
 if(!sketch||!entity){updateSession(session,{error:'Выбранный элемент эскиза недоступен',preview:null});return false;}
 if(entity.type!=='line'){updateSession(session,{error:'Скругление поддерживает только два отрезка',preview:null});return false;}
 const first=session.state.firstEntityId,second=session.state.secondEntityId;
 if(!first){applySelection(session,entityId,null);return true;}
 if(first===entityId){applySelection(session,null,second===entityId?null:second);return true;}
 if(second===entityId){applySelection(session,first,null);return true;}
 applySelection(session,first,entityId);return true;
}
export function setFusionSketchFilletError(message:string|null){
 const session=editableSession();
 if(!session||!session.state.open||session.pending)return;
 updateSession(session,{error:message});
}
