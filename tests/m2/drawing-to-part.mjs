import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {root} from './drawing-lab.mjs';

await mkdir(root,{recursive:true});
const home=process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const browser=await chromium.launch();
const ready='[data-testid="cad-viewport"][data-bounds*=","]';
async function run(touch){
  const device=touch?'phone':'desktop';
  const p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:900},hasTouch:touch,isMobile:touch});
  p.setDefaultTimeout(15000);
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('dialog',d=>{errors.push(d.message());void d.dismiss();});
  const btn=name=>p.getByRole('button',{name,exact:true});
  const hit=el=>touch?el.tap():el.click();
  const snap=id=>p.screenshot({path:root+'/'+device+'-part-'+id+'.png'});
  const dialog=p.locator('dialog.kd-solid');
  const field=name=>dialog.getByLabel(name,{exact:true});
  const open=()=>hit(p.locator('.kd-viewbar [data-command-id="draft.toPart"]'));
  const check=async()=>{
    await p.locator(ready).first().waitFor({timeout:90000});
    const v=(await p.locator(ready).first().getAttribute('data-bounds')).split(',').map(Number);
    assert.ok(Math.abs(v[2]+6.25)<.001&&Math.abs(v[5]-6.25)<.001,JSON.stringify(v));
    return v;
  };
  async function geom(tool,points){
    await hit(btn('Все команды · Геометрия'));
    await hit(p.locator('.kd-palette [data-command-id="draft.'+tool+'"]').first());
    if(touch&&await p.locator('.kd-panel').isVisible())await hit(btn('К листу'));
    for(const pt of points){
      const [x,y]=await p.locator('[data-model]').evaluate((g,pt)=>{
        const q=new DOMPoint(...pt).matrixTransform(g.getScreenCTM());
        return [q.x,q.y];
      },pt);
      if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
    }
    if(await p.locator('.kd-stop').isVisible())await hit(p.locator('.kd-stop'));
  }
  try{
    await p.goto(home);
    await hit(btn('Компас'));await hit(p.locator('[data-kind=drawing]'));
    await p.getByLabel('Шаблон чертежа').selectOption('a4');
    await hit(btn('Создать и открыть'));await p.locator('.kd-canvas').waitFor();
    await open();assert.equal(await btn('Построить 3D').isEnabled(),false);await hit(btn('Отмена'));
    await geom('rectangle',[[40,75],[180,175]]);
    await geom('circle',[[110,125],[135,125]]);
    const source=p.url();
    await open();
    assert.equal(await dialog.locator('polygon.hole').count(),1);
    await hit(dialog.locator('summary'));
    await hit(dialog.locator('details input'));
    assert.equal(await dialog.locator('polygon.hole').count(),0);
    await hit(dialog.locator('details input'));
    await field('Расстояние, мм').fill('-1');
    assert.equal(await btn('Построить 3D').isEnabled(),false);
    await field('Расстояние, мм').fill('12,5');
    await dialog.getByRole('combobox',{name:'Направление'}).selectOption('symmetric');
    await field('Название детали').fill('Плита с отверстием');
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await snap('profile');
    // A click during the cold kernel load must not invalidate the job and leave the dialog disabled.
    let resume;
    const gate=new Promise(resolve=>{resume=resolve;});
    await p.route('**/opencascade*.wasm',async route=>{await gate;await route.continue();},{times:1});
    try{
      await hit(btn('Построить 3D'));
      await dialog.locator('polygon.hole').dispatchEvent('click');
      assert.equal(await dialog.locator('polygon.hole').count(),1);
    }finally{resume();}
    const v=await check();
    await snap('preview');
    await field('Расстояние, мм').fill('25');
    assert.equal(await btn('Создать в новой вкладке').count(),0);
    await field('Расстояние, мм').fill('12,5');await hit(btn('Построить 3D'));await check();
    const [download]=await Promise.all([p.waitForEvent('download'),hit(btn('Скачать деталь'))]);
    const file=root+'/'+device+'-part.asa-cad.json';
    await download.saveAs(file);
    const part=JSON.parse(await readFile(file,'utf8'));
    assert.equal(part.kind,'part');assert.equal(part.features[0].parameters.distance,12.5);
    assert.equal(part.sketches[0].entities.filter(e=>e.type==='circle').length,1);
    await hit(btn('Создать в новой вкладке'));await dialog.waitFor({state:'detached'});
    assert.deepEqual(await check(),v);assert.notEqual(p.url(),source);
    await p.reload();assert.deepEqual(await check(),v);
    if(touch)assert.equal(await p.locator('.k-management-panel').isVisible(),false);
    await snap('reopened');
    await hit(p.locator('.kd-documents [role=tab]').first());
    await p.locator('.kd-canvas').waitFor();assert.equal(p.url(),source);
    assert.equal(await p.locator('[data-entity]').count(),2);
    await p.goto(home);
    await hit(btn('Открыть проект — Компас'));
    await p.locator('.cad-import input[type=file]').setInputFiles(file);
    await hit(p.locator('.cad-import button'));assert.deepEqual(await check(),v);
    assert.deepEqual(errors,[]);
    console.log(device,'PASS drawing → sketch + hole → preview → native part → reload → drawing → file',v);
  }catch(e){
    await snap('failure');console.error(errors,await dialog.allTextContents());throw e;
  }finally{await p.close();}
}
try{await run(false);await run(true);}finally{await browser.close();}
