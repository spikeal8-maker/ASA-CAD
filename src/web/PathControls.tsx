import {useState} from 'react';
import {curves} from '../contracts/construction/curves';
import type {CadPartDocument} from '../contracts/document';
import type {PathEdit,PatternRoute} from '../contracts/patternRoute';
import {usePathPart} from './usePathPart';

export function usePathDraft(part:CadPartDocument) {
  const [edits,set]=useState<PathEdit[]>([]);
  return {part:usePathPart(part,'edit'),edits,set};
}
export type PathDraft=ReturnType<typeof usePathDraft>;

/** Edits apply to the referenced document curves, not to independent path
 * vertices. Keep all sections in the same transaction so a joint can move. */
export function PathControls({route,draft,dirty}:{route:PatternRoute;draft:PathDraft;dirty:()=>void}){
  const {part,edits,set}=draft;
  return <details className="pattern-route">
    <summary>Изменить траекторию · {route.pieces.length}</summary>
    {route.pieces.map(({id,tool,sketchId},i)=>{
      if(sketchId){
        const s=part.sketches.find(sk=>sk.id===sketchId);
        return <small key={id}>{i+1}. {s?.name} · измените кривую в эскизе</small>;
      }
      const c=part.constructions?.find(o=>o.id===id);
      if(!c||!Object.hasOwn(curves,tool))return null;
      const values=edits.find(v=>v.id===id)?.values??c.values;
      function update(at:number,value:string){
        const next=values.slice();next[at]=value;
        set(old=>[...old.filter(v=>v.id!==id),{id,values:next}]);
        dirty();
      }
      return <div key={id} className="pattern-section">
        <strong>{i+1}. {c.name}</strong>
        {curves[tool].fields.map(([name,kind],at)=>
          <label key={at}>{name}
            {kind==='path'?<textarea spellCheck={false} rows={3} value={values[at]} required maxLength={8192}
              onChange={e=>update(at,e.target.value)}/>:
              <input value={values[at]} required inputMode={kind==='number'?'decimal':'text'}
                onChange={e=>update(at,e.target.value)}/>}
          </label>)}
      </div>;
    })}
    {route.pieces.some(s=>!s.sketchId)&&<small>Изменятся исходные кривые и все связанные с ними массивы.</small>}
  </details>;
}
