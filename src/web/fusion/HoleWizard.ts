import type { CadSketch } from '../../contracts/document';
import { validateHoleModifier, type CadHoleModifier } from '../../contracts/holeModifier';
import { action,run } from './liveActions';
import { closeFusionParameters } from './FusionParametersStore';
import {
  HOLE_VARIANT_DEFAULTS, circleDiameterFromEntities, holeCompleteMessage, holeStageError, holeVariantModifier,
  idleHoleState, singleCircleDiameter, variantForKind,
  type HoleSnapshotEntity, type HoleVariantKind, type HoleVariantSnapshot,
} from './HoleVariants';

// KOMPAS rolls a cancelled wizard back as a unit. Fusion's explicit sketch
// steps stay in the document on cancellation and can be saved independently.
export function temporaryHole(mode:string,documentId:string|undefined) {
 const current=holeWizard.snapshot();
 return mode==='kompas' && !!documentId && current.documentId===documentId &&
   current.stage!=='idle' && current.stage!=='complete';
}
export type HoleStage='idle'|'support'|'circle'|'finish'|'cut'|'complete';
export interface HoleSketchSnapshot {
 id:string;
 entities:readonly HoleSnapshotEntity[];
}
export interface HoleFeatureSnapshot {
 id:string;
 type:string;
 sketchId?:string;
}
export interface HoleEditorSnapshot {
 documentId:string|null;
 activeWorkspace:string;
 activeCommand:string|null;
 activeSketchId:string|null;
 bodyCount:number;
 sketches:readonly HoleSketchSnapshot[];
 features:readonly HoleFeatureSnapshot[];
}
/**
 * Presentation-only orchestration of *existing* shared CadUiActions.
 * The wizard never creates geometry, calls app.execute or writes the document.
 */
