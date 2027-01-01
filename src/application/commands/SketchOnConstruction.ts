import type {CadPartDocument} from '../../contracts/document';
import {createCadId,type CadSketchId} from '../../contracts/ids';
import {construct,type Construction} from '../../contracts/construction';

export function sketchOnConstruction(part:CadPartDocument,current:Construction){
  const {id}=current;
  const frame=construct(current.tool,current.values).plane;
  if(!frame)throw Error('Построение не является плоскостью');
  const sketchId=createCadId<CadSketchId>('sketch');
  if(!part.stableReferences.some(r=>r.id===id)){
    part.stableReferences.push({id,semanticRole:'construction-plane',locator:{kind:'construction',centroid:frame.origin,axis:frame.normal,pos:frame.u}});
  }
  part.sketches.push({id:sketchId,support:id,name:'Эскиз '+(part.sketches.length+1)+' · '+current.name,
    entities:[],constraintIds:[],dimensionIds:[]});
  return {ok:true,changed:true,createdIds:[sketchId]};
}
