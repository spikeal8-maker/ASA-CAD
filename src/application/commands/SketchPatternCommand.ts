import type {CadPartDocument,CadSketch} from '../../contracts/document';
import {createCadId,type CadSketchEntityId as Id} from '../../contracts/ids';
import {isPatternMode,patternEntity,patternPlacements,type SketchPattern,
  refreshSketchPatterns,validateSketchPatterns} from '../../contracts/sketchPatterns';
import type {ChangeInput} from '../../contracts/sketchChanges';
import type {CadCommandResult} from '../../contracts/commands';
import {patternCurveCopies} from '../PatternCurveControls';

export function applySketchPattern(part:CadPartDocument,sketch:CadSketch,input:ChangeInput):CadCommandResult{
  const {mode,patternId,patternAction:op,values,anchor,entityIds}=input;
  if(!isPatternMode(mode))throw Error('Выберите команду массива');
  const patterns=[...sketch.patterns??[]];
  const old=patterns.find(p=>p.id===patternId);
  if((patternId!==undefined||op!==undefined)&&(!old||old.mode!==mode))
    throw Error('Массив изменился или удалён. Откройте его заново');
  if(op!==undefined&&!['edit','delete','detach'].includes(op))throw Error('Неизвестная операция массива');
  const createdIds:Id[]=[];
  const oldIds=new Set(old?.copies);
  let entities=sketch.entities;
  if(old&&(op==='detach'||op==='delete')){
    patterns.splice(patterns.indexOf(old),1);
    if(op==='delete')entities=entities.filter(e=>!oldIds.has(e.id));
  }else{
    const fields=mode==='sketch.patternGrid'?['cols','rows','dx','dy']:['count','angle'];
    const pattern:SketchPattern={
      id:old?.id??createCadId('pattern'),mode,anchor:[...anchor],sources:[...entityIds],copies:[],
      values:Object.fromEntries(fields.map(k=>[k,values[k]])),
    };
    const plan=patternPlacements(pattern);
    const byId=new Map(entities.map(e=>[e.id,e]));
    // Reuse (row, column, source) identities even across changes to the stride or source order.
    const reuse=new Map(old?patternPlacements(old).map((slot,i)=>[slot.key,old.copies[i]]):[]);
    const items=plan.map(slot=>{
      const source=byId.get(slot.source);
      if(!source)throw Error('Исходная кривая массива не найдена');
      if(oldIds.has(slot.source))throw Error('Копия не может задавать собственный массив');
      const id=reuse.get(slot.key)??createCadId<Id>('entity');
      if(!reuse.has(slot.key))createdIds.push(id);
      pattern.copies.push(id);
      return patternEntity(source,id,slot);
    });
    if(old){
      const offset=entities.findIndex(e=>oldIds.has(e.id));
      entities=entities.filter(e=>!oldIds.has(e.id));
      entities.splice(offset,0,...items);
      patterns[patterns.indexOf(old)]=pattern;
    }else{
      entities=[...entities,...items];
      patterns.push(pattern);
    }
  }
  const detached=old&&op==='detach'?patternCurveCopies(sketch).get(old):undefined;
  const next={...sketch,entities,patterns,...detached?.length&&{curves:[...sketch.curves??[],...detached]}};
  validateSketchPatterns(next,sketch.name,part);
  refreshSketchPatterns(next);
  patternCurveCopies(next);
  if(detached?.length)sketch.curves=next.curves;
  sketch.entities=next.entities;
  if(patterns.length)sketch.patterns=patterns;
  else delete sketch.patterns;
  return {ok:true,changed:true,createdIds};
}
