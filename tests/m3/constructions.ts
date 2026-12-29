import assert from 'node:assert/strict';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {parseCadDocument,type CadSketchId,type CadStableReferenceId} from '../../src';
import {actionId,makesBody,construct,constructionTools,nativeConstructions} from '../../src/contracts/construction';
import {kompasGeometryId} from '../../src/web/kompas/kompasGeometryBindings';
import {resolveSketchWorkplaneProjection} from '../../src/web/viewport/SketchWorkplaneProjection';
import {fixture,near} from './reference-fixture';
import registry from '../../spec/ui/command-registry.v1.json';

const {app,doc,save,run,build,core}=fixture();
try{
  for(const [tool,d] of Object.entries(constructionTools)){
    assert.equal(kompasGeometryId(d.title),actionId(tool));
    assert.ok(registry.commands.some(r=>r.id===actionId(tool)&&r.status==='implemented'));
    if(d.native)assert.equal(nativeConstructions[d.native],actionId(tool));
    const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGP4z7DoPwgDABcHBUGpRb7eAAAAAElFTkSuQmCC';
    const values=d.fields.map(field=>field[2]||(field[0]==='Изображение'?png:'[[[0,0,0],[0,2,0],[2,2,0]]]'));
    if(tool==='canvas'||tool==='decal'){
      const g=construct(tool,values);
      assert.equal(g.image?.href,png);
      assert.equal(g.image?.decal,tool==='decal');
      assert.deepEqual(g.image?.corners[0],[-12,6,0]);
      for(const src of ['https://example.invalid/a.png','data:image/svg+xml,<svg/>',png.slice(0,-20),png+'AAA'])
        assert.throws(()=>construct(tool,[src,...values.slice(1)]));
    }
    if(makesBody(tool))continue;
    const id=await run({id:'feature.construction',payload:{op:'create',tool,values,name:d.title}}) as CadStableReferenceId;
    assert.equal(doc().constructions?.at(-1)?.id,id);
    const copy=parseCadDocument(save());
    assert.ok(copy.kind==='part');
    const item=copy.constructions!.at(-1)!;
    assert.deepEqual(construct(item.tool,item.values),construct(tool,values));
    const before=save();
    assert.equal((await app.execute({id:'feature.construction',payload:{op:'edit',item:{...item,values:['']}}})).ok,false);
    assert.equal(save(),before);
    await run({id:'feature.construction',payload:{op:'delete',id}});
    assert.equal(doc().constructions,undefined);
  }
  console.log('PASS',Object.keys(constructionTools).filter(k=>!makesBody(k)).length,'construction commands, round trip, invalid changes and deletion');
  const id=await run({id:'feature.construction',payload:{op:'create',tool:'plane',values:['0 0 0; 0 0 1','12'],name:'Опора'}}) as CadStableReferenceId;
  const sketchId=await run({id:'feature.construction',payload:{op:'sketch',id}}) as CadSketchId;
  await run({id:'sketch.rectangle',payload:{sketchId,origin:[0,0],width:12,height:8}});
  await run({id:'sketch.finish',payload:{sketchId}});
  await run({id:'feature.extrude',payload:{sketchId,distance:5}});
  const check=async(z:number)=>{
    await build(12*8*5);
    const projection=resolveSketchWorkplaneProjection(id,doc());
    assert.ok(projection.modelContextReady);
    near(projection.origin[2],z);
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
    const sizes=construct('dimensions',['8'],model);
    assert.deepEqual(sizes.labels!.map(l=>l[1]),['12','8','5']);
    near(sizes.paths[0][0][2],z);
    assert.equal(construct('outlineBody',['0 0 1'],model).paths.length,4);
    near(core.getLastAnalysis()!.bounds.minZ,z);
    near(core.getLastAnalysis()!.bounds.maxZ,z+5);
  };
  await check(12);
  await app.replaceDocument(parseCadDocument(save()));
  await check(12);
  await run({id:'feature.construction',payload:{op:'edit',item:{...doc().constructions![0],values:['0 0 0; 0 0 1','19']}}});
  await check(19);
  assert.ok((await app.undo()).ok);await check(12);
  assert.ok((await app.redo()).ok);await check(19);
  const ref=doc().stableReferences[0];
  const pub=resolveSketchWorkplaneProjection(id,{stableReferences:[{...ref,semanticRole:'geometry'}]});
  assert.ok(pub.modelContextReady);near(pub.origin[2],19);
  const old=save();
  assert.equal((await app.execute({id:'feature.construction',payload:{op:'delete',id}})).ok,false);
  assert.equal(save(),old);
  const local=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  const point=await run({id:'sketch.circle',payload:{sketchId:local,center:[0,0],diameter:10}});
  const values=constructionTools.label.fields.map(field=>field[2]);
  await run({id:'feature.construction',payload:{op:'create',tool:'label',sketchId:local,values,name:'Надпись'}});
  await run({id:'sketch.entity.delete',payload:{sketchId:local,entityId:point as import('../../src/contracts/ids').CadSketchEntityId}});
  const persisted=save();
  const opened=parseCadDocument(persisted);
  assert.ok(opened.kind==='part'&&opened.constructions?.at(-1)?.sketchId===local);
  assert.equal(opened.sketches.at(-1)?.entities.length,0);
  opened.sketches.pop();
  assert.throws(()=>parseCadDocument(JSON.stringify(opened)),/с эскизом/);
  console.log('PASS annotation retains empty sketch after deleting last entity, orphan rejected');
  assert.throws(()=>construct('three',['0 0 0','1 0 0','2 0 0']));
  assert.throws(()=>construct('twoEdges',['0 0 0; 1 0 0','0 0 5; 0 1 5']));
  assert.throws(()=>construct('crossing',['0 0 0; 1 0 0','0 0 5; 0 1 5']));
  assert.throws(()=>construct('constructor',['1']));
  assert.throws(()=>construct('frame',['0 0 0','0 0 1','0 0 1']));
  assert.deepEqual(construct('triple',['1 0 0; 1 0 0','0 2 0; 0 1 0','0 0 3; 0 0 1']).points,[[1,2,3]]);
  assert.equal(construct('diameter',['0 0 0; 3 4 0']).labels?.[0][1],'Ø10');
  assert.equal(construct('linear',['0 0 0; 3 4 12','5']).labels?.[0][1],'13');
  console.log('PASS sketch on construction plane, OCC solid moves Z12 → 19, undo/redo, protected reference');
}finally{app.dispose();}
