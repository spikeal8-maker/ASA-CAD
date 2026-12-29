import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {projectedCurves} from '../../src/application/ProjectedCurves';
import {projectSketch} from '../../src/application/SketchProjection';
import {projectionBox} from '../../src/application/ProjectionRefresh';
import {originPlaneFrame} from '../../src/contracts/sketchWorkplane';
import type {Block,Collection} from '../../src/contracts/objects';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {fixture} from './reference-fixture';

const mode='sketch.include',xy=originPlaneFrame('XY');
const island=(id:string,x:number,y:number):Block=>({id,name:id,color:'#337799',z:0,
  shape:{kind:'box',width:1,length:1,height:1,x:x+.5,y:y+.5,angle:0,wall:1,cut:false}});

// A single OCC compound. In the first two cases the outer islands keep
// the bounding box unchanged. The last case removes an extreme instead.
async function test(x:number,y:number,analytic:boolean,extreme=false){
  const source=(action:'create'|'reverse'|'remove'|'translate'|'movePicked',replacement?:number)=>{
    const children=[extreme?island('first',6,0):island('first',-50,-50),
      island('nearby',x,y),extreme?island('last',9,0):island('last',49,49)];
    if(action!=='remove')children.push(island('picked',action==='movePicked'?12:0,0));
    if(replacement!==undefined)children.push(island('replacement',replacement,0));
    if(action==='reverse')children.reverse();
    if(action==='translate')for(const c of children)c.shape.x+=3;
    const item:Collection={id:'islands',name:'Островки',color:'#227799',mode:'union',children};
    return {id:'feature.objects' as const,payload:{objects:[item]}};
  };
  const draft=fixture();
  try{
    await draft.run(source('create'));await draft.build(4);
    const model=new OpenCascadePartRenderAdapter(draft.core).getRenderModel(draft.doc())!;
    assert.deepEqual(model.meshes.map(m=>m.meshId),['islands']);
    const sketchId=await draft.run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const outlines=projectSketch(mode,model,xy);
    const input={sketchId,mode,points:[],outlines,construction:true} as const;
    const picked=projectedCurves(input,model,xy,0).filter(e=>e.type==='line'&&(extreme?
      e.data.from[0]===0&&e.data.to[0]===0:
      e.data.from[1]===1&&e.data.to[1]===1&&e.data.from[0]+e.data.to[0]===1));
    assert.equal(picked.length,1);
    const projection={owner:draft.doc().features[0].id,option:false,analytic,
      mesh:'islands',subset:true,box:projectionBox(outlines)};
    assert.deepEqual(projection.box,extreme?[0,0,10,1]:[-50,-50,50,50]);
    await draft.run({id:'sketch.shape',payload:{...input,projection,projectedCurves:picked}});
    // Reopen one older project without the optional topology signature.
    const snapshot=JSON.parse(draft.save()) as ReturnType<typeof draft.doc>;
    if(!analytic)delete snapshot.sketches[0].projections![0].edgeCounts;
    const original=JSON.stringify(snapshot);
    const {app,save,build,run,doc}=fixture(parseCadDocument(original) as ReturnType<typeof draft.doc>);
    try{
      await build(4);
      const sketch=()=>doc().sketches[0];
      const edge=structuredClone(sketch().entities[0]);
      const link=sketch().projections![0];
      assert.deepEqual(link.outputs,[edge.id]);
      assert.equal(link.mesh,'islands');
      assert.equal(save(),original);

      // Changing the tessellation order cannot change the selected endpoints
      // or their ID. Leave a redo frame pending for the rejected operation.
      await run(source('reverse'));
      assert.deepEqual(sketch().entities,[edge]);
      const reversed=save();
      assert.notEqual(reversed,original);
      assert.ok((await app.undo()).ok);
      assert.equal(save(),original);

      // The former left edge and the surviving edge at X=3 both map to
      // normalized X=0. Adding another cube at X=100 preserves the counts,
      // and X=12 even preserves the entire normalized set of coordinates.
      const attempts=[source('remove')];
      if(extreme)attempts.push(source('remove',100),source('remove',12),source('movePicked'));
      for(const [index,attempt] of attempts.entries()){
        const rejected=await app.execute(attempt);
        assert.equal(rejected.ok,false,'Attempt '+index+' transferred '+JSON.stringify(edge)+' to '+
          JSON.stringify(sketch().entities[0]));
        assert.ok(rejected.error?.message);
        assert.equal(save(),original);
        assert.deepEqual(sketch().entities,[edge]);
      }
      await build(4);
      assert.equal(save(),original);
      assert.ok((await app.redo()).ok);
      assert.equal(save(),reversed);
      if(extreme){
        // The same final coordinates as the X=12 substitution, this time
        // produced by translating every original island with its own ID.
        await run(source('translate'));
        const moved=sketch().entities[0];
        assert.ok(moved.id===edge.id&&moved.type==='line'&&moved.data.from[0]===3&&moved.data.to[0]===3);
        assert.ok((await app.undo()).ok);
        assert.equal(save(),reversed);
      }

      // Detachment keeps the original curve and permits removing its source.
      await run({id:'sketch.shape',payload:{sketchId,mode,points:[],detachProjection:link.id}});
      await run(source('remove'));await build(3);
      assert.deepEqual(sketch().entities,[edge]);
      console.log('PASS pinned sketch.include',extreme?'extreme':'nearby',x,y,'unchanged project, redo, explicit detach');
    }finally{app.dispose();}
  }finally{draft.app.dispose();}
}

await test(3,0,true);   // The former nearest match was perpendicular.
await test(0,1.1,false); // The next horizontal edge is only 0.1 mm away.
await test(3,0,true,true);

// Keep the IDs, their sorted order and the number of projected edges.
// One island leaves the XY plane while another enters. Moving every member
// by -2 along Z even preserves all distances between their centres.
for(const [start,end] of [
  [[0,0,0,0,2],[-2,0,0,0,0]],
  [[0,2,4,6],[-2,0,2,4]],
]){
  const source=(after:boolean)=>({
    id:'feature.objects' as const,payload:{objects:[{
      id:'stack',name:'Уровни',color:'#227799',mode:'union' as const,
      children:(after?end:start).map((z,i)=>({...island('level_'+i,i*3,0),z})),
    }]},
  });
  const {app,save,doc,run,build,core}=fixture();
  try{
    await run(source(false));await build(start.length);
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const outlines=projectSketch(mode,model,xy);
    const input={sketchId,mode,points:[],outlines,construction:true} as const;
    const pick=projectedCurves(input,model,xy,0).filter(e=>e.type==='line'&&e.data.from[0]===0&&e.data.to[0]===0);
    assert.equal(pick.length,1);
    const projection={owner:doc().features[0].id,option:false,analytic:true,
      mesh:'stack',subset:true,box:projectionBox(outlines)};
    await run({id:'sketch.shape',payload:{...input,projection,projectedCurves:pick}});
    const before=save();
    await app.replaceDocument(parseCadDocument(before));await build(start.length);
    const refused=await app.execute(source(true));
    assert.equal(refused.ok,false);
    assert.equal(save(),before);
    console.log('PASS projection preserved on rejection with identical IDs and edge count, Z',start,'→',end);
  }finally{app.dispose();}
}