export interface HoleState {
 stage:HoleStage;
 eligible:boolean;
 disabledReason:string;
 documentId:string|null;
 startSketchIds:readonly string[];
 startFeatureIds:readonly string[];
 holeSketchId:string|null;
 holeFeatureId:string|null;
 sawSupportCommand:boolean;
 sawCutCommand:boolean;
 variant:HoleVariantSnapshot;
 holeDiameter:number|null;
 holeError:string|null;
 message:string;
}
const defaultEditor:HoleEditorSnapshot={
 documentId:null,activeWorkspace:'solid',activeCommand:null,activeSketchId:null,
 bodyCount:0,sketches:[],features:[],
};
let editor:HoleEditorSnapshot=defaultEditor;
let state:HoleState={
 stage:'idle',eligible:false,disabledReason:'Сначала создайте тело выдавливанием',
 documentId:null,startSketchIds:[],startFeatureIds:[],
 holeSketchId:null,holeFeatureId:null,sawSupportCommand:false,sawCutCommand:false,
 variant:HOLE_VARIANT_DEFAULTS,holeDiameter:null,holeError:null,message:'',
};
const subscribers=new Set<()=>void>();
function update(patch:Partial<HoleState>){
 const next={...state,...patch};
 if(JSON.stringify(next)===JSON.stringify(state))return;
 state=next;
 for(const fn of subscribers)fn();
}
function availability(e:HoleEditorSnapshot):{eligible:boolean;disabledReason:string}{
 if(!e.documentId)return {eligible:false,disabledReason:'Откройте документ «Деталь»'};
 if(!e.bodyCount)return {eligible:false,disabledReason:'Сначала постройте тело выдавливанием'};
 const last=e.features.at(-1)?.type;
 if(last!=='extrude'&&last!=='cut-extrude')return {eligible:false,disabledReason:'Отверстие доступно после выдавливания или выреза'};
 if(e.activeWorkspace==='sketch'||e.activeSketchId)return {eligible:false,disabledReason:'Завершите текущий эскиз'};
 if(e.activeCommand)return {eligible:false,disabledReason:'Завершите текущую операцию'};
 if(!action('part.sketch.create')?.enabled)return {eligible:false,disabledReason:'Создание эскиза недоступно'};
 return {eligible:true,disabledReason:''};
}
function errorFor(variant:HoleVariantSnapshot,diameter:number|null,stage:HoleStage,blindDistance?:number){
 return holeStageError(variant,diameter,stage,blindDistance);
}
function applyVariant(variant:HoleVariantSnapshot){
 const holeError=errorFor(variant,state.holeDiameter,state.stage);
 update({variant,holeError,...(state.stage==='cut'?{message:holeError??'Профиль готов к вырезу'}:{})});
}
export const holeWizard={
 subscribe(fn:()=>void){subscribers.add(fn);return ()=>{subscribers.delete(fn);};},
 snapshot:()=>state,
 sync(next:HoleEditorSnapshot){
  editor=next;
  const eligibility=availability(editor);
  if(state.stage==='idle'){
   update(eligibility);
   return;
  }
  if(next.documentId!==state.documentId){
   update(idleHoleState(eligibility,'Документ изменился: мастер закрыт'));
   return;
  }
  if(state.stage==='support'){
   const newSketch=next.sketches.find(s=>!state.startSketchIds.includes(s.id));
   if(newSketch&&next.activeWorkspace==='sketch'&&next.activeSketchId===newSketch.id){
    const holeDiameter=circleDiameterFromEntities(newSketch.entities);
    update({...eligibility,stage:'circle',holeSketchId:newSketch.id,sawSupportCommand:true,holeDiameter,
     holeError:errorFor(state.variant,holeDiameter,'circle'),message:'Эскиз создан на выбранной опоре'});
    return;
   }
   if(next.activeCommand==='part.sketch.create'){
    update({...eligibility,sawSupportCommand:true});
    return;
   }
   if(state.sawSupportCommand&&!next.activeCommand&&next.activeWorkspace==='solid'&&!newSketch){
    update(idleHoleState(eligibility,'Создание эскиза отменено'));
    return;
   }
  }
  if(state.stage==='circle'){
   const created=next.sketches.find(s=>s.id===state.holeSketchId);
   if(!created||next.activeSketchId!==state.holeSketchId){
    update(idleHoleState(eligibility,'Эскиз мастера изменился'));
    return;
   }
   const holeDiameter=circleDiameterFromEntities(created.entities);
   if(created.entities.some(e=>e.type==='circle')&&!next.activeCommand){
    update({...eligibility,stage:'finish',holeDiameter,
     holeError:errorFor(state.variant,holeDiameter,'finish'),message:'Контур отверстия построен'});
    return;
   }
   const holeError=errorFor(state.variant,holeDiameter,'circle');
   if(holeDiameter!==state.holeDiameter||holeError!==state.holeError){
    update({...eligibility,holeDiameter,holeError});
    return;
   }
   update(eligibility);
   return;
  }
  if(state.stage==='finish'){
   const sketch=next.sketches.find(s=>s.id===state.holeSketchId);
   if(!sketch||!sketch.entities.some(e=>e.type==='circle')){
    update(idleHoleState(eligibility,'Исходный профиль утрачен'));
    return;
   }
   const holeDiameter=circleDiameterFromEntities(sketch.entities);
   const holeError=errorFor(state.variant,holeDiameter,'finish');
   if(next.activeWorkspace!=='sketch'&&!next.activeSketchId&&!next.activeCommand){
    update({...eligibility,stage:'cut',holeDiameter,holeError,sawCutCommand:false,message:'Профиль готов к вырезу'});
    return;
   }
   if(holeDiameter!==state.holeDiameter||holeError!==state.holeError){
    update({...eligibility,holeDiameter,holeError});
    return;
   }
   update(eligibility);
   return;
  }
  if(state.stage==='cut'){
   const sketch=next.sketches.find(s=>s.id===state.holeSketchId);
   const holeDiameter=circleDiameterFromEntities(sketch?.entities??[]);
   const holeError=errorFor(state.variant,holeDiameter,'cut');
   const cut=next.features.find(f=>!state.startFeatureIds.includes(f.id)
    &&f.type==='cut-extrude'&&f.sketchId===state.holeSketchId);
   if(cut&&!next.activeCommand){
    update({...eligibility,stage:'complete',holeFeatureId:cut.id,holeDiameter,holeError,
     message:holeCompleteMessage(state.variant.kind)});
    return;
   }
   const sawCutCommand=state.sawCutCommand||next.activeCommand==='part.cutExtrude';
   if(state.sawCutCommand&&!next.activeCommand&&!cut){
    update(idleHoleState(eligibility,'Вырез отменён: мастер закрыт'));
    return;
   }
   if(sawCutCommand!==state.sawCutCommand||holeDiameter!==state.holeDiameter||holeError!==state.holeError){
    update({...eligibility,stage:'cut',sawCutCommand,holeDiameter,holeError});
    return;
   }
  }
  update(eligibility);
 },
 start(kind:HoleVariantKind='simple'){
  const ready=availability(editor);
  if(!ready.eligible){
   update({...ready,message:ready.disabledReason});
   return false;
  }
  closeFusionParameters();
  update({
   ...ready,stage:'support',documentId:editor.documentId,
   startSketchIds:editor.sketches.map(s=>s.id),startFeatureIds:editor.features.map(f=>f.id),
   holeSketchId:null,holeFeatureId:null,sawSupportCommand:false,sawCutCommand:false,
   variant:variantForKind(kind),holeDiameter:null,holeError:null,
   message:'Выберите опорную плоскость или грань',
  });
  run('part.sketch.create');
  return true;
 },
 setHoleKind(kind:HoleVariantKind){
  if(state.stage==='idle')return;
  applyVariant(variantForKind(kind));
 },
 setHoleField(field:'counterboreDiameter'|'counterboreDepth'|'countersinkDiameter'|'countersinkAngle',value:number){
  if(state.stage==='idle')return;
  applyVariant({...state.variant,[field]:value});
 },
 beginCircle(){
  if(state.stage!=='circle'||editor.activeCommand||!action('sketch.circle')?.enabled)return false;
  run('sketch.circle');
  return true;
 },
 finishSketch(){
  if(state.stage!=='finish'||editor.activeCommand||!action('sketch.finish')?.enabled)return false;
  run('sketch.finish');
  return true;
 },
 beginCut(){
  if(state.stage!=='cut'||editor.activeCommand||!action('part.cutExtrude')?.enabled)return false;
  const holeError=errorFor(state.variant,state.holeDiameter,'cut');
  if(holeError){
   update({holeError,message:holeError});
   return false;
  }
  run('part.cutExtrude');
  return true;
 },
 /** Validated modifier for the active wizard cut; ordinary cuts return null. */
 cutModifier(sketch:Readonly<CadSketch>,blindDistance?:number):CadHoleModifier|null{
  if(state.stage!=='cut'||state.holeSketchId!==sketch.id)return null;
  if(state.variant.kind==='simple')return null;
  const diameter=singleCircleDiameter(sketch);
  if(diameter===null)
   throw Error('Отверстие с цековкой или зенковкой поддерживается только для одного круглого контура.');
  const hole=holeVariantModifier(state.variant);
  if(!hole)return null;
  return validateHoleModifier(hole,diameter,blindDistance);
 },
 dismiss(cancelActive?:()=>void){
  if(state.stage==='idle')return;
  if(editor.activeCommand&&cancelActive)cancelActive();
  update(idleHoleState(availability(editor),'Мастер закрыт. Ранее созданные операции сохранены в документе.'));
 },
};
