import type { CadPartDocument } from '../contracts/document';
import { visibleEntities } from '../contracts/draftLayers';
import { type DraftDocument, type DraftEntity, type Point, draftEntities } from '../contracts/drafting';
import type { CadDocumentId, CadSheetId } from '../contracts/ids';
import { drawingContours, interiorLoops, type DrawingLoop } from './DrawingContours';
import { profileLoopRelation } from './SketchProfile';
import { loopBox, drawingSolid, type SolidOptions } from './DrawingSolid';
import { projectionSolid, type FaceView, type ProjectionSet, type ViewProfile } from './ProjectionSolid';

import { resolveDepths } from './ProjectedDepths';
import type { DrawingCuts, SurfaceCut } from './DrawingCuts';

type Boundary={sources:string[];bridges:number;cut?:SurfaceCut};
type Selection={outer:Boundary;holes:Boundary[]};
export type SolidRecipe={sheet?:CadSheetId;thin:boolean;bridge:boolean} & (
  {kind:'single';profile:Selection;options:SolidOptions;regions?:ReturnType<typeof selectedRegions>}|
  {kind:'views';views:Partial<Record<FaceView,Selection>>}
);
export type DrawingLink={
  source:string; documentId:CadDocumentId; revision:number; recipe:SolidRecipe;
};

function key(loop:DrawingLoop):Boundary{
  return {sources:[...loop.sources].map(g=>g.id).sort(),bridges:loop.bridges};
}
export function selectedProfile(profile:ViewProfile,cuts?:DrawingCuts):Selection{
  return {outer:key(profile.outer),holes:profile.holes.map(h=>({...key(h),cut:cuts?.get(h)}))};
}
/** Preserve every selected loop by identity and its immediate parent. A hole
 * that escapes the plate must never turn silently into a separate solid. */
export function regionRoles(input:DrawingLoop[]){
  const sorted=[...input].sort((a,b)=>b.loop.area-a.loop.area);
  return sorted.map((loop,i)=>{
    const parents=sorted.slice(0,i).filter(l=>profileLoopRelation(l.loop,loop.loop)==='inside');
    return {loop,parent:parents.at(-1),material:parents.length%2===0};
  });
}
export function selectedRegions(input:DrawingLoop[]){
  return regionRoles(input).map(({loop,parent})=>({...key(loop),parent:parent?key(parent).sources:[]}));
}
function selectedLoops(loops:DrawingLoop[],regions:ReturnType<typeof selectedRegions>){
  const selection=regions.map(r=>resolve(loops,r));
  const roles=regionRoles(selection);
  if(!selection.length||new Set(selection).size!==selection.length||
    regions.some((r,i)=>{
      const owner=roles.find(x=>x.loop===selection[i])!.parent;
      return JSON.stringify(r.parent)!==JSON.stringify(owner?key(owner).sources:[]);
    }))throw Error('Изменилась вложенность контуров. Проверьте границы и отверстия на листе.');
  return selection;
}
export function selectedViews(views:ProjectionSet,cuts?:DrawingCuts){
  return Object.fromEntries(Object.entries(views).map(([name,v])=>[name,selectedProfile(v,cuts)]));
}

function resolve(loops:DrawingLoop[],boundary:Boundary){
  const hits=loops.filter(l=>JSON.stringify(key(l).sources)===JSON.stringify(boundary.sources)&&l.bridges===boundary.bridges);
  if(hits.length!==1)throw Error('Исходный контур удалён, разомкнут или изменил состав. Проверьте рёбра на листе.');
  return hits[0];
}

/** Multi-view profiles are centred before extrusion. Locate the same source
 * outline again after it has moved, without guessing by proximity. */
export function sectionAnchor(recipe:SolidRecipe|undefined,list:DraftEntity[],axis:number):Point|undefined{
  const outline=recipe?.kind==='views'?recipe.views[axis===1?'top':'front']?.outer:undefined;
  if(!recipe||!outline)return;
  const source=list.filter(e=>outline.sources.includes(e.id));
  const {loops}=drawingContours(source,recipe.thin,recipe.bridge);
  const {x,y,width,height}=loopBox(resolve(loops,outline));
  return [x+width/2,y+height/2];
}

/** Reopen on visible geometry by identity. Newly drawn holes stay excluded
 * until the author explicitly includes them. */
