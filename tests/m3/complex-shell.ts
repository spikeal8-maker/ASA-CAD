import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseCadDocument} from '../../src';
import {readBodyFile} from '../../src/application/BodyImport';
import {shellMembers,shellTopology} from '../../src/contracts/construction/seam';
import {objectsOf} from '../../src/contracts/objects';
import {writeShellStep} from '../../src/runtime/OpenCascadeSheet';
import {stepBounds} from '../../src/runtime/StepExchange';
import {shapeVolume} from '../../src/runtime/ShapeAnalysis';
import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import {fixture,source,box,near} from './reference-fixture';
import {cap,capVolume} from './cap-sample';

// Count topological identities after re-import. Six unsewn patches have
// 24 independent edges instead of 12 edges used twice.
function verify(oc:any,bytes:Uint8Array,solid:boolean,area:number,volume:number){
  const path='curved-cover.stp';
  oc.FS.writeFile(path,bytes);
  try{
    withWasmScope(scope=>{
      const keep=(v:any)=>scope.keep(v);
      const reader=keep(new oc.STEPControl_Reader_1());
      assert.equal(reader.ReadFile(path),oc.IFSelect_ReturnStatus.IFSelect_RetDone);
      assert.equal(reader.TransferRoots(keep(new oc.Message_ProgressRange_1())),1);
      const shape=keep(reader.OneShape());
      assert.ok(keep(new oc.BRepCheck_Analyzer(shape,true,false)).IsValid_2());
      const k=oc.TopAbs_ShapeEnum;
      const all=(item:any,kind:any)=>{
        const list:any[]=[];
        const ex=keep(new oc.TopExp_Explorer_2(item,kind,k.TopAbs_SHAPE));
        for(;ex.More();ex.Next())list.push(keep(ex.Current()));
        return list;
      };
      assert.equal(all(shape,k.TopAbs_SOLID).length,solid?1:0);
      assert.equal(all(shape,k.TopAbs_SHELL).length,1);
      const faces=all(shape,k.TopAbs_FACE);
      assert.equal(faces.length,6);
      const edges=faces.flatMap(f=>all(f,k.TopAbs_EDGE));
      assert.equal(edges.length,24);
      for(const edge of edges)assert.equal(edges.filter(q=>q.IsSame(edge)).length,2);
      const props=keep(new oc.GProp_GProps_1());
      oc.BRepGProp.SurfaceProperties_2(shape,props,1e-9,false);
      near(props.Mass(),area);
      if(solid)near(shapeVolume(oc,shape,true),volume);
    });
  }finally{oc.FS.unlink(path);}
}

