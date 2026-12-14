import assert from 'node:assert/strict';
import {CadApplicationImpl} from '../../src/application/CadApplicationImpl';
import {createEmptyCadDocument,parseCadDocument,serializeCadDocument} from '../../src/contracts/document';
import {PlaneGCSSketchSolverRuntime} from '../../src/runtime/PlaneGCSSketchSolverRuntime';
import {clipAt} from '../../src/contracts/curveClip';
import {trimAt} from '../../src/contracts/trimPlan';
import {curveShape} from '../../src/contracts/curvePlan';
const line=(a,b)=>({type:'line',style:'main',points:[a,b]});
const solver=new PlaneGCSSketchSolverRuntime();
await solver.init();
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
try{
  for(const kind of ['drawing','fragment']){
    let app=new CadApplicationImpl(createEmptyCadDocument(kind),{},solver);
    const sheet=()=>kind==='fragment'?app.getDocument():app.getDocument().sheets[0];
    const reopen=()=>{app=new CadApplicationImpl(parseCadDocument(serializeCadDocument(app.getDocument())),{},solver);};
    async function run(id,payload,ok=true){
      const file=serializeCadDocument(app.getDocument());
      const result=await app.execute({id,payload:{sheetId:kind==='drawing'?sheet().id:undefined,...payload}});
      assert.equal(result.ok,ok,result.error?.message??id);
      if(!ok)assert.equal(serializeCadDocument(app.getDocument()),file);
      return result.createdIds??[];
    }
    const act=(param,ok)=>run('draft.batch',{add:[],remove:[],param},ok);
    const add=async geometry=>(await run('draft.create',{geometry}))[0];
    const find=id=>sheet().entities.find(e=>e.id===id);
    const build=(plan)=>act({op:'build',name:plan.kind,plan});
    const edit=(key,plan,ok)=>act({op:'modify',key,plan},ok);
    const move=(entityId,geometry,ok)=>run('draft.update',{entityId,geometry},ok);
    const wall=await add(line([8,-10],[8,20]));
    const begin=await add(line([-10,0],[0,0]));
    const path={kind:'curve',mode:'bezier',controls:[[0,0],[4,2],[13,3],[16,8]],lo:0,hi:1,entry:begin};
    const [curve]=await build(path);
    reopen();
    const key=sheet().features[0].key;
    const clipped=clipAt(path,new Map([[wall,find(wall)],[begin,find(begin)]]),[16,8]);
    await edit(key,clipped);reopen();
    near(find(curve).points.at(-1)[0],8);
    await edit(key,{...clipped,weights:[1,3,1,1]});
    near(find(curve).points.at(-1)[0],8);
    const rod=await add(line([1,-3],[17,-3]));
    await build(trimAt(find(rod),[2,-3],[find(wall)]));
    await move(wall,line([10,-10],[10,20]));
    near(find(curve).points.at(-1)[0],10);near(find(rod).points[0][0],10);
    await move(wall,line([19,-10],[19,20]),false);
    await run('draft.delete',{entityId:wall},false);
    await act({op:'solve',rules:[{kind:'vertical',ids:[wall]},{kind:'length',ids:[wall],value:35}]});
    await move(wall,line([12,-12],[12,23]));
    near(find(curve).points.at(-1)[0],12);near(find(rod).points[0][0],12);
    const a=await add(line([0,40],[20,40])),b=await add(line([20,40],[20,60]));
    const fillet={kind:'round',point:[20,40],sides:[find(a),find(b)],radius:4};
    const ids=await build(fillet);reopen();
    const round=sheet().features.at(-1).key;
    await edit(round,{...fillet,radius:8});
    const [o,u,v]=find(ids[2]).points;
    near(o[0],12);near(o[1],48);near(u[1],40);near(v[0],20);
    await edit(round,{...fillet,radius:25},false);
    const plan={kind:'path',origin:[1,2],steps:[{kind:'line',u:12,v:0,radius:0},{kind:'line',u:10,v:90,radius:0}]};
    const sides=await build(plan);
    const ref=sheet().features.at(-1).key;
    const changed=structuredClone(plan);changed.steps[1].radius=3;
    await edit(ref,changed);reopen();
    assert.equal(sheet().features.at(-1).ids.length,3);
    near(find(sides[0]).points[1][0],10);
    await edit(ref,plan);
    assert.deepEqual(sheet().features.at(-1).ids,sides);
    // Crossing zero on a circle must not exchange the residual arc and the cutout.
    const circle=await add({type:'circle',points:[[0,0],[10,0]],style:'main'});
    const knife=await add(line([-20,1],[20,1]));
    await build(trimAt(find(circle),[0,10],[find(knife)]));
    reopen();
    for(const y of [-1,0,1]){
      await move(knife,line([-20,y],[20,y]));
      reopen();
      const [,left,right]=find(circle).points;
      assert.ok(left[0]<0&&right[0]>0);near(left[1],y);near(right[1],y);
    }
    await run('draft.layers',{layers:[{name:'B',visible:true}]});
    const edge0=await add(line([20,140],[0,140]));
    const edge1=await add({...line([20,160],[20,140]),layer:'B',style:'thin'});
    const dim=await add({type:'linear',style:'thin',points:[[0,140],[30,140],[15,148]],
      links:[{id:edge0,role:'end'},null]});
    await build({kind:'round',point:[20,140],sides:[find(edge0),find(edge1)],radius:4});reopen();
    assert.deepEqual(find(dim).points[0],[0,140]);
    assert.deepEqual(find(edge1).points[0],[20,160]);
    assert.equal(find(edge1).style,'thin');assert.equal(find(edge1).layer,'B');
    const top=await add({...line([20,170],[0,170]),layer:'B',style:'thin'});
    const bottom=await add(line([20,190],[20,170]));
    await build({kind:'round',point:[20,170],sides:[find(top),find(bottom)],radius:4});reopen();
    assert.equal(find(bottom).style,'main');assert.equal(find(bottom).layer,undefined);
    assert.equal(find(top).style,'thin');assert.equal(find(top).layer,'B');
    const strip=await add(line([0,5],[30,5]));
    const span=await add({type:'linear',style:'thin',points:[[0,5],[30,5],[15,10]],
      links:[{id:strip,role:'start'},{id:strip,role:'end'}]});
    const pieces=await build(trimAt(find(strip),[10,5],[],[20,5]));reopen();
    assert.equal(find(span).links[1].id,pieces[1]);near(find(span).points[1][0],30);
    const end=sheet().track.cursor;
    const saved=serializeCadDocument(app.getDocument());
    await act({op:'replay',index:0});reopen();assert.equal(sheet().entities.length,0);
    await act({op:'replay',index:end});assert.deepEqual(JSON.parse(serializeCadDocument(app.getDocument())),JSON.parse(saved));
    const corrupt=JSON.parse(saved);
    const target=kind==='drawing'?corrupt.sheets[0]:corrupt;
    target.features[0].plan.weights[1]=7;
    assert.throws(()=>parseCadDocument(corrupt));
    console.log(kind,'curve, moving PlaneGCS boundary, trimming, fillet, branch identity, conflict and reload PASS');
  }
  for(const mode of ['conic','bezier','splinePoints','splinePoles','ellipseTilt','ellipseArc','ellipsePara','ellipseFit','ellipseCenterPara']){
    const n=mode==='splinePoles'?5:['bezier','splinePoints','ellipseArc','ellipseFit'].includes(mode)?4:3;
    const controls=[[0,0],[5,0],[0,5],[3,4],[12,7]].slice(0,n);
    const s={kind:'curve',mode,controls,lo:0,hi:1};
    const full=curveShape(s).points,half=curveShape({...s,lo:.25,hi:.75}).points;
    assert.deepEqual(half[0],full[(full.length-1)/4]);assert.deepEqual(half.at(-1),full[3*(full.length-1)/4]);
  }
}finally{solver.dispose();}