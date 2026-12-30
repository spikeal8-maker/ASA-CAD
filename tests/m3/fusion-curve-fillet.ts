import assert from 'node:assert/strict';
import {fixture} from './reference-fixture';
import {createEmptyCadDocument,parseCadDocument,serializeCadDocument,
  type CadSketchId,type CadSketchEntityId,type CadCommand,type CadPartDocument} from '../../src';

for(const pair of [false,true]){
  const fresh=createEmptyCadDocument('part',{title:'Скругление'});
  let app=fixture(fresh).app;
  const run=async(cmd:CadCommand)=>{
    const result=await app.execute(cmd);
    assert.ok(result.ok,result.error?.message);
    return result.createdIds?.[0] as CadSketchEntityId;
  };
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as unknown as CadSketchId;
  const a=await run({id:'sketch.arc',payload:{sketchId,center:[-10,0],start:[0,0],end:[-10,10]}});
  const b=pair?await run({id:'sketch.arc',payload:{sketchId,center:[0,-10],start:[10,-10],end:[0,0]}}):
    await run({id:'sketch.line',payload:{sketchId,from:[0,0],to:[18,0]}});
  const cmd=(radius:number)=>({id:'sketch.fillet' as const,payload:{sketchId,entityIds:[a,b] as const,radius}});
  const id=await run(cmd(2));
  function check(radius:number){
    const entities=(app.getDocument() as CadPartDocument).sketches[0].entities;
    assert.equal(entities.length,3);
    const arc=entities.find(e=>e.id===id);
    assert.ok(arc&&arc.type==='arc');
    assert.equal(arc.data.radius,radius);
    const [x,y]=arc.data.center;
    for(const entity of entities.slice(0,2)){
      if(entity.type==='line'){
        assert.ok(Math.abs(y-radius)<1e-6);
        assert.ok(Math.abs(entity.data.from[0]-x)<1e-6);
      }else if(entity.type==='arc'){
        const [u,v]=entity.data.center;
        assert.ok(Math.abs(Math.hypot(u-x,v-y)-10-radius)<1e-6);
        const t=entity.id===a?entity.data.startAngle:entity.data.endAngle;
        assert.ok(Math.abs(Math.hypot(u+10*Math.cos(t)-x,v+10*Math.sin(t)-y)-radius)<1e-6);
      }
    }
  }
  check(2);
  const data=serializeCadDocument(app.getDocument());
  app.dispose();
  app=fixture(parseCadDocument(data)).app;
  assert.equal(await run(cmd(1)),id);
  check(1);
  assert.equal(await run(cmd(3)),id);
  check(3);
  assert.equal((await app.execute(cmd(-1))).ok,false);
  check(3);
  app.dispose();
}
console.log('PASS line/arc and arc/arc, tangency, reopen and replace radius in both directions');
