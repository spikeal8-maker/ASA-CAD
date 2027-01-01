import type { CadPoint2 as P } from '../contracts/sketch';
import type { CadProfileLoop as Loop, CadProfileSegment as Segment } from './SketchProfile';
import { angle, distance, polar } from '../contracts/drafting';
import { tau, turn } from '../contracts/curveBase';
import {integrateCurve} from './ExactSketchCurve';
import type {ProfileEdge} from './ProfileNets';
import {curveEnvelope} from './CurveEnvelope';

type Line=Extract<Segment,{kind:'line'}>;
type Arc=Extract<Segment,{kind:'arc'}>;
type Round=Arc|NonNullable<Loop['circle']>;
export const profileTolerance=1e-5;
const eps=profileTolerance;
const sweep=(arc:Arc)=>{
  const t=angle(arc.center,arc.from), span=turn(t,angle(arc.center,arc.to));
  return turn(t,angle(arc.center,arc.mid))<=span?span:span-tau;
};

/** Intersections must not depend on the display segment count. Preserve
 * exact lines and arcs; bound spline deviation below the contact tolerance. */
export function attachEnvelope(loop:Loop,edges:ProfileEdge[]){
  const checks:Segment[]=[],outline:P[]=[];
  for(const s of edges){
    if(s.kind==='spline'){
      const points=curveEnvelope(s.net,eps/4);
      for(let i=1;i<points.length;i++){
        checks.push({kind:'line',entityId:s.entityId,from:points[i-1],to:points[i]});
        outline.push(points[i-1]);
      }
    }else{
      checks.push(s);outline.push(s.from);
      if(s.kind==='arc'){
        const span=sweep(s),start=angle(s.center,s.from);
        const steps=Math.max(4,Math.ceil(Math.abs(span)/tau*64));
        for(let i=1;i<steps;i++)outline.push(polar(s.center,s.radius,start+span*i/steps));
      }
    }
  }
  loop.checks=checks;loop.outline=outline;loop.exact=edges;loop.area=profileArea(edges);
}

export function profileArea(edges:ProfileEdge[]){
  const [x,y]=edges[0].from;
  let twice=0;
  for(const s of edges){
    if(s.kind==='spline'){
      integrateCurve(s.net,(a,b,dx,dy,w)=>{twice+=w*((a-x)*dy-(b-y)*dx);});
      continue;
    }
    twice+=(s.from[0]-x)*(s.to[1]-y)-(s.to[0]-x)*(s.from[1]-y);
    if(s.kind==='arc'){
      const a=sweep(s);
      twice+=s.radius*s.radius*(a-Math.sin(a));
    }
  }
  return Math.abs(twice)/2;
}

function onSweep(c:Round,p:P){
  if(!('from' in c)||distance(c.from,p)<=eps||distance(c.to,p)<=eps)return true;
  const start=angle(c.center,c.from),t=angle(c.center,p),span=sweep(c);
  return span>0?turn(start,t)<=span:turn(t,start)<=-span;
}

function lineRound(l:Line,c:Round){
  const n=distance(l.from,l.to),dx=(l.to[0]-l.from[0])/n,dy=(l.to[1]-l.from[1])/n;
  const x=c.center[0]-l.from[0],y=c.center[1]-l.from[1];
  const t=x*dx+y*dy, h=Math.abs(x*dy-y*dx);
  if(h>c.radius+eps)return false;
  const half=Math.sqrt(Math.max(0,(c.radius-h)*(c.radius+h)));
  return [t-half,t+half].some(u=>u>=-eps&&u<=n+eps&&onSweep(c,[l.from[0]+u*dx,l.from[1]+u*dy]));
}

function roundRound(a:Round,b:Round){
  const d=distance(a.center,b.center),r=a.radius,s=b.radius;
  if(d>r+s+eps||d<Math.abs(r-s)-eps)return false;
  if(!('from' in a)&&!('from' in b))return true;
  if(d<=eps){
    if(!('from' in a)||!('from' in b))return true;
    return onSweep(a,b.from)||onSweep(a,b.to)||onSweep(b,a.from)||onSweep(b,a.to);
  }
  const theta=angle(a.center,b.center);
  const delta=Math.acos(Math.max(-1,Math.min(1,((r-s)*(r+s)+d*d)/(2*r*d))));
  return [theta-delta,theta+delta].some(t=>{
    const p=polar(a.center,r,t);
    return onSweep(a,p)&&onSweep(b,p);
  });
}

