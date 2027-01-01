import type {CadPoint2 as Point,CadSketch} from './sketch';
import type {CadSketchEntityId} from './ids';

export type CurveMode='sketch.spline'|'sketch.controlSpline'|'sketch.conic'|'sketch.ellipse';
export type CurveChange={points:readonly Point[];size?:number}|{remove:true};
export interface SketchCurve {
  /** Missing on legacy profiles whose solids must retain their planar facets. */
  exact?:true;
  mode:CurveMode;
  points:readonly Point[];
  segments:number;
  size?:number;
  /** Ordered chords retain the IDs referenced by dimensions, patterns and the solver. */
  outputs:CadSketchEntityId[];
  tangents?:readonly [Point|null,Point|null];
  /** A mirrored ellipse traverses its solver chords in the opposite order. */
  clockwise?:boolean;
}
export const isCurve=(mode:string):mode is CurveMode=>
  mode==='sketch.spline'||mode==='sketch.controlSpline'||mode==='sketch.conic'||mode==='sketch.ellipse';

const point=(p:unknown):p is Point=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
export function validateCurve(c:SketchCurve){
  if(!c||c.exact!==undefined&&c.exact!==true||!isCurve(c.mode)||!Array.isArray(c.points)||c.points.length<3||c.points.length>64||
    !c.points.every(point)||!Number.isInteger(c.segments)||c.segments<12||c.segments>96)
    throw Error('Проверьте тип кривой, точки и число отрезков.');
  if(c.mode==='sketch.conic'?c.points.length!==3||typeof c.size!=='number'||!(c.size>0&&c.size<1):c.size!==undefined)
    throw Error('Коэффициент конической кривой должен быть между 0 и 1.');
  if(c.mode==='sketch.ellipse'&&(c.points.length!==3||c.tangents!==undefined)||
     c.clockwise!==undefined&&(c.mode!=='sketch.ellipse'||typeof c.clockwise!=='boolean'))
    throw Error('Проверьте оси и направление эллипса.');
  const spans=c.points.length-1,count=c.mode==='sketch.spline'?Math.ceil(c.segments/spans)*spans:c.segments;
  if(!Array.isArray(c.outputs)||c.outputs.length!==count)throw Error('Число участков кривой не соответствует её параметрам.');
  if(c.tangents!==undefined&&(!Array.isArray(c.tangents)||c.tangents.length!==2||
    c.tangents.some(v=>v!==null&&(!point(v)||Math.abs(Math.hypot(...v)-1)>1e-6))))
    throw Error('Проверьте направления касательных кривой.');
}

export function validateSketchCurves(sketch:CadSketch){
  if(sketch.curves===undefined)return;
  if(!Array.isArray(sketch.curves)||sketch.curves.length>Math.floor(sketch.entities.length/12))
    throw Error('Проверьте количество кривых в эскизе.');
  const lines=new Set(sketch.entities.filter(e=>e.type==='line').map(e=>e.id));
  for(const p of sketch.patterns??[])for(const id of p.copies)lines.delete(id);
  for(const p of sketch.projections??[])for(const id of p.outputs)lines.delete(id);
  for(const curve of sketch.curves){
    validateCurve(curve);
    for(const id of curve.outputs)if(!lines.delete(id))
      throw Error('Участок кривой отсутствует, повторяется или принадлежит проекции либо массиву.');
  }
}
