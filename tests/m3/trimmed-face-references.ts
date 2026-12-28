import assert from 'node:assert/strict';
import { parseCadDocument, type CadSketchId } from '../../src';
import type { V3 } from '../../src/contracts/spatial';
import { measureSolidFace } from '../../src/runtime/OpenCascadeMeasure';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';
import { box, fixture, near, source } from './reference-fixture';

type Test=ReturnType<typeof fixture>;
const failures:string[]=[];
for(const [diameter,x,y,shift,attached] of [[38,0,0,0,false],[32,3,-2,20,true],[32,3,-2,3,false]] as const){
  const t=fixture(),{app,run,pick,build,doc,save}=t;
  const hole=Math.PI*(diameter/2)**2;
  const boss=Math.PI*1.5**2;
  try{
    await run(source(box(40)));
    await build(16000);
    const support=attached?await app.captureReference(pick([x,y,10],'face')):'XY';
    const bore=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId:bore,center:[x,y],diameter}});
    await run({id:'sketch.finish',payload:{sketchId:bore}});
    await run({id:'feature.cutExtrude',payload:{sketchId:bore,end:'through-all'}});
    await build((1600-hole)*10);
    const top=await app.captureReference(pick([16,16,10],'face'));
    const sketchId=await run({id:'sketch.create',payload:{support:top}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[16,16],diameter:3}});
    await run({id:'sketch.finish',payload:{sketchId}});
    const id=doc().sketches.at(-1)!.support;
    const cut=doc().features.at(-1)!.id;
    const verify=async(test:Test,width:number,dx:number,raised:boolean)=>{
      const area=width*40-hole;
      const contact=raised?boss:0;
      await test.build(area*10+contact*3);
      const part=test.doc();
      const ref=part.stableReferences.find(r=>r.id===id)!;
      assert.equal(ref.ownerFeatureId,cut);
      assert.equal(part.sketches.at(-1)!.support,id);
      // The XY sketch stays in world coordinates. A sketch attached to
      // the stock instead follows its translation along the support.
      const holeX=x+(attached?dx:0);
      for(const [sid,cx,cy] of [[bore,holeX,y],[sketchId,dx+16,16]] as const){
        const entity=part.sketches.find(s=>s.id===sid)!.entities[0];
        assert.equal(entity.type,'circle');
        near(entity.data.center[0],cx);
        near(entity.data.center[1],cy);
      }
      // The reference is to the stock just after the cut. For a raised
      // boss the final OCC face also excludes its circular contact patch.
      const center=(removed:number):V3=>[
        dx-(hole*(holeX-dx)+removed*16)/(area-removed),
        -(hole*y+removed*16)/(area-removed),10,
      ];
      near(Number(ref.locator.area),area);
      (ref.locator.centroid as V3).forEach((v,i)=>near(v,center(0)[i]));
      // Measure before meshing so OCC uses analytic surface moments.
      const face=measureSolidFace(test.view(),{point:[dx-16,16,10]});
      near(face.area,area-contact);
      face.signature.centroid.forEach((v,i)=>near(v,center(contact)[i]));
      if(raised)near(test.area([dx+16,16,13]),boss);
      const model=new OpenCascadePartRenderAdapter(test.core).getRenderModel(part);
      const frame=model?.sketchPlanes?.[id];
      assert.ok(frame,'lost support of Ø'+diameter+' at width '+width);
      near(frame.origin[2],10);
      near(frame.normal[2],1);
    };
    await verify(t,40,0,false);
    await run({id:'feature.extrude',payload:{sketchId,distance:3}});
    await verify(t,40,0,true);
    const before=save();
    await run(source(box(80,10,shift)));
    await verify(t,80,shift,true);
    const wide=save();
    assert.ok((await app.undo()).ok);
    assert.equal(save(),before);
    assert.ok((await app.redo()).ok);
    assert.equal(save(),wide);
    const copy=fixture(parseCadDocument(wide));
    try{
      await verify(copy,80,shift,true);
      await copy.run(source(box(64,10,shift)));
      await verify(copy,64,shift,true);
    }finally{copy.app.dispose();}
    console.log('PASS trimmed support Ø'+diameter,[x,y],attached?'face':'XY','ΔX',shift,
      'area, centroid, attached boss, 40→80, undo/redo, reopen, 80→64');
  }catch(error){
    failures.push('Ø'+diameter+' ΔX '+shift+': '+(error instanceof Error?error.message:String(error)));
  }finally{app.dispose();}
}
assert.deepEqual(failures,[]);
