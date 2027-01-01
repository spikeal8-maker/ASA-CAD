import assert from 'node:assert/strict';
import {parseCadDocument,type CadPartDocument,type CadSketchId} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {construct,type CanvasTrace} from '../../src/contracts/construction';
import {originPlaneFrame,planeFramePoint} from '../../src/contracts/sketchWorkplane';
import {outline} from '../../src/web/construction/traceOutline';
import {initialPose,calibrate,traceValues} from '../../src/web/construction/TracePose';
import {fixture,near} from './reference-fixture';

const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGP4z7DoPwgDABcHBUGpRb7eAAAAAElFTkSuQmCC';
const pixels=new Uint8ClampedArray(128*64*4);
for(let i=0;i<128*64;i++){
  const x=i%128,y=i>>7;
  if((x>=32&&x<96&&y>=16&&y<48&&!(x>=64&&y<32))||x>=96&&y>=48)
    pixels.set([32,94,179,255],i*4);
}
assert.throws(()=>outline(pixels,128,64,[0,0],32),/закрашенную/);
const points=outline(pixels,128,64,[.35,.35],32);
assert.deepEqual(points,[[.25,.25],[.5,.25],[.5,.5],[.75,.5],[.75,.75],[.25,.75]]);
const raw=[png,'0 0 0; 0 0 1','20','90','65'];
const pose=calibrate(initialPose(raw),[[.25,.5],[.75,.5]],.5,40);
near(pose.width,80);near(pose.center[0],0);near(pose.center[1],15);
assert.throws(()=>calibrate(pose,[[0,0],[0,0]],1,10));
const values=traceValues(raw,pose);
const request:CanvasTrace={op:'trace',name:'Обводка',values,points,smooth:false,closed:true,height:4};

for(const support of ['XY','XZ','YZ','offset'] as const){
  const t=fixture();
  try{
    const original=t.save();
    const [center,n]=support==='offset'?[[7,9,13],[1,1,1]]:[originPlaneFrame(support).origin,originPlaneFrame(support).normal];
    const location=[...values];location[1]=center.join(' ')+'; '+n.join(' ');
    const payload={...request,values:location};
    const image=construct('canvas',location).image!;
    await commitPartEdit(t.app,t.doc(),{id:'feature.construction',payload});
    const result=t.save();
    const s=t.doc().sketches[0];
    assert.equal(s.entities.length,6);assert.equal(t.doc().constructions!.at(-1)?.sketchId,s.id);
    const frame=support==='offset'?construct('plane',[location[1],'0']).plane!:originPlaneFrame(support);
    const local=construct('canvas',t.doc().constructions!.at(-1)!.values).image!;
    local.corners.forEach(([x,y],i)=>planeFramePoint(frame,[x,y]).forEach((a,j)=>near(a,image.corners[i][j])));
    await t.build(2400);
    assert.ok((await t.app.undo()).ok);assert.equal(t.save(),original);
    assert.ok((await t.app.redo()).ok);assert.equal(t.save(),result);
    const reloaded=fixture(parseCadDocument(result) as CadPartDocument);
    try{await reloaded.build(2400);}finally{reloaded.app.dispose();}
    const bad=await t.app.execute({id:'feature.construction',payload:{...payload,points:[[0,0],[0,0],[1,1]]}});
    assert.ok(!bad.ok);assert.equal(t.save(),result);
  }finally{t.app.dispose();}
}

const t=fixture();
try{
  const sketchId=await t.run({id:'sketch.create',payload:{support:'YZ'}}) as CadSketchId;
  const before=t.save();
  await t.run({id:'feature.construction',payload:{...request,sketchId,height:undefined}});
  assert.equal(t.doc().sketches.length,1);assert.equal(t.doc().constructions?.[0].sketchId,sketchId);
  assert.ok((await t.app.undo()).ok);assert.equal(t.save(),before);
  await assert.rejects(commitPartEdit(t.app,t.doc(),{id:'feature.construction',payload:{
    ...request,points:[[0,0],[1,1],[0,1],[1,0]]
  }}));
  assert.equal(t.save(),before);
}finally{t.app.dispose();}
console.log('PASS image calibration, colour boundaries, 3 origin planes, offset, OCC, sketch, undo, redo, invalid contour, reload');
