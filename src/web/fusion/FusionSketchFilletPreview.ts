import type {CadDocument,CadSketch} from '../../contracts/document';
import type {CadSketchEntityId,CadSketchId} from '../../contracts/ids';
import {buildSketchFillet,type SketchFilletGeometry} from '../../application/SketchFilletGeometry';

export const FUSION_SKETCH_FILLET_FIXED_REASON='Зафиксированный отрезок нельзя скруглить (fixed sketch entity)';

export function isFixedFilletLine(part:Readonly<CadDocument>,sketch:Readonly<{id:CadSketchId;constraintIds:readonly string[]}>,entityId:CadSketchEntityId){
 if(part.kind!=='part')return false;
 return part.constraints.some(constraint=>constraint.type==='fixed'&&sketch.constraintIds.includes(constraint.id)&&constraint.entityIds.includes(entityId));
}

export function filletPreviewPatch(document:Readonly<CadDocument>,sketchId:CadSketchId,firstId:CadSketchEntityId|null,secondId:CadSketchEntityId|null,radius:number):{preview:SketchFilletGeometry|null;error:string|null}{
 if(document.kind!=='part')return{preview:null,error:'Документ не является деталью'};
 const sketch:Readonly<CadSketch>|undefined=document.sketches.find(item=>item.id===sketchId);
 if(!sketch)return{preview:null,error:'Эскиз недоступен'};
 if(!Number.isFinite(radius)||!(radius>0))return{preview:null,error:'Радиус скругления должен быть положительным конечным числом'};
 if(!firstId||!secondId)return{preview:null,error:null};
 const first=sketch.entities.find(item=>item.id===firstId),second=sketch.entities.find(item=>item.id===secondId);
 if(!first||!second)return{preview:null,error:'Выбранный элемент эскиза недоступен'};
 const built=buildSketchFillet(first,second,radius);
 if(!built.ok)return{preview:null,error:built.message};
 if(isFixedFilletLine(document,sketch,firstId)||isFixedFilletLine(document,sketch,secondId))return{preview:null,error:FUSION_SKETCH_FILLET_FIXED_REASON};
 return{preview:built.geometry,error:null};
}
