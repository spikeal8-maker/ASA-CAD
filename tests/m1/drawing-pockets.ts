import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument, type CadPartDocument } from '../../src';
import { type DraftEntity, type DraftGeometry, type Point } from '../../src/contracts/drafting';
import { createCadId, type CadDraftId } from '../../src/contracts/ids';
import { drawingContours, interiorLoops } from '../../src/application/DrawingContours';
import { projectionSolid } from '../../src/application/ProjectionSolid';
import { drawingSolid } from '../../src/application/DrawingSolid';
import { selectedViews, updateSolid } from '../../src/application/DrawingSolidRecipe';

const core=new OpenCascadePartRuntime(await initOpenCascade());
const runtime=new SolvedSketchPartRuntimeAdapter(core,new PlaneGCSSketchSolverRuntime());
async function volume(part:CadPartDocument){
  const reopened=parseCadDocument(serializeCadDocument(part));
  const result=await runtime.recompute(reopened);
  assert.ok(result.ok,JSON.stringify(result.diagnostics));
  return core.getLastAnalysis()!.volume;
}
async function floor(part:CadPartDocument,point:[number,number,number],axis:number){
  const {locator}=await core.captureReference(part,{kind:'face',point,sourceFeatureId:part.features.at(-1)!.id,semanticRole:'floor'});
  assert.equal(locator.surf,'plane');
  near((locator.centroid as number[])[axis],point[axis]);
}
const near=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-4,x+' != '+y);
const e=(type:DraftGeometry['type'],...points:Point[]):DraftEntity=>({type,id:createCadId<CadDraftId>('draft'),points,style:'main'});
const base=e('rectangle',[30,30],[110,80]);
const front=e('polyline',[30,100],[110,100],[110,120],[60,120],[60,140],[30,140],[30,100]);
const left=e('polyline',[135,100],[185,100],[185,140],[145,140],[145,120],[135,120],[135,100]);
const vertical=e('circle',[85,50],[89,50]);
const horizontal=e('circle',[80,110],[85,110]);
const side=e('circle',[155,110],[158,110]);
const doc=createEmptyCadDocument('fragment');
doc.entities=[base,front,left,vertical,horizontal,side];
const {loops}=drawingContours(doc.entities);
function view(g:DraftEntity){
  const outer=loops.find(l=>l.sources.has(g))!;
  return {outer,holes:interiorLoops(loops,outer).holes};
}
const top=view(base),views={top,front:view(front),left:view(left)};
const h=top.holes[0];
try{
  for(const entrySide of ['min','max'] as const){
    const cuts=new Map([[h,{entrySide,depth:7,bottom:'cone' as const,coneAngle:90}],
      [views.front.holes[0],{entrySide,depth:5,bottom:'sphere' as const}],
      [views.left.holes[0],{entrySide,depth:9,bottom:'cone' as const,coneAngle:120}]]);
    const shaped=projectionSolid('Опора',views,cuts);
    near(await volume(shaped),104000-Math.PI*(16*(7+4/3)+25*(5+10/3)+9*(9+Math.sqrt(3)/3)));
  }
  const single={top,front:{...views.front,holes:[]},left:{...views.left,holes:[]}};
  const drill=(depth:number,bottom:'cone'|'sphere',coneAngle?:number)=>projectionSolid('Уступ',single,
    new Map([[h,{entrySide:'max' as const,depth,bottom,coneAngle}]]));
  await assert.rejects(volume(drill(16,'sphere')),/Глубина/);
  await assert.rejects(volume(drill(16,'cone',90)),/Глубина/);
  await assert.rejects(volume(projectionSolid('Пересечение',views,
    new Map([[h,{entrySide:'max' as const,depth:15.5,bottom:'sphere' as const}]]))),/пересекает/);
  near(await volume(drill(15.5,'sphere')),104000-Math.PI*16*(15.5+8/3));
  assert.throws(()=>drill(6,'cone',180),/угол/i);
  assert.throws(()=>drill(6,'cone',0),/угол/i);
  for(const entrySide of ['min','max'] as const){
    const cuts=new Map([[h,{entrySide,depth:7}],[views.front.holes[0],{entrySide,depth:5}],
      [views.left.holes[0],{entrySide,depth:9}]]);
    const part=projectionSolid('Опора',views,cuts);
    near(await volume(part),104000-Math.PI*(16*7+25*5+9*9));
    const positive=entrySide==='max';
    // The local top is at Z=0, below the top of the raised step at Z=20.
    await floor(part,[15,-5,positive?-7:-13],2);
    await floor(part,[10,positive?20:-20,-10],1);
    await floor(part,[positive?31:-31,5,-10],0);
    const link={source:'source',documentId:doc.documentId,revision:0,recipe:{kind:'views' as const,
      views:selectedViews(views,cuts),thin:false,bridge:false}};
    vertical.points[1]=[90,50];
    const changed=updateSolid(doc,part,JSON.parse(JSON.stringify(link)));
    near(await volume(changed),104000-Math.PI*(25*7+25*5+9*9));
    assert.deepEqual(changed.features.map(f=>f.id),part.features.map(f=>f.id));
    vertical.points[1]=[89,50];
    for(const direction of ['symmetric','reverse','forward'] as const){
      const prism=drawingSolid(top.outer,[h],{title:'Плита',plane:'XY',direction,distance:20,centered:true},cuts);
      near(await volume(prism),80000-Math.PI*16*7);
      const z=direction==='forward'?0:direction==='symmetric'?-10:-20;
      await floor(prism,[15,-5,z+(positive?13:7)],2);
    }
  }
  const bad=(depth:number)=>projectionSolid('Предел',views,new Map([[h,{entrySide:'max',depth}]]));
  assert.throws(()=>bad(NaN),/глубину/);
  assert.throws(()=>bad(-1),/глубину/);
  await assert.rejects(volume(bad(20)),/Глубина/);
  const step=e('circle',[60,50],[64,50]);
  const crossing=drawingContours([step]).loops[0];
  const edge=projectionSolid('Уступ',{...views,top:{outer:top.outer,holes:[crossing]}},
    new Map([[crossing,{entrySide:'max',depth:5}]]));
  await assert.rejects(volume(edge),/пересекает уступ/);
  console.log('PASS cone + hemisphere volumes, breakthrough, crossing bores, actual B-Rep floors from six sides, local step, exact volumes, replay, invalid depths');
}finally{runtime.dispose();}
