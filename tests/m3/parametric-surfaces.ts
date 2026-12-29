import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseCadDocument} from '../../src';
import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import {writeSurfaceStep} from '../../src/runtime/OpenCascadeSheet';
import {construct,constructionTools} from '../../src/contracts/construction';
import {initialValues,canSmooth,readSurface,splineStep} from '../../src/contracts/construction/parametric';
import {editedValues,history,type SurfaceEdit} from '../../src/contracts/construction/surfaceHistory';
import {length,sub,type V} from '../../src/contracts/construction/geometry';
import {supportsSurface,surfaceCurves} from '../../src/contracts/construction/surfaceCurves';
import {box,fixture,near,source} from './reference-fixture';
import {testSeam} from './surface-seam';

const model=fixture();
const {run,build,doc,app,save,view}=model;
const loft=(...rows:string[])=>({tool:'lofted',values:[...rows,'@uv1','0.035']});
const sample=loft('-10 -18 15; -10 -10 18; -10 0 21; -10 10 18; -10 18 15',
  '14 -18 0; 14 -10 8; 14 0 13; 14 10 8; 14 18 0','39 -18 0; 39 -10 2; 39 0 4; 39 10 2; 39 18 0');
const initial=construct(sample.tool,sample.values).surface!;
const checkPoint=(a:V,b:V)=>assert.ok(length(sub(a,b))<1e-6,a+' ≠ '+b);
const readStep=(oc:any,data:Uint8Array,probe?:(u:number,v:number)=>V)=>{
  assert.match(new TextDecoder().decode(data),/B_SPLINE_SURFACE_WITH_KNOTS/);
  const path='check-surface.stp';
  oc.FS.writeFile(path,data);
  try{
    return withWasmScope(scope=>{
      const reader=scope.keep(new oc.STEPControl_Reader_1());
      assert.equal(reader.ReadFile(path),oc.IFSelect_ReturnStatus.IFSelect_RetDone);
      assert.equal(reader.TransferRoots(scope.keep(new oc.Message_ProgressRange_1())),1);
      const shape=scope.keep(reader.OneShape());
      assert.ok(scope.keep(new oc.BRepCheck_Analyzer(shape,true,false)).IsValid_2());
      const kinds=oc.TopAbs_ShapeEnum;
      const ex=scope.keep(new oc.TopExp_Explorer_2(shape,kinds.TopAbs_FACE,kinds.TopAbs_SHAPE));
      assert.ok(ex.More());
      const face=scope.keep(oc.TopoDS.Face_1(scope.keep(ex.Current())));
      ex.Next();assert.ok(!ex.More());
      const surface=scope.keep(oc.BRep_Tool.Surface_2(face)).get();
      if(probe)for(const u of [0,.121,.4,.5,.677,.99,1])for(const v of [.05,.2,.5,.823,1]){
        const p=scope.keep(surface.Value(u,v));
        checkPoint([p.X(),p.Y(),p.Z()],probe(u,v));
      }
      const props=scope.keep(new oc.GProp_GProps_1());
      oc.BRepGProp.SurfaceProperties_2(shape,props,1e-9,false);
      return props.Mass() as number;
    });
  }finally{oc.FS.unlink(path);}
};

