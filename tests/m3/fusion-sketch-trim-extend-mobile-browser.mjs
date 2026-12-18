import {mkdirSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {assertNoPageErrors,createFusionPart,createFusionXYSketch,launchFusionBrowser} from './FusionBrowserHarness.mjs';
import {noSnap} from './FusionMeasureHarness.mjs';
import {assertVisibleTouchTarget,newTouchPage} from './M3BrowserHarness.mjs';
import {eq,ok,pointNear,readDocument,status,surface,trimBtn} from './SketchTrimExtendHarness.mjs';

const base=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const out=process.env.ASA_FUSION_SKETCH_TRIM_DIR??path.join(os.tmpdir(),'opencode','fusion-sketch-trim');
mkdirSync(out,{recursive:true});
const br=await launchFusionBrowser(),{context,page:p,errors:er}=await newTouchPage(br);
try{
await p.goto(base,{waitUntil:'networkidle'});
const pid=await createFusionPart(p,'Fusion sketch trim phone');
await createFusionXYSketch(p);
const L=s=>p.locator(s),K=k=>p.keyboard.press(k),z=ms=>p.waitForTimeout(ms);
const shot=n=>p.screenshot({path:path.join(out,n)});
const screen=pt=>p.evaluate(pt=>{const m=document.querySelector('[data-sketch-layer=grid] > g').getScreenCTM(),q=new DOMPoint(pt[0],-pt[1]).matrixTransform(m);return{x:q.x,y:q.y}},pt);
const tap=async(pt,w=140)=>{const q=await screen(pt);await assertVisibleTouchTarget(p,q.x,q.y);await p.touchscreen.tap(q.x,q.y);await z(w)};
const solved=n=>p.locator(`[data-testid="cad-sketch-overlay"][data-entity-count="${n}"]`).waitFor();
const layout=async(label,w,h)=>{
 const r=await p.evaluate(()=>({over:document.documentElement.scrollWidth-innerWidth}));
 eq(r.over,0,label+' horizontal overflow');
 const small=await p.evaluate(()=>[...document.querySelectorAll('.live-sketch-ribbon .live-tool')].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&getComputedStyle(e).visibility!=='hidden'}).map(e=>{const b=e.getBoundingClientRect();return[e.getAttribute('data-command-id'),b.width,b.height]}).filter(([,w,h])=>w<43.5||h<43.5));
 eq(small.length,0,label+' touch targets '+JSON.stringify(small));
 const tb=await trimBtn(p).boundingBox();ok(tb&&tb.width>=44&&tb.height>=44,label+' Trim target');
 const st=await status(p,'trim').boundingBox();ok(st&&st.x>=0&&st.x+st.width<=w+1&&st.y>=0&&st.y+st.height<=h+1,label+' status visible');
};
const addTouchLine=async(from,to,n)=>{
 await L('.live-sketch-ribbon [data-native-command="DrawPolyline"][data-command-id="sketch.line"]').click();
 await surface(p,'line').waitFor();
 await L('[data-testid="part-model-stage"][data-line-solver-ready="true"]').waitFor();
 await tap(from);await tap(to,220);await solved(n);
 await K('Escape');await L('.live-workarea[data-active-command=""]').waitFor();
};

// Phone: disable snap, collapse the palette sheet, draw two crossing lines by touch.
await noSnap(p);
const pal=L('.live-sketch-palette');
if(await pal.getAttribute('data-collapsed')!=='true')await pal.locator('header button').first().click();
eq(await trimBtn(p).isEnabled(),false,'empty sketch disables Trim');
await addTouchLine([-20,0],[20,0],1);
await addTouchLine([0,-15],[0,15],2);
await trimBtn(p).scrollIntoViewIfNeeded();
eq(await trimBtn(p).isEnabled(),true,'eligible lines enable Trim');
await trimBtn(p).click();
await surface(p,'sketch.trim').waitFor();await status(p,'trim').waitFor();
await layout('phone',390,844);

// Touch error feedback, then successful single-intersection trim of the clicked side.
await tap([30,30],250);
eq(await status(p,'trim').getAttribute('data-trim-extend-error'),'true');
ok(/Укажите участок/.test(await status(p,'trim').textContent()));
await tap([10,0],350);
eq(await status(p,'trim').getAttribute('data-trim-extend-error'),'false');
ok(/Обрезано/.test(await status(p,'trim').getAttribute('data-trim-extend-notice')));
const d=await readDocument(p,pid);
const horiz=d.sketches[0].entities.find(e=>e.type==='line'&&Math.abs(e.data.from[1])<.1&&Math.abs(e.data.to[1])<.1);
ok(horiz,'trimmed horizontal line persisted');
pointNear(horiz.data.from,[-20,0],'phone trim from');pointNear(horiz.data.to,[0,0],'phone trim to');
await shot('06-phone-trim.png');

// Tablet orientation keeps the active tool and layout/touch floors intact.
await p.setViewportSize({width:768,height:1024});await z(300);
eq(await surface(p,'sketch.trim').count(),1,'trim tool survives orientation change');
eq(await trimBtn(p).getAttribute('aria-pressed'),'true');
await layout('tablet',768,1024);
await shot('07-tablet-trim.png');
await trimBtn(p).scrollIntoViewIfNeeded();
await trimBtn(p).click();
await surface(p,'sketch.trim').waitFor({state:'detached'});
await status(p,'trim').waitFor({state:'detached'});
assertNoPageErrors(er,'Fusion sketch trim/extend touch');
console.log('Fusion sketch trim/extend touch UI PASS');
}finally{await context.close();await br.close()}
