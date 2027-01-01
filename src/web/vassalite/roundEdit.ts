import {filletParents,previewRound,radiusOf,type RoundCurve} from '../../application/commands/StretchRoundProfile';
import type {CadPoint2 as P,CadSketch,CadPartDocument,CadSketchEntity} from '../../contracts/document';
import {refreshSketchPatterns} from '../../contracts/sketchPatterns';
import {formulaRows} from '../../contracts/dimensionExpressions';
import {operationFields} from '../../contracts/operationFields';
import {dist,eps,polar} from '../../application/SketchShapeMath';

export function roundEdit(part:CadPartDocument,s:CadSketch,e:RoundCurve){
  const owner=e.type==='circle'&&part.features.find(f=>f.parameters.sketchId===s.id&&
    ['extrude','cut-extrude','revolve','cut-revolve'].includes(f.type));
  const fields=owner?operationFields(owner,part).filter(f=>f.circle===e.id):[];
  const connector=filletParents(s,e);
  const links=part.constraints.filter(c=>c.entityIds.some(id=>id===e.id));
  const driver=part.dimensions.find(d=>d.driving&&d.entityIds[0]===e.id&&
    (d.type==='diameter'||d.type==='radius'));
  const formula=driver&&formulaRows(part).find(row=>row.id===driver.id)?.expression;
  const canSize=!formula&&(owner?fields.some(f=>f.coordinate===undefined):!links.length);
  const canMove=!connector&&(owner?fields.filter(f=>f.coordinate!==undefined).length===2:!links.length);
  const initial=[...e.data.center,radiusOf(e),radiusOf(e)*2].map(String);
  function draft(fields:string[]){
    const [x,y,r,d]=fields.map(Number),center:P=[x,y];
    const moved=dist(center,e.data.center)>eps,sized=Math.abs(r-radiusOf(e))>eps;
    if(!fields.every(n=>n&&Number.isFinite(+n)&&Math.abs(+n)<=100000)||r<=eps||Math.abs(r*2-d)>eps)
      throw Error('Проверьте координаты и положительный радиус.');
    if(moved&&!canMove||sized&&!canSize)throw Error('Размер или положение заданы связями эскиза.');
    return {center,r,moved,sized,changed:moved||sized};
  }
  function command(input:string[]){
    const {center,r,moved,sized,changed}=draft(input);
    if(!changed)throw Error('Измените размер или положение кривой.');
    if(owner){
      const values:Record<string,number>={};
      for(const field of fields){
        const index=field.coordinate;
        if(index===undefined){if(sized)values[field.key]=r*2;}
        else if(moved&&Math.abs(center[index]-e.data.center[index])>eps)values[field.key]=center[index];
      }
      return {id:'feature.editParameter' as const,payload:{featureId:owner.id,values}};
    }
    return {id:'sketch.change' as const,payload:{mode:'sketch.stretch' as const,entityIds:[e.id],
      sketchId:s.id,anchor:e.data.center,copy:false,values:{x:center[0],y:center[1],radius:r},picks:[]}};
  }
  function preview(input:string[]){
    try{
      const {center,r,changed}=draft(input);
      if(!changed)return {entities:s.entities,changed};
      const next={...s,entities:previewRound(s,e,center,r,connector)};
      refreshSketchPatterns(next);
      return {entities:next.entities,changed};
    }catch(error){return {entities:s.entities,changed:false,error:(error as Error).message};}
  }
  return {canMove,canSize,initial,command,preview,connector,formula,id:owner?'feature.editParameter' as const:'sketch.change' as const};
}

export function radiusGrip(e:RoundCurve){
  return polar(e.data.center,radiusOf(e),e.type==='arc'?(e.data.endAngle+e.data.startAngle)/2:0);
}
export function roundBounds(entities:CadSketchEntity[]){
  return entities.flatMap((e):P[]=>{
    if(e.data.construction)return [];
    if(e.type==='line')return [e.data.from,e.data.to];
    const [x,y]=e.data.center,r=radiusOf(e);
    if(e.type==='circle')return [[x-r,y-r],[x+r,y+r]];
    const {startAngle:a,endAngle:b,center}=e.data;
    const points=[center,polar(center,r,a),polar(center,r,b)];
    const quarter=Math.PI/2;
    for(let i=0;i<4;i++){
      const t=(Math.ceil(a/quarter)+i)*quarter;
      if(t<=b)points.push(polar(center,r,t));
    }
    return points;
  });
}
