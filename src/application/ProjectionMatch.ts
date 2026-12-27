import { resolveAnchor, distance, type DraftEntity, type DraftGeometry, type Point } from '../contracts/drafting';
import { createCadId, type CadDraftId } from '../contracts/ids';
import type { ViewBox } from '../contracts/partProjection';

const key=(p:Point)=>p.map(n=>Math.round(n*1e5)).join(',');
const lineKey=(g:DraftGeometry,pts=g.points)=>g.type+'|'+pts.map(key).join(';');

/** A flat pre-link sheet has no provenance. Only claim a complete, unique
 * match of the original generated primitives, including their line styles. */
export function findProjection(list:DraftEntity[],expected:DraftGeometry[]){
  const candidates=new Map<string,DraftEntity[]>();
  for(const e of list){
    if(!['line','polyline'].includes(e.type)||Object.keys(e).some(k=>!['type','id','style','points'].includes(k)))continue;
    const k=e.style+lineKey(e);
    const group=candidates.get(k)??[];
    group.push(e);candidates.set(k,group);
  }
  const found:DraftEntity[]=[];
  for(const g of expected){
    const k=g.style+lineKey(g);
    const group=candidates.get(k);
    if(!group||group.length!==1)return;
    found.push(group[0]);candidates.delete(k);
  }
  return found;
}

function viewIndex(frames:ViewBox[],p:Point){
  return frames.findIndex(({center,size})=>p.every((v,i)=>Math.abs(v-center[i])<=size[i]/2+1e-5));
}
function coordinates(frames:ViewBox[],items:DraftGeometry[]){
  const bins=frames.map(()=>[new Set<number>(),new Set<number>()]);
  for(const {points} of items)for(const p of points){
    const slot=bins[viewIndex(frames,p)];
    if(slot)p.forEach((v,i)=>slot[i].add(Math.round(v*1e5)));
  }
  return bins;
}

function pair(a:Point,b:Point){return [key(a),key(b)].sort().join('|');}
const segments=(rows:DraftGeometry[])=>new Set(rows.flatMap(g=>
  g.points.slice(1).map((b,i)=>pair(g.points[i],b))));

/** Keep a previous edge only if both endpoints and the intervening chain
 * match in this view. A replacement hole with the same vertex count must
 * never inherit the old one's dimensions by its position in a sorted list. */
export function replaceProjection(list:DraftEntity[],prior:DraftEntity[],before:ViewBox[],
  lines:DraftGeometry[],after:ViewBox[]){
  const to=coordinates(after,lines);
  const project=(p:Point):Point=>{
    const f=viewIndex(before,p),box=before[f];
    if(!box)return p;
    const axis=(i:number)=>{
      const delta=p[i]-box.center[i],size=after[f].size[i],half=box.size[i]/2;
      const center=after[f].center[i];
      if(Math.abs(Math.abs(delta)-half)<1e-5)return center+Math.sign(delta)*size/2;
      if(Math.abs(delta)<1e-5||Math.abs(size-box.size[i])<1e-5)return center+delta;
      // A coordinate can stay fixed from either end of the frame, from
      // its centre, or scale with the frame. Reject ambiguous alternatives.
      const offset=size/2-half;
      const candidates=new Set([delta,delta+offset,delta-offset,delta*size/(2*half)]
        .map(n=>Math.round((center+n)*1e5)).filter(n=>to[f][i].has(n)));
      return candidates.size===1?[...candidates][0]/1e5:NaN;
    };
    return [axis(0),axis(1)];
  };
  const lookup=new Map<string,DraftEntity|null>();
  for(const g of prior){
    const k=lineKey(g,g.points.map(project));
    lookup.set(k,lookup.has(k)?null:g);
  }
  const used=new Set<CadDraftId>();
  const fresh=lines.map(g=>{
    const match=lookup.get(lineKey(g))??lookup.get(lineKey(g,[...g.points].reverse()));
    const found=match&&!used.has(match.id)?match:undefined;
    const points=found&&distance(project(found.points[0]),g.points[0])>1e-5?[...g.points].reverse():g.points;
    const id=found?.id??createCadId<CadDraftId>('draft');
    used.add(id);
    return {...g,points,id};
  });
  const old=new Set(prior.map(e=>e.id)),rest=list.filter(e=>!old.has(e.id));
  const freshById=new Map(fresh.map(g=>[g.id,g]));
  const oldPairs=segments(prior),newPairs=segments(fresh);
  const missing=()=>Error('Не найдена однозначная привязка размера. Проверьте размер перед перестроением.');
  for(const item of rest){
    if(item.type!=='linear'&&item.type!=='angular')continue;
    const points=item.points.slice(0,-1);
    // Flat legacy roofs can only be dimensioned by picking both vertices
    // of one edge. Never infer a binding from a single coincident point.
    const edge=item.type==='linear'&&(!item.links||item.links.some(Boolean))&&
      !item.links?.some(r=>r&&!old.has(r.id))&&oldPairs.has(pair(points[0],points[1]));
    for(let i=0;i<points.length;i++){
      const ref=item.links?.[i];
      if(ref&&old.has(ref.id)){
        const owner=freshById.get(ref.id);
        if(!owner)throw missing();
        points[i]=resolveAnchor(owner,ref);
      }else if(edge)points[i]=project(points[i]);
    }
    if(edge&&!newPairs.has(pair(points[0],points[1])))throw missing();
    item.points.splice(0,points.length,...points);
  }
  return {fresh,rest};
}
