import {mkdirSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {assertNoPageErrors,createFusionPart,createFusionXYSketch,fusionLauncher,launchFusionBrowser,newFusionPage} from './FusionBrowserHarness.mjs';
import {noSnap} from './FusionMeasureHarness.mjs';
import {addTrimExtendLine,gridClick,quick,readDocument,solved} from './SketchTrimExtendHarness.mjs';
import {EMPTY_REASON,addLinearDimension,alert,assertFilletGeometry,assertInvalidRadii,cancelBtn,eq,expectClosed,expectOpen,filletBtn,filletItem,linesOf,modMenu,ok,okBtn,panel,pickPair,preview,radiusInput,searchFillet,status,surface} from './SketchFilletHarness.mjs';

const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/',title='Fusion sketch fillet';
const out=process.env.ASA_FUSION_SKETCH_FILLET_DIR??path.join(os.tmpdir(),'opencode','fusion-sketch-fillet');
mkdirSync(out,{recursive:true});
const br=await launchFusionBrowser(),{page:p,errors:er}=await newFusionPage(br);
try{
await p.goto(base,{waitUntil:'networkidle'});
const pid=await createFusionPart(p,title),sid=await createFusionXYSketch(p);
const L=s=>p.locator(s),K=k=>p.keyboard.press(k),click=(pt,w)=>gridClick(p,pt,w);
const shot=n=>p.screenshot({path:path.join(out,n)});
const sketchOf=async()=>JSON.stringify((await readDocument(p,pid)).sketches);

// Empty sketch: ribbon, search and Modify menu expose honest Russian disabled reasons.
eq(await filletBtn(p).isEnabled(),false,'empty sketch disables Fillet');
const emptySearch=await searchFillet(p);
eq(await emptySearch.isEnabled(),false,'empty sketch disabled in search');
ok(EMPTY_REASON.test(await emptySearch.getAttribute('title')),'search reason');
await L('.live-search').fill('');
await modMenu(p).click();
const emptyItem=filletItem(p);await emptyItem.waitFor();
eq(await emptyItem.isDisabled(),true,'Modify menu item disabled');
ok(EMPTY_REASON.test(await emptyItem.getAttribute('title')),'menu reason');
await K('Escape');await emptyItem.waitFor({state:'detached'});
await noSnap(p);
await addTrimExtendLine(p,[0,0],[20,0],1);
await addTrimExtendLine(p,[0,0],[0,20],2);
if(await L('.cad-app').getAttribute('data-selected-sketch-entity-id')){await K('Escape');await L('.cad-app[data-selected-sketch-entity-id=""]').waitFor();}
const ids=linesOf(await readDocument(p,pid)).map(entity=>entity.id);
eq(ids.length,2);
await addLinearDimension(p,ids[0],20);await solved(p,2);
if(await L('.cad-app').getAttribute('data-selected-sketch-entity-id')){await L('.cad-app').focus();await K('Escape');await L('.cad-app[data-selected-sketch-entity-id=""]').waitFor();}
const before=await sketchOf();

// Ribbon opens the panel/tool surface with default radius and clear initial state.
eq(await filletBtn(p).isEnabled(),true,'two lines enable Fillet');
await filletBtn(p).click();
await expectOpen(p);
eq(await panel(p).getAttribute('data-fillet-first'),'');
eq(await radiusInput(p).inputValue(),'5');
eq(await okBtn(p).isDisabled(),true);
eq(await panel(p).getAttribute('data-fillet-valid'),'false');
ok(/Выберите два/.test(await panel(p).textContent()),'hint before selection');

// Empty pick reports an explicit error without mutating the document.
await gridClick(p,[40,35],220);
await p.waitForFunction(()=>document.querySelector('[data-testid="fusion-sketch-fillet-status"]')?.getAttribute('data-fillet-error')==='true');
ok(/Укажите отрезок/.test(await status(p).textContent()),'status empty-pick error');
await alert(p).waitFor();ok(/Укажите отрезок/.test(await alert(p).textContent()),'panel empty-pick error');
await L('.live-toast').waitFor();ok(/Укажите отрезок/.test(await L('.live-toast').textContent()),'toast error');
eq(await sketchOf(),before,'empty pick leaves document unchanged');

await pickPair(p,click,[14,0],[0,14],ids);
ok(/R5/.test(await status(p).textContent()),'preview radius in status');
await assertInvalidRadii(p,[['0',/Радиус скругления/],['abc',/Радиус скругления/],['50',/слишком велик/]]);
await radiusInput(p).fill('2');
await preview(p).waitFor({state:'attached'});
eq(await alert(p).count(),0);
ok(/R2/.test(await status(p).textContent()),'updated preview radius');
await shot('01-fillet-preview.png');

// Escape cancels the tool and restores editor focus without mutating geometry.
await K('Escape');
await expectClosed(p,'Escape');
eq(await sketchOf(),before,'Escape leaves document unchanged');

// Search opens Fillet; Cancel closes it without mutation.
const sr=await searchFillet(p);
eq(await sr.isEnabled(),true,'search enables Fillet for two lines');
ok(/Скругление/.test(await sr.textContent()),'search label');
await sr.click();
await expectOpen(p);
await L('.live-search').fill('');
await pickPair(p,click,[14,0],[0,14]);
await cancelBtn(p).click();
await expectClosed(p,'Cancel');
eq(await sketchOf(),before,'Cancel leaves document unchanged');

// Modify menu opens Fillet; Enter in the radius field commits one undoable frame.
await modMenu(p).click();
const mi=filletItem(p);await mi.waitFor();
eq(await mi.isEnabled(),true);
eq(await mi.getAttribute('data-command-id'),'sketch.fillet');
eq(await mi.getAttribute('aria-label'),'Скругление эскиза');
await mi.click();
await expectOpen(p);
await pickPair(p,click,[14,0],[0,14]);
await radiusInput(p).fill('2');
ok(/R2/.test(await status(p).textContent()),'radius 2 preview');
await shot('02-fillet-preview-r2.png');
await radiusInput(p).press('Enter');
await expectClosed(p,'commit');
await p.waitForFunction(()=>/пересчитан/.test(document.querySelector('.live-toast')?.textContent??''));
const toastText=await L('.live-toast').textContent();
ok(/Скругление выполнено/.test(toastText)&&/пересчитан/.test(toastText)&&toastText.includes('20 → 18'),'commit warning toast: '+toastText);
await solved(p,3);
const d=await readDocument(p,pid);
const after=assertFilletGeometry(d,{center:[2,2],radius:2,aFrom:[2,0],aTo:[20,0],bFrom:[0,2],bTo:[0,20]});
await shot('03-fillet-committed.png');

// Undo/redo preserve exact geometry and persist across save/reopen.
await quick(p,'system.undo').click();await solved(p,2);
eq(await sketchOf(),before,'undo restores pre-fillet lines');
await quick(p,'system.redo').click();await solved(p,3);
eq(await sketchOf(),after,'redo restores exact fillet geometry');

// Marking menu exposes the same typed action in the Sketch radial slots.
await p.locator('.live-scene').click({button:'right'});
const mk=L('.live-marking');await mk.waitFor();
await mk.locator('[aria-label="Эскиз"]').click();
const slot=mk.locator('[aria-label="Скругление"]');await slot.waitFor();
eq(await slot.getAttribute('data-marking-slot'),'6');
eq(await slot.isEnabled(),true,'marking slot enabled');
await slot.click();
await expectOpen(p);
eq(await panel(p).getAttribute('data-fillet-valid'),'false');
await cancelBtn(p).click();
await expectClosed(p,'marking cancel');
eq(await sketchOf(),after,'marking cancel leaves geometry intact');

const stable=await sketchOf();
await L('.live-quickbar .live-brand').click();
await fusionLauncher(p).waitFor();
await fusionLauncher(p).getByRole('button',{name:`Продолжить: ${title}`,exact:true}).click();
await p.waitForURL(u=>u.pathname.includes('/cad/fusion/'));
await L('.cad-app').waitFor();
await L(`[data-timeline-sketch="${sid}"]`).click();
await solved(p,3);
eq(await sketchOf(),stable,'reopen preserves fillet geometry');
await shot('04-fillet-reopened.png');
assertNoPageErrors(er,'Fusion sketch fillet');
console.log('Fusion sketch fillet UI PASS');
}finally{await br.close()}
