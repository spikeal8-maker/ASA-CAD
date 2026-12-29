import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {objectsOf,type Collection,type Item} from '../../src/contracts/objects';
import {connections,routeChoices} from '../../src/web/pathModel';
import {patternOnPath} from '../../src/web/fusion/SelectionPath';
import {defaults,transform} from '../../src/web/fusion/FusionObjectOps';
import {routeOffsets} from '../../src/contracts/patternRoute';
import {regenerate,rigid} from '../../src/contracts/patternInstances';
import {spin} from '../../src/contracts/spatial';
import {box,fixture,near,source} from './reference-fixture';
import {guidedPlate,pathVolume,arc} from './path-pattern-fixture';

const pathFor=(doc:ReturnType<ReturnType<typeof fixture>['doc']>,id:string)=>{
  const path=routeChoices(doc).find(c=>c.piece.id===id)!;
  return {...path,meshId:'',segment:-1};
};

{
  const {doc,run,build,app,save}=fixture(await guidedPlate());
  const get=()=>objectsOf(doc())!,array=()=>get()[1] as Collection;
  const apply=(objects:Item[])=>run({id:'feature.objects',payload:{objects}});
  try{
    const [feed,turn,spline]=doc().constructions!;
    const available=routeChoices({constructions:[
      {...turn,tool:'chain',values:['0 0 0; 0 0 0']},{...spline,hidden:true},feed
    ],sketches:[]});
    assert.deepEqual(available.map(c=>c.piece.id),[feed.id]);
    const connected=connections(routeChoices(doc()),[{id:turn.id,tool:turn.tool,flip:true}]);
    assert.ok(connected.some(c=>c.piece.id===feed.id&&c.piece.flip));
    const start=pathFor(doc(),feed.id);
    const pieces=[turn,spline].map(c=>pathFor(doc(),c.id).piece);
    const p=patternOnPath([get()[1]],start,6,false,true,get(),doc(),pieces,8);
    await apply([get()[0],p]);await build(pathVolume(6));
    const childIds=array().children.map(c=>c.id);
    near(array().children[2].shape!.y,2);
    near(array().children[3].shape!.x,-30-5*Math.cos(6/5));
    near(array().children[3].shape!.y,4+5*Math.sin(6/5));
    await app.replaceDocument(parseCadDocument(save()));
    const before=save();
    for(const cmd of [
      {op:'delete',id:turn.id},
      {op:'edit',item:{...turn,values:['-34 4 11; -30 11 11; -25 4 11']}},
    ] as const){
      const rejected=await app.execute({id:'feature.construction',payload:cmd});
      assert.ok(!rejected.ok);assert.equal(save(),before);
    }
    await run({id:'feature.construction',payload:{op:'edit',item:{...turn,values:[arc(12)]}}});
    await build(pathVolume(6));
    assert.deepEqual(array().children.map(c=>c.id),childIds);
    assert.ok(Math.abs(array().children[3].shape!.x-p.children[3].shape!.x)>.1);
    const changed=save();
    await app.undo();assert.equal(save(),before);await app.redo();assert.equal(save(),changed);
    const malformed=JSON.parse(save());
    malformed.constructions[1].values=[arc(11)];
    assert.throws(()=>parseCadDocument(malformed),/траектор/);
    malformed.constructions.splice(0,1);
    assert.throws(()=>parseCadDocument(JSON.stringify(malformed)),/траектор/);
    const turned=rigid(array(),[-35,-14,11],spin([0,0,1],90),[0,0,0]);
    await apply([get()[0],turned]);await build(pathVolume(6));
    near(array().children[1].shape!.x,-43);near(array().children[1].shape!.y,-14);
    await apply(transform(get(),new Set([array().id]),'FusionMoveCommand',{...defaults,x:-50,copy:true}));
    await build(pathVolume(12));await app.replaceDocument(parseCadDocument(save()));
    await run({id:'feature.construction',payload:{op:'edit',item:{...turn,values:[arc(10)]}}});
    await build(pathVolume(12));
    const clone=get()[2] as Collection;
    for(const [i,c] of clone.children.entries()){
      const a=array().children[i];assert.notEqual(c.id,a.id);
      near(c.shape!.x,a.shape!.x-50);near(c.shape!.y,a.shape!.y);
    }
    console.log('PASS plate: linked line, arc, spline, pitch, source edit, save, reopen, undo, rotated copy, OCC');
  }finally{app.dispose();}
}
{
  const {doc,run,build,app,save}=fixture();
  const group=()=>objectsOf(doc())![0] as Collection;
  try{
    await run(source(box(3,3)));await build(360);
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:120}});
    const circle=doc().sketches[0].entities[0];
    const s=doc().sketches[0];
    assert.equal(routeChoices({sketches:[{...s,support:'face' as typeof s.support},s]})[0].piece.id,circle.id);
    await run({id:'dimension.diameter',payload:{sketchId,entityId:circle.id,value:120}});
    const items=objectsOf(doc())!;
    const linked=patternOnPath(items,pathFor(doc(),circle.id),4,false,true,items,doc());
    await run({id:'feature.objects',payload:{objects:[linked]}});
    await build(1440);
    await app.replaceDocument(parseCadDocument(save()));
    await run({id:'part.dimension.setValue',payload:{dimensionId:doc().dimensions[0].id,value:150}});
    await build(1440);near(group().children[2].shape!.x,-150);
    await app.replaceDocument(parseCadDocument(save()));
    await build(1440);near(group().children[2].shape!.x,-150);
    const p=group().pattern!;
    assert.ok(p.kind==='positions'&&p.route);
    assert.throws(()=>routeOffsets(doc(),p.route!,4,500),/шаг/);
    const before=save();
    assert.ok(!(await app.execute({id:'sketch.entity.delete',payload:{sketchId,entityId:circle.id}})).ok);
    assert.equal(save(),before);
    const broken=regenerate(group(),{...p,spacing:500});
    assert.ok(!(await app.execute({id:'feature.objects',payload:{objects:[broken]}})).ok);
    assert.equal(save(),before);
    console.log('PASS sketch driver Ø120→150 via PlaneGCS, dangling and pitch guards');
  }finally{app.dispose();}
}
