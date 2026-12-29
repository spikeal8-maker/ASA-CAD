import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
import {measureSolidEdge} from '../../src/runtime/OpenCascadeMeasure';
import {construct,actionId,constructionTools} from '../../src/contracts/construction';
import {solidSource,solids} from '../../src/contracts/construction/solids';
import {shells} from '../../src/contracts/importedBody';
import {objectsOf} from '../../src/contracts/objects';
import registry from '../../spec/ui/command-registry.v1.json';
import {fixture,near,box,source} from './reference-fixture';

const expected:Record<string,number>={cell:6000,sheet:1250,board:3840,lattice:513,geoPattern:351,box4:6000,wall:720,thicken:2880,rib:1125,sweep:24000};
for(const [tool,d] of Object.entries(solids)){
  const {app,run,doc,save,build,core}=fixture();
  try{
    const values=d.fields.map(v=>v[2]);
    assert.ok(constructionTools[tool]);
    assert.ok(registry.commands.some(r=>r.id===actionId(tool)&&r.status==='implemented'));
    const geometry=solidSource(construct(tool,values));
    const volume=shells(geometry.shape.source)[0].volume;
    if(expected[tool])near(volume,expected[tool]);
    const cut=tool.startsWith('cut');
    if(cut)await run(source(box(60,12)));
    await run({id:'feature.construction',payload:{op:'create',name:d.title,tool,values}});
    const original=save();
    const last=objectsOf(doc())!.at(-1)!;
    assert.equal((last.children?.at(-1)??last).shape?.kind,'imported');
    await build();
    const occ=core.getLastAnalysis()!.volume;
    if(!cut)near(occ,volume);
    else assert.ok(occ>0&&occ<60*40*12);
    assert.ok((await app.undo()).ok);
    assert.equal(objectsOf(doc())?.length??0,cut?1:0);
    assert.ok((await app.redo()).ok);
    await build(occ);
    await app.replaceDocument(parseCadDocument(original));
    await build(occ);
    if(!cut){
      const objects=structuredClone(objectsOf(doc())!);
      objects[0].shape!.height*=1.5;
      await run({id:'feature.objects',payload:{objects}});
      await build(occ*1.5);
    }
    console.log('PASS',tool,occ.toFixed(3),'mm³, OCC, undo/redo, save/reopen');
  }finally{app.dispose();}
}

for(const sheet of [false,true])for(const fillet of [true,false]){
  const {app,save,run,build,pick,view}=fixture();
  try{
    if(sheet)await run({id:'feature.construction',payload:{op:'create',name:'Лист',tool:'sheet',values:['-30 -20 0','60','40','2']}});
    else await run(source(box(60,2)));
    await build(4800);
    const loc=measureSolidEdge(view(),{point:[0,-20,2]}).signature;
    near(measureSolidEdge(view(),{signature:loc}).length,60);
    assert.throws(()=>measureSolidEdge(view(),{signature:{...loc,mid:[0,-20,1]}}),/ambiguous/);
    const result=await app.executeReferenced([pick([0,-20,2])],references=>fillet
      ?{id:'feature.fillet',payload:{references,radius:.75}}
      :{id:'feature.chamfer',payload:{references,distance:.6}});
    assert.ok(result.ok,result.error?.message);
    const expected=4800-60*(fillet ? .75**2*(1-Math.PI/4):.6**2/2);
    await build(expected);
    const saved=save();
    assert.ok((await app.undo()).ok);
    await build(4800);
    await app.replaceDocument(parseCadDocument(saved));
    await build(expected);
    console.log('PASS',sheet?'sheet':'box',fillet?'fillet':'chamfer','60×40×2, ambiguous pick, undo and reopen');
  }finally{app.dispose();}
}
