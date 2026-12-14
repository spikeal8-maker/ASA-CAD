import {profiles} from '../../src/contracts/drawingFeatures';
import {pairRoots} from '../../src/contracts/curvePairs';
import {evaluator} from '../../src/contracts/curvePlan';
import assert from 'node:assert/strict';
import {CadApplicationImpl} from '../../src/application/CadApplicationImpl';
import {createEmptyCadDocument,parseCadDocument,serializeCadDocument} from '../../src/contracts/document';
import {PlaneGCSSketchSolverRuntime} from '../../src/runtime/PlaneGCSSketchSolverRuntime';
import {clipAt} from '../../src/contracts/curveClip';
import {trimAt} from '../../src/contracts/trimPlan';
import {checkSeam} from './curve-seam.mjs';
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

    const plan=(mode,controls)=>({kind:'curve',mode,controls,lo:0,hi:1});
    const feature=id=>sheet().features.find(f=>f.ids.includes(id));
    const input=id=>structuredClone(feature(id).plan);
    const change=(id,p,ok)=>edit(feature(id).key,p,ok);
    const map=()=>new Map(sheet().entities.map(e=>[e.id,e]));
    const all=()=>profiles(sheet().features,map());
    const [a]=await build(plan('bezier',[[0,10],[25,26],[86,18],[105,10]]));
    const [b]=await build(plan('splinePoles',[[64,-20],[62,0],[64,10],[67,33],[64,42]]));
    const [c]=await build(plan('splinePoints',[[24,-20],[23,2],[24,27],[24,45]]));
    const clip=(id,p)=>clipAt(input(id),map(),p,all(),id);
    const first=id=>find(id).points[0],last=id=>find(id).points.at(-1);
    const ensure=()=>{
      for(const [id,q] of [[b,last(a)],[c,first(a)]]){
        const roots=pairRoots(input(a),all().get(id));
        assert.equal(roots.length,1);
        const point=evaluator(all().get(id))(roots[0].u);
        near(point[0],q[0]);near(point[1],q[1]);
      }
    };
    const middle=clip(a,evaluator(input(a))(.44));
    assert.equal(middle.gap,true);
    await change(a,middle);reopen();
    const right=feature(a).ids[1];assert.ok(right);
    const x=first(right)[0],y=last(a)[0];
    const original=input(b);
    await change(b,{...original,controls:original.controls.map(([x,y])=>[x+4,y])});reopen();
    near(last(a)[0],y);assert.ok(first(right)[0]>x+3);
    await change(b,original);reopen();near(first(right)[0],x);
    await change(a,{...middle,clip:undefined,secondClip:undefined,gap:undefined});reopen();
    assert.equal(find(right),undefined);near(last(a)[0],105);
    await change(a,clip(a,[105,10]));reopen();
    await change(a,clip(a,[0,10]));reopen();ensure();
    const old=last(a),knife=input(b);
    await change(b,{...knife,weights:[1,3,1,1,1],controls:knife.controls.map(([x,y])=>[x+12,y])});
    reopen();ensure();assert.ok(last(a)[0]-old[0]>8);
    await change(b,{...knife,controls:knife.controls.map(([x,y])=>[x+110,y])},false);
    await change(b,{...knife,clip:{id:a,start:false,index:0,count:1}},false);
    await run('draft.delete',{entityId:b},false);
    await change(a,{...input(a),secondClip:undefined});reopen();near(first(a)[0],0);
    await change(a,clip(a,[0,10]));reopen();ensure();
    const lineId=await add(line([50,4],[114,4]));
    await build(trimAt(find(lineId),[114,4],sheet().entities,undefined,all()));reopen();
    const before=last(lineId)[0];
    const cutter=input(b);
    await change(b,{...cutter,controls:cutter.controls.map(([x,y])=>[x+5,y])});
    reopen();ensure();near(last(lineId)[0]-before,5);
    const [s]=await build(plan('bezier',[[10,100],[45,117],[75,142],[100,150]]));
    const [t]=await build(plan('splinePoints',[[104,152],[120,170],[135,194],[150,180]]));
    const fix={kind:'fixed',a:0,lock:[10,100]};
    const rules=[fix,{kind:'horizontal',a:0,b:1},{kind:'length',a:0,b:1,value:44},
      {kind:'vertical',a:1,b:2},{kind:'dy',a:1,b:2,value:35},{kind:'coincident',a:3,b:0,other:t}];
    await change(s,{...input(s),rules});reopen();
    const check=(l,h)=>{
      const [o,u,v,w]=input(s).controls;
      near(o[0],10);near(o[1],100);
      near(u[0],10+l);near(u[1],100);
      near(v[0],10+l);near(v[1],100+h);
      assert.deepEqual(w,input(t).controls[0]);
    };
    check(44,35);
    const next=input(s);next.rules[2].value=51;next.rules[4].value=21;
    await change(s,next);reopen();check(51,21);
    const end=input(t);end.controls[0]=[120,157];await change(t,end);reopen();check(51,21);
    assert.deepEqual(input(s).controls[3],[120,157]);
    const bad=input(s);bad.rules.push({kind:'fixed',a:1,lock:[200,102]});await change(s,bad,false);
    await change(s,{...input(s),rules:[...rules,{kind:'dx',a:0,b:1,value:23}]},false);
    const endStep=sheet().track.cursor;
    await act({op:'replay',index:endStep-2});reopen();check(44,35);
    await act({op:'replay',index:endStep});reopen();check(51,21);
    const [join]=await build(plan('splinePoles',[[120,157],[175,180],[190,140],[240,140],[255,145]]));
    const joint=input(join);
    joint.rules=[{kind:'smooth',a:0,other:s,b:3}];
    await change(join,joint);reopen();
    const tangent=()=>{
      const q=input(join).controls,p=input(s).controls;
      assert.deepEqual(p[3],q[0]);
      const [x,y]=q[0],u=[p[2][0]-x,p[2][1]-y],v=[q[1][0]-x,q[1][1]-y];
      near((u[0]*v[1]-u[1]*v[0])/(Math.hypot(...u)*Math.hypot(...v)),0);
      assert.ok(u[0]*v[0]+u[1]*v[1]<0);
    };
    tangent();const moved=input(s);moved.rules[2].value=60;await change(s,moved);reopen();tangent();
    await change(join,{...input(join),lo:.2},false);
    const oval=plan('ellipseTilt',[[0,0],[8,0],[0,5]]);
    const horizontal=plan('bezier',[[-15,0],[-10,0],[8,0],[14,0]]);
    assert.equal(pairRoots(horizontal,oval).length,2);
    await checkSeam({add,build,find,edit,move,sheet,reopen});
    console.log(kind,'ellipse seam, bidirectional control links, fixed chain, PlaneGCS, two cuts, later cutters, branch rollback, reopen PASS');
  }
}finally{solver.dispose()}
