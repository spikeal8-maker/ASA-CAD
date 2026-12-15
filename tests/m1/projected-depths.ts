import assert from 'node:assert/strict';
import { type DraftEntity, type DraftGeometry, type Point } from '../../src/contracts/drafting';
import { createCadId, type CadDraftId } from '../../src/contracts/ids';
import { hiddenBore } from '../../src/contracts/hiddenBore';
import { drawingContours, interiorLoops } from '../../src/application/DrawingContours';
import { projectedDepths,resolveDepths } from '../../src/application/ProjectedDepths';
import { selectedViews, restoreSolid, updateSolid } from '../../src/application/DrawingSolidRecipe';
import { projectionSolid } from '../../src/application/ProjectionSolid';
import { createEmptyCadDocument } from '../../src/contracts/document';
import { reviseLinkedPart } from '../../src/browser/LinkedDrawingHost';
import { LocalCadProjects } from '../../src/host/LocalCadProjects';

const e=(type:DraftGeometry['type'],...points:Point[]):DraftEntity=>({type,id:createCadId<CadDraftId>('draft'),points,style:'main'});
const base=e('rectangle',[30,30],[110,80]);
const front=e('rectangle',[30,100],[110,140]);
const left=e('rectangle',[135,100],[185,140]);
const vertical=e('circle',[85,50],[89,50]);
const horizontal=e('circle',[80,110],[85,110]);
const side=e('circle',[155,110],[158,110]);
const dashed=(...points:Point[]):DraftEntity=>({...e(points.length===2?'line':'polyline',...points),style:'dashed'});
const topU=dashed([81,140],[81,130],[89,130],[89,140]);
const frontU=dashed([185,105],[178,105],[178,115],[185,115]);
const sideU=dashed([110,57],[99,57],[99,63],[110,63]);
const doc=createEmptyCadDocument('fragment');
doc.entities=[base,front,left,vertical,horizontal,side,topU,frontU,sideU];
const {loops}=drawingContours(doc.entities);
function view(g:DraftEntity){
  const outer=loops.find(l=>l.sources.has(g))!;
  return {outer,holes:interiorLoops(loops,outer).holes};
}
const views={top:view(base),front:view(front),left:view(left)};
const h=views.top.holes[0];
const cuts=projectedDepths(views,doc.entities);
assert.equal(cuts.size,3);
assert.equal(cuts.get(h)?.depth,10);
assert.equal(cuts.get(h)?.entrySide,'max');
assert.equal(cuts.get(views.front.holes[0])?.entrySide,'min'); // -Y on left
assert.equal(cuts.get(views.front.holes[0])?.depth,7);
assert.equal(cuts.get(views.left.holes[0])?.entrySide,'max');
assert.equal(cuts.get(views.left.holes[0])?.depth,11);
const [a,b,c,d]=topU.points;
const pointed=hiddenBore(topU)!.resize(a,10,90);
assert.deepEqual(pointed,[a,b,[85,126],c,d]);
assert.equal(hiddenBore(dashed(...pointed))!.coneAngle,90);
assert.deepEqual(hiddenBore(dashed(...pointed))!.resize(a,10,null),[a,b,c,d]);
const cone=projectedDepths(views,[dashed(...pointed)]).get(h)!;
assert.equal(cone.bottom,'cone');assert.equal(cone.coneAngle,90);
const triangle=[dashed(b,a),dashed(pointed[2],b),dashed(pointed[2],c),dashed(c,d)];
assert.equal(projectedDepths(views,triangle).get(h)?.coneAngle,90);
assert.equal(projectedDepths(views,[dashed(a,b,[85,134],c,d)]).size,0);
const round=(from:Point,to:Point)=>({...e('arc',[85,130],from,to),style:'dashed' as const});
const sides=[dashed(b,a),dashed(c,d)];
assert.equal(projectedDepths(views,[...sides,round(b,c)]).get(h)?.bottom,'sphere');
assert.equal(projectedDepths(views,[...sides,round(c,b)]).size,0);
const split=[dashed(b,a),dashed(c,b),dashed(c,d)];
assert.equal(projectedDepths(views,split).get(h)?.depth,10);
for(const lines of [split,triangle,[topU]]){
  const ambiguous=new Set<typeof h>();
  const stale=projectedDepths(views,lines);
  const conflict=[...lines,round(b,c)];
  assert.equal(projectedDepths(views,conflict,ambiguous).has(h),false);
  assert.ok(ambiguous.has(h));
  assert.throws(()=>resolveDepths(views,stale,conflict),/неоднозначен/);
}
assert.equal(projectedDepths(views,[...split,topU]).has(h),false);
assert.throws(()=>resolveDepths(views,cuts,[...split,frontU,sideU]),/Штриховой/);
assert.throws(()=>resolveDepths(views,cuts,[...doc.entities,dashed(d,c,b,a)]),/неоднозначен/);
const recipe={kind:'views' as const,views:selectedViews(views,cuts),thin:false,bridge:false};
const generated=projectionSolid('Опора',views,cuts);
const restored=restoreSolid([...loops].reverse(),recipe);
assert.equal(restored.cuts.get(h)?.depth,10);
assert.equal(restoreSolid(loops.filter(l=>l!==h),recipe).error.length>0,true);
const link={source:'source',documentId:doc.documentId,revision:0,recipe};
topU.points=pointed;
const conePart=updateSolid(doc,generated,link);
const pointedParams=conePart.features.find(f=>f.parameters.entryPosition===20)!.parameters;
assert.equal(pointedParams.bottom,'cone');assert.equal(pointedParams.coneAngle,90);
topU.points=hiddenBore(topU)!.resize(a,13,null);
const next=updateSolid(doc,generated,link);
assert.equal(next.features.find(f=>f.parameters.entryPosition===20)?.parameters.distance,13);
assert.equal(next.documentId,generated.documentId);
assert.throws(()=>hiddenBore(topU)!.resize(a,0),/положительной/);

