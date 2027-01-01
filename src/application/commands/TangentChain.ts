import type {CadSketch,CadSketchEntity as Entity,CadPoint2 as P} from '../../contracts/document';
import {angle,dist,dot,eps,left,mid,minus,plus,polar,unit} from '../SketchShapeMath';
import {angleDelta,arcData} from '../SketchCurveGeometry';

type Arc=Extract<Entity,{type:'arc'}>;
type Edge=Exclude<Entity,{type:'circle'}>;
type Span={edge:Edge;from:P;to:P;reverse:boolean};
const zero:P=[0,0];
const close=(p:P,q:P)=>dist(p,q)<eps;
export function endpoints(e:Edge):[P,P]{
  if(e.type==='line')return [e.data.from,e.data.to];
  const {center,radius,startAngle,endAngle}=e.data;
  return [polar(center,radius,startAngle),polar(center,radius,endAngle)];
}

// Follow coincident endpoints, regardless of entity order or orientation.
// A crossing away from the endpoints does not join the profile.
function graph(sketch:CadSketch){
  const grid=new Map<string,Span[]>();
  const cell=(n:number)=>Math.floor(n/eps);
  for(const edge of sketch.entities){
    if(edge.type==='circle'||edge.data.construction)continue;
    const [a,b]=endpoints(edge);
    for(const reverse of [false,true]){
      const [from,to]=reverse?[b,a]:[a,b];
      const key=cell(from[0])+','+cell(from[1]);
      const row=grid.get(key)??[];
      row.push({edge,from,to,reverse});grid.set(key,row);
    }
  }
  return (e:Edge,p:P)=>{
    let next:Span|undefined;
    const x=cell(p[0]),y=cell(p[1]);
    for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
      for(const q of grid.get(i+','+j)??[]){
        if(q.edge===e||!close(q.from,p))continue;
        if(next)throw Error('В точке встречаются несколько ветвей. Уточните контур эскиза.');
        next=q;
      }
    }
    return next;
  };
}

function trace(arc:Arc,at:P,next:ReturnType<typeof graph>){
  let span=next(arc,at);
  const seen=new Set<Edge>(),path:Span[]=[];
  while(span&&span.edge!==arc){
    if(seen.has(span.edge))throw Error('Неоднозначная цепочка дуг.');
    path.push(span);seen.add(span.edge);
    span=next(span.edge,span.to);
  }
  return {path,closed:!!span};
}

// Solve sum(deltaLength_i * unit_i) = closure. The minimum weighted
// length change keeps collinear split segments in their original ratio.
// Rank-one profiles need only a projection onto the common direction.
function bridge(path:Span[],closure:P){
  const lines=path.filter(s=>s.edge.type==='line');
  const offsets=new Map<Span,P>();
  if(close(closure,zero))return offsets;
  if(!lines.length)return;
  const u=unit(lines[0].from,lines[0].to),v=left(u);
  let a=0,b=0,c=0;
  const axes=lines.map(span=>{
    const d=minus(span.to,span.from),w=dist(span.from,span.to);
    const x=dot(d,u)/w,y=dot(d,v)/w;
    a+=w*x*x;b+=w*x*y;c+=w*y*y;
    return {span,d,x,y};
  });
  const det=a*c-b*b,du=dot(u,closure),dv=dot(v,closure);
  const pair=det>1e-12*(a+c)**2;
  const x=pair?(du*c-dv*b)/det:du/a,y=pair?(dv*a-du*b)/det:0;
  let sum:P=zero;
  for(const axis of axes){
    const shift=plus(zero,axis.d,x*axis.x+y*axis.y);
    offsets.set(axis.span,shift);
    sum=plus(sum,shift);
  }
  if(close(sum,closure))return offsets;
}

