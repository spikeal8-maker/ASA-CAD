import type { CadPoint2 as P } from '../contracts/sketch';
import type { CadProfileLoop as Loop, CadProfileSegment as Segment } from './SketchProfile';
import { angle, distance, polar } from '../contracts/drafting';
import { tau, turn } from '../contracts/curveBase';

type Line=Extract<Segment,{kind:'line'}>;
type Arc=Extract<Segment,{kind:'arc'}>;
type Round=Arc|NonNullable<Loop['circle']>;
export const profileTolerance=1e-5;
const eps=profileTolerance;
const sweep=(arc:Arc)=>{
  const t=angle(arc.center,arc.from), span=turn(t,angle(arc.center,arc.to));
  return turn(t,angle(arc.center,arc.mid))<=span?span:span-tau;
};

export function profileArea(edges:Segment[]){
  const [x,y]=edges[0].from;
  let twice=0;
  for(const s of edges){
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
  const left=a.circle?[a.circle]:a.segments,right=b.circle?[b.circle]:b.segments;
  return left.some(s=>right.some(t=>edgeCrosses(s,t)));
}

/** Horizontal ray test. Split at Y extrema so each piece has at most one hit.
 * The half-open endpoint convention counts a shared vertex just once. */
export function insideLoop([x,y]:P,loop:Loop){
  if(loop.circle)return distance([x,y],loop.circle.center)<loop.circle.radius;
  let inside=false;
  for(const s of loop.segments){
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
