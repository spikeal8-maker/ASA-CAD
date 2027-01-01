import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {operationPreview} from '../../src/application/OperationPreview';
import {planHistoryMove} from '../../src/contracts/featureHistory';
import {boss} from './dependent-history-sample';
import {fixture} from './reference-fixture';

// The blind hole belongs to the boss. The independent through hole can
// precede the pair, but must not be allowed to disappear into a later pad.
for(const conflict of [false,true]){
  const t=fixture(),{doc,run,build,save,app,pick}=t;
  try{
    await run({id:'feature.box',payload:{sizeX:96,sizeY:48,sizeZ:8}});
    await run(boss(-24,24,20));await build();
    const support=await app.captureReference(pick([-24,0,20],'face'));
    const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[-24,0],diameter:8}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'blind',distance:6,anchor:'support'}});
    await build(42624-96*Math.PI);
    await run({id:'feature.primitive',payload:{
      kind:'cylinder',cut:true,x:conflict?-17:24,y:0,width:4,length:4,height:24,angle:0,wall:1,
    }});
    const volume=42624-(96+(conflict?80:32))*Math.PI;
    await build(volume);
    const before=save(),[,parent,blind]=doc().features.map(f=>f.id);
    const plan=planHistoryMove(doc(),parent,'down');
    assert.ok(plan.ok&&plan.review);
    assert.deepEqual(plan.dependentIds,[blind]);
    const edit={op:'down' as const,featureId:parent};
    const apply=()=>commitPartEdit(app,doc(),{id:'feature.history',payload:edit});
    if(conflict){
      await assert.rejects(operationPreview(doc(),edit,t.runtime));
      await assert.rejects(apply());
    }else{
      const preview=await operationPreview(doc(),edit,t.runtime);
      assert.equal(save(),before);
      assert.ok(await apply());
      assert.deepEqual(doc(),preview);
      await app.replaceDocument(parseCadDocument(save()));await build(volume);
      assert.ok(await commitPartEdit(app,doc(),{id:'feature.history',payload:{op:'up',featureId:parent}}));
    }
    assert.equal(save(),before);await build(volume);
    console.log('PASS mixed addition, blind child, through bore, conflict:',conflict);
  }finally{app.dispose();}
}
