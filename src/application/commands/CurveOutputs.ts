import type {CadPartDocument,CadSketch} from '../../contracts/document';
import type {CadSketchSolverAdapter} from '../../contracts/sketchSolver';
import type {ChangeInput} from '../../contracts/sketchChanges';
import type {CadPoint2 as P} from '../../contracts/sketch';
import type {CadSketchEntityId as Id} from '../../contracts/ids';
import {validateSketchCurves,type SketchCurve} from '../../contracts/sketchCurves';
import {matchesCurve} from '../SampledControlGeometry';
import {patternCurveCopies} from '../PatternCurveControls';
import {checkProfileEdit} from './ProfileNesting';
import {dist,dot,left,minus,plus,unit} from '../SketchShapeMath';

const locked=()=>{throw Error('Редактируйте кривую целиком через управляющие точки профиля.');};

/** A complete similarity transform also carries the poles. Keep independent
 * copies editable without creating duplicate constraints on the same IDs. */
export function transformCurves(source:CadSketch,s:CadSketch,input:ChangeInput,added:Id[]){
  if(!source.curves?.length||!['sketch.move','sketch.rotate','sketch.scale','sketch.mirror'].includes(input.mode))return;
  const mirror=input.mode==='sketch.mirror',copy=input.copy||mirror;
  const ids=new Map((mirror?input.entityIds.slice(0,-1):input.entityIds).map((id,i)=>[id,copy?added[i]:id]));
  const curves:SketchCurve[]=copy?[...source.curves]:[];
  // Pattern instances have virtual controls. An independent copy owns
  // transformed controls, but the original pattern still owns its slots.
  const instances=[...patternCurveCopies(source).values()].flat();
  if(!copy&&instances.some(c=>c.outputs.some(id=>ids.has(id))))
    throw Error('Для изменения элемента массива сначала разорвите связь с массивом.');
  for(const c of copy?[...source.curves,...instances]:source.curves){
    if(!c.outputs.some(id=>ids.has(id))){if(!copy)curves.push(c);continue;}
    if(!c.outputs.every(id=>ids.has(id)))return locked();
    const outputs=c.outputs.map(id=>ids.get(id)!);
    const a=source.entities.find(e=>e.id===c.outputs[0]),b=s.entities.find(e=>e.id===outputs[0]);
    if(a?.type!=='line'||b?.type!=='line')return locked();
    const {from:p,to:q}=a.data,{from:u,to:v}=b.data;
    const axis=unit(p,q),dest=unit(u,v),scale=dist(u,v)/dist(p,q);
    const vector=(pt:P)=>plus(plus([0,0],dest,dot(pt,axis)),left(dest),dot(pt,left(axis))*(mirror?-1:1));
    const points=c.points.map(point=>plus(u,vector(minus(point,p)),scale));
    const next={...c,points,outputs};
    if(mirror&&c.mode==='sketch.ellipse')next.clockwise=!c.clockwise;
    if(c.tangents){
      const [x,y]=c.tangents;
      next.tangents=[x?vector(x):null,y?vector(y):null];
    }
    curves.push(next);
  }
  s.curves=curves;
}

/** Never silently flatten a managed curve through the generic trim, stretch,
 * dimension or solver paths. The caller operates on an isolated draft. */
export async function checkCurveOutputs(part:CadPartDocument,before:CadPartDocument,solver?:CadSketchSolverAdapter){
  if(!part.sketches.some(s=>s.curves?.length))return;
  const old=new Map(before.sketches.map(s=>[s.id,s]));
  const prev=new Map([...before.dimensions,...before.constraints].map(d=>[String(d.id),d]));
  const changes=new Set([...part.dimensions,...part.constraints].filter(d=>
    JSON.stringify(d)!==JSON.stringify(prev.get(d.id))).map(d=>String(d.id)));
  for(const sketch of part.sketches){
    if(!sketch.curves?.length)continue;
    const prior=old.get(sketch.id);
    if(JSON.stringify(prior)===JSON.stringify(sketch)&&
      ![...sketch.dimensionIds,...sketch.constraintIds].some(id=>changes.has(id)))continue;
    validateSketchCurves(sketch);
    function verify(s:CadSketch){
      const map=new Map(s.entities.map(e=>[e.id,e]));
      for(const c of s.curves!){
        const construction=!!map.get(c.outputs[0])?.data.construction;
        if(!matchesCurve(s,c,map)||c.outputs.some(id=>!!map.get(id)?.data.construction!==construction))locked();
      }
    }
    verify(sketch);
    if(!solver||!sketch.dimensionIds.length&&!sketch.constraintIds.length)continue;
    await solver.init();
    function solve(doc:CadPartDocument,s:CadSketch){
      const result=solver!.solve(doc,s.id);
      if(!result.ok||!result.converged)throw Error('Проверьте ограничения кривой.');
      return {...s,entities:result.entities};
    }
    const result=solve(part,sketch);
    verify(result);
    if(prior&&part.features.some(f=>f.parameters.sketchId===sketch.id))
      checkProfileEdit(solve(before,prior),result);
  }
}