const {app,save,view,doc,run,build}=fixture();
try{
  await run(source(box(60,4,-40)));await build(9600);
  const old=structuredClone(objectsOf(doc()));
  const {oc}=view();
  const strip=Array.from({length:32},(_,i)=>({tool:'patch',values:[
    i+' 0 0;'+(i+1)+' 0 0;'+(i+1)+' 2 0;'+i+' 2 0','@uv1','.04',
  ]}));
  const chain=writeShellStep(oc,strip,false);
  assert.equal(chain.joins,31);assert.equal(chain.free,66);near(chain.area,64);
  assert.throws(()=>shellTopology([...strip,strip[0]]),/32/);
  const sheets=()=>doc().constructions!;
  for(const {tool,name,values} of cap())await run({id:'feature.construction',payload:{op:'create',tool,name,values}});
  const [id,other,...rest]=sheets().map(s=>s.id);
  const seam={op:'sewSurface' as const,id,other,join:true};
  const command=(extra:typeof rest)=>({id:'feature.construction' as const,payload:{...seam,extra}});
  assert.throws(()=>shellTopology([cap()[0],cap()[5]]),/общая кромка/);
  assert.throws(()=>shellTopology([...cap(),cap()[1]]),/более двух/);
  assert.throws(()=>writeShellStep(oc,cap(-5),true),/самопересечения/);
  assert.throws(()=>writeShellStep(oc,cap().slice(0,5),true),/закрыть/);
  assert.equal((await app.execute(command([other]))).ok,false);
  await run(command(rest.slice(0,1)));
  const three=save();
  assert.equal((await app.execute(command(rest.slice(1)))).ok,false);
  assert.equal(save(),three);
  const open=writeShellStep(oc,sheets().slice(0,3),false);
  assert.equal(open.free,8);assert.equal(open.volume,undefined);
  await run(command(rest));
  const six=save();
  assert.ok((await app.undo()).ok);assert.equal(save(),three);
  assert.ok((await app.redo()).ok);assert.equal(save(),six);
  await app.replaceDocument(parseCadDocument(six));await build(9600);
  assert.equal(shellMembers(sheets(),sheets()[2]).length,6);
  const shape=writeShellStep(oc,sheets(),false);
  near(shape.volume!,capVolume(16.4));
  assert.equal(shape.free,0);assert.equal(shape.joins,12);
  assert.equal((await app.execute({id:'feature.construction',payload:{op:'delete',id}})).ok,false);
  const loose={...sheets()[0],values:cap()[0].values};
  loose.values[1]=loose.values[1].replace('12 0 10','12 0 9');
  assert.equal(shellTopology([loose,...sheets().slice(1)]).free,2);
  assert.equal((await app.execute({id:'feature.construction',payload:{op:'edit',item:loose}})).ok,false);
  const inverted={...sheets()[0],values:cap(-5)[0].values};
  const invalid=await app.execute({id:'feature.construction',payload:{op:'edit',item:inverted}});
  assert.equal(invalid.ok,false);
  assert.match(invalid.error!.message,/самопересечения/);
  assert.equal(save(),six);
  const edit={...sheets()[0],values:cap(22.8)[0].values};
  await run({id:'feature.construction',payload:{op:'edit',item:edit}});
  await app.replaceDocument(parseCadDocument(save()));await build(9600);
  const volume=capVolume(22.8);
  const shell=writeShellStep(oc,sheets(),false),solid=writeShellStep(oc,sheets(),true);
  assert.ok(solid.area>shape.area);
  near(solid.volume!,volume);
  verify(oc,shell.data,false,solid.area,volume);
  verify(oc,solid.data,true,solid.area,volume);
  if(process.env.ASA_SHELL_PROOF)for(const mode of ['desktop','phone']){
    const read=(name:string)=>readFileSync(join(process.env.ASA_SHELL_PROOF!,mode+'-'+name+'.step'));
    verify(oc,read('closed'),false,solid.area,volume);
    verify(oc,read('cap'),true,solid.area,volume);
  }
  const file=new File([new Uint8Array(solid.data)],'cap.step');
  const {bodies:[body]}=await readBodyFile(file,{inspectStep:async s=>stepBounds(oc,s),exportStep:()=>solid.data});
  const revised=save();
  await run({id:'feature.construction',payload:{op:'shellSolid',id,body}});
  await build(9600+volume);
  assert.deepEqual(objectsOf(doc())!.slice(0,-1),old);
  assert.ok(sheets().every(s=>s.hidden&&s.shellMate));
  const saved=save();
  assert.ok((await app.undo()).ok);assert.equal(save(),revised);
  await app.replaceDocument(parseCadDocument(saved));await build(9600+volume);
  assert.deepEqual(objectsOf(doc())!.slice(0,-1),old);
  await run({id:'feature.construction',payload:{op:'edit',item:{...sheets()[0],hidden:false}}});
  await run({id:'feature.construction',payload:{...seam,join:false,peel:true}});
  assert.equal(shellMembers(sheets(),sheets()[0]).length,1);
  assert.equal(shellMembers(sheets(),sheets()[1]).length,5);
  assert.equal(writeShellStep(oc,sheets().slice(1),false).free,4);
  console.log('PASS curved lid: 3 → 6 sheets, 12 shared edges, 4000 → 4800 mm³, STEP shell and solid, reopen and peel');
}finally{app.dispose();}
