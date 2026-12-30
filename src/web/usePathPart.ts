import {useEffect,useMemo,useState} from 'react';
import {sharedBrowserSketchSolver as solver} from '../browser/SharedBrowserSketchSolver';
import type {CadPartDocument} from '../contracts/document';
import {routesOf} from '../contracts/patternSources';
import {routeFrame} from '../contracts/patternRoute';
import {objectsOf} from '../contracts/objects';

/** Resolve dimensions before computing available joins or checking a pitch.
 * A pending or inconsistent sketch must not take the place of a usable one. */
export function usePathPart(part:CadPartDocument,mode:'new'|'edit'|'off'){
  const drivers=useMemo(()=>{
    if(mode==='off')return [];
    const links=mode==='edit'?new Set(routesOf(objectsOf(part)).flatMap(r=>r.pieces.map(p=>p.sketchId))):null;
    return part.sketches.filter(s=>(!links||links.has(s.id))&&(s.dimensionIds.length||s.constraintIds.length)&&
      !!routeFrame(s,part));
  },[mode,part]);
  const [solved,set]=useState<{drivers:typeof drivers;items:typeof drivers}>();
  useEffect(()=>{
    if(!drivers.length)return;
    let active=true;
    void solver.init().then(()=>{
      if(!active)return;
      const items=drivers.flatMap(sketch=>{
        try{
          const r=solver.solve(part,sketch.id);
          if(r.ok&&r.converged&&!r.diagnostics.some(d=>d.severity==='error'))return [{...sketch,entities:r.entities}];
        }catch{/* The shared solver reports the fault. Other sketches remain available. */}
        return [];
      });
      set({drivers,items});
    },()=>{if(active)set({drivers,items:[]});});
    return ()=>{active=false;};
  },[drivers,part]);
  return useMemo(()=>{
    if(!drivers.length)return part;
    const free=part.sketches.filter(s=>!drivers.includes(s));
    return {...part,sketches:solved?.drivers===drivers?[...free,...solved.items]:free};
  },[drivers,part,solved]);
}
