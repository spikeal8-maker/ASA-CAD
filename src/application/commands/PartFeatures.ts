import { facePrismTarget, validateFaceEdit,validateFacePrism } from '../../contracts/facePrism';
import { validatePartDraft } from '../../contracts/partDraft';
import {faceAdmission,offsetFace} from './OffsetFace';
import {objectsFeature,objectAvailability} from './ObjectsFeature';
import {editOperation} from './EditOperation';
import {operationFields} from '../../contracts/operationFields';
import {errorResult} from '../CadCommandOutcome';
import {validColor} from '../../contracts/partColor';
import { primitiveFeature } from './PrimitiveFeature';
import { filletTarget, validateFullFillet, validatePartFillet } from '../../contracts/partFillet';
import { tipLength } from '../../contracts/boreBottom';
import {readLimits,stopOf} from '../../contracts/PrismLimits';
import { holeEntries } from '../HoleProfiles';
import type { CadCommandId, CadCommand, CadCommandAvailability, CadCommandResult } from '../../contracts/commands';
import { boxAdditiveAvailability, boxAvailability, boxExtrusion } from './BoxFeature';
import { editExtrusion } from './EditExtrusion';
import { applyRevolveFeature } from './RevolveFeature';
import type { CadBody, CadFeature, CadPartDocument } from '../../contracts/document';
import { createCadId, type CadFeatureId, type CadBodyId } from '../../contracts/ids';

import {changeConstruction} from './Construction';
import {changeMaterial} from './PartMaterial';
import {removeFeatures} from './RemoveFeatures';
import {changeHistory} from './ChangeHistory';
import {configure} from './PartConfiguration';

type FeatureId = Extract<CadCommandId, `feature.${string}` | 'part.color'>;

function paint(part:CadPartDocument,color:string):CadCommandResult {
  if(!validColor(color))throw Error('Укажите цвет в формате #RRGGBB');
  if(part.metadata?.color===color)return {ok:true,changed:false};
  part.metadata={...part.metadata,color};
  return {ok:true,changed:true};
}

export function featureAvailability(part: CadPartDocument, id: FeatureId): CadCommandAvailability {
  if(id==='feature.construction'||id==='feature.material'||id==='feature.configure')return {enabled:true};
  if(id==='feature.remove')return part.features.length>1?{enabled:true}:{enabled:false,reason:'Сначала добавьте операцию к телу'};
  if(id==='feature.history')return part.features.length?{enabled:true}:{enabled:false,reason:'Добавьте операцию'};
  if(id==='part.color'){
    const independent=part.features.length===1&&part.features[0].type==='objects';
    return part.bodies.length&&!independent?{enabled:true}:{enabled:false,reason:'Выберите параметрическую деталь'};
  }
  if(id==='feature.objects')return objectAvailability(part);
  if(id==='feature.editParameter')return part.features.some(f=>operationFields(f,part).length)
    ?{enabled:true}:{enabled:false,reason:'Выберите операцию с управляющим параметром'};
  if (id === 'feature.primitive') return boxAdditiveAvailability(part);
  if (id === 'feature.box') return boxAvailability(part);
  switch (id) {
    case 'feature.extrude':
    case 'feature.cutExtrude':
    case 'feature.revolve':
    case 'feature.cutRevolve':
      return part.sketches.length > 0
        ? { enabled: true }
        : { enabled: false, reason: 'A sketch/profile is required' };
    case 'feature.fullFillet':
    case 'feature.fillet':
      return filletTarget(part) ? { enabled: true } : { enabled: false, reason: 'Сначала постройте видимое тело' };
    case 'feature.chamfer':
      return part.stableReferences.length > 0
        ? { enabled: true }
        : { enabled: false, reason: 'A stable edge/face reference is required' };
    case 'feature.offsetFace': return faceAdmission(part);
    case 'feature.editFaces':
    case 'feature.facePrism':
      return facePrismTarget(part) ? { enabled: true } : { enabled: false, reason: 'Нужно видимое тело детали' };
    case 'feature.draft':
    case 'feature.shell':
      return part.bodies.length > 0
        ? { enabled: true }
        : { enabled: false, reason: 'A solid body is required' };
  }
}

/** Payload-aware admission: additive Box extends non-empty mm Parts with the same template command. */
export function featureExecutionAvailability(
  part: CadPartDocument,
  command: CadCommand<FeatureId>,
): CadCommandAvailability {
  if (command.id === 'feature.box' && command.payload.additive === true) return boxAdditiveAvailability(part);
  return featureAvailability(part, command.id);
}

