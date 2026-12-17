import assert from'node:assert/strict';
import{mkdir}from'node:fs/promises';
import{assertNoPageErrors,createFusionPart,createFusionXYSketch,fusionLauncher,launchFusionBrowser,newFusionPage,saveFusionDocument,savedFusionProject}from'./FusionBrowserHarness.mjs';
const eq=assert.equal,ok=assert.ok,de=assert.deepEqual;
const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const out=process.env.ASA_FUSION_EVIDENCE_DIR??(process.env.TEMP??'/tmp')+'/opencode';
const N='Fusion constraints dim';
const br=await launchFusionBrowser(),{page:p,errors:er}=await newFusionPage(br);
try{
await mkdir(out,{recursive:true});await p.goto(base,{waitUntil:'networkidle'});
const pid=await createFusionPart(p,N),sid=await createFusionXYSketch(p);
const O='[data-testid=cad-sketch-overlay]',I='[data-testid=cad-sketch-interaction]',R='.live-sketch-ribbon ',M='.live-sketch-menu[data-menu-level="0"] ',C='SketchCreatePanel',S='SketchConstraintsPanel';
const P=s=>p.locator(s),z=ms=>p.waitForTimeout(ms),mc=(x,y)=>p.mouse.click(x,y);
const W=s=>P(s).waitFor(),H=async(s,w=0)=>{await P(s).click();if(w)await z(w)};
const sn=P('.live-sketch-palette [data-sketch-option=snap]');if(await sn.isChecked())await sn.uncheck();
const gp=pt=>p.evaluate(pt=>{const m=document.querySelector('[data-sketch-layer=grid] > g').getScreenCTM(),q=new DOMPoint(pt[0],-pt[1]).matrixTransform(m);return{x:q.x,y:q.y}},pt);
const ck=async(pt,w=90)=>{const q=await gp(pt);await mc(q.x,q.y);await z(w)};
const E=async()=>{await p.keyboard.press('Escape');await z(140)};
const U=async f=>{for(let i=0;i<150;i++){if(await f())return;await z(100)}throw Error('timeout')};
const b=async n=>W(`${O}[data-entity-count="${n}"][data-solve-status=solved]`);
let n=0;
const L=async t=>{const id=await P(`${O} ${t}[data-sketch-entity-id]`).last().getAttribute('data-sketch-entity-id');ok(id);return id};
const g=async k=>H(`${R}[data-sketch-group="${k}"]`);
const J=async s=>H(s,180);
const l=async(a,d)=>{await H(R+'[data-command-id="sketch.line"]');await W(I+'[data-tool=line]');await z(120);await ck(a);await ck(d,300);await b(++n);await E();return L('line')};
const q=async(c,e)=>{await H(R+'[data-native-command=CircleCenterRadius]');await W(I+'[data-tool=circle]');await z(120);await ck(c);await ck(e,300);await b(++n);await E();return L('circle')};
const arc=async(c,s,e)=>{await P('.live-search').fill('Дуга из центра');await H('.live-search-results [data-command-id="sketch.arc"]');await W(I+'[data-tool=arc]');await z(120);await ck(c);await ck(s);await ck(e,330);await b(++n);await E();return L('path')};
const h=async(s,w=150)=>{const b=await P(s).first().boundingBox();await mc(b.x+b.width/2,b.y+b.height/2);await z(w)};
const m=async id=>h(`[data-sketch-entity-id="${id}"]`);
const o=async(id,pt)=>{await(pt?ck(pt):m(id));await W(`.cad-app[data-selected-sketch-entity-id="${id}"]`)};
const w=async c=>{await H(R+'[data-native-command=ConstraintHorizontalVertical]');await J(`${M}[data-command-id="constraint.${c}"]`)};
const G=async c=>{await g(S);await J(`${M}[data-command-id="constraint.${c}"]`)};
const v=async c=>{await g(C);await J(`${M}[data-native-menu-command=SketchDimension]`);await J(`.live-sketch-menu[data-menu-level="1"] [data-command-id="dimension.${c}"]`);};
const j=id=>p.evaluate(id=>{const e=document.querySelector(`[data-sketch-entity-id="${id}"]`),a=n=>+e.getAttribute(n);return e.tagName==='line'?[a('x1'),a('y1'),a('x2'),a('y2')]:e.tagName==='circle'?[a('cx'),a('cy'),a('r')]:e.getAttribute('d')},id);
const x=async i=>{const g=await j(i);return[g[2]-g[0],g[3]-g[1]]},y=async i=>Math.hypot(...await x(i));
const f=async v=>{await P('.live-parameters input').first().fill(v+'');await H('.live-parameters .live-commit');await P('.live-parameters').waitFor({state:'detached'})};
const edit=async(id,v)=>{await P(`[data-sketch-dimension-id="${id}"] .cad-sketch-dimension-text`).dblclick();await W('.live-workarea[data-active-command="dimension.edit"]');await f(v)};
const a=async()=>(await saveFusionDocument(p,pid)).document,s=f=>p.screenshot({path:out+'/'+f});

const L1=await l([-78,40],[-52,34]),L2=await l([76,42],[68,16]),L3=await l([44,40],[58,34]),L6=await l([16,12],[42,17]),L7=await l([16,4],[42,11]),L8=await l([-76,-12],[-52,-18]),L9=await l([-58,-24],[-44,-38]),C1=await q([-45,22],[-41,22]),D1=await l([-32,8],[-12,12]),D4=await l([-30,28],[-12,24]),D5=await l([-30,14],[-14,20]),A=await arc([68,-36],[78,-36],[68,-26]);

await o(L1);await w('horizontal');await U(async()=>{const[dx,dy]=await x(L1);return Math.abs(dy)<1e-4&&Math.abs(dx)>1});
await o(L2);await w('vertical');await U(async()=>{const[dx,dy]=await x(L2);return Math.abs(dx)<1e-4&&Math.abs(dy)>1});
await o(L3);await G('fixed');await P('.cad-sketch-constraint-badge').nth(2).waitFor();
await G('parallel');await W(I+'[data-tool="constraint.parallel"]');await m(L6);await m(L7);
await U(async()=>{const a=await x(L6),b=await x(L7);return Math.abs(a[0]*b[1]-a[1]*b[0])/(Math.hypot(...a)*Math.hypot(...b))<1e-4});
await G('pointOnCurve');await W(I+'[data-tool="constraint.pointOnCurve"]');await h(`[data-point-on-curve-endpoint="${L8}:b"]`);await m(L9);
await U(async()=>{const s=await j(L8),l=await j(L9),dx=l[2]-l[0],dy=l[3]-l[1];return Math.abs((s[2]-l[0])*dy-(s[3]-l[1])*dx)/Math.hypot(dx,dy)<1e-3});
eq(await P('.cad-sketch-constraint-badge').count(),5);await s('01-constraints.png');

await o(L1);await v('horizontal');await f(55);
await o(L2);await v('vertical');await f(40);
await o(D1);await v('linear');await f(60);await U(async()=>Math.abs(await y(D1)-60)<0.05);
await o(C1,[-41,22]);await v('diameter');await f(12);await U(async()=>Math.abs((await j(C1))[2]-6)<0.02);
await o(A,[78,-36]);await v('radius');await f(14);
await v('angular');await W(I+'[data-tool="dimension.angular"]');await m(D4);await m(D5);await f(45);

const s0=await a(),K=s0.constraints,D=s0.dimensions;
ok(D.every(d=>d.driving));
de(K.map(c=>[c.type,c.entityIds]).sort(),[['horizontal',[L1]],['vertical',[L2]],['fixed',[L3]],['parallel',[L6,L7]],['pointOnCurve',[L8,L9]]].sort());
de(K.find(c=>c.type==='pointOnCurve').data.source,{entityId:L8,point:'b'});
de(D.map(d=>[d.type,d.entityIds,d.value]).sort(),[['horizontal',[L1],55],['vertical',[L2],40],['linear',[D1],60],['diameter',[C1],12],['radius',[A],14],['angular',[D4,D5],45]].sort());

const lid=D.find(d=>d.type==='linear').id,did=D.find(d=>d.type==='diameter').id;
await edit(lid,80);await U(async()=>Math.abs(await y(D1)-80)<0.05);
await H('.live-quickbuttons [data-command-id="system.undo"]');await U(async()=>Math.abs(await y(D1)-60)<0.05);
eq(await P(`[data-sketch-dimension-id="${lid}"]`).getAttribute('data-dimension-value'),'60');
await H('.live-quickbuttons [data-command-id="system.redo"]');await U(async()=>Math.abs(await y(D1)-80)<0.05);
await edit(did,14);await U(async()=>Math.abs((await j(C1))[2]-7)<0.02);

const ds=await P('[data-sketch-dimension-id]').evaluateAll(ns=>ns.map(n=>[n.getAttribute('data-dimension-presentation'),n.querySelector('.cad-sketch-dimension-text')?.getAttribute('aria-label')||'']));
for(const s of ['55 мм','40 мм','80 мм','Ø14 мм','R14 мм','45°'])ok(ds.some(x=>x[1].includes(s)),s);
for(const k of ['linear','horizontal','vertical','diameter','text-fallback'])ok(ds.some(x=>x[0]===k),k);
await s('02-dimensions.png');

const fin=await a();ok(fin.dimensions.length===6&&fin.dimensions.find(d=>d.id===lid)?.value===80&&fin.dimensions.find(d=>d.id===did)?.value===14);
await H('button[aria-label="ASA CAD — на главную"]');await fusionLauncher(p).waitFor();
await fusionLauncher(p).getByRole('button',{name:`Продолжить: ${N}`}).click();
await H('[data-timeline-sketch]');await W(`${O}[data-entity-count="${n}"]`);await b(n);
const re=(await savedFusionProject(p,pid)).document;
ok(re.sketches[0].id===sid&&re.sketches[0].support==='XY'&&JSON.stringify([re.dimensions,re.constraints])===JSON.stringify([fin.dimensions,fin.constraints]));
await U(async()=>Math.abs(await y(D1)-80)<0.05);
ok(await P('[data-sketch-dimension-id]').count()===6&&await P('.cad-sketch-constraint-badge').count()===5);
await s('03-reopened.png');assertNoPageErrors(er,'fusion');console.log('PASS');
}finally{await br.close()}
