import type { BoreBottom } from '../contracts/boreBottom';
import type { CadPlaneName } from '../contracts/commands';
import type { CadPartDocument, CadSketchEntity } from '../contracts/document';
import { applyFeature } from './commands/PartFeatures';
import { profileSketch, type DrawingLoop } from './DrawingContours';

export type SurfaceCut={entrySide:'min'|'max';depth:number;bottom?:BoreBottom;coneAngle?:number;trace?:{
  view:'top'|'front'|'left';ids:string[];rim:number;
}};
export type DrawingCuts=ReadonlyMap<DrawingLoop,SurfaceCut>;
export const sideNames={
  XY:{max:'Сверху (+Z)',min:'Снизу (−Z)'},
  XZ:{min:'Спереди (−Y)',max:'Сзади (+Y)'},
  YZ:{min:'Слева (−X)',max:'Справа (+X)'}
} as const;
export function addPocket(part:CadPartDocument,plane:CadPlaneName,edges:CadSketchEntity[],cut:SurfaceCut){
  if(!Number.isFinite(cut.depth)||cut.depth<=0)throw Error('Введите положительную глубину выреза в миллиметрах.');
  if(cut.entrySide!=='min'&&cut.entrySide!=='max')throw Error('Укажите сторону выреза.');
  if(cut.bottom&&cut.bottom!=='flat'&&(edges.length!==1||edges[0].type!=='circle'))
    throw Error('Коническое и сферическое дно доступны только для окружности.');
  const sketch=profileSketch(edges);
  sketch.support=plane;
  sketch.name='Эскиз '+(part.sketches.length+1)+' · '+sideNames[plane][cut.entrySide];
  part.sketches.push(sketch);
  applyFeature(part,{id:'feature.cutExtrude',payload:{
    sketchId:sketch.id,end:'blind',entrySide:cut.entrySide,distance:cut.depth,
    ...(cut.bottom?{bottom:cut.bottom}:{}),...(cut.coneAngle!==undefined?{coneAngle:cut.coneAngle}:{}),
    ...(cut.trace?{entryPosition:cut.trace.rim}:{})
  }});
}
