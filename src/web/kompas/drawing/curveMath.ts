import {angle,distance,polar,type DraftEntity as Entity,type Point} from '../../../contracts/drafting';
import {add,delta,dot,isLinear,tau} from './geometry';

export const eps=1e-6;
export const unit=(t:number)=>polar([0,0],1,t);
export const normal=(a:Point,b:Point)=>angle(a,b)+Math.PI/2;
export const radius=(e:Entity)=>distance(e.points[0],e.points[1]);
export const turn=(a:number,b:number)=>(b-a+tau)%tau;
export function closest<T>(list:T[],score:(x:T)=>number){
  if(!list.length)throw Error('Для выбранных объектов нет решения');
  return list.reduce((a,b)=>score(a)<score(b)?a:b);
}
export function at(e:Entity,t:number):Point{
  const [a,b,c]=e.points;
  if(isLinear(e))return polar(a,t*radius(e),angle(a,b));
  const sweep=c?turn(angle(a,b),angle(a,c)):tau;
  return polar(a,radius(e),angle(a,b)+sweep*t);
}
export function parameter(e:Entity,p:Point){
  const [a,b,c]=e.points;
  if(isLinear(e)){
    const t=dot(delta(a,p),unit(angle(a,b)))/radius(e);
    return e.style==='auxiliary'?t:Math.max(0,Math.min(1,t));
  }
  const t=turn(angle(a,b),angle(a,p));
  if(!c)return t/tau;
  const sweep=turn(angle(a,b),angle(a,c));
  return t<=sweep?t/sweep:distance(p,b)<distance(p,c)?0:1;
}
export function common(a:Entity,b:Entity,p:Point){
  const x=a.points[0],y=b.points[0],d=distance(x,y),dir=angle(x,y);
  const choices:Point[][]=[];
  for(const s of [-1,1]){
    const ratio=(radius(a)-s*radius(b))/d;
    if(Math.abs(ratio)>=1)continue;
    for(const sign of [-1,1]){
      const t=dir+sign*Math.acos(ratio);
      choices.push([polar(x,radius(a),t),polar(y,s*radius(b),t)]);
    }
  }
  return closest(choices,([a,b])=>Math.abs(dot(delta(a,p),unit(normal(a,b)))));
}

// For three tangencies solve in (x,y,r). Subtracting two circle
// equations cancels the shared x²+y²-r² term.
type Row=[number,number,number,number];
const sub=(a:Row,b:Row):Row=>[a[0]-b[0],a[1]-b[1],a[2]-b[2],a[3]-b[3]];
function roots(a:number,b:number,c:number){
  if(Math.abs(a)<1e-10)return Math.abs(b)<1e-10?[]:[-c/b];
  const d=b*b-4*a*c;
  if(d< -eps)return [];
  const s=Math.sqrt(Math.max(0,d));
  return [(-b+s)/(2*a),(-b-s)/(2*a)];
}
export function tangentSolution(curves:Entity[],near:Point,fixed?:number){
  const choices:{o:Point;r:number}[]=[];
  const base=curves[0].points[0];
  for(let mask=0;mask<1<<curves.length;mask++){
    const rows:Row[]=fixed===undefined?[]:[[0,0,1,fixed]];
    let quad:Row|undefined;
    curves.forEach((g,i)=>{
      const [a,b]=g.points,sign=mask&(1<<i)?1:-1;
      const q=delta(base,a);
      if(isLinear(g)){
        const n=unit(normal(a,b));
        rows.push([n[0],n[1],sign,dot(n,q)]);
      }else{
        const r=radius(g);
        const row:Row=[2*q[0],2*q[1],sign*2*r,dot(q,q)-r*r];
        if(quad)rows.push(sub(row,quad));else quad=row;
      }
    });
    const pivots:number[]=[];
    for(let k=0;k<3&&pivots.length<rows.length;k++){
      const n=pivots.length;
      const j=rows.findIndex((v,i)=>i>=n&&Math.abs(v[k])>1e-9);
      if(j<0)continue;
      [rows[n],rows[j]]=[rows[j],rows[n]];
      const div=rows[n][k];
      for(let m=0;m<4;m++)rows[n][m]/=div;
      for(const row of rows)if(row!==rows[n]){
        const v=row[k];
        for(let m=0;m<4;m++)row[m]-=v*rows[n][m];
      }
      pivots.push(k);
    }
    if(pivots.length!==rows.length)continue;
    const free=[0,1,2].find(i=>!pivots.includes(i));
    const vector=(t:number)=>[0,1,2].map(k=>{
      if(k===free)return t;
      const row=rows[pivots.indexOf(k)];
      return row[3]-(free===undefined?0:row[free]*t);
    });
    const f=(t:number,q:Row)=>{
      const [x,y,r]=vector(t);
      return x*x+y*y-r*r-q[0]*x-q[1]*y-q[2]*r+q[3];
    };
    const ts=quad?roots((f(1,quad)+f(-1,quad))/2-f(0,quad),(f(1,quad)-f(-1,quad))/2,f(0,quad)):[0];
    for(const t of ts){
      const [x,y,r]=vector(t);
      const o=add(base,[x,y]);
      if((fixed===0||r>eps)&&Number.isFinite(r)&&curves.every(g=>{
        const d=distance(o,g.points[0]);
        return isLinear(g)?Math.abs(Math.abs(dot(delta(g.points[0],o),unit(normal(g.points[0],g.points[1]))))-r)<eps:
          d>eps&&Math.min(Math.abs(d-radius(g)-r),Math.abs(d-Math.abs(radius(g)-r)))<eps;
      }))choices.push({o,r});
    }
  }
  return closest(choices,s=>distance(s.o,near));
}
