import type {CadPartDocument} from '../../contracts/document';
import type {OperationField} from '../../contracts/operationFields';
import {applySketchGrowthCommand} from './SketchCommandHandlers';
import {applySketchPattern} from './SketchPatternCommand';

/** Change a driving size rather than changing the solver's seed geometry.
 * An undimensioned rectangle acquires a driver only on an explicit edit. */
export function editDimension(part:CadPartDocument,sketchId:unknown,field:OperationField,value:number){
  const sketch=part.sketches.find(s=>s.id===sketchId);
  if(!sketch)throw Error('Не найден исходный эскиз');
  const staged={...sketch,dimensionIds:sketch.dimensionIds.slice()};
  part.sketches=part.sketches.map(s=>s===sketch?staged:s);
  part.dimensions=part.dimensions.slice();
  let dimensionId=field.dimension;
  if(!dimensionId&&field.edge){
    const made=applySketchGrowthCommand(part,{id:'dimension.linear',payload:{sketchId:sketch.id,
      entityIds:[field.edge],value:field.value,name:field.key==='profile.width'?'width':'height'}});
    if(!made.ok)throw Error(made.error?.message??'Не удалось создать размер');
    dimensionId=staged.dimensionIds.at(-1);
  }
  if(!dimensionId||!staged.dimensionIds.includes(dimensionId))throw Error('Проверьте выбранный размер');
  const i=part.dimensions.findIndex(d=>d.id===dimensionId);
  part.dimensions[i]={...part.dimensions[i]};
  const result=applySketchGrowthCommand(part,{id:'part.dimension.setValue',payload:{dimensionId,value}});
  if(!result.ok)throw Error(result.error?.message??'Не удалось изменить размер');
}

export function editPatterns(part:CadPartDocument,sketchId:unknown,changes:Map<string,Record<string,number>>){
  const before=part.sketches.find(s=>s.id===sketchId);
  if(!before)throw Error('Не найден эскиз массива');
  const sketch=structuredClone(before);
  for(const [id,values] of changes){
    const p=sketch.patterns?.find(item=>item.id===id);
    if(!p)throw Error('Массив удалён. Откройте параметры заново');
    const {centerX=p.anchor[0],centerY=p.anchor[1],...steps}=values;
    applySketchPattern(part,sketch,{mode:p.mode,patternId:p.id,patternAction:'edit',
      sketchId:sketch.id,entityIds:p.sources,picks:[],copy:true,anchor:[centerX,centerY],
      values:{...p.values,...steps}});
  }
  part.sketches=part.sketches.map(s=>s===before?sketch:s);
}