export function applyFeature(part: CadPartDocument, command: CadCommand<FeatureId>,
  verify?:import('../../contracts/runtime').CadRuntimeAdapter['validateShell']): CadCommandResult {
  switch (command.id) {
    case 'feature.objects':
    case 'feature.editParameter':
      // These edits validate their replacements before publishing. Retain the
      // live document on rejection, so the open control can immediately retry.
      try{return command.id==='feature.objects'?objectsFeature(part,command):editOperation(part,command.payload);}
      catch(error){return errorResult(error);}
    case 'feature.construction':
      try{return changeConstruction(part,command.payload,verify,(draft,payload)=>applyFeature(draft,{id:'feature.extrude',payload}));}
      catch(e){return errorResult(e);}
    case 'feature.material':
      try{return changeMaterial(part,command.payload.material,command.payload.library);}catch(e){return errorResult(e);}
    case 'feature.remove':
      try{return removeFeatures(part,command.payload.ids);}catch(e){return errorResult(e);}
    case 'feature.history':
      try{return changeHistory(part,command.payload);}catch(e){return errorResult(e);}
    case 'feature.configure':
      try{return configure(part,command.payload);}catch(e){return errorResult(e);}
    case 'part.color': return paint(part,command.payload.color);
    case 'feature.primitive':
    case 'feature.box': {
      const draft = structuredClone(part);
      if(command.id==='feature.primitive'&&!command.payload.cut&&command.payload.color!==undefined)
        paint(draft,command.payload.color);
      const result = applyFeature(draft, command.id === 'feature.primitive'
        ? primitiveFeature(draft, command.payload) : boxExtrusion(draft, command));
      if (result.ok && result.changed) Object.assign(part, draft);
      return result;
    }
    case 'feature.extrude': {
      if (command.payload.editId !== undefined) return editExtrusion(part, command);
      try{
        const {endPlane}=readLimits(command.payload);
        if(endPlane)stopOf(part,endPlane);
      }catch(e){return errorResult(e);}
      if (!part.sketches.some((sketch) => sketch.id === command.payload.sketchId)) {
        throw new Error(`Unknown sketch: ${command.payload.sketchId}`);
      }
      if (command.payload.distance <= 0) throw new Error('Extrude distance must be positive');
      const featureId = createCadId<CadFeatureId>('feature');
      const feature: CadFeature = {
        id: featureId,
        type: 'extrude',
        name: `Элемент выдавливания ${part.features.filter((item) => item.type === 'extrude').length + 1}`,
        suppressed: false,
        parameters: { ...command.payload },
        inputReferences: [],
      };
      part.features.push(feature);
      const createdIds: Array<CadFeatureId | CadBodyId> = [featureId];
      if (part.bodies.length === 0) {
        const bodyId = createCadId<CadBodyId>('body');
        const body: CadBody = { id: bodyId, name: 'Тело 1', visible: true };
        part.bodies.push(body);
        createdIds.push(bodyId);
      }
      return { ok: true, changed: true, createdIds };
    }

    case 'feature.cutExtrude': {
      if (command.payload.editId !== undefined) return editExtrusion(part, command);
      if (!part.sketches.some((sketch) => sketch.id === command.payload.sketchId)) {
        throw new Error(`Unknown sketch: ${command.payload.sketchId}`);
      }
      const {entrySide,end,bottom,coneAngle,anchor,hole}=command.payload;
      if(hole!==undefined&&(entrySide!==undefined||bottom!==undefined||coneAngle!==undefined
        ||(anchor!=='profile'&&anchor!=='support')))
        throw Error('Проверьте параметры фасонного отверстия.');
      if(bottom!==undefined||coneAngle!==undefined){
        if(!entrySide||end!=='blind'||(bottom!=='cone'&&coneAngle!==undefined))throw Error('Проверьте параметры дна отверстия.');
        tipLength(1,bottom,coneAngle);
      }
      if(entrySide!==undefined&&(end!=='blind'||(entrySide!=='min'&&entrySide!=='max')))
        throw Error('Проверьте сторону глухого выреза.');
      if(anchor!==undefined&&((anchor!=='profile'&&anchor!=='support')||entrySide!==undefined
        ||(end!=='blind'&&hole===undefined)))
        throw Error('Проверьте привязку глухого выреза.');
      if (end === 'blind' && (!Number.isFinite(command.payload.distance) || !command.payload.distance || command.payload.distance <= 0)) {
        throw new Error('Blind cut requires a positive distance');
      }
      let normalizedHole=hole;
      if(hole!==undefined){
        const sketch=part.sketches.find((item)=>item.id===command.payload.sketchId);
        normalizedHole=holeEntries(part,sketch,hole,end==='blind'?command.payload.distance:undefined);
      }
      const id = createCadId<CadFeatureId>('feature');
      part.features.push({
        id,
        type: 'cut-extrude',
        name: `Вырезать выдавливанием ${part.features.filter((item) => item.type === 'cut-extrude').length + 1}`,
        suppressed: false,
        parameters: normalizedHole!==undefined
          ? {...command.payload, hole:normalizedHole}
          : { ...command.payload },
        inputReferences: [],
      });
      return { ok: true, changed: true, createdIds: [id] };
    }

    case 'feature.revolve':
    case 'feature.cutRevolve':
      return applyRevolveFeature(part, command);

    case 'feature.fullFillet': {
      const { references } = command.payload;
      validateFullFillet(part, references);
      const id = createCadId<CadFeatureId>('feature');
      const number = part.features.filter(item=>item.type==='full-fillet').length+1;
      part.features.push({ id, type: 'full-fillet', name: 'Полное скругление '+number,
        suppressed: false, parameters: {}, inputReferences: [...references] });
      return { ok: true, changed: true, createdIds: [id] };
    }

    case 'feature.fillet': {
      validatePartFillet(part, command.payload.radius, command.payload.references);
      const id = createCadId<CadFeatureId>('feature');
      part.features.push({
        id,
        type: 'fillet',
        name: `Скругление ${part.features.filter((item) => item.type === 'fillet').length + 1}`,
        suppressed: false,
        parameters: { radius: command.payload.radius },
        inputReferences: [...command.payload.references],
      });
      return { ok: true, changed: true, createdIds: [id] };
    }

    case 'feature.chamfer': {
      const distance = command.payload.distance;
      if (typeof distance !== 'number' || !Number.isFinite(distance) || distance <= 0) {
        throw new Error('Chamfer distance must be positive');
      }
      if (command.payload.references.length === 0) {
        throw new Error('Chamfer requires at least one stable edge reference');
      }
      for (const referenceId of command.payload.references) {
        const reference = part.stableReferences.find((item) => item.id === referenceId);
        if (!reference) throw new Error(`Unknown stable reference: ${referenceId}`);
        if (reference.locator.kind !== 'edge') throw new Error(`Reference ${referenceId} is not an edge`);
      }
      const id = createCadId<CadFeatureId>('feature');
      part.features.push({
        id,
        type: 'chamfer',
        name: `Фаска ${part.features.filter((item) => item.type === 'chamfer').length + 1}`,
        suppressed: false,
        parameters: { distance },
        inputReferences: [...command.payload.references],
      });
      return { ok: true, changed: true, createdIds: [id] };
    }

    case 'feature.offsetFace': return offsetFace(part,command.payload);
    case 'feature.editFaces': {
      const {operation,references}=command.payload;
      const id=createCadId<CadFeatureId>('feature');
      const labels={remove:'Удаление граней ',replace:'Замена грани ',split:'Разделение грани ',silhouette:'Разделение по силуэту '};
      const name=labels[operation]+(part.features.filter(f=>f.type==='edit-faces').length+1);
      const parameters='axis'in command.payload?{operation,axis:command.payload.axis,offset:command.payload.offset}:{operation};
      const feature:CadFeature={id,type:'edit-faces',name,suppressed:false,parameters,inputReferences:[...references]};
      validateFaceEdit(part,feature,part.features.length);
      part.features.push(feature);
      return {ok:true,changed:true,createdIds:[id]};
    }
    case 'feature.facePrism': {
      const { offset, references } = command.payload;
      const id = createCadId<CadFeatureId>('feature');
      const feature: CadFeature = {
        id, type: 'face-prism', name: 'Смещение грани ' + (part.features.filter(f => f.type === 'face-prism').length + 1),
        suppressed: false, parameters: { offset }, inputReferences: [...references],
      };
      validateFacePrism(part, feature, part.features.length);
      part.features.push(feature);
      return { ok: true, changed: true, createdIds: [id] };
    }
    case 'feature.draft': {
      const { angle, plane, references } = command.payload;
      const id = createCadId<CadFeatureId>('feature');
      const feature: CadFeature = {
        id, type: 'draft', name: 'Уклон ' + (part.features.filter(item => item.type === 'draft').length + 1),
        suppressed: false, parameters: { angle, plane }, inputReferences: [...references],
      };
      validatePartDraft(part, feature, part.features.length);
      part.features.push(feature);
      return { ok: true, changed: true, createdIds: [id] };
    }
    case 'feature.shell': {
      const thickness = command.payload.thickness;
      if (!Number.isFinite(thickness) || thickness <= 0) {
        throw new Error('Shell thickness must be positive');
      }
      const references = command.payload.references ?? [];
      for (const referenceId of references) {
        const reference = part.stableReferences.find((item) => item.id === referenceId);
        if (!reference) throw new Error(`Unknown stable reference: ${referenceId}`);
        if (reference.locator.kind !== 'face') throw new Error(`Reference ${referenceId} is not a face`);
      }
      const id = createCadId<CadFeatureId>('feature');
      part.features.push({
        id,
        type: 'shell',
        name: `Оболочка ${part.features.filter((item) => item.type === 'shell').length + 1}`,
        suppressed: false,
        parameters: { thickness },
        inputReferences: [...references],
      });
      return { ok: true, changed: true, createdIds: [id] };
    }
  }
}
