import type {CadSketchSolverAdapter} from '../../contracts/sketchSolver';
import {port,checkRules,type DrawingRule,type DrawingState} from '../../contracts/drawingRules';
import {rebuild} from './DrawingRepeat';
import {type DraftEntity} from '../../contracts/drafting';
import {verifyRules} from '../../contracts/ruleResidual';
import {solveSketch} from './DrawingSketch';

export function solveSheet(state:DrawingState,input:DrawingRule[],solver:CadSketchSolverAdapter,pin?:DraftEntity){
  const rules=structuredClone(input);
  checkRules(state,rules);
  const active=rules.filter(r=>!r.off);
  const ids=new Set(active.flatMap(r=>r.ids));
  const targets=state.entities.filter(e=>ids.has(e.id));
  const byId=new Map(state.entities.map(e=>[e.id,e]));
  if(state.patterns?.some(p=>p.rows.some(row=>row.some(id=>ids.has(id)))))
    throw Error('Сначала разорвите связь массива для выбранных объектов.');
  for(const r of active)if(r.kind==='fixed')byId.get(r.ids[0])!.points=structuredClone(r.lock!);
  if(pin&&ids.has(pin.id)){
    if(active.some(r=>r.kind==='fixed'&&r.ids[0]===pin.id))throw Error('Сначала снимите фиксацию объекта');
    active.push({kind:'fixed',ids:[pin.id],lock:structuredClone(pin.points)});
  }
  // A fully locked relation adds a zero Jacobian row. Validate it on the
  // locked coordinates instead of asking the numerical solver to move it.
  const fixed=new Set(active.filter(r=>r.kind==='fixed').map(r=>r.ids[0]));
  // Start adjacent curves at the displaced joint. An exactly vertical or
  // horizontal seed can otherwise stall PlaneGCS on a moving fixed endpoint.
  for(const r of active){
    if(r.kind!=='coincident')continue;
    const i=r.ids.findIndex(id=>fixed.has(id));
    if(i<0||fixed.has(r.ids[1-i]))continue;
    const base=port(byId.get(r.ids[i])!,r.ports![i]);
    const e=byId.get(r.ids[1-i])!,p=port(e,r.ports![1-i]);
    e.points=e.points.map(([x,y])=>[x+(base[0]-p[0]),y+(base[1]-p[1])]);
  }
  // PlaneGCS can stall on a zero coordinate difference. Preserve the
  // signed branch for existing projections and seed a positive one at zero.
  for(const r of active){
    if(r.kind!=='dx'&&r.kind!=='dy'||fixed.has(r.ids[0]))continue;
    const e=byId.get(r.ids[0])!,[a,b]=e.points;
    const axis=r.kind==='dx'?0:1;
    if(Math.abs(b[axis]-a[axis])<1e-10){
      e.points=[a,axis===0?[a[0]+r.value!,b[1]]:[b[0],a[1]+r.value!]];
    }
  }
  const movable=active.filter(r=>r.kind==='fixed'||r.ids.some(id=>!fixed.has(id)));
  const stats=targets.length?solveSketch(targets,movable,solver):{dof:null,redundant:false};
  verifyRules(state.entities,active);
  rebuild(state);
  state.equations={rules,...stats,dof:pin?null:stats.dof};
}