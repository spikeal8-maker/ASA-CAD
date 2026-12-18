import {mkdirSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {assertNoPageErrors,createFusionPart,createFusionXYSketch,fusionLauncher,launchFusionBrowser,newFusionPage} from './FusionBrowserHarness.mjs';
import {noSnap} from './FusionMeasureHarness.mjs';
import {OV,addTrimExtendLine,closeWithEscape,eq,extendItem,gridClick,linesOf,ok,openModifyMenu,pointNear,quick,readDocument,solved,status,surface,trimBtn} from './SketchTrimExtendHarness.mjs';

const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/',title='Fusion sketch trim extend';
const out=process.env.ASA_FUSION_SKETCH_TRIM_DIR??path.join(os.tmpdir(),'opencode','fusion-sketch-trim');
mkdirSync(out,{recursive:true});
const br=await launchFusionBrowser(),{page:p,errors:er}=await newFusionPage(br);
try{
await p.setViewportSize({width:1440,height:900});
await p.goto(base,{waitUntil:'networkidle'});
const pid=await createFusionPart(p,title),sid=await createFusionXYSketch(p);
const L=s=>p.locator(s),K=k=>p.keyboard.press(k);
const shot=n=>p.screenshot({path:path.join(out,n)});

// Empty sketch: Trim/Extend disabled with honest Russian reasons.
eq(await trimBtn(p).isEnabled(),false,'Trim requires eligible entity');
await L('.live-search').fill('Обрезать');
const searchTrim=L('.live-search-results [data-command-id="sketch.trim"]');
await searchTrim.waitFor();
eq(await searchTrim.isEnabled(),false);
ok(/Создайте отрезок, окружность или дугу эскиза/.test(await searchTrim.getAttribute('title')));
await L('.live-search').fill('');
await openModifyMenu(p);
const emptyExtend=extendItem(p);await emptyExtend.waitFor();
eq(await emptyExtend.isDisabled(),true);
ok(/Создайте отрезок или дугу эскиза/.test(await emptyExtend.getAttribute('title')));
await K('Escape');await emptyExtend.waitFor({state:'detached'});
await noSnap(p);

await addTrimExtendLine(p,[-20,0],[20,0],1);
await addTrimExtendLine(p,[-10,-10],[-10,10],2);
await addTrimExtendLine(p,[10,-10],[10,10],3);
const ids=await L(`${OV} [data-sketch-entity-id]`).evaluateAll(ns=>ns.map(n=>n.getAttribute('data-sketch-entity-id')));
eq(ids.length,3);const target=ids[0];

// Trim via promoted ribbon control, then undo/redo keeps tool active.
eq(await trimBtn(p).getAttribute('aria-label'),'Обрезать');
eq(await trimBtn(p).isEnabled(),true);
await trimBtn(p).click();
await surface(p,'sketch.trim').waitFor();await status(p,'trim').waitFor();
eq(await trimBtn(p).getAttribute('aria-pressed'),'true');
ok(/щёлкните участок/.test(await status(p,'trim').textContent()));
await shot('01-trim-active.png');
await gridClick(p,[0,0],350);await solved(p,4);
ok(/Обрезано/.test(await status(p,'trim').getAttribute('data-trim-extend-notice')));
let d=await readDocument(p,pid);eq(linesOf(d).length,4);
const primary=d.sketches[0].entities.find(e=>e.id===target);
eq(primary.type,'line');pointNear(primary.data.from,[-20,0],'primary from');pointNear(primary.data.to,[-10,0],'primary to');
ok(linesOf(d).some(e=>e.id!==target&&Math.abs(e.data.from[0]-10)<.1&&Math.abs(e.data.to[0]-20)<.1),'secondary trimmed segment');
const trimmedSketch=JSON.stringify(d.sketches);
await shot('02-trimmed.png');
await quick(p,'system.undo').click();await solved(p,3);
eq(await surface(p,'sketch.trim').count(),1,'tool stays active across undo');
d=await readDocument(p,pid);eq(linesOf(d).length,3);
const restored=d.sketches[0].entities.find(e=>e.id===target);
pointNear(restored.data.from,[-20,0],'undo from');pointNear(restored.data.to,[20,0],'undo to');
await quick(p,'system.redo').click();await solved(p,4);
eq(JSON.stringify((await readDocument(p,pid)).sketches),trimmedSketch,'redo restores exact trim');

// Escape closes; search activates Trim, empty pick gives visible error, valid pick trims.
await quick(p,'system.undo').click();await solved(p,3);
await closeWithEscape(p,'sketch.trim');
await L('.live-search').fill('Обрезать');
const sr=L('.live-search-results [data-command-id="sketch.trim"]');
await sr.waitFor();eq(await sr.isEnabled(),true);
await sr.click();await surface(p,'sketch.trim').waitFor();
eq(await trimBtn(p).getAttribute('aria-pressed'),'true');
await gridClick(p,[0,25],250);
eq(await status(p,'trim').getAttribute('data-trim-extend-error'),'true');
ok(/Укажите участок/.test(await status(p,'trim').textContent()));
await L('.live-toast').waitFor();ok(/Укажите участок/.test(await L('.live-toast').textContent()));
await gridClick(p,[0,0],350);await solved(p,4);
eq(await status(p,'trim').getAttribute('data-trim-extend-error'),'false');
d=await readDocument(p,pid);eq(linesOf(d).length,4);
ok(linesOf(d).some(e=>e.id!==target&&Math.abs(e.data.from[0]-10)<.1&&Math.abs(e.data.to[0]-20)<.1),'search trim executed');

// Extend a line to the nearest boundary via SketchModifyPanel menu.
await addTrimExtendLine(p,[-30,5],[-20,5],5);
eq(await surface(p,'sketch.trim').count(),0,'starting another command closes trim');
d=await readDocument(p,pid);
const l3=linesOf(d).find(e=>Math.abs(e.data.from[1]-5)<.1);ok(l3,'extend target line exists');
await openModifyMenu(p);
const mi=extendItem(p);await mi.waitFor();
eq(await mi.isEnabled(),true);eq(await mi.getAttribute('data-command-id'),'sketch.extend');
eq(await mi.getAttribute('aria-label'),'Продлить');
await mi.click();
await surface(p,'sketch.extend').waitFor();await status(p,'extend').waitFor();
ok(/щёлкните кривую/.test(await status(p,'extend').textContent()));
await gridClick(p,[-21,5],350);await solved(p,5);
ok(/Продлено/.test(await status(p,'extend').getAttribute('data-trim-extend-notice')));
d=await readDocument(p,pid);const ext=d.sketches[0].entities.find(e=>e.id===l3.id);
pointNear(ext.data.from,[-30,5],'extend from');pointNear(ext.data.to,[-10,5],'extend to boundary');
await shot('03-extended.png');
const endX=x=>p.waitForFunction(([id,v])=>{const n=document.querySelector(`[data-testid="cad-sketch-overlay"] line[data-sketch-entity-id="${id}"]`);return n&&Math.abs(Number(n.getAttribute('x2'))-v)<.1;},[l3.id,x]);
await quick(p,'system.undo').click();await endX(-20);
eq(await surface(p,'sketch.extend').count(),1,'extend tool stays active after undo');
await quick(p,'system.redo').click();await endX(-10);
d=await readDocument(p,pid);pointNear(d.sketches[0].entities.find(e=>e.id===l3.id).data.to,[-10,5],'redo extend to');

// No boundary beyond the other end: rejected, visible feedback, unchanged document.
const extendedSketch=JSON.stringify(d.sketches);
await gridClick(p,[-29,5],300);
await p.waitForFunction(()=>document.querySelector('[data-testid="fusion-trim-extend-status"]')?.getAttribute('data-trim-extend-error')==='true');
ok(/Продление/.test(await status(p,'extend').textContent()));
const toast=L('.live-toast');await toast.waitFor();ok(/Продление/.test(await toast.textContent()));
eq(JSON.stringify((await readDocument(p,pid)).sketches),extendedSketch,'rejected extend leaves document unchanged');
await shot('04-extend-rejected.png');
await closeWithEscape(p,'sketch.extend');

// Reopen the saved project and sketch: geometry survives.
const stable=JSON.stringify((await readDocument(p,pid)).sketches);
await L('button[aria-label="ASA CAD — на главную"]').click();await fusionLauncher(p).waitFor();
await fusionLauncher(p).getByRole('button',{name:`Продолжить: ${title}`,exact:true}).click();
await p.waitForURL(u=>u.pathname.includes('/cad/fusion/'));
await p.locator('.cad-app').waitFor();
await L(`[data-timeline-sketch="${sid}"]`).click();await solved(p,5);
eq(JSON.stringify((await readDocument(p,pid)).sketches),stable,'reopen preserves trim/extend geometry');
await shot('05-reopened.png');
assertNoPageErrors(er,'Fusion sketch trim/extend');
console.log('Fusion sketch trim/extend UI PASS');
}finally{await br.close()}
