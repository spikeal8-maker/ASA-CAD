import type {CadSketch,CadPoint2 as P,CadSketchLineEntity as Line} from '../contracts/sketch';
import type {CadPartDocument} from '../contracts/document';
import type {SketchCurve} from '../contracts/sketchCurves';
import {splineControl} from './SketchSampledCurves';
import {closePoint,curveLines} from './SampledControlGeometry';
import {cross,dist,dot,minus,plus} from './SketchShapeMath';

/** Recover a small control net via the same basis as the generator. Solving
 * the normal equations is only a candidate, every old vertex must match. */
function poles(vertices:P[],n:number){
  const basis=Array.from({length:n},(_,i)=>splineControl(Array.from({length:n},(_,j):P=>[+(i===j),0]),
    vertices.length-1).map(p=>p[0]));
  const product=(a:number[],b:number[])=>a.reduce((r,x,i)=>r+x*b[i],0);
  const columns=[...basis,vertices.map(p=>p[0]),vertices.map(p=>p[1])];
  const matrix=basis.map(b=>columns.map(c=>product(b,c)));
  for(let i=0;i<n;i++){
    const row=matrix[i],d=row[i];
    if(!(d>1e-10))return;
    for(let k=i;k<n+2;k++)row[k]/=d;
    for(const other of matrix)if(other!==row){
      const f=other[i];
      for(let k=i;k<n+2;k++)other[k]-=row[k]*f;
    }
  }
  return matrix.map((row):P=>[row[n],row[n+1]]);
}

function recover(s:CadSketch,lines:Line[]){
  const n=lines.length;
  if(n<12||n>126)return;
  const points=[lines[0].data.from,...lines.map(e=>e.data.to)],a=points[0],b=points[n];
  if(!points.some(p=>Math.abs(cross(minus(p,a),minus(points[1],a)))>1e-6))return;
  const outputs=lines.map(e=>e.id),segments=Math.min(96,n),found:SketchCurve[]=[];
  function candidate(c:SketchCurve){
    try{
      if(curveLines(c,s.id).every(({from,to},i)=>dist(from,points[i])<1e-8&&dist(to,points[i+1])<1e-8))
        found.push(c);
    }catch{/* Degenerate or non-matching order. */}
  }
  for(let k=2;k<=n/2;k++)if(n%k===0&&n/k<64){
    candidate({outputs,segments,mode:'sketch.spline',points:points.filter((_,i)=>!(i%k))});
  }
  if(n<=96){
    // For rational quadratics v(t) = weight * (pole - p(t)).
    function v(i:number):P{
      const t=i/n,u=1-t;
      return plus(plus([0,0],minus(points[i],a),u/(2*t)),minus(points[i],b),t/(2*u));
    }
    const i=Math.floor(n/3),j=n-i,d=minus(points[j],points[i]),w=dot(minus(v(i),v(j)),d)/dot(d,d);
    if(w>0)candidate({outputs,segments,mode:'sketch.conic',points:[a,b,plus(points[i],v(i),1/w)],size:w/(1+w)});
    // Choose the smallest exact net. Degree elevation can otherwise produce
    // several equivalent B-splines with additional redundant poles.
    for(let count=3;count<=Math.min(12,n/2)&&found.length<2;count++){
      const control=poles(points,count);
      if(control)candidate({outputs,segments,mode:'sketch.controlSpline',points:control});
      if(found.at(-1)?.mode==='sketch.controlSpline')break;
    }
  }
  if(found.length===1)return found[0];
}

/** Old v4 files have no curve tag. Never guess based on line count alone,
 * nor silently choose between a quadratic spline and an equivalent conic. */
export function curvesOf(s:CadSketch,part:Readonly<CadPartDocument>){
  const curves=[...s.curves??[]];
  const skip=new Set(curves.flatMap(c=>c.outputs));
  for(const p of s.patterns??[])for(const id of p.copies)skip.add(id);
  for(const p of s.projections??[])for(const id of p.outputs)skip.add(id);
  const next=new Map<string,string>();
  for(const c of part.constraints)if(c.type==='coincident'){
    const [a,b]=c.data.refs;
    if(a.point==='b'&&b.point==='a')next.set(a.entityId,b.entityId);
  }
  let lines:Line[]=[];
  const flush=()=>{
    if(lines.length>=12){
      const c=recover(s,lines);
      if(c)curves.push(c);
    }
    lines=[];
  };
  for(const e of s.entities){
    if(e.type!=='line'||skip.has(e.id)||e.data.construction){flush();continue;}
    const last=lines.at(-1);
    if(last&&(next.get(last.id)!==e.id||!closePoint(last.data.to,e.data.from)))flush();
    lines.push(e);
  }
  flush();
  return curves;
}