function edgeCrosses(a:Segment|Round,b:Segment|Round){
  if('kind' in a&&a.kind==='line'){
    if('kind' in b&&b.kind==='line')return linesIntersect(a,b);
    return lineRound(a,b);
  }
  if('kind' in b&&b.kind==='line')return lineRound(b,a);
  return roundRound(a,b);
}

function linesIntersect(a:Line,b:Line){
  // Signed distances to the supporting lines, plus a finite overlap test for parallel segments.
  for(const i of [0,1]){
    if(Math.max(a.from[i],a.to[i])+eps<Math.min(b.from[i],b.to[i])||
      Math.max(b.from[i],b.to[i])+eps<Math.min(a.from[i],a.to[i]))return false;
  }
  function apart(l:Line,s:Line){
    const dx=l.to[0]-l.from[0],dy=l.to[1]-l.from[1],limit=eps*Math.hypot(dx,dy);
    const side=(p:P)=>dx*(p[1]-l.from[1])-dy*(p[0]-l.from[0]);
    const v=side(s.from),w=side(s.to);
    return v>limit&&w>limit||v< -limit&&w< -limit;
  }
  return !apart(a,b)&&!apart(b,a);
}

export function loopsIntersect(a:Loop,b:Loop){
  const left=a.circle?[a.circle]:a.checks??a.segments,right=b.circle?[b.circle]:b.checks??b.segments;
  if((a.checks||b.checks)&&left.length*right.length>10000){
    const boxes=(items:(Segment|Round)[],side:boolean)=>items.map(s=>{
      if('kind' in s&&s.kind==='line')return {s,side,lo:Math.min(s.from[0],s.to[0]),hi:Math.max(s.from[0],s.to[0])};
      return {s,side,lo:s.center[0]-s.radius,hi:s.center[0]+s.radius};
    });
    const items=[...boxes(left,false),...boxes(right,true)].sort((a,b)=>a.lo-b.lo);
    for(let i=0;i<items.length;i++){
      const p=items[i];
      for(let j=i+1;j<items.length&&items[j].lo<=p.hi+eps;j++){
        const q=items[j];
        if(p.side!==q.side&&edgeCrosses(p.s,q.s))return true;
      }
    }
    return false;
  }
  return left.some(s=>right.some(t=>edgeCrosses(s,t)));
}

/** Horizontal ray test. Split at Y extrema so each piece has at most one hit.
 * The half-open endpoint convention counts a shared vertex just once. */
export function insideLoop([x,y]:P,loop:Loop){
  if(loop.circle)return distance([x,y],loop.circle.center)<loop.circle.radius;
  let inside=false;
  for(const s of loop.checks??loop.segments){
    const [a,b]=s.from,[u,v]=s.to;
    if(s.kind==='line'){
      if((b>y)!==(v>y)&&a+(y-b)*(u-a)/(v-b)>x)inside=!inside;
      continue;
    }
    const start=angle(s.center,s.from),span=sweep(s);
    const cuts=[Math.PI/2,3*Math.PI/2].map(t=>span>0?turn(start,t):-turn(t,start))
      .filter(t=>t/span>0&&t/span<1).sort((a,b)=>(a-b)/span);
    const [cx,cy]=s.center,r=s.radius;
    let prev=0,last=b;
    for(const t of [...cuts,span]){
      const next=t===span?v:cy+r*Math.sin(start+t);
      if((last>y)!==(next>y)){
        const sign=Math.cos(start+(prev+t)/2)>0?1:-1;
        if(cx+sign*Math.sqrt(Math.max(0,r*r-(y-cy)**2))>x)inside=!inside;
      }
      last=next;prev=t;
    }
  }
  return inside;
}
