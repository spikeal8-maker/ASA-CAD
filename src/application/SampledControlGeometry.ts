import type {CadPoint2 as P,CadSketch,CadSketchLineData} from '../contracts/sketch';
import {validateCurve,type SketchCurve} from '../contracts/sketchCurves';
import {sampleShape} from './SketchSampledCurves';
import {dist,dot,eps,minus,plus} from './SketchShapeMath';

export const closePoint=(a:P,b:P)=>dist(a,b)<eps;

export function curveLines(curve:SketchCurve,sketchId:CadSketch['id']):CadSketchLineData[]{
  validateCurve(curve);
  const edges=sampleShape({...curve,sketchId});
  const lines=edges.map(e=>{
    if(e.type!=='line')throw Error('Не удалось построить кривую.');
    return e.data;
  });
  if(curve.clockwise)return lines.reverse().map(({from,to})=>({from:to,to:from}));
  // Analytic end tangents and the first/last solver chords must agree. Keep the
  // chord's projection length without moving a through-point of the spline.
  for(const end of [0,1] as const){
    const tangent=curve.tangents?.[end];
    if(!tangent)continue;
    const i=end?lines.length-1:0;
    const a=lines[i][end?'to':'from'],b=lines[i][end?'from':'to'];
    const length=dot(minus(b,a),tangent);
    if(length<=eps)throw Error('Касательная образует излом. Уточните точки кривой.');
    const point=plus(a,tangent,length);
    if(curve.mode==='sketch.spline'&&lines.length===curve.points.length-1&&!closePoint(b,point))
      throw Error('Касание несовместимо с положением соседней точки.');
    lines[i][end?'from':'to']=point;
    lines[i+(end?-1:1)][end?'to':'from']=point;
  }
  return lines;
}

export function matchesCurve(s:CadSketch,c:SketchCurve,entities=new Map(s.entities.map(e=>[e.id,e]))){
  return curveLines(c,s.id).every(({from,to},i)=>{
    const line=entities.get(c.outputs[i]);
    return line?.type==='line'&&closePoint(line.data.from,from)&&closePoint(line.data.to,to);
  });
}
