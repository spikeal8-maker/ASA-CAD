import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {assertNoPageErrors,createFusionPart,createFusionXYSketch,fusionLauncher,launchFusionBrowser,newFusionPage,saveFusionDocument,savedFusionProject} from './FusionBrowserHarness.mjs';
import {arc as makeArc} from './FusionMeasureHarness.mjs';
const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/',title='Fusion sketch offset';
const out=process.env.ASA_FUSION_OFFSET_SHOTS??path.join(os.tmpdir(),'opencode','fusion-sketch-offset');
mkdirSync(out,{recursive:true});
const near=(a,e,t=.15,l='value')=>assert.ok(Number.isFinite(a)&&Math.abs(a-e)<=t,`${l}: expected ${e}, got ${a}`);
const br=await launchFusionBrowser(),{page:p,errors:er}=await newFusionPage(br);
try{
await p.goto(base,{waitUntil:'networkidle'});
const pid=await createFusionPart(p,title),sid=await createFusionXYSketch(p);
const L=s=>p.locator(s),K=k=>p.keyboard.press(k),eq=(a,b)=>assert.equal(a,b),z=ms=>p.waitForTimeout(ms);
const OV='[data-testid="cad-sketch-overlay"]',OP='.live-parameters[data-command="sketch.offset"]',PR='[data-testid="sketch-offset-preview"]';
const op=()=>L(OP),dist=()=>op().locator('[data-offset-field="distance"]'),side=s=>op().locator(`[data-offset-side-option="${s}"]`);
const rib=()=>L('.live-sketch-ribbon [data-native-command="Offset"][data-command-id="sketch.offset"]');
const qk=id=>L(`.live-quickbuttons [data-command-id="${id}"]`);
const snap=L('.live-sketch-palette [data-sketch-option="snap"]');if(await snap.isChecked())await snap.uncheck();
const gp=pt=>p.evaluate(pt=>{const m=document.querySelector('[data-sketch-layer=grid] > g').getScreenCTM(),q=new DOMPoint(pt[0],-pt[1]).matrixTransform(m);return{x:q.x,y:q.y}},pt);
const ck=async(pt,w=90)=>{const q=await gp(pt);await p.mouse.click(q.x,q.y);await z(w)};
const cnt=async n=>{await L(`${OV}[data-entity-count="${n}"]`).waitFor();await p.waitForFunction(()=>document.querySelector('[data-testid="sketch-solve-status"]')?.getAttribute('data-solve-status')==='solved')};
const shot=n=>p.screenshot({path:path.join(out,n)});
const ids=()=>L(`${OV} [data-sketch-entity-id]`).evaluateAll(ns=>ns.map(n=>n.getAttribute('data-sketch-entity-id')));
const sel=async id=>{const t=L(`[data-testid="cad-sketch-selection-layer"] [data-sketch-select-id="${id}"]`);await t.waitFor({state:'attached'});const q=await t.evaluate(n=>{const m=n.getScreenCTM(),l=n.getPointAtLength(n.getTotalLength()/2),d=new DOMPoint(l.x,l.y).matrixTransform(m);return{x:d.x,y:d.y}});await p.mouse.click(q.x,q.y);await L(`.cad-app[data-selected-sketch-entity-id="${id}"]`).waitFor();await z(80)};
const open=async()=>{eq(await rib().isEnabled(),true);await rib().click();await op().waitFor()};
const gone=()=>op().waitFor({state:'detached'});
const commit=async()=>{await op().locator('.live-commit').click();await gone()};
const cancel=async()=>{await op().getByRole('button',{name:'Отмена',exact:true}).click();await gone()};
const doc=async()=>(await saveFusionDocument(p,pid)).document;
const activeCad=()=>p.evaluate(()=>document.activeElement?.matches('.cad-app')===true);
const prevAttrs=()=>L(`${PR} [data-offset-preview-geometry]`).first().evaluate(n=>Object.fromEntries(Array.from(n.attributes).map(a=>[a.name,a.value])));

// Line tool + no selection disables Offset; unimplemented modify commands stay disabled.
eq(await rib().isDisabled(),true,'Offset requires a selected sketch entity');
for(const id of ['FilletSketchCmd','TrimSketchCmd','BlendG1CurveSketchCmd'])eq(await L(`.live-sketch-ribbon [data-native-command="${id}"]`).isDisabled(),true,`${id} stays unavailable`);
await L('.live-sketch-ribbon [data-command-id="sketch.line"]').click();await L(`${OV}[data-entity-count="0"]`).waitFor();
await ck([-20,0]);await ck([20,0],260);await cnt(1);await K('Escape');await L('.live-workarea[data-active-command=""]').waitFor();await z(140);
const lineId=(await ids())[0];await sel(lineId);
eq(await rib().isEnabled(),true,'Offset enabled for selected line');
await L('.live-sketch-ribbon [data-sketch-group="SketchModifyPanel"]').click();
const mk=cmd=>L(`.live-sketch-menu [data-native-menu-command="${cmd}"]`),menuItem=mk('Offset');await menuItem.waitFor();eq(await menuItem.isEnabled(),true);eq(await menuItem.getAttribute('aria-label'),'Смещение');
eq(await mk('TrimSketchCmd').isDisabled(),true);
await menuItem.click();await op().waitFor();

// Line left default preview/validation; decimal comma accepted; OK disabled for invalid distance.
eq(await op().getAttribute('data-offset-entity-type'),'line');eq(await op().getAttribute('data-offset-side'),'left');eq(await dist().inputValue(),'5');
assert.match(await op().locator('[data-testid="offset-source"]').textContent(),/Отрезок 1/);
await L(`${PR}[data-offset-preview-type="line"]`).waitFor();let pa=await prevAttrs();near(+pa.y1,-5,.02,'left preview y1');near(+pa.y2,-5,.02,'left preview y2');
await shot('01-line-offset-left-preview.png');
for(const bad of ['','abc','0','-5']){await dist().fill(bad);eq(await op().getAttribute('data-offset-valid'),'false',`invalid "${bad}"`);eq(await dist().getAttribute('aria-invalid'),'true');await op().locator('[role="alert"]').waitFor();eq(await op().locator('.live-commit').isDisabled(),true);eq((await doc()).sketches[0].entities.length,1)}
await dist().fill('3,5');eq(await op().getAttribute('data-offset-valid'),'true');pa=await prevAttrs();near(+pa.y1,-3.5,.02,'comma distance preview');
await side('right').click();eq(await side('right').getAttribute('aria-pressed'),'true');pa=await prevAttrs();near(+pa.y1,3.5,.02,'right preview y');
await dist().fill('5');await dist().press('Enter');await gone();await cnt(2);eq(await activeCad(),true,'focus restored after commit');
let d=await doc();eq(d.sketches[0].entities.length,2);eq(d.dimensions.length+d.constraints.length,0);
const lineOff=d.sketches[0].entities[1];assert.notEqual(lineOff.id,lineId);assert.match(lineOff.id,/^entity_[0-9a-f-]{36}$/);
near(lineOff.data.from[0],-20,.02,'line offset from x');near(lineOff.data.from[1],-5,.02,'line offset from y');near(lineOff.data.to[0],20,.02,'line offset to x');near(lineOff.data.to[1],-5,.02,'line offset to y');
eq(lineOff.data.role,undefined);near(d.sketches[0].entities[0].data.from[1],0,1e-6,'source line unchanged');
const lineOffId=lineOff.id,afterCommit=JSON.stringify(d.sketches);

// One undo/redo frame restores exact entity identity.
await qk('system.undo').click();await cnt(1);eq((await doc()).sketches[0].entities.length,1);
await qk('system.redo').click();await cnt(2);d=await doc();eq(d.sketches[0].entities[1].id,lineOffId);eq(JSON.stringify(d.sketches),afterCommit);

// Selection gates availability; reselect source, repeat, Cancel/Escape no-ops and search.
await sel(lineId);await open();await dist().fill('2');await commit();await cnt(3);eq((await doc()).sketches[0].entities.length,3);
await qk('system.undo').click();await cnt(2);eq((await doc()).sketches[0].entities[1].id,lineOffId);
await sel(lineId);await open();await dist().fill('9');await side('left').click();await K('Escape');await gone();eq(await activeCad(),true,'focus restored after Escape');
eq((await doc()).sketches[0].entities.length,2);
await open();await dist().fill('7');await cancel();eq(await activeCad(),true,'focus restored after Cancel');eq((await doc()).sketches[0].entities.length,2);
await L('.live-search').fill('Смещение');const sr=L('.live-search-results [data-command-id="sketch.offset"]');await sr.waitFor();eq(await sr.isEnabled(),true);await sr.click();await op().waitFor();await cancel();

// Circle offset: outside default, inside collapse error and valid inside commit.
const circleTool=async(c,di,n)=>{await L('.live-sketch-ribbon [data-native-command="CircleCenterRadius"]').click();await L('[data-testid="cad-sketch-interaction"][data-tool="circle"]').waitFor();await z(100);await ck(c);const f=L('.live-parameters[data-command="sketch.circle"] [data-circle-field="diameter"]');await f.fill(String(di));await f.press('Enter');await L('.live-parameters[data-command="sketch.circle"]').waitFor({state:'detached'});await cnt(n);await L('[data-testid="cad-sketch-interaction"][data-tool="circle"]').waitFor({state:'detached'})};
await circleTool([35,20],10,3);
const circleId=(await ids())[2];await sel(circleId);await open();
eq(await op().getAttribute('data-offset-entity-type'),'circle');eq(await op().getAttribute('data-offset-side'),'outside');
for(const s of ['outside','inside'])await side(s).waitFor();
await L(`${PR}[data-offset-preview-type="circle"]`).waitFor();near(+await L(`${PR} circle`).getAttribute('r'),10,.02,'circle preview outside radius');
await dist().fill('5');await side('inside').click();eq(await op().getAttribute('data-offset-valid'),'false');assert.match(await op().locator('[role="alert"]').textContent(),/Радиус/);eq(await op().locator('.live-commit').isDisabled(),true);eq(await L(PR).count(),0);
await shot('02-circle-offset-collapse-error.png');
await dist().fill('2,5');eq(await op().getAttribute('data-offset-valid'),'true');near(+await L(`${PR} circle`).getAttribute('r'),2.5,.02,'circle preview inside radius');
await shot('03-circle-offset-inside-preview.png');
await commit();await cnt(4);d=await doc();const cOff=d.sketches[0].entities[3];eq(cOff.type,'circle');assert.notEqual(cOff.id,circleId);near(cOff.data.center[0],35,.05,'circle center x');near(cOff.data.center[1],20,.05,'circle center y');near(cOff.data.diameter,5,.05,'circle inside diameter');near(d.sketches[0].entities[2].data.diameter,10,.02,'source circle diameter');

// Arc offset via real numeric Arc tool: center/angles preserved, radius changes.
await makeArc(p,[-35,-20],10,[-25,-20],[-35,-10],5);
const arcId=(await ids())[4];eq(await L(`${OV} [data-sketch-entity-id="${arcId}"]`).getAttribute('class'),'cad-sketch-overlay-entity arc');
await sel(arcId);await open();eq(await op().getAttribute('data-offset-entity-type'),'arc');eq(await op().getAttribute('data-offset-side'),'outside');
await L(`${PR}[data-offset-preview-type="arc"]`).waitFor();assert.match(await L(`${PR} path`).getAttribute('d'),/A 15 15 /);
await side('inside').click();await dist().fill('4');near(+(await L(`${PR} path`).getAttribute('d')).match(/^M [^ ]+ [^ ]+ A ([^ ]+)/)[1],6,.06,'arc preview inside radius');
await shot('04-arc-offset-inside-preview.png');
await side('outside').click();await dist().fill('5');await dist().press('Enter');await gone();await cnt(6);
d=await doc();const aOff=d.sketches[0].entities[5];eq(aOff.type,'arc');assert.notEqual(aOff.id,arcId);near(aOff.data.center[0],-35,.05,'arc center x');near(aOff.data.center[1],-20,.05,'arc center y');near(aOff.data.radius,15,.05,'arc offset radius');near(aOff.data.startAngle,0,.01,'arc start');near(aOff.data.endAngle,Math.PI/2,.01,'arc end');
const srcArc=d.sketches[0].entities[4];near(srcArc.data.radius,10,.02,'source arc radius unchanged');near((srcArc.data.endAngle-srcArc.data.startAngle),Math.PI/2,.01,'source arc sweep unchanged');

// Live source refresh when selection changes while the panel is open.
await open();await sel(lineId);await L(`${OP}[data-offset-entity-type="line"]`).waitFor();eq(await op().getAttribute('data-offset-side'),'left');
await dist().fill('8');await side('right').click();await cancel();eq((await doc()).sketches[0].entities.length,6,'cancelled panel must not mutate geometry');

// Save / Continue / reopen keeps exact entities and IDs.
const stable=JSON.stringify((await savedFusionProject(p,pid)).document.sketches);
await L('button[aria-label="ASA CAD — на главную"]').click();await fusionLauncher(p).waitFor();
await fusionLauncher(p).getByRole('button',{name:`Продолжить: ${title}`}).click();await p.waitForURL(u=>u.pathname.includes('/cad/fusion/'));
await p.locator('.cad-app').waitFor();await L(`[data-timeline-sketch="${sid}"]`).click();await cnt(6);eq(await op().count(),0,'offset tool stays closed after reopen');
eq(JSON.stringify((await savedFusionProject(p,pid)).document.sketches),stable);
await shot('05-offset-reopened.png');
assertNoPageErrors(er,'Fusion sketch offset');console.log('Fusion sketch offset UI PASS');
}finally{await br.close()}
