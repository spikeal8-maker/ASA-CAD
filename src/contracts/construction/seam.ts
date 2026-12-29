import {length,sample,sub,type V} from './geometry';
import type {Construction} from './index';
import {readSurface,smoothValues,splineStep,type SheetData} from './parametric';
import {history} from './surfaceHistory';

type Boundary={name:string;face:number;forward:boolean;at(t:number):V;n:number};
export const sewTolerance=1e-6;
export const shellLimit=32;
export const supportsShell=(s:SheetData)=>splineStep(s.tool)&&smoothValues(s.tool,s.values)&&
  !history(s.values).slice(0,-1).some(op=>op.kind==='parallelSheet');

function edges(item:SheetData,face:number){
  if(!supportsShell(item))throw Error('Для сшивки нужны поверхности с точным представлением STEP');
  const {surface:s}=readSurface(item.tool,item.values);
  const out:Boundary[]=[];
  // Positive boundary walk in UV: V0 → U1 → V1 (reverse) → U0 (reverse).
  for(const t of [0,1]){
    if(!s.loopV)out.push({face,forward:t===0,name:'V = '+t,n:s.nu,at:q=>s.at(q,t)});
    if(!s.loopU)out.push({face,forward:t===1,name:'U = '+t,n:s.nv,at:q=>s.at(t,q)});
  }
  // Reject distant pairs on cached endpoints before evaluating a spline
  // across a complete edge. A 32-face shell has over 7,000 candidate pairs.
  return out.map(edge=>{
    const [a,b,c]=[0,.5,1].map(edge.at);
    return {...edge,at:(t:number)=>t===0?a:t===1?c:t===.5?b:edge.at(t)};
  });
}

function shared(a:Boundary,b:Boundary,reverse:boolean){
  const distance=(t:number)=>length(sub(a.at(t),b.at(reverse?1-t:t)));
  if(distance(0)>sewTolerance||distance(1)>sewTolerance||distance(.5)>sewTolerance)return;
  const steps=Math.max(32,Math.max(a.n,b.n)*6);
  let gap=0;
  for(let i=0;i<=steps;i++){
    gap=Math.max(gap,distance(i/steps));
    if(gap>sewTolerance)return;
  }
  const points=sample(steps,a.at);
  if(points.every(p=>length(sub(p,points[0]))<sewTolerance))return;
  return {a:a.name,b:b.name,points,gap,first:a.face,second:b.face,flip:(a.forward===b.forward)!==reverse};
}
type Seam=NonNullable<ReturnType<typeof shared>>;

/** Match complete UV boundaries, count unmatched and non-manifold edges
 * and propagate consistent face orientations. Exact sewing, self-intersection
 * and BRep validity are checked separately in the kernel. */
export function shellTopology(sheets:SheetData[],previous?:SheetData){
  if(sheets.length<2||sheets.length>shellLimit)throw Error('Для сшивки выберите от 2 до '+shellLimit+' граней');
  const sides=sheets.flatMap(edges),used=new Set<Boundary>(),joins:Seam[]=[];
  const graph=sheets.map(()=>[] as {to:number;flip:boolean}[]);
  for(let i=0;i<sides.length;i++)for(let j=i+1;j<sides.length;j++){
    const a=sides[i],b=sides[j];
    if(a.face===b.face)continue;
    const edge=shared(a,b,false)??shared(a,b,true);
    if(!edge)continue;
    if(used.has(a)||used.has(b))throw Error('Одной кромке соответствуют более двух граней');
    used.add(a);used.add(b);joins.push(edge);
    graph[a.face].push({to:b.face,flip:edge.flip});graph[b.face].push({to:a.face,flip:edge.flip});
  }
  if(sheets.length===2&&joins.length>1)throw Error('Найдены несколько общих кромок. Выберите пару с одной общей кромкой.');
  const reversed=new Map([[0,false]]),queue=[0];
  for(let i=0;i<queue.length;i++)for(const {to,flip} of graph[queue[i]]){
    const value=reversed.get(queue[i])!==flip;
    if(reversed.has(to)){
      if(reversed.get(to)!==value)throw Error('Невозможно согласовать направление обхода граней');
    }else{reversed.set(to,value);queue.push(to);}
  }
  if(queue.length!==sheets.length)throw Error('Нужна общая кромка по U или V без зазора. Для правки кромки сначала расшейте оболочку.');
  // A connected shell can still acquire a crack while an edited face
  // remains sewn on its opposite side. Never discard such a seam silently.
  if(previous&&previous.values!==sheets[0].values){
    const was:{joins:Seam[]}=shellTopology([previous,...sheets.slice(1)]);
    if(was.joins.some(old=>old.first===0&&!joins.some(j=>
      j.first===0&&j.second===old.second&&j.a===old.a&&j.b===old.b)))
      throw Error('Изменение разорвёт шов. Сначала расшейте оболочку.');
  }
  const free=sides.length-used.size;
  return {joins,free,closed:free===0,reversed,gap:Math.max(...joins.map(j=>j.gap))};
}

export function commonSeam(left:SheetData,right:SheetData){
  return shellTopology([left,right]).joins[0];
}

/** Earlier two-face documents are exactly the two-member cycle. Following
 * stable IDs rather than document order also works after reordering sheets. */
export function shellMembers(items:readonly Construction[],item:Construction){
  const group=[item];
  if(item.shellMate===undefined)return group;
  let next=item.shellMate;
  while(next!==item.id){
    const other=items.find(a=>a.id===next);
    if(!other?.shellMate||group.includes(other)||group.length>=shellLimit||!!other.hidden!==!!item.hidden)
      throw Error('Для замены или удаления одной из граней сначала расшейте оболочку');
    group.push(other);next=other.shellMate;
  }
  if(group.length===1)throw Error('Грань не может быть сшита сама с собой');
  return group;
}

export function validateShells(items:Construction[]){
  const seen=new Set<string>();
  for(const item of items){
    if(item.shellMate===undefined||seen.has(item.id))continue;
    const members=shellMembers(items,item);
    shellTopology(members);
    for(const m of members)seen.add(m.id);
  }
}