export function restoreSolid(loops:DrawingLoop[],recipe?:SolidRecipe){
  const cuts=new Map<DrawingLoop,SurfaceCut>();
  const views={front:-1,top:-1,left:-1};
  const empty={index:-1,views:undefined,omit:[] as DrawingLoop[],cuts,error:''};
  if(!recipe)return empty;
  const included=new Set<DrawingLoop>();
  function find(selection:Selection){
    const outer=resolve(loops,selection.outer);
    const inside=interiorLoops(loops,outer).holes;
    for(const boundary of selection.holes){
      const h=resolve(loops,boundary);
      if(!inside.includes(h))throw Error('Отверстие вышло за границу профиля.');
      included.add(h);
      if(boundary.cut)cuts.set(h,boundary.cut);
    }
    return loops.indexOf(outer);
  }
  try{
    if(recipe.kind==='single'&&recipe.regions){
      const chosen=selectedLoops(loops,recipe.regions);
      return {...empty,index:loops.indexOf(chosen[0]),omit:loops.filter(l=>!chosen.includes(l))};
    }
    const index=recipe.kind==='single'?find(recipe.profile):-1;
    if(recipe.kind==='views')for(const [k,v] of Object.entries(recipe.views))views[k as FaceView]=find(v);
    return {index,views:recipe.kind==='views'?views:undefined,omit:loops.filter(h=>!included.has(h)),cuts,error:''};
  }catch(error){return {...empty,error:(error as Error).message};}
}

/** Resolve the same edges on the same sheet. A different loop at the same
 * index, even of identical size, is never a substitute for a missing edge. */
export function replaySolid(doc:DraftDocument,recipe:SolidRecipe,title:string){
  const wanted=recipe.kind==='single'?[recipe.profile]:Object.values(recipe.views);
  const keys=recipe.kind==='single'&&recipe.regions||wanted.flatMap(p=>[p.outer,...p.holes]);
  const ids=new Set(keys.flatMap(k=>k.sources));
  const entities=draftEntities(doc,recipe.sheet);
  const source=entities.filter(g=>ids.has(g.id));
  const {loops}=drawingContours(source,recipe.thin,recipe.bridge);
  const cuts=new Map<DrawingLoop,SurfaceCut>();
  function profile(p:Selection){
    const outer=resolve(loops,p.outer),holes=p.holes.map(h=>resolve(loops,h));
    p.holes.forEach((b,i)=>{if(b.cut)cuts.set(holes[i],b.cut);});
    const inside=interiorLoops(loops,outer).holes;
    if(holes.some(h=>!inside.includes(h)))throw Error('Отверстие вышло за границу профиля.');
    return {outer,holes};
  }
  if(recipe.kind==='single'){
    if(recipe.regions){
      const all=selectedLoops(loops,recipe.regions);
      return drawingSolid(all[0],[],{...recipe.options,title},undefined,all);
    }
    const {outer,holes}=profile(recipe.profile);
    return drawingSolid(outer,holes,{...recipe.options,title},cuts);
  }
  const views=Object.fromEntries(Object.entries(recipe.views).map(([name,v])=>[name,profile(v)]));
  // Match the dialog's visible candidates without remapping a linked trace by position.
  const scope=doc.kind==='fragment'?doc:doc.sheets.find(s=>s.id===recipe.sheet);
  const visible=visibleEntities(entities,scope?.layers??[]).filter(g=>!g.sectionKey);
  return projectionSolid(title,views,resolveDepths(views,cuts,visible));
}

/** Preserve document, body and feature identity. Only reuse primitive IDs when
 * the complete ordered entity layout still matches. No manual features are spliced. */
export function updateSolid(source:DraftDocument,target:CadPartDocument,link:DrawingLink){
  if(source.documentId!==link.documentId)throw Error('Исходный документ заменён.');
  const next=replaySolid(source,link.recipe,target.title);
  if(target.constraints.length||target.dimensions.length||target.stableReferences.length||target.bodies.length!==1)
    throw Error('Деталь содержит ручные изменения.');
  const sameLayout=next.sketches.length===target.sketches.length&&next.sketches.every((s,i)=>{
    const old=target.sketches[i],op=target.features[i];
    return old.support===s.support&&op?.type===next.features[i].type&&op.parameters.sketchId===old.id&&
      old.entities.length===s.entities.length&&s.entities.every((e,j)=>old.entities[j].type===e.type);
  });
  if(sameLayout)next.sketches.forEach((s,i)=>{
    const old=target.sketches[i],op=target.features[i],feature=next.features[i];
    s.id=old.id;
    feature.id=op.id;
    feature.parameters.sketchId=old.id;
    s.entities.forEach((e,j)=>{e.id=old.entities[j].id;});
  });
  return {...target,sketches:next.sketches,features:next.features};
}
