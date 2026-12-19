import {useRef} from 'react';
import type {Item} from '../../contracts/objects';
import {compose,identity,minus,orientation,project,type V3} from '../../contracts/spatial';
import {rigid} from './spatialItems';

/** Remember only the previous duplicate. Infer the rigid displacement from
 * an actual child so that mouse, keyboard and typed moves repeat alike. */
function pose(c:Item){
  while(c.children)c=c.children[0];
  return {origin:[c.shape.x,c.shape.y,c.z] as V3,axes:orientation(c.shape)};
}
export function useRepeat(){
  const previous=useRef<{source:Item;ids:string[]}|undefined>(undefined);
  function remember(source:Item,next:Item[]){
    previous.current={source,ids:next.map(c=>c.id)};
  }
  function repeat(chosen:Item[]){
    const prev=previous.current;
    const reuse=prev&&prev.ids.length===chosen.length&&prev.ids.every((id,i)=>chosen[i].id===id);
    const before=pose(reuse?prev.source:chosen[0]),after=pose(chosen[0]);
    const inverse=identity.map(axis=>project(before.axes,axis)) as typeof identity;
    const m=compose(after.axes,inverse);
    const delta=minus(after.origin,before.origin);
    const simple=m.every((a,i)=>a.every((n,j)=>Math.abs(n-identity[i][j])<1e-9));
    return chosen.map(c=>rigid(c,before.origin,m,delta,true,simple?0:undefined));
  }
  return {remember,repeat,clear(){previous.current=undefined;}};
}