import {useMemo,useState} from 'react';
import type {CadRenderModel} from '../../contracts/render';
import {measurements,objectScene} from './arrange';

/** An isolated result keeps the source id and can be manipulated immediately.
 * For a joined result, let the user select the originals instead of guessing. */
export function useSourceView(model:CadRenderModel|null,active:boolean,editing:boolean){
  const [sources,showSources]=useState(false);
  const split=active&&!!model?.objectDisplay?.sourcesOnly;
  const resolved=!!model?.objectDisplay?.isolated;
  const resultOnly=split&&!sources&&(resolved||!editing);
  const indivisible=resultOnly&&!resolved;
  const exact=useMemo(()=>measurements(model),[model]);
  const meshes=useMemo(()=>{
    const bases=model?.objectDisplay?.meshes??model?.meshes??[];
    return new Map([...bases,...model?.objectTools??[]].map(m=>[m.meshId,m]));
  },[model]);
  const scene=useMemo(()=>active&&!indivisible?objectScene(model,!resultOnly):model,[active,indivisible,model,resultOnly]);
  return {split,resultOnly,indivisible,exact,meshes,scene,toggleView:()=>showSources(resultOnly)};
}
