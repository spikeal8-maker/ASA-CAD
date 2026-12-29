import type {CadUiActionBinding, CadUiActionBindings} from '../CadUiAction';
import type {PartSketchWorkspace} from '../PartCadUiActionCatalogTypes';
import type {CadPartDocument} from '../../contracts/document';
import {operationFields} from '../../contracts/operationFields';
import {closeFusionMeasurePanel} from '../fusion/FusionMeasurePanelActions';
import {kompasShell} from './kompasShellStore';

import {inspectionLabels,type Inspector,surfaceLabels,sharedAnalysis,isSurface,isFaceEdit,isSplit,splitLabels} from './inspectionLabels';
import {facePrismTarget} from '../../contracts/facePrism';
import type {CadViewportPick} from '../../contracts/render';
import {closeDraft} from '../solidDraft/useDraftAngle';
import {closeFusionShell} from '../fusion/FusionShellSession';
import {closeFusionParameters} from '../fusion/FusionParametersStore';
import {closeFusionBox} from '../fusion/FusionBoxSession';
import {closeFusionRevolve} from '../fusion/FusionRevolveSession';

type Request = {id:Inspector;part:Readonly<CadPartDocument>;sketchId:string|null;face?:CadViewportPick;error?:string};

let request: Request|null = null;
const listeners = new Set<()=>void>();
function publish(next:Request|null) {
  request=next;
  for(const notify of listeners)notify();
}
export const inspector = {
  snapshot:()=>request,
  subscribe(notify:()=>void){ listeners.add(notify);return ()=>{listeners.delete(notify);}; },
  close(){ if(request)publish(null); },
  recover(req:Request,part:Readonly<CadPartDocument>,error:string){
    if(isFaceEdit(req.id)&&(!request||request===req)&&req.part.documentId===part.documentId)publish({...req,part,face:undefined,error});
  },
};

export function candidates(part:Readonly<CadPartDocument>,fillet:boolean) {
  return part.features.filter(feature=>{
    if(feature.suppressed)return false;
    if(fillet)return feature.type==='fillet'&&operationFields(feature).length>0;
    // A round side face is changed at the feature that actually owns the
    // profile. Do not treat an arbitrary point on that face as a stable id.
    return feature.type==='face-prism'||operationFields(feature,part).some(f=>f.circle||f.key==='hole.diameter');
  });
}

export function kompasInspectionBindings(w:PartSketchWorkspace,mode:string):CadUiActionBindings {
  const part=w.part;
  if(!part)return {};
  const active=w.activeWorkspace==='sketch'&&w.sketch;
  const sketchId=active?active.id:null;
  const solid=part.bodies.some(b=>b.visible);
  const reason=(id:Inspector)=>{
    if(w.activeCommand)return 'Завершите или отмените текущую команду';
    if(id==='sketch.clearChecks'||id==='sketch.checkHelp')return;
    if(isFaceEdit(id)){
      if(active)return 'Завершите эскиз';
      if(!facePrismTarget(part))return 'Выберите одно видимое и разблокированное тело в миллиметрах';
    }
    if(id.startsWith('sketch.')){
      if(!active)return 'Откройте эскиз';
      if(id==='sketch.setDimension'&&!active.dimensionIds.length)return 'В эскизе нет размеров';
      return;
    }
    if(id==='part.resizeFillet'||id==='part.resizeFace'||sharedAnalysis(id)){
      if(active)return 'Завершите эскиз';
      if(id==='part.resizeFillet'&&!candidates(part,true).length)return 'Нет скруглений с заданным радиусом';
      if(id==='part.resizeFace'&&!candidates(part,false).length)return 'Нужна круглая грань профиля или смещение грани';
    }
    if(!active&&!solid)return 'Покажите тело или откройте эскиз';
  };
  const bindings:Record<string,CadUiActionBinding>={};
  for(const id of Object.keys({...inspectionLabels,...surfaceLabels,...splitLabels}) as Inspector[]){
    if(mode==='kompas'?isSurface(id)||isSplit(id):mode!=='fusion'||!sharedAnalysis(id)&&!isFaceEdit(id))continue;
    const disabledReason=reason(id);
    bindings[id]={enabled:!disabledReason,disabledReason,execute(){
      if(disabledReason)return;
      if(id==='sketch.clearChecks'){
        const checks=inspector.snapshot()?.id;
        if(checks==='sketch.checkPositions'||checks==='sketch.checkDimensions'||checks==='sketch.checkOverlap'||
          checks==='part.checkTangency'||checks==='part.checkContinuity'){
          inspector.close();
          kompasShell.toast('Результаты проверок удалены');
        }else kompasShell.toast('Нет результатов проверок');
        return;
      }
      closeFusionMeasurePanel();
      if(isFaceEdit(id)){
        closeFusionBox(part);closeFusionRevolve(part);closeFusionShell(part);closeDraft(part);closeFusionParameters(part);
        const face=w.selectedPick?.kind==='face'?w.selectedPick:undefined;
        w.clearTransientSelection();
        publish({id,part,sketchId,face});
        return;
      }
      publish({id,part,sketchId});
    }};
  }
  return bindings;
}
