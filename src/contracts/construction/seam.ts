import {length,sample,sub,type V} from './geometry';
import type {Construction} from './index';
import {readSurface,smoothValues,splineStep} from './parametric';
import {history} from './surfaceHistory';

type Sheet=Pick<Construction,'tool'|'values'>;
type Boundary={name:string;at(t:number):V;n:number};
export const sewTolerance=1e-6;
export const supportsShell=(s:Sheet)=>splineStep(s.tool)&&smoothValues(s.tool,s.values)&&
  !history(s.values).slice(0,-1).some(op=>op.kind==='parallelSheet');

function edges(item:Sheet){
  if(!supportsShell(item))throw Error('Для сшивки нужны поверхности с точным представлением STEP');
  const {surface:s}=readSurface(item.tool,item.values);
  const out:Boundary[]=[];
  for(const t of [0,1]){
    if(!s.loopV)out.push({name:'V = '+t,n:s.nu,at:q=>s.at(q,t)});
    if(!s.loopU)out.push({name:'U = '+t,n:s.nv,at:q=>s.at(t,q)});
  }
  return out;
}

/** A common *full* UV edge in either direction. Keep this inexpensive
 * document invariant separate from the exact OCC sewing and topology check. */
export function commonSeam(left:Sheet,right:Sheet){
  const first=edges(left),second=edges(right);
  let edge:{a:string;b:string;points:V[];gap:number}|undefined;
  for(const a of first)for(const b of second)for(const reverse of [false,true]){
    const distance=(t:number)=>length(sub(a.at(t),b.at(reverse?1-t:t)));
    if(distance(0)>sewTolerance||distance(1)>sewTolerance||distance(.5)>sewTolerance)continue;
    const steps=Math.max(32,Math.max(a.n,b.n)*6);
    let gap=0;
    for(let i=0;i<=steps&&gap<=sewTolerance;i++)gap=Math.max(gap,distance(i/steps));
    if(gap>sewTolerance)continue;
    const points=sample(steps,a.at);
    if(points.every(p=>length(sub(p,points[0]))<sewTolerance))continue;
    if(edge)throw Error('Найдены несколько общих кромок. Выберите пару с одной общей кромкой.');
    edge={a:a.name,b:b.name,points,gap};
  }
  if(!edge)throw Error('Нужна общая кромка по U или V без зазора. Для правки кромки сначала расшейте оболочку.');
  return edge;
}

export function validateShells(items:Construction[]){
  const seen=new Set<string>();
  for(const item of items){
    if(item.shellMate===undefined||seen.has(item.id))continue;
    const other=items.find(a=>a.id===item.shellMate);
    if(!other||other===item||other.shellMate!==item.id||!!other.hidden!==!!item.hidden)
      throw Error('Для замены или удаления одной из граней сначала расшейте оболочку');
    commonSeam(item,other);
    seen.add(other.id);
  }
}
