import {mkdirSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {assertNoPageErrors,createFusionPart,createFusionXYSketch,launchFusionBrowser} from './FusionBrowserHarness.mjs';
import {noSnap} from './FusionMeasureHarness.mjs';
import {assertVisibleTouchTarget,newTouchPage} from './M3BrowserHarness.mjs';
import {alert,assertFilletGeometry,eq,expectClosed,expectOpen,filletBtn,linesOf,ok,okBtn,panel,pickPair,preview,previewArc,radiusInput,status,surface} from './SketchFilletHarness.mjs';
import {readDocument as readSavedDocument,solved as waitSolved} from './SketchTrimExtendHarness.mjs';

const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const out=process.env.ASA_FUSION_SKETCH_FILLET_DIR??path.join(os.tmpdir(),'opencode','fusion-sketch-fillet');
mkdirSync(out,{recursive:true});
const br=await launchFusionBrowser(),{context,page:p,errors:er}=await newTouchPage(br);
try{
await p.goto(base,{waitUntil:'networkidle'});
const pid=await createFusionPart(p,'Fusion sketch fillet touch');
await createFusionXYSketch(p);
const L=s=>p.locator(s),K=k=>p.keyboard.press(k),z=ms=>p.waitForTimeout(ms);
const shot=n=>p.screenshot({path:path.join(out,n)});
const screen=pt=>p.evaluate(pt=>{const m=document.querySelector('[data-sketch-layer=grid] > g').getScreenCTM(),q=new DOMPoint(pt[0],-pt[1]).matrixTransform(m);return{x:q.x,y:q.y}},pt);
const tap=async(pt,w=140)=>{const q=await screen(pt);await assertVisibleTouchTarget(p,q.x,q.y);await p.touchscreen.tap(q.x,q.y);await z(w)};
const layout=async(label,w,h)=>{
 const over=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 eq(over,0,label+' horizontal overflow');
 const box=await panel(p).boundingBox();
 ok(box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=w+1&&box.y+box.height<=h+1,label+' panel inside viewport '+JSON.stringify(box));
 const st=await surface(p).boundingBox();
 ok(st&&st.width>120&&st.height>120,label+' interaction surface');
 const btn=await filletBtn(p).boundingBox();
 ok(btn&&btn.width>=44&&btn.height>=44,label+' ribbon Fillet target '+JSON.stringify(btn));
 const input=await radiusInput(p).evaluate(n=>{const r=n.getBoundingClientRect(),c=getComputedStyle(n);return{w:r.width,h:r.height,font:parseFloat(c.fontSize)}});
 ok(input.h>=44,label+' radius input height '+input.h);
 ok(input.font>=16,label+' radius input font '+input.font);
 const targets=await p.evaluate(()=>[...document.querySelectorAll('[data-testid="fusion-sketch-fillet-panel"] button')].map(n=>{const r=n.getBoundingClientRect();return[n.textContent||n.getAttribute('aria-label'),r.width,r.height]}));
 for(const [name,bw,bh] of targets)ok(bw>=44&&bh>=44,`${label} target ${name} ${bw}x${bh}`);
 const sb=await status(p).boundingBox();
 ok(sb&&sb.x>=-1&&sb.y>=-1&&sb.x+sb.width<=w+1&&sb.y+sb.height<=h+1,label+' status inside viewport');
};
const addTouchLine=async(from,to,n)=>{
 await L('.live-sketch-ribbon [data-native-command="DrawPolyline"][data-command-id="sketch.line"]').click();
 await L('[data-testid="cad-sketch-interaction"][data-tool="line"]').waitFor();
 await L('[data-testid="part-model-stage"][data-line-solver-ready="true"]').waitFor();
 await z(300);await tap(from);await tap(to,220);await waitSolved(p,n);
 await K('Escape');await L('.live-workarea[data-active-command=""]').waitFor();
};

// Phone: disable snap, collapse palette, draw two crossing lines by touch.
await noSnap(p);
const pal=L('.live-sketch-palette');
if(await pal.getAttribute('data-collapsed')!=='true')await pal.locator('header button').first().click();
eq(await filletBtn(p).isEnabled(),false,'empty sketch disables Fillet');
await addTouchLine([-8,15],[8,15],1);
await addTouchLine([0,10],[0,22],2);
if(await L('.cad-app').getAttribute('data-selected-sketch-entity-id')){await K('Escape');await L('.cad-app[data-selected-sketch-entity-id=""]').waitFor();}
const ids=linesOf(await readSavedDocument(p,pid)).map(entity=>entity.id);
eq(ids.length,2,'two crossing lines drawn');

// Ribbon action opens Fillet on phone; layout meets touch and 16px input floors.
await filletBtn(p).scrollIntoViewIfNeeded();
eq(await filletBtn(p).isEnabled(),true,'eligible lines enable Fillet');
await filletBtn(p).tap();
await expectOpen(p);
eq(await radiusInput(p).inputValue(),'5');
await layout('phone',390,844);

// Real touch picks both lines, touch/keyboard input validates then sets R2.
await pickPair(p,tap,[6,15],[0,19],ids);
await shot('01-phone-fillet-preview.png');
const input=radiusInput(p);
await input.tap();
await p.keyboard.press('Control+A');
await p.keyboard.type('0');
await alert(p).waitFor();
ok(/Радиус скругления/.test(await alert(p).textContent()),'phone invalid radius error');
eq(await preview(p).count(),0,'phone invalid radius clears preview');
eq(await okBtn(p).isDisabled(),true,'phone invalid radius disables OK');
await input.tap();
await p.keyboard.press('Control+A');
await p.keyboard.type('2');
await preview(p).waitFor({state:'attached'});
eq(await alert(p).count(),0,'phone valid radius clears error');
eq(await input.inputValue(),'2','phone radius input value');
ok(/R2/.test(await status(p).textContent()),'phone radius status');

// Orientation preserves tool, selection, preview and input state at 768x1024.
await p.setViewportSize({width:768,height:1024});await z(350);
eq(await panel(p).count(),1,'panel survives orientation');
await surface(p).waitFor();
eq(await panel(p).getAttribute('data-fillet-first'),ids[0],'first pick survives orientation');
eq(await panel(p).getAttribute('data-fillet-second'),ids[1],'second pick survives orientation');
eq(await panel(p).getAttribute('data-fillet-valid'),'true','valid preview survives orientation');
eq(await radiusInput(p).inputValue(),'2','radius input survives orientation');
await preview(p).waitFor({state:'attached'});await previewArc(p).waitFor({state:'attached'});
eq(await filletBtn(p).getAttribute('aria-pressed'),'true','ribbon stays pressed after orientation');
await layout('tablet',768,1024);
await shot('02-tablet-fillet-preview.png');

// OK commits the real tangent arc and trimmed lines; saved document proves geometry.
await okBtn(p).tap();
await expectClosed(p,'phone commit');
await waitSolved(p,3);
const doc=await readSavedDocument(p,pid);
assertFilletGeometry(doc,{center:[2,17],radius:2,aFrom:[2,15],aTo:[8,15],bFrom:[0,17],bTo:[0,22]},'touch fillet',0.01);
eq(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,'tablet overflow after commit');
await shot('03-tablet-fillet-committed.png');
assertNoPageErrors(er,'Fusion sketch fillet touch');
console.log('Fusion sketch fillet touch UI PASS');
}finally{await context.close();await br.close()}
