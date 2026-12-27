import { createEmptyCadDocument, type CadLengthUnit } from '../contracts/document';
import { createCadId, type CadDraftId } from '../contracts/ids';
import { sheetFormats } from '../contracts/drafting';
import type { CadRenderModel } from '../contracts/render';
import { projectDrawing, mmPerUnit } from './drawingViews';
import type { Point } from '../contracts/drafting';

export type Layout = import('../contracts/partProjection').ViewLayout;
export type Paper = 'A3'|'A4'|'portrait';

/** Origins in the drawing's model coordinates, with the stamp below the views. */
export function viewPositions(model:CadRenderModel,units:CadLengthUnit,layout:Layout,width:number,height:number,scale:number) {
  const {minY,maxY,minX,maxX,minZ,maxZ}=model.bounds;
  const mm=mmPerUnit[units], gap=15/scale;
  const depth=(maxY-minY)*mm;
  const offset=layout==='standard'?(depth+gap)/2:0;
  const x=(width+15)/(2*scale)-offset,y=(height+55)/(2*scale)+offset;
  const front:Point=[x,y];
  const top:Point=offset?[x,y-(depth+(maxZ-minZ)*mm)/2-gap]:front;
  const left:Point=offset?[x+(depth+(maxX-minX)*mm)/2+gap,y]:front;
  return {front,top,left};
}

/** Layout in paper millimetres. Preserve model dimensions and the 15 mm view gap at every scale. */
export function partSheet(model:CadRenderModel, units:CadLengthUnit, title:string, layout:Layout, paper:Paper) {
  const doc = createEmptyCadDocument('drawing',{title});
  if (doc.kind !== 'drawing') throw Error('Не удалось создать лист');
  const sheet = doc.sheets[0];
  sheet.format = paper === 'A3' ? 'A3' : 'A4';
  sheet.orientation = paper === 'portrait' ? 'portrait' : 'landscape';
  const [a,b] = sheetFormats[sheet.format];
  const [width,height] = paper === 'portrait' ? [a,b] : [b,a];
  const {minX,minY,minZ,maxX,maxY,maxZ} = model.bounds;
  const mm=mmPerUnit[units];
  const x=(maxX-minX)*mm,y=(maxY-minY)*mm,z=(maxZ-minZ)*mm;
  const [w,h] = layout === 'standard' ? [x+y,z+y] : layout === 'front' ? [x,z]
    : layout === 'top' ? [x,y] : layout === 'left' ? [y,z] : [(x+y)*Math.sqrt(.75), z+(x+y)/2];
  const gap = layout === 'standard' ? 15 : 0;
  // 10 mm clearance from the frame and the top of the main title block.
  const fit = Math.min((width-45-gap)/w, (height-85-gap)/h);
  const scale = [10,5,2,1,.5,.4,.25,.2,.1,.05,.04,.02,.01,.005,.002,.001]
    .find(value => value <= fit && (value <= 1 || Math.max(w,h) < 45));
  if (!scale) throw Error('Модель не помещается на этом листе. Выберите другой формат или вид.');
  sheet.scale = scale;
  const {front}=viewPositions(model,units,layout,width,height,scale);
  const geometry = projectDrawing(model,layout,front,0,gap/scale,units);
  sheet.entities = geometry.map(line => ({...line,id:createCadId<CadDraftId>('draft')}));
  return {doc, width, height, scale};
}
