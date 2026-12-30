import assert from 'node:assert/strict';
import {parseCadDocument,type CadFeatureId,type CadSketchId} from '../../src';
import {box,fixture,source} from './reference-fixture';
import {objectsOf} from '../../src/contracts/objects';
import {historySnapshot} from '../../src/web/fusion/HistorySnapshot';

for(const kind of ['counterbore','countersink'] as const){
  const {run,doc,app,save,build,pick}=fixture();
  try{
    await run(source(box(60,12)));
    await build(28800);
    const support=await app.captureReference(pick([0,0,12],'face'));
    const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    for(const x of [-14,14])await run({id:'sketch.circle',payload:{sketchId,center:[x,0],diameter:6}});
    await run({id:'sketch.finish',payload:{sketchId}});
    const hole=kind==='counterbore'?{kind,diameter:10,depth:2}:{kind,diameter:10,angle:90};
    const featureId=await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all',anchor:'support',hole}}) as CadFeatureId;
    const volume=(r:number)=>28800-2*Math.PI*(9*12+(kind==='counterbore'?2*(r*r-9):(r-3)*((r*r+r*3+9)/3-9)));
    await build(volume(5));
    const edit=(diameter:number)=>({id:'feature.editParameter' as const,payload:{featureId,values:{'hole.diameter':diameter}}});
    await run(edit(12));
    await build(volume(6));
    const snapshot=save();
    const invalid=await app.execute(edit(29));
    assert.equal(invalid.ok,false);
    assert.match(invalid.error!.message,/пересекаются/);
    assert.equal(save(),snapshot);
    for(const step of [1,2]){
      const copy=fixture(historySnapshot(doc(),step));
      try{await copy.build(step===1?28800:volume(6));}finally{copy.app.dispose();}
    }
    const reopened=fixture(parseCadDocument(snapshot));
    try{await reopened.build(volume(6));}finally{reopened.app.dispose();}
    assert.equal(save(),snapshot);
  }finally{app.dispose();}
}
console.log('PASS history snapshot, two adjustable bores and sinks, no intersecting entries');

{
  const {run,doc,app,save,build}=fixture();
  try{
    await run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
    await build(24000);
    const side=box(4,5);
    side.planeSupport=doc().features[0].id;
    side.z=5;
    Object.assign(side.shape,{y:20,length:4,basis:[[1,0,0],[0,0,-1],[0,1,0]]});
    await run(source(side));
    await build(24080);
    const [x,y]=doc().dimensions;
    const formulas=[{id:x.id,name:'Ширина',expression:''},{id:y.id,name:'длина',expression:'(ширина + 0,0) / 2'}];
    const command={id:'part.dimension.setValue' as const,payload:{dimensionId:y.id,value:30,formulas}};
    await run(command);
    await build(18080);
    assert.equal(objectsOf(doc())?.[0].shape?.y,15);
    const initial=save();
    assert.equal((await app.undo()).ok,true);
    await build(24080);
    assert.equal(objectsOf(doc())?.[0].shape?.y,20);
    assert.equal((await app.redo()).ok,true);
    await build(18080);
    assert.equal(save(),initial);
    for(const expression of ['длина+10','4/0','пусто+1','-1']){
      const failed=await app.execute({...command,payload:{...command.payload,formulas:[{...formulas[0],expression},formulas[1]]}});
      assert.equal(failed.ok,false);
      assert.equal(save(),initial);
    }
    const reopened=fixture(parseCadDocument(initial));
    try{
      await reopened.run({id:'part.dimension.setValue',payload:{dimensionId:x.id,value:80}});
      await reopened.build(32080);
      assert.equal(objectsOf(reopened.doc())?.[0].shape?.y,20);
      assert.equal(reopened.doc().dimensions.find(d=>d.id===y.id)?.value,40);
      const frozen=reopened.save();
      const failed=await reopened.app.execute({id:'part.dimension.setValue',payload:{dimensionId:y.id,value:12}});
      assert.equal(failed.ok,false);
      assert.equal(reopened.save(),frozen);
    }finally{reopened.app.dispose();}
  }finally{app.dispose();}
}
console.log('PASS formulas: rebuild, undo, redo, cycle, invalid inputs, reopen and edit from another tool');
