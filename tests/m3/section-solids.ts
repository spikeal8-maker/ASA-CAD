import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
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