try{
  await run(source(box(60,4)));
  await build(9600);
  const {oc}=view();
  const evaluator=readSurface(sample.tool,sample.values).surface;
  for(const [tool,d] of Object.entries(constructionTools)){
    if(!canSmooth(tool))continue;
    const defaults=d.fields.map(f=>f[2]),values=initialValues(tool,defaults);
    assert.ok(!construct(tool,defaults).surface,'legacy shape changed');
    assert.ok(!supportsSurface({tool,values:defaults}));
    const m=construct(tool,values).surface!;
    assert.ok(m.area>0&&m.maxResidual<1e-7&&m.maxSag<=m.tolerance,tool);
    if(splineStep(tool)){
      const step=writeSurfaceStep(oc,tool,values);
      assert.ok(readStep(oc,step,readSurface(tool,values).surface.at)>0);
    }
  }
  const exact=readStep(oc,writeSurfaceStep(oc,sample.tool,sample.values),evaluator.at);
  assert.ok(Math.abs(initial.area/exact-1)<.001);
  const fine=construct(sample.tool,[...sample.values.slice(0,-1),'0.005']).surface!;
  assert.ok(fine.maxSag<initial.maxSag&&Math.abs(fine.area-exact)<Math.abs(initial.area-exact));
  for(const screen of ['desktop','phone'])if(process.env.ASA_SURFACE_PROOF){
    const data=readFileSync(join(process.env.ASA_SURFACE_PROOF,screen+'-spline.step'));
    near(readStep(oc,data,evaluator.at),exact);
  }
  console.log('PASS OCC STEP round trip, 35 off-grid and knot probes per sheet, support area',exact,'mm²');
  const mixed=loft('0 0 0; 10 0 3; 30 0 2','0 10 1; 8 10 8; 15 10 6; 30 10 2','0 20 1; 30 20 3');
  assert.ok(readStep(oc,writeSurfaceStep(oc,mixed.tool,mixed.values),readSurface(mixed.tool,mixed.values).surface.at)>0);
  const operations:SurfaceEdit[]=[
    {kind:'cutSheet',axis:'u',amount:.4,end:false},{kind:'extended',axis:'v',amount:.25,end:true},{kind:'reverse'},
  ];
  const revised=editedValues(sample.values,operations);
  const edited=readSurface(sample.tool,revised).surface;
  checkPoint(edited.at(.5,.4),evaluator.at(.2,.5));
  assert.ok(readStep(oc,writeSurfaceStep(oc,sample.tool,revised),edited.at)>0);
  const conic=editedValues(initialValues('conicSheet',constructionTools.conicSheet.fields.map(f=>f[2])),
    [{kind:'cutSheet',axis:'v',end:true,amount:.15},...operations]);
  const arc=writeSurfaceStep(oc,'conicSheet',conic);
  assert.match(new TextDecoder().decode(arc),/RATIONAL_B_SPLINE_SURFACE/);
  assert.ok(readStep(oc,arc,readSurface('conicSheet',conic).surface.at)>0);
  const planar=loft('0 0 0; 10 0 0','0 5 0; 10 5 0');
  const lifted=editedValues(planar.values,[...operations,{kind:'parallelSheet',amount:3}]);
  const offset=editedValues(sample.values,[{kind:'parallelSheet',amount:2}]);
  const savedOffset=writeSurfaceStep(oc,sample.tool,offset);
  assert.match(new TextDecoder().decode(savedOffset),/OFFSET_SURFACE/);
  assert.ok(readStep(oc,savedOffset,readSurface(sample.tool,offset).surface.at)>0);
  const processed=editedValues(sample.values.map(s=>s.replace('14 0 13','14 0 22')),[{kind:'cutSheet',axis:'v',amount:.43,end:false},
    {kind:'extended',axis:'u',amount:.14,end:false},{kind:'reverse'},{kind:'parallelSheet',amount:3}]);
  const result=writeSurfaceStep(oc,sample.tool,processed);
  assert.ok(readStep(oc,result,readSurface(sample.tool,processed).surface.at)>0);
  if(process.env.ASA_SURFACE_PROOF){
    for(const device of ['desktop','phone']){
      const step=readFileSync(join(process.env.ASA_SURFACE_PROOF,device+'-offset.step'));
      const area=readStep(oc,step,readSurface(sample.tool,processed).surface.at);
      console.log('PASS',device,'offset STEP after split, extension, reverse, edited distance',area,'mm²');
    }
  }
  checkPoint(readSurface(planar.tool,lifted).surface.at(.25,1),[3,6.25,-3]);
  assert.throws(()=>editedValues(lifted,[...history(lifted),{kind:'parallelSheet',amount:1}]));
  const ring=loft('10 0 0; 0 10 0; -10 0 0; 0 -10 0; 10 0 0','5 0 12; 0 5 12; -5 0 12; 0 -5 12; 5 0 12');
  const cylinder=readSurface(ring.tool,ring.values).surface;
  checkPoint(cylinder.at(0,.35),cylinder.at(1,.35));
  const [cut]=surfaceCurves(ring,{kind:'intersect',origin:[0,0,6],normal:[0,0,1]});
  checkPoint(cut[0],cut.at(-1)!);
  assert.throws(()=>surfaceCurves(ring,{kind:'project',points:[[0,0,6]],direction:[0,1,0]}),/равноудалены/);
  near(construct('patch',['0 0 0; 10 0 0; 10 20 0; 0 20 0','@uv1','0.03']).surface!.area,200);
  assert.throws(()=>construct('fromCloud',['0 0 0; 1 1 1; 1 0 3; 1 1 2','@uv1','0.1']),/повторяющиеся/);
  const [iso]=surfaceCurves(sample,{kind:'iso',axis:'u',parameter:.5});
  checkPoint(iso[iso.length>>1],[14,0,13]);
  const [section]=surfaceCurves(sample,{kind:'intersect',origin:[14,0,0],normal:[1,0,0]});
  assert.ok(section.length>20&&section.every(p=>Math.abs(p[0]-14)<1e-6));
  const [hit]=surfaceCurves(sample,{kind:'project',points:[[14,0,100]],direction:[0,0,1]});
  checkPoint(hit[0],[14,0,13]);
  assert.throws(()=>surfaceCurves(sample,{kind:'project',points:[[100,80,40]],direction:[0,0,1]}),/вне/);
  console.log('PASS unequal sections, closed seam, cloud checks, analytic iso, section and projection');
  await run({id:'feature.construction',payload:{op:'create',name:'Обтекатель',...sample}});
  const sheet=doc().constructions![0],before=save();
  const modified=sheet.values.map(s=>s.replace('14 0 13','14 0 22'));
  await run({id:'feature.construction',payload:{op:'edit',item:{...sheet,values:modified}}});
  const after=save();
  assert.ok((await app.undo()).ok);
  assert.deepEqual(doc().constructions![0].values,sample.values);
  assert.ok((await app.redo()).ok);
  for(const [data,z] of [[before,13],[after,22]] as const){
    await app.replaceDocument(parseCadDocument(data));await build(9600);
    const item=doc().constructions![0];
    checkPoint(readSurface(item.tool,item.values).surface.at(.5,.5),[14,0,z]);
  }
  console.log('PASS sheet edit, undo/redo, save/reopen with original solid intact');
  await run({id:'feature.construction',payload:{op:'splitSurface',id:sheet.id,axis:'v',parameter:.43}});
  const sides=doc().constructions!;
  assert.equal(sides.length,2);
  assert.equal(sides[0].id,sheet.id);
  assert.notEqual(sides[0].id,sides[1].id);
  const [a,b]=sides.map(o=>readSurface(o.tool,o.values).surface);
  for(const u of [0,.14,.5,.75,1])checkPoint(a.at(u,1),b.at(u,0));
  const split=save();
  assert.ok((await app.undo()).ok);
  assert.equal(doc().constructions!.length,1);
  assert.ok((await app.redo()).ok);
  await app.replaceDocument(parseCadDocument(split));await build(9600);
  assert.equal(doc().constructions!.length,2);
  await testSeam(model,readStep(oc,writeSurfaceStep(oc,sheet.tool,modified)));
  console.log('PASS trim, tangent extension, offset, reverse and two persistent sides of a UV split');
}finally{app.dispose();}
