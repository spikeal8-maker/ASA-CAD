import { useMemo, useState } from 'react';

// Only an explicit user choice should override the initial palette for a part.
// This is a tab preference. Changing it must never dirty the CAD document.
export function useConstructionMode(documentId:string, initial:boolean) {
  const key='asa-3d:construction:'+documentId;
  const [choice,choose]=useState<{key:string;objects:boolean}>();
  const saved=useMemo(()=>{
    try {
      const mode=sessionStorage.getItem(key);
      if(mode==='part'||mode==='objects')return mode==='objects';
    } catch { /* Storage is optional in embedded editors. */ }
    return undefined;
  },[key]);
  function toggle(objects:boolean){
    choose({key,objects});
    try {sessionStorage.setItem(key,objects?'objects':'part');}
    catch { /* Keep the choice for the current editor mount. */ }
  }
  return [choice?.key===key?choice.objects:saved??initial,toggle] as const;
}