// In CCW order the centre of a minor arc is left of the chord,
// the centre of a major arc is right of it. Keep that branch even
// when the chord is reversed relative to its neighbouring edge.
export function fitChord(edge:Arc,[a,b]:[P,P],radius:number):Arc{
  const {startAngle,endAngle}=edge.data;
  const half=dist(a,b)/2;
  const tol=4*Number.EPSILON*Math.max(half,...a.map(Math.abs),...b.map(Math.abs));
  if(half>radius+tol||half<=eps)throw Error('Хорда длиннее диаметра или вырождена. Минимальный радиус — '+half+' мм.');
  const sweep=endAngle-startAngle;
  // The two solutions merge at a semicircle. The solver can shift its
  // sweep by a few ulps, so use the persisted choice at that limit.
  const major=Math.abs(sweep-Math.PI)<eps&&edge.data.chordBranch!==undefined
    ?edge.data.chordBranch==='major':sweep>Math.PI;
  const side=major?-1:1;
  const h=radius-half<=tol?0:Math.sqrt((radius-half)*(radius+half));
  const next=plus(mid(a,b),left(unit(a,b)),side*h);
  const start=angle(next,a),data=arcData(next,radius,start,angleDelta(start,angle(next,b)));
  if(!data||Math.abs(data.endAngle-data.startAngle-endAngle+startAngle)>Math.PI)
    throw Error('Размер меняет ветвь соседней дуги.');
  const result={...edge.data,...data};
  if(h===0)result.chordBranch=major?'major':'minor';
  else delete result.chordBranch;
  return {...edge,data:result};
}

// Two opposed, non-tangent arcs share a chord. Keep the opposite radius.
function lens({edge,reverse}:Span,from:P,to:P){
  if(edge.type!=='arc')throw Error('Ожидалась дуга');
  return fitChord(edge,reverse?[to,from]:[from,to],edge.data.radius);
}

export function tangentChain(s:CadSketch,source:Arc,edited:Arc):Entity[]|undefined{
  const next=graph(s);
  const before=endpoints(source),after=endpoints(edited);
  const neighbors=before.map(p=>next(source,p));
  const coupled=neighbors.some((n,i)=>n&&(n.edge.type==='arc'||
    Math.abs(dot(unit(n.from,n.to),unit(source.data.center,before[i])))<eps));
  if(!coupled)return;
  const changed=new Map<Edge,Edge>([[source,edited]]);
  const dr=edited.data.radius-source.data.radius;
  function follow(i:0|1){
    const {path,closed}=trace(source,before[i],next);
    let delta=minus(after[i],before[i]);
    const goal=minus(after[1-i],before[1-i]);
    const arcs=path.filter((span)=>span.edge.type==='arc');
    const growth=new Map<Span,number>();
    function grow(splitOnly:boolean){
      for(const span of arcs){
        const {edge}=span;
        if(edge.type==='arc'&&Math.abs(edge.data.radius-source.data.radius)<eps&&
          (!splitOnly||close(edge.data.center,source.data.center)))growth.set(span,dr);
      }
    }
    const change=(span:Span)=>plus(zero,minus(span.to,span.from),(growth.get(span)??0)/source.data.radius);
    function closePath(){
      const moved=arcs.reduce((sum,span)=>plus(sum,change(span)),delta);
      return bridge(path,minus(goal,moved));
    }
    // Pieces of a split circle move as a unit. Preserve all other radii
    // first. Equal opposing ends of a slot must grow together if the
    // two tangent rails cannot close at the requested width.
    grow(true);
    let offsets=closed?closePath():new Map<Span,P>();
    if(!offsets&&path.length===1&&arcs.length){
      changed.set(path[0].edge,lens(path[0],after[i],after[1-i]));return closed;
    }
    if(!offsets){grow(false);offsets=closePath();}
    if(!offsets)throw Error('Не удаётся замкнуть профиль с сохранением касаний и радиусов.');
    for(const span of path){
      const {edge,from,to,reverse}=span;
      const shift=offsets.get(span)??change(span);
      const end=plus(delta,shift);
      if(!close(delta,zero)||!close(end,zero)){
        if(edge.type==='line'){
          const a=plus(from,delta),b=plus(to,end);
          if(dot(minus(b,a),unit(from,to))<=eps)throw Error('Изменение убирает или разворачивает отрезок.');
          changed.set(edge,{...edge,data:{...edge.data,from:reverse?b:a,to:reverse?a:b}});
        }else{
          const add=growth.get(span)??0;
          const center=plus(plus(edge.data.center,delta),unit(edge.data.center,from),-add);
          changed.set(edge,{...edge,data:{...edge.data,center,radius:edge.data.radius+add}});
        }
      }
      delta=end;
    }
    return closed;
  }
  if(!follow(1))follow(0);
  return s.entities.map(e=>e.type==='circle'?e:changed.get(e)??e);
}