// A competing variant on a hidden layer must not block a valid depth.
// Hiding the linked trace itself must never switch to a different trace.
const other={...dashed([81,140],[81,134],[89,134],[89,140]),layer:'Альтернатива'};
doc.layers=[{name:other.layer,visible:false},{name:'Отверстие',visible:true}];
topU.layer='Отверстие';
doc.entities.push(other);
const drawing=createEmptyCadDocument('drawing'),sheet=drawing.sheets[0];
sheet.layers=doc.layers;
sheet.entities=doc.entities;
const onSheet={...link,documentId:drawing.documentId,recipe:{...recipe,sheet:sheet.id}};
const replays=[()=>updateSolid(doc,generated,link),()=>updateSolid(drawing,generated,onSheet)];
for(const replay of replays){
  const distance=()=>replay().features.find(f=>f.parameters.entryPosition===20)?.parameters.distance;
  assert.equal(distance(),13);
  doc.layers[0].visible=true;
  assert.throws(distance,/неоднозначен/);
  doc.layers[1].visible=false;
  assert.throws(distance,/Штриховой/);
  doc.layers[0].visible=false;
  assert.throws(distance,/Штриховой/);
  doc.layers[1].visible=true;
  assert.equal(distance(),13);
}

const map=new Map<string,string>();
const catalog=new LocalCadProjects({
  get length(){return map.size;},key:i=>[...map.keys()][i]??null,
  getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v);},removeItem:k=>{map.delete(k);},clear:()=>map.clear()
});
const source=catalog.importDocument(doc,'kompas'),id=crypto.randomUUID();
catalog.copyDraft(next,id,next.title,'kompas',{id:source,doc,recipe});
const target={...catalog.list().find(p=>p.id===id)!,link:catalog.link(id)!};
await assert.rejects(reviseLinkedPart(catalog,target,source,doc,recipe,generated),/устарел/);
catalog.links.unlink(id,target.link);
await assert.rejects(reviseLinkedPart(catalog,target,source,doc,recipe,next),/изменился/);
assert.equal((await catalog.host(id,'kompas').load()).revision,0);
console.log('PASS flat, cone, semicircle and split drill profiles, layer visibility in drawing and fragment, mirroring, split edges, stale and ambiguous references, depth edit, no stale overwrite');
