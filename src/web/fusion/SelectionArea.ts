import type {SceneBody,Kind,Target} from './SelectionGeometry';
import {candidates} from './SelectionGeometry';

export type Point={x:number;y:number};
type Project=(p:Float32Array,index:number)=>Point;
const side=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
function inside(p:Point,path:Point[]){
  let result=false;
  for(let i=0,j=path.length-1;i<path.length;j=i++){
    const a=path[i],b=path[j];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)result=!result;
  }
  return result;
}
function cuts(a:Point,b:Point,path:Point[]){
  for(let i=0,j=path.length-1;i<path.length;j=i++){
    const p=path[i],q=path[j];
    if(side(a,b,p)*side(a,b,q)<0&&side(p,q,a)*side(p,q,b)<0)return true;
  }
  return false;
}
function encloses(a:Point,b:Point,c:Point,p:Point){
  const u=side(a,b,p),v=side(b,c,p),w=side(c,a,p);
  return u+v+w!==0&&((u<=0&&v<=0&&w<=0)||(u>=0&&v>=0&&w>=0));
}
export function rectangle(a:Point,b:Point){
  return [a,{x:b.x,y:a.y},b,{x:a.x,y:b.y}];
}

/** Test full projected triangles. A small crossing window inside a broad
 * face must select it even when the window contains none of its vertices. */
export function byArea(records:SceneBody[],kinds:readonly Kind[],path:Point[],crossing:boolean,project:Project){
  if(path.length<3)return [];
  const found:Target[]=[];
  for(const record of records){
    const {source:m,boundary}=record;
    const cache=new Map<number,Point>();
    function at(index:number){
      const id=m.indices[index];
      const hit=cache.get(id);
      if(hit)return hit;
      const p=project(m.positions,id);
      cache.set(id,p);return p;
    }
    function matches(a:Point,b:Point,c?:Point){
      if(!crossing)return inside(a,path)&&inside(b,path)&&(!c||inside(c,path))&&
        (path.length===4&&path[0].y===path[1].y&&path[1].x===path[2].x&&path[2].y===path[3].y&&path[3].x===path[0].x
          ||!cuts(a,b,path)&&(!c||!cuts(b,c,path)&&!cuts(c,a,path)));
      return inside(a,path)||inside(b,path)||cuts(a,b,path)||!!c&&(
        inside(c,path)||cuts(b,c,path)||cuts(c,a,path)||encloses(a,b,c,path[0]));
    }
    function meshMatches(start:number,count:number){
      if(!count)return false;
      for(let j=start;j<start+count;j+=3){
        if(matches(at(j),at(j+1),at(j+2))===crossing)return crossing;
      }
      return !crossing;
    }
    const faces=new Map(m.faceGroups.map(g=>[g.faceIndex,g]));
    for(const target of candidates(record,kinds)){
      if(target.kind==='edge'){
        if(!boundary)continue;
        const test=(i:number)=>matches(project(boundary.positions,i),project(boundary.positions,i+1));
        const chain=boundary.chain(target.segmentIndex!);
        if(crossing?chain.some(test):chain.every(test))found.push(target);
      }else if(target.kind==='face'){
        const f=faces.get(target.faceIndex!);
        if(f&&meshMatches(f.start,f.count))found.push(target);
      }else if(meshMatches(0,m.indices.length))found.push(target);
    }
  }
  return found;
}
