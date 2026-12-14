import assert from 'node:assert/strict';
import {solveSheet} from '../../src/application/commands/DrawingSolve';
import {PlaneGCSSketchSolverRuntime} from '../../src/runtime/PlaneGCSSketchSolverRuntime';
import {ruleNames} from '../../src/contracts/drawingRules';
import {createEmptyCadDocument,parseCadDocument,serializeCadDocument} from '../../src/contracts/document';
import {CadApplicationImpl} from '../../src/application/CadApplicationImpl';
const solver=new PlaneGCSSketchSolverRuntime();
await solver.init();
const line=(id,a,b)=>({id,type:'line',style:'main',points:[a,b]});
const a=line('a',[0,0],[10,2]),b=line('b',[2,1],[9,9]),axis=line('axis',[3,-1],[3,12]);
const round={...line('r',[3,8],[9,8]),type:'circle'};
const other={...line('o',[4,18],[6,18]),type:'circle'};
const arc={...line('u',[2,5],[6,5]),type:'arc',points:[[2,5],[6,5],[2,9]]};
const checked=new Set();
function test(kind,entities,value,ports){
  const first=entities[0],state={entities:structuredClone(entities)};
  const rule={kind,ids:entities.map(e=>e.id),value,ports};
  if(kind==='fixed')rule.lock=first.points;
  solveSheet(state,[rule],solver);
  checked.add(kind);
  if(kind!=='fixed')assert.notDeepEqual(state.entities,entities,kind);
  return state.entities;
}
try{
  for(const kind of ['length','dx','dy'])test(kind,[a],13);
  for(const kind of ['vertical','horizontal'])test(kind,[a]);
  test('dx',[line('x',[0,0],[0,10])],13);
  test('dy',[line('y',[0,0],[10,0])],13);
  test('angle',[a,b],55);
  for(const kind of ['parallel','perpendicular','equal'])test(kind,[a,b]);
  for(const e of [arc,round]){
    test('fixed',[e]);test('radius',[e],7);test('diameter',[e],15);
    test('concentric',[e,other]);test('equal',[e,other]);
    test('tangent',[e,a]);test('tangent',[e,other]);
    test('coincident',[a,e],undefined,['b','c']);
  }
  test('pointOnCurve',[a,b],undefined,['a']);
  test('symmetric',[a,b,axis],undefined,['a','b']);
  assert.deepEqual([...checked].sort(),Object.keys(ruleNames).sort());
  console.log(checked.size,'rule kinds PASS');
  for(const kind of ['drawing','fragment']){
    const doc=createEmptyCadDocument(kind);
    let app=new CadApplicationImpl(doc,{},solver);
    const sheet=()=>kind==='drawing'?app.getDocument().sheets[0]:app.getDocument();
    const run=async(id,payload,ok=true)=>{
      const r=await app.execute({id,payload:{sheetId:kind==='drawing'?sheet().id:undefined,...payload}});
      assert.equal(r.ok,ok,r.error?.message??id);return r;
    };
    const cmd=(param,ok)=>run('draft.batch',{add:[],remove:[],param},ok);
    const create=async geometry=>(await run('draft.create',{geometry})).createdIds[0];
    const id=await create(line('a',[0,0],[10,0]));
    const other=await create(line('b',[10,0],[10,6]));
    const anchor=await create({type:'linear',style:'thin',points:[[0,0],[10,0],[5,4]],
      links:[{id,role:'start'},{id,role:'end'}]});
    const rules=[{kind:'horizontal',ids:[id]},{kind:'vertical',ids:[other]},
      {kind:'coincident',ids:[id,other],ports:['b','a']},{kind:'length',ids:[id],value:12}];
    const solve=()=>cmd({op:'solve',rules});
    await solve();
    const grid={kind:'grid',nx:2,ny:3,x:25,y:-18};
    await cmd({op:'repeat',sources:[id,other],layout:grid});
    const child=sheet().repeats[0].copies[1][0];
    await cmd({op:'repeat',sources:[child],layout:{kind:'polar',ox:0,oy:0,count:4,sweep:360}});
    const file=serializeCadDocument(app.getDocument());
    const corrupt=JSON.parse(file);
    (kind==='drawing'?corrupt.sheets[0]:corrupt).entities.at(-1).points[0][0]+=1;
    assert.throws(()=>parseCadDocument(corrupt));
    app=new CadApplicationImpl(parseCadDocument(file),{},solver);
    const start=sheet().track.cursor;
    const entity=id=>sheet().entities.find(e=>e.id===id);
    const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6);
    rules.at(-1).value=15;await solve();
    const first=sheet().repeats[0].copies[0][0];
    await cmd({op:'revise',id:first,layout:{...grid,nx:3,y:-23}});
    assert.equal(sheet().repeats[0].copies[2][0],child);
    near(entity(child).points[0][1],entity(id).points[0][1]-23);
    near(entity(anchor).points[1][0]-entity(anchor).points[0][0],15);
    near(entity(other).points[0][0],entity(id).points[1][0]);
    const polar=sheet().repeats[1].copies[0][0];
    near(entity(polar).points[0][0],-entity(child).points[0][1]);
    near(entity(polar).points[1][1]-entity(polar).points[0][1],15);
    await cmd({op:'revise',id:polar,layout:{kind:'polar',ox:3,oy:1,count:5,sweep:-180}});
    const end=sheet().track.cursor;
    const full=serializeCadDocument(app.getDocument());
    await cmd({op:'revise',id:first,layout:{...grid,ny:1}},false);
    await cmd({op:'solve',rules:[...rules,{...rules.at(-1),value:16}]},false);
    await run('draft.delete',{entityId:id},false);
    assert.equal(serializeCadDocument(app.getDocument()),full);
    await cmd({op:'replay',index:0});
    assert.equal(sheet().entities.length,0);
    app=new CadApplicationImpl(parseCadDocument(serializeCadDocument(app.getDocument())),{},solver);
    await cmd({op:'replay',index:end});
    assert.deepEqual(JSON.parse(serializeCadDocument(app.getDocument())),JSON.parse(full));
    await cmd({op:'replay',index:start});
    rules.at(-1).off=true;await solve();
    assert.equal(sheet().track.steps.length,start+1);
    assert.equal(sheet().equations.rules.at(-1).off,true);
    await cmd({op:'replay',index:end},false);
    await app.undo();assert.equal(sheet().track.cursor,start);
    await app.redo();assert.equal(sheet().track.cursor,start+1);
    await run('draft.update',{entityId:id,geometry:line(id,[2,2],[14,2])});
    near(entity(other).points[0][0],14);
    await cmd({op:'revise',id:polar});
    assert.equal(sheet().repeats.length,1);
    await run('draft.layers',{layers:[{name:'A',visible:true}]});
    const item=await create({...a,layer:'A'});
    const pos=sheet().track.cursor;
    await run('draft.delete',{entityId:item});
    await run('draft.layers',{layers:[]});
    app=new CadApplicationImpl(parseCadDocument(serializeCadDocument(app.getDocument())),{},solver);
    await cmd({op:'replay',index:pos});
    assert.equal(entity(item).layer,'A');
    assert.equal(sheet().layers.at(-1).name,'A');
    await cmd({op:'replay',index:pos+2});
    assert.equal(entity(item),undefined);assert.deepEqual(sheet().layers,[]);
    console.log(kind,'associative dimensions, nested grids, polar copies, replay, branch, suppression PASS');
  }
}finally{solver.dispose();}