import type { CadPartDocument } from '../contracts/document';
import { type DraftDocument, draftEntities } from '../contracts/drafting';
import type { CadDocumentId, CadSheetId } from '../contracts/ids';
import { drawingContours, interiorLoops, type DrawingLoop } from './DrawingContours';
import { drawingSolid, type SolidOptions } from './DrawingSolid';
import { projectionSolid, type FaceView, type ProjectionSet, type ViewProfile } from './ProjectionSolid';

type Boundary={sources:string[];bridges:number};
type Selection={outer:Boundary;holes:Boundary[]};
export type SolidRecipe={sheet?:CadSheetId;thin:boolean;bridge:boolean} & (
  {kind:'single';profile:Selection;options:SolidOptions}|
  {kind:'views';views:Partial<Record<FaceView,Selection>>}
);
export type DrawingLink={
  source:string; documentId:CadDocumentId; revision:number; recipe:SolidRecipe;
};

function key(loop:DrawingLoop):Boundary{
  return {sources:[...loop.sources].map(g=>g.id).sort(),bridges:loop.bridges};
}
export function selectedProfile(profile:ViewProfile):Selection{
  return {outer:key(profile.outer),holes:profile.holes.map(key)};
}
export function selectedViews(views:ProjectionSet){
  return Object.fromEntries(Object.entries(views).map(([name,v])=>[name,selectedProfile(v)]));
}

/** Resolve the same edges on the same sheet. A different loop at the same
 * index, even of identical size, is never a substitute for a missing edge. */
export function replaySolid(doc:DraftDocument,recipe:SolidRecipe,title:string){
  const wanted=recipe.kind==='single'?[recipe.profile]:Object.values(recipe.views);
  const keys=wanted.flatMap(p=>[p.outer,...p.holes]);
  const ids=new Set(keys.flatMap(k=>k.sources));
  const source=draftEntities(doc,recipe.sheet).filter(g=>ids.has(g.id));
  const {loops}=drawingContours(source,recipe.thin,recipe.bridge);
  function resolve(boundary:Boundary){
    const hits=loops.filter(l=>JSON.stringify(key(l).sources)===JSON.stringify(boundary.sources)&&l.bridges===boundary.bridges);
    if(hits.length!==1)throw Error('Исходный контур удалён, разомкнут или изменил состав. Проверьте рёбра на листе.');
    return hits[0];
  }
  function profile(p:Selection){
    const outer=resolve(p.outer),holes=p.holes.map(resolve);
    const inside=interiorLoops(loops,outer).holes;
    if(holes.some(h=>!inside.includes(h)))throw Error('Отверстие вышло за границу профиля.');
    return {outer,holes};
  }
  if(recipe.kind==='single'){
    const {outer,holes}=profile(recipe.profile);
    return drawingSolid(outer,holes,{...recipe.options,title});
  }
  const views=Object.fromEntries(Object.entries(recipe.views).map(([name,v])=>[name,profile(v)]));
  return projectionSolid(title,views);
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
