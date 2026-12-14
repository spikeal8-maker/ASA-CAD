import type {DraftEntity as Entity,Point} from './drafting';
import {master,checkPatterns,close,cross,gap,minus,step,type ProfilePattern} from './profilePattern';

export function patternFor(rows:Entity[][],pitch:number,preview=false):ProfilePattern{
  const first=rows[0];
  const vertices=[first[0].points[0]],radii:number[]=[];
  if(first.length<5||first.length%2!==1)throw Error('Нужна цепочка со скруглениями');
  for(let i=1;i<first.length;i+=2){
    const [a,b]=first[i-1].points,[c,d]=first[i+1].points;
    const u=minus(b,a),v=minus(d,c);
    const [o,x]=first[i].points;
    vertices.push(step(a,u,cross(minus(c,a),v)/cross(u,v)));
    radii.push(gap(o,x));
  }
  vertices.push(first.at(-1)!.points[1]);
  const height=Math.max(...vertices.map(q=>Math.abs(q[1]-vertices[0][1])));
  const p={vertices,radii,pitch,height,rows:rows.map(row=>row.map(e=>e.id))};
  if(preview){
    const sample=master(p);
    if(sample.some((points,i)=>points.some((q,j)=>!first[i].points[j]||!close(q,first[i].points[j]))))throw Error('Проверьте стыки');
  }else checkPatterns(rows.flat(),[p]);
  return p;
}

export function canPattern(source:Entity[],pitch:number){
  if(source.length<5||!Number.isFinite(pitch)||pitch===0)return false;
  try{patternFor([source],pitch,true);return true;}catch{return false;}
}

// Legacy drawings have no array history. Only suggest unambiguous, directed
// tangent chains. The user must confirm before a constraint is attached.
export function recognize(list:Entity[]){
  const edges=list.filter(e=>e.type==='arc'||e.type==='line');
  const ends=new Map<string,Entity[]>();
  const key=(q:Point)=>q.map(x=>Math.round(x*1e5)).join('/');
  for(const e of edges)for(const p of e.points.slice(-2)){
    const k=key(p);
    if(!ends.has(k))ends.set(k,[]);
    ends.get(k)!.push(e);
  }
  const adjacent=(p:Point)=>ends.get(key(p))??[];
  const chains:Entity[][]=[];
  for(const first of edges){
    const [a,b]=first.points;
    if(first.type!=='line'||Math.abs(a[1]-b[1])>1e-6||adjacent(a).some(e=>e.type==='arc'))continue;
    const row=[first];
    let last=b;
    while(row.length<499){
      const arcs=adjacent(last).filter(e=>e.type==='arc');
      if(arcs.length!==1)break;
      const arc=arcs[0],q=close(arc.points[1],last)?arc.points[2]:arc.points[1];
      const lines=adjacent(q).filter(e=>e.type==='line'&&close(e.points[0],q));
      if(lines.length!==1||row.includes(lines[0]))break;
      row.push(arc,lines[0]);last=lines[0].points[1];
    }
    if(row.length>=5&&Math.abs(last[1]-a[1])<1e-6)chains.push(row);
  }
  for(const first of chains){
    const a=first[0].points[0];
    const dir=Math.sign(first[0].points[1][0]-a[0]);
    const copies=chains.filter(row=>row.length===first.length&&row.every((e,k)=>
      e.layer===first[k].layer&&e.points.every(([x,y],j)=>close([x-row[0].points[0][0]+a[0],y],first[k].points[j]))));
    copies.sort((l,r)=>dir*(l[0].points[0][0]-r[0].points[0][0]));
    if(copies.length<2||first!==copies[0])continue;
    try{return patternFor(copies,copies[1][0].points[0][0]-a[0]);}catch{ /* not a uniform pattern */ }
  }
}