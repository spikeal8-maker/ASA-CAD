import type {CadSketchSolverAdapter} from '../../contracts/sketchSolver';
import type {CadDraftId} from '../../contracts/ids';
import {distance,type DraftEntity,type Point} from '../../contracts/drafting';
import type {Feature} from '../../contracts/drawingFeatures';
import type {CurvePlan} from '../../contracts/curvePlan';
import type {DrawingRule} from '../../contracts/drawingRules';
import {network,residual,verifyControls,type ControlNode as Node} from '../../contracts/curveControls';
import {solveSketch} from './DrawingSketch';

// Solve the connected control polygon with the same PlaneGCS adapter used by
// sheet constraints. Only the solved control coordinates enter the document.
export function solveControls(features:Feature[],solver?:CadSketchSolverAdapter,changed?:CurvePlan,prev?:CurvePlan){
  const links=network(features);
  if(!links.some(l=>residual(l)>1e-6))return;
  if(!solver)throw Error('Решатель эскиза не подключён');
  const nodes=[...new Set(links.flatMap(l=>l.b?[l.a,l.b,...(l.handles??[])]:[l.a]))];
  const parent=new Map(nodes.map(n=>[n,n]));
  function root(n:Node):Node{
    while(parent.get(n)!==n)n=parent.get(n)!;
    return n;
  }
  for(const {a,b,rule} of links)if(rule.kind==='coincident'||rule.kind==='smooth')parent.set(root(b!),root(a));
  const anchors=new Map<Node,Point>();
  function fix(n:Node,p:Point){
    const base=root(n),old=anchors.get(base);
    if(old&&distance(old,p)>1e-6)throw Error('Нельзя переместить зафиксированную точку. Снимите фиксацию.');
    anchors.set(base,p);
  }
  for(const {a,rule} of links)if(rule.kind==='fixed')fix(a,rule.lock!);
  for(const n of nodes)if(n.plan===changed&&prev&&distance(prev.controls[n.index],n.point)>1e-8)fix(n,n.point);
  // Parallel handles have two branches. Seed the opposite rays at the
  // shared end, preserving the free handle's length on the original curve.
  const seeds=new Map<Node,Point>(anchors);
  const pos=(n:Node)=>seeds.get(n)??n.point;
  for(const {a,b,handles} of links)if(handles){
    const base=pos(root(a));
    const i=anchors.has(root(handles[1]))?0:1;
    const free=root(handles[i]),fixed=pos(root(handles[1-i]));
    if(anchors.has(free))continue;
    const span=distance(fixed,base);
    if(span<1e-7)throw Error('Направляющая совпадает с концом кривой');
    const k=distance(handles[i].point,i?b!.point:a.point)/span;
    seeds.set(free,[base[0]+k*(base[0]-fixed[0]),base[1]+k*(base[1]-fixed[1])]);
  }
  type Endpoint={e:DraftEntity;index:0|1};
  const lines:DraftEntity[]=[],rules:DrawingRule[]=[];
  const ends=new Map<Node,Endpoint>();
  function line(a:Point,b:Point){
    const e:DraftEntity={id:('control'+lines.length) as CadDraftId,type:'line',style:'auxiliary',points:[a,b]};
    lines.push(e);
    return e;
  }
  function bind(n:Node,e:DraftEntity,index:0|1){
    const old=ends.get(n);
    if(!old)ends.set(n,{e,index});
    else rules.push({kind:'coincident',ids:[old.e.id,e.id],ports:[old.index?'b':'a',index?'b':'a']});
  }
  const pairs=new Map<string,DraftEntity>();
  function segment(a:Node,b:Node){
    if(a===b)throw Error('Совпавшие точки не задают направление касания');
    const key=[nodes.indexOf(a),nodes.indexOf(b)].sort().join('/');
    let edge=pairs.get(key);
    if(!edge){
      const x=pos(a),y=pos(b);
      edge=line([...x],[...y]);pairs.set(key,edge);bind(a,edge,0);bind(b,edge,1);
    }
    return edge;
  }
  for(const l of links){
    const {kind,value}=l.rule;
    if(!l.b||kind==='coincident')continue;
    const a=root(l.a),b=root(l.b);
    if(kind==='smooth'){
      const [u,v]=l.handles!.map(root);
      if(u===v)throw Error('Для плавного стыка нужны разные направляющие точки');
      if([a,u,v].every(n=>anchors.has(n)))continue;
      rules.push({kind:'parallel',ids:[segment(a,u).id,segment(a,v).id]});
      continue;
    }
    if(a===b||anchors.has(a)&&anchors.has(b))continue;
    const edge=segment(a,b);
    const [x,y]=edge.points;
    if(value&&(kind==='dx'||kind==='dy'||kind==='length'&&distance(x,y)<1e-9)){
      const axis=kind==='dy'?1:0;
      if(Math.abs(y[axis]-x[axis])<1e-9)edge.points[1]=axis?[y[0],x[1]+value]:[x[0]+value,y[1]];
    }
    rules.push({kind,ids:[edge.id],value});
  }
  for(const [n,p] of anchors)if(ends.has(n)){
    const lock=line(p,[p[0]+1,p[1]]);
    bind(n,lock,0);
    rules.push({kind:'fixed',ids:[lock.id],lock:lock.points});
  }
  if(lines.length)solveSketch(lines,rules,solver);
  const solved=new Map<Node,Point>();
  for(const n of nodes){
    const u=root(n),end=ends.get(u);
    solved.set(n,anchors.get(u)??(end?end.e.points[end.index]:u.point));
  }
  for(const [n,p] of solved)n.point=n.plan.controls[n.index]=[...p];
  verifyControls(links);
}
