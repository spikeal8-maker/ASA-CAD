import type {CadPartDocument} from '../contracts/document';
import {curves} from '../contracts/construction/curves';
import {objectsOf,type Collection} from '../contracts/objects';
import {guideOffsets} from '../contracts/patternGuide';
import {gap,joinSpans,spatialSpans} from '../contracts/patternMetric';
import {planarSpan,resolveRoute,type PathEdit,type RouteDoc,type RoutePiece} from '../contracts/patternRoute';
import type {Pattern,V3} from '../contracts/spatial';

export type RouteChoice={label:string;distance:number;closed:boolean;points:[V3,V3];piece:RoutePiece};

export function routeChoices(part:RouteDoc):RouteChoice[]{
  const choices:RouteChoice[]=[];
  const add=(piece:RoutePiece,name:string,spans:Parameters<typeof joinSpans>[0][number])=>{
    const {size,start,end,closed}=joinSpans([spans]);
    choices.push({piece,label:name+' · '+Number(size.toFixed(3))+' мм'+(closed?' · контур':''),
      distance:size,closed,points:[[...start],[...end]]});
  };
  for(const {id,name,tool,values,hidden,link,sketchId} of part.constructions??[]){
    if(hidden||link||sketchId||!Object.hasOwn(curves,tool)||tool==='group')continue;
    try {add({id,tool},'Кривая · '+name,spatialSpans(tool,values));}
    catch {continue;} // An unusable curve cannot block other, valid routes.
  }
  for(const s of part.sketches){
    if(s.projections?.length||!['XY','XZ','YZ'].includes(s.support))continue;
    for(const [i,e] of s.entities.entries()){
      try {add({sketchId:s.id,id:e.id,tool:e.type},s.name+' · '+(i+1),[planarSpan(s,e)]);}
      catch {continue;}
    }
  }
  return choices;
}

export function connections(choices:RouteChoice[],pieces:RoutePiece[]){
  if(!pieces.length||pieces.length>=128)return [];
  const first=choices.find(c=>c.piece.id===pieces[0].id),last=pieces.at(-1)!;
  const end=choices.find(c=>c.piece.id===last.id)?.points[last.flip?0:1];
  if(!first||!end||gap(end,first.points[pieces[0].flip?1:0])<1e-5)return [];
  return choices.flatMap(c=>{
    if(c.closed||pieces.some(p=>p.id===c.piece.id))return [];
    const flip=gap(end,c.points[1])<1e-5;
    if(!flip&&gap(end,c.points[0])>=1e-5)return [];
    return [{...c,piece:{...c.piece,flip}}];
  });
}

/** Refresh the draft before creating dependent copies. Solved sketch
 * coordinates are ultimately resolved by the application boundary. */
export function planForEdit(p:Pattern,part:CadPartDocument,group:Collection,edits:PathEdit[]){
  if(p.kind==='positions'&&p.guide?.kind==='rim'){
    const g=p.guide;
    const owner=objectsOf(part)?.find(c=>c.id===g.body)??group.children.find(c=>c.id===g.body);
    return {...p,offsets:guideOffsets(g,owner,p.count,p.spacing)};
  }
  return resolveRoute(p,part,edits);
}
