import type {CadSketchSolverAdapter} from '../../contracts/sketchSolver';
import type {CadCommandResult} from '../../contracts/commands';
import {editRepeat,rebuild} from './DrawingRepeat';
import {generated} from '../../contracts/drawingRepeats';
import {canonicalGeometry,validateDraft,type DraftDocument} from '../../contracts/drafting';
import {applyDocumentEdit} from './DocumentEdits';
import {record,replay,type DraftCmd} from './DrawingTrack';
import {solveSheet} from './DrawingSolve';

export function target(doc:DraftDocument,cmd:DraftCmd){
  const sheet=doc.kind==='fragment'?doc:doc.sheets.find(s=>s.id===cmd.payload.sheetId);
  if(!sheet)throw Error('Нет листа');
  return sheet;
}
export function needsCore(doc:DraftDocument,cmd:DraftCmd){
  if(cmd.id==='draft.batch')return cmd.payload.param?.op==='solve';
  if(cmd.id!=='draft.update')return false;
  return !!target(doc,cmd).equations?.rules.some(r=>!r.off&&r.ids.includes(cmd.payload.entityId));
}

export function drawingChange(before:DraftDocument,doc:DraftDocument,cmd:DraftCmd,solver?:CadSketchSolverAdapter):CadCommandResult{
  const sheet=target(doc,cmd);
  const action=cmd.id==='draft.batch'?cmd.payload.param:undefined;
  const done={ok:true,changed:true};
  if(action&&cmd.id==='draft.batch'&&(cmd.payload.add.length||cmd.payload.remove.length||cmd.payload.profile||cmd.payload.copySources))
    throw Error('Выполните параметрическую операцию отдельно');
  if(action?.op==='replay'){
    replay(sheet,action.index);
    validateDraft(doc);
    return done;
  }
  let result;
  if(action?.op==='repeat'||action?.op==='revise'){
    editRepeat(sheet,action);
    validateDraft(doc);
    result=done;
  }else if(needsCore(doc,cmd)){
    if(!solver)throw Error('Решатель эскиза не подключён');
    if(action?.op==='solve'){
      if(action.seed){
        const e=sheet.entities.find(t=>t.id===action.seed!.id);
        if(e?.type!=='line'||!action.rules.at(-1)?.ids.includes(e.id))throw Error('Не найден отрезок');
        e.points=structuredClone(action.seed.points);
      }
      solveSheet(sheet,action.rules,solver);
    }
    else if(cmd.id==='draft.update'){
      const index=sheet.entities.findIndex(e=>e.id===cmd.payload.entityId);
      if(sheet.entities[index]?.type!==cmd.payload.geometry.type)throw Error('Изменился тип объекта');
      const pin={...canonicalGeometry(structuredClone(cmd.payload.geometry)),id:cmd.payload.entityId};
      sheet.entities[index]=pin;
      solveSheet(sheet,sheet.equations!.rules,solver,pin);
    }
    validateDraft(doc);
    result=done;
  }else if(cmd.id==='draft.update'&&sheet.repeats?.length){
    const entity=sheet.entities.find(e=>e.id===cmd.payload.entityId);
    if(!entity||entity.type!==cmd.payload.geometry.type||generated(sheet).has(entity.id))
      throw Error('Выберите исходную геометрию или разорвите связь массива');
    sheet.entities[sheet.entities.indexOf(entity)]={...canonicalGeometry(structuredClone(cmd.payload.geometry)),id:entity.id};
    rebuild(sheet);
    validateDraft(doc);
    result=done;
  }else result=applyDocumentEdit(doc,cmd);
  record(target(before,cmd),sheet,cmd);
  return result;
}