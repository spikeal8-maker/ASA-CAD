import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseCadDocument} from '../../src';
import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import {writeSurfaceStep} from '../../src/runtime/OpenCascadeSheet';
import {commonSeam} from '../../src/contracts/construction/seam';
import {fixture,near} from './reference-fixture';

// Check topology after import. A compound containing two coincident patches
// would have two unrelated edges and must not pass as a sewn shell.
function checkShell(oc:any,bytes:Uint8Array){
  const path='shell-check.stp';
  oc.FS.writeFile(path,bytes);
  try{
    return withWasmScope(scope=>{
      const keep=(v:any)=>scope.keep(v);
      const reader=keep(new oc.STEPControl_Reader_1());
      assert.equal(reader.ReadFile(path),oc.IFSelect_ReturnStatus.IFSelect_RetDone);
      assert.equal(reader.TransferRoots(keep(new oc.Message_ProgressRange_1())),1);
      const shape=keep(reader.OneShape());
      assert.ok(keep(new oc.BRepCheck_Analyzer(shape,true,false)).IsValid_2());
      const kinds=oc.TopAbs_ShapeEnum;
      const all=(item:any,k:any)=>{
        const list:any[]=[];
        const ex=keep(new oc.TopExp_Explorer_2(item,k,kinds.TopAbs_SHAPE));
        for(;ex.More();ex.Next())list.push(keep(ex.Current()));
        return list;
      };
      assert.equal(all(shape,kinds.TopAbs_SHELL).length,1);
      const faces=all(shape,kinds.TopAbs_FACE);
      assert.equal(faces.length,2);
      const [a,b]=faces.map(f=>all(f,kinds.TopAbs_EDGE));
      assert.equal(a.filter(e=>b.some(q=>q.IsSame(e))).length,1);
      const props=keep(new oc.GProp_GProps_1());
      oc.BRepGProp.SurfaceProperties_2(shape,props,1e-9,false);
      return props.Mass() as number;
    });
  }finally{oc.FS.unlink(path);}
}

export async function testSeam({run,build,app,save,doc,view}:ReturnType<typeof fixture>,expectedArea:number){
  const {oc}=view(),[a,b]=doc().constructions!;
  const payload={op:'sewSurface' as const,id:a.id,other:b.id,join:true};
  const halves=save();
  assert.throws(()=>commonSeam(a,a),/несколько/);
  const displaced={...a,values:a.values.map(s=>s.replace('14 0 22','14 0 40'))};
  assert.throws(()=>commonSeam(displaced,b),/общая кромка/);
  assert.throws(()=>writeSurfaceStep(oc,displaced.tool,displaced.values,b));
  await run({id:'feature.construction',payload});
  const joined=save();
  assert.equal(doc().constructions![1].shellMate,a.id);
  assert.ok((await app.undo()).ok);
  assert.equal(save(),halves);
  assert.ok((await app.redo()).ok);
  await app.replaceDocument(parseCadDocument(joined));await build(9600);
  assert.equal(doc().constructions![0].shellMate,b.id);
  assert.equal((await app.execute({id:'feature.construction',payload:{op:'delete',id:a.id}})).ok,false);
  assert.equal((await app.execute({id:'feature.construction',payload:{op:'edit',item:{...displaced,shellMate:b.id}}})).ok,false);
  assert.equal(save(),joined);
  await run({id:'feature.construction',payload:{op:'edit',item:{...a,shellMate:b.id,hidden:true}}});
  assert.ok(doc().constructions!.every(c=>c.hidden));
  assert.ok((await app.undo()).ok);
  const shape=writeSurfaceStep(oc,a.tool,a.values,b);
  near(checkShell(oc,shape),expectedArea);
  if(process.env.ASA_SURFACE_PROOF)for(const size of ['desktop','phone']){
    near(checkShell(oc,readFileSync(join(process.env.ASA_SURFACE_PROOF,size+'-shell.step'))),expectedArea);
  }
  await run({id:'feature.construction',payload:{...payload,join:false}});
  assert.equal(save(),halves);
  console.log('PASS STEP shell, one shared BRep edge, immutable failed edits, hide, undo and separate',expectedArea,'mm²');
}
