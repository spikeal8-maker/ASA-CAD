import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {commitPartEdit,commitSourceObjects} from '../../src/application/CommitSourceObjects';
import {operationFields} from '../../src/contracts/operationFields';
import {box,fixture,near,source} from './reference-fixture';

const commit=(f:ReturnType<typeof fixture>,values:Record<string,number>)=>commitPartEdit(f.app,f.doc(),{
  id:'feature.editParameter',payload:{featureId:f.doc().features.at(-1)!.id,values},
});
for(const op of ['fillet','chamfer','draft','shell','face-prism']){
  const f=fixture();
  const {app,doc,save,run,build,pick}=f;
  try{
    await run(source(box()));
    await build(24000);
    const target=op==='shell'?pick([0,0,10],'face'):op==='draft'||op==='face-prism'?
      pick([30,0,5],'face'):pick([0,-20,10]);
    const created=await app.executeReferenced([target],references=>{
      if(op==='fillet')return {id:'feature.fillet',payload:{radius:2,references}};
      if(op==='chamfer')return {id:'feature.chamfer',payload:{distance:2,references}};
      if(op==='draft')return {id:'feature.draft',payload:{angle:2,plane:'XY',references}};
      if(op==='shell')return {id:'feature.shell',payload:{thickness:2,references}};
      return {id:'feature.facePrism',payload:{offset:2,references}};
    });
    assert.ok(created.ok,created.error?.message);
    await build();
    const [field]=operationFields(doc().features[1]);
    near(field.value,2);
    const before=save(),owner=doc();
    for(const invalid of [{sketchId:3},{[field.key]:0},{[field.key]:NaN},{[field.key]:Infinity}]){
      await assert.rejects(commit(f,invalid));
      assert.equal(save(),before);
      assert.equal(doc(),owner);
    }
    const value=op==='face-prism'?-3:3;
    assert.ok(await commit(f,{[field.key]:value}));
    const after=save();
    assert.notEqual(after,before);
    const volume=24000-(op==='fillet'?540*(1-Math.PI/4):op==='chamfer'?270:
      op==='draft'?2000*Math.tan(Math.PI/60):op==='shell'?54*34*7:1200);
    near(app.getModelVolume()!,volume);
    await commit(f,{[field.key]:value}); // no redundant undo frame
    assert.ok((await app.undo()).ok);
    assert.equal(save(),before);
    assert.ok((await app.redo()).ok);
    assert.equal(save(),after);
    const second=fixture(parseCadDocument(after));
    try{
      await second.build(volume);
      if(op==='fillet'){
        await assert.rejects(commit(second,{radius:200}));
        assert.equal(second.save(),after);
        near(second.app.getModelVolume()!,volume);
        assert.ok(await commitSourceObjects(second.app,second.doc(),[box(70)]));
        near(second.app.getModelVolume()!,volume*7/6);
      }
    }finally{second.app.dispose();}
    console.log('PASS edit, undo, reopen',op,volume);
  }finally{app.dispose();}
}

for(const variant of ['counterbore','countersink'] as const){
  const f=fixture();
  const {app,save,run,build,pick}=f;
  try{
    await run(source(box()));
    await build();
    const support=await app.captureReference(pick([0,0,10],'face'));
    const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:8}});
    await run({id:'sketch.finish',payload:{sketchId}});
    const bore=variant==='counterbore';
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all',anchor:'support',
      hole:bore?{kind:variant,diameter:10,depth:1}:{kind:variant,diameter:10,angle:100}}});
    await build();
    const initial=save();
    await assert.rejects(commit(f,{'hole.diameter':6}));
    await assert.rejects(commit(f,{'profile.diameter':15,'hole.diameter':12}));
    assert.equal(initial,save());
    assert.ok(await commit(f,{'hole.diameter':12,[bore?'hole.depth':'hole.angle']:bore?2:90}));
    const volume=24000-Math.PI*(160+(bore?40:2*((36+24+16)/3-16)));
    near(app.getModelVolume()!,volume);
    const reopened=fixture(parseCadDocument(save()));
    try{
      await reopened.build(volume);
      assert.ok(await commit(reopened,{'profile.diameter':6}));
      const driver=reopened.doc().dimensions[0].id;
      assert.ok(await commit(reopened,{'profile.diameter':8}));
      assert.equal(reopened.doc().dimensions.length,1);
      assert.equal(reopened.doc().dimensions[0].id,driver);
      near(reopened.app.getModelVolume()!,volume);
      await reopened.run({id:'part.dimension.setValue',payload:{dimensionId:driver,value:5}});
      await reopened.build();
      assert.ok(await commit(reopened,{'hole.diameter':6}));
      const shoulder=bore?2*(9-6.25):.5*((9+7.5+6.25)/3-6.25);
      near(reopened.app.getModelVolume()!,24000-Math.PI*(62.5+shoulder));
      const snapshot=reopened.save();
      await assert.rejects(commit(reopened,{'hole.diameter':4}));
      assert.equal(reopened.save(),snapshot);
    }finally{reopened.app.dispose();}
    console.log('PASS edit and reopen',variant,volume);
  }finally{app.dispose();}
}
