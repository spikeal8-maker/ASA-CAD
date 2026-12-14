import {createEmptyCadDocument,type CadConstraint,type CadSketchEntity,type CadDimension} from '../../contracts/document';
import {angle,distance,polar,type DraftEntity} from '../../contracts/drafting';
import type {CadConstraintId,CadDimensionId,CadSketchEntityId,CadSketchId} from '../../contracts/ids';
import {isDriver,type DrawingRule} from '../../contracts/drawingRules';
import type {CadSketchSolverAdapter} from '../../contracts/sketchSolver';

const tau=2*Math.PI;
export function solveSketch(entities:DraftEntity[],rules:DrawingRule[],solver:CadSketchSolverAdapter){
  const part=createEmptyCadDocument('part');
  const sketchId='drawing' as CadSketchId;
  // Do not expose imported entity IDs to the solver's primitive namespace.
  const keys=new Map(entities.map((e,i)=>[e.id,('geometry'+i) as CadSketchEntityId]));
  const sketch:CadSketchEntity[]=entities.map(e=>{
    const id=keys.get(e.id)!;
    const [a,b,c]=e.points;
    if(e.type==='line')return {id,type:'line',data:{from:a,to:b}};
    if(e.type==='circle')return {id,type:'circle',data:{center:a,diameter:2*distance(a,b)}};
    const t=angle(a,b);
    return {id,type:'arc',data:{center:a,radius:distance(a,b),startAngle:t,endAngle:t+(angle(a,c)-t+tau)%tau}};
  });
  const dimensions:CadDimension[]=[],constraints:CadConstraint[]=[];
  function dim(type:CadDimension['type'],entityIds:CadSketchEntityId[],value:number){
    const id=('size'+dimensions.length) as CadDimensionId;
    dimensions.push({id,type,entityIds,value,driving:true} as CadDimension);
  }
  for(const {kind,ids,ports,value,lock} of rules){
    const entityIds=ids.map(id=>keys.get(id)!);
    if(isDriver(kind)){
      const type=kind==='dx'?'horizontal':kind==='dy'?'vertical':kind==='length'?'linear':kind==='angle'?'angular':kind==='diameter'?'diameter':'radius';
      dim(type,entityIds,value!);
      continue;
    }
    // A tangent plus coincident endpoint is singular as a distance-to-line
    // equation. A construction radius normal to the line keeps full rank.
    if(kind==='tangent'){
      const join=rules.find(r=>r.kind==='coincident'&&ids.every(id=>r.ids.includes(id)));
      const arc=entities.find(e=>e.type==='arc'&&ids.includes(e.id));
      const line=entities.find(e=>e.type==='line'&&ids.includes(e.id));
      const end=join&&arc&&join.ports?.[join.ids.indexOf(arc.id)];
      if(line&&arc&&end&&end!=='c'){
        const id=('normal'+sketch.length) as CadSketchEntityId;
        sketch.push({id,type:'line',data:{from:arc.points[0],to:arc.points[end==='a'?1:2],construction:true}});
        const round=keys.get(arc.id)!;
        for(const pt of ['a','b'] as const)constraints.push({type:'coincident',id:('rule'+constraints.length) as CadConstraintId,
          entityIds:[id,round],data:{refs:[{entityId:id,point:pt},{entityId:round,point:pt==='a'?'c':end}]}});
        constraints.push({id:('rule'+constraints.length) as CadConstraintId,type:'perpendicular',entityIds:[keys.get(line.id)!,id]});
        continue;
      }
    }
    const refs=ports?.map((point,i)=>({point,entityId:entityIds[i]}));
    const data=kind==='pointOnCurve'?{source:refs![0]}:kind==='symmetric'||kind==='coincident'?{refs}:undefined;
    constraints.push({id:('rule'+constraints.length) as CadConstraintId,type:kind,entityIds,data} as CadConstraint);
    // PlaneGCS FIXED locks the centre of a circle but not its radius.
    if(kind==='fixed'&&sketch.find(e=>e.id===entityIds[0])!.type==='circle')
      dim('radius',entityIds,distance(lock![0],lock![1]));
  }
  part.constraints=constraints;part.dimensions=dimensions;
  part.sketches=[{id:sketchId,name:'Лист',support:'XY',entities:sketch,
    constraintIds:constraints.map(r=>r.id),dimensionIds:dimensions.map(r=>r.id)}];
  const result=solver.solve(part,sketchId);
  if(!result.ok||!result.converged||result.diagnostics.some(d=>d.severity==='error'))
    throw Error('PlaneGCS не нашёл совместного решения. Проверьте размеры и фиксацию.');
  const solved=new Map(result.entities.map(e=>[e.id,e]));
  for(const e of entities){
    const s=solved.get(keys.get(e.id)!)!;
    if(s.type==='line')e.points=[s.data.from,s.data.to];
    else if(s.type==='circle')e.points=[s.data.center,polar(s.data.center,s.data.diameter/2,angle(e.points[0],e.points[1]))];
    else{
      const {center,radius,startAngle,endAngle}=s.data;
      e.points=[center,polar(center,radius,startAngle),polar(center,radius,endAngle)];
    }
  }
  return {dof:result.degreesOfFreedom,redundant:result.diagnostics.some(d=>d.code==='PLANEGCS_REDUNDANT_CONSTRAINTS')};
}