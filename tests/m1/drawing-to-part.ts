import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  parseCadDocument, serializeCadDocument } from '../../src';
import { type DraftEntity, type DraftGeometry, type Point } from '../../src/contracts/drafting';
import { createCadId, type CadDraftId } from '../../src/contracts/ids';
import { drawingContours, interiorLoops } from '../../src/application/DrawingContours';
import { drawingSolid, type SolidOptions } from '../../src/application/DrawingSolid';

const core=new OpenCascadePartRuntime(await initOpenCascade());
const runtime=new SolvedSketchPartRuntimeAdapter(core,new PlaneGCSSketchSolverRuntime());
const opts:SolidOptions={title:'Пластина',plane:'XY',direction:'symmetric',distance:8,centered:true};
const e=(type:DraftGeometry['type'],...points:Point[]):DraftEntity=>({type,id:createCadId<CadDraftId>('draft'),points,style:'main'});
const box=e('rectangle',[40,50],[100,90]);
const hole={...e('circle',[65,73],[71,73]),centerMark:true};
const sheet:DraftEntity[]=[box,hole,e('rectangle',[200,50],[215,75]),e('axis',[70,50],[70,90]),
  {...e('circle',[45,55],[46,55]),style:'thin'},e('text',[55,70])];
const original=JSON.stringify(sheet);
const {loops}=drawingContours(sheet);
assert.equal(loops.length,3);
assert.equal(drawingContours(sheet,true).loops.length,4);
const {holes}=interiorLoops(loops,loops[0]);
assert.equal(holes.length,1);
assert.throws(()=>drawingSolid(loops[0],[loops[1]],opts));
assert.throws(()=>drawingSolid(loops[0],holes,{...opts,distance:Infinity}));
async function rebuild(part:ReturnType<typeof drawingSolid>){
  const reopened=parseCadDocument(serializeCadDocument(part));
  const result=await runtime.recompute(reopened);
  assert.equal(result.ok,true,JSON.stringify(result.diagnostics));
  const analysis=core.getLastAnalysis();
  assert.ok(analysis);
  return analysis;
}
try{
  for(const plane of ['XY','XZ','YZ'] as const){
    const part=drawingSolid(loops[0],holes,{...opts,plane});
    const v=await rebuild(part);
    assert.ok(Math.abs(v.volume-(2400-36*Math.PI)*8)<1e-3);
    const size=[v.bounds.maxX-v.bounds.minX,v.bounds.maxY-v.bounds.minY,v.bounds.maxZ-v.bounds.minZ];
    assert.ok(size.every((x,i)=>Math.abs(x-({XY:[60,40,8],XZ:[60,8,40],YZ:[8,60,40]})[plane][i])<1e-4));
  }
  assert.equal(JSON.stringify(sheet),original);
  const slot=[e('arc',[20,5],[20,0],[20,10]),e('line',[20,0],[0,0]),e('line',[0,10],[20,10]),
    e('arc',[0,5],[0,10],[0,0]),e('line',[0,10],[0,15])];
  const result=drawingContours(slot);
  assert.equal(result.excluded.length,1);
  const model=drawingSolid(result.loops[0],[],{...opts,centered:false,direction:'reverse'});
  const analysis=await rebuild(model);
  assert.equal(model.sketches[0].entities.filter(e=>e.type==='arc').length,2);
  assert.ok(Math.abs(analysis.volume-(200+25*Math.PI)*8)<1e-3);
  assert.ok(Math.abs(analysis.bounds.minZ+8)<1e-4&&Math.abs(analysis.bounds.minX+5)<1e-4);
  // A hole close to an arc must not disappear behind a chord of the display polygon.
  const circle=(x:number,y:number,r:number)=>e('circle',[x,y],[x+r,y]);
  for(const [big,r,x,y] of [[1000,.5,998.15,49],[100,10,89.84,4.41]]){
    const pair=drawingContours([circle(0,0,big),circle(x,y,r)]).loops;
    const inside=interiorLoops(pair,pair[0]);
    assert.equal(inside.holes.length,1);
    const annulus=await rebuild(drawingSolid(pair[0],inside.holes,opts));
    assert.ok(Math.abs(annulus.volume-Math.PI*(big**2-r**2)*opts.distance)<1e-3);
  }
  const plate=e('rectangle',[0,0],[100,80]);
  const clash=drawingContours([plate,circle(20,20,5),circle(29.98,20.5,5)]).loops;
  assert.throws(()=>drawingSolid(clash[0],clash.slice(1),opts),/пересекаются/);
  const slant=drawingContours([e('polyline',[0,0],[1000,0],[1000,500],[0,1000],[0,0]),circle(500,638.23,100)]).loops;
  assert.equal(interiorLoops(slant,slant[0]).conflicts.length,1);
  assert.throws(()=>drawingSolid(slant[0],slant.slice(1),opts),/пересекаются/);
  const ring=[e('arc',[0,0],[100,0],[-100,0]),e('arc',[0,0],[-100,0],[100,0])];
  for(const pieces of [ring,[...ring].reverse()]){
    const pair=drawingContours([...pieces,circle(89.84,4.41,10)]).loops;
    assert.equal(interiorLoops(pair,pair[0]).holes.length,1);
    assert.ok(Math.abs(pair[0].loop.area-10000*Math.PI)<1e-6);
    const crossing=drawingContours([...pieces,circle(89.95,4.41,10)]).loops;
    assert.equal(interiorLoops(crossing,crossing[0]).conflicts.length,1);
  }
  const gap=[e('polyline',[0,0],[20,0],[20,10],[0,10],[0,.01])];
  assert.equal(drawingContours(gap).loops.length,0);
  const fixed=drawingContours(gap,false,true);
  assert.equal(fixed.loops[0].bridges,1);
  assert.ok(Math.abs((await rebuild(drawingSolid(fixed.loops[0],[],opts))).volume-1600)<1e-3);
  assert.equal(drawingContours([e('polyline',[0,0],[20,10],[20,0],[0,10],[0,0])]).loops.length,0);
  const nested=drawingContours([box,hole,e('circle',[65,73],[67,73])]).loops;
  assert.throws(()=>drawingSolid(nested[0],nested.slice(1),opts),/острова/);
  console.log('Drawing to solid PASS · real PlaneGCS + OpenCascade volumes, planes, arcs, gaps, reopen');
}finally{runtime.dispose();}
