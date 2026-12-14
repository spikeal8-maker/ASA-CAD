import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {root} from './drawing-lab.mjs';

await mkdir(root,{recursive:true});
const browser=await chromium.launch();
const touch=process.argv.includes('--touch');
const p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:900},hasTouch:touch,isMobile:touch});
const errors=[];
p.on('pageerror',err=>errors.push(err.message));
p.on('dialog',d=>d.accept());

const btn=name=>p.getByRole('button',{name,exact:true});
const hit=el=>touch?el.tap():el.click();
const entities=p.locator('[data-entity]');
const tool=name=>'[data-command-id="'+name+'"]';
const command=async(group,id)=>{
  await hit(btn('Все команды · '+group));
  await hit(p.locator('.kd-palette '+tool(id==='hatch'?'drawing.hatch':'draft.'+id)).first());
};
async function point(pt){
  const [x,y]=await p.locator('[data-model]').evaluate((g,pt)=>{
    const q=new DOMPoint(...pt).matrixTransform(g.getScreenCTM());
    return [q.x,q.y];
  },pt);
  if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
}
const save=()=>hit(p.locator((touch?'.kd-quick ':'.kd-ribbon ')+tool('system.save')).first());
const geom=async(id,points,group='Геометрия')=>{
  await command(group,id);
  if(touch&&points.length&&await p.locator('.kd-panel').isVisible())await hit(btn('К листу'));
  for(const pt of points)await point(pt);
  if(id==='polyline')await hit(p.locator('.kd-viewbar '+tool('draft.finish')));
};
const stop=async()=>{
  if(await p.locator('.kd-stop').isVisible())await hit(p.locator('.kd-stop'));
};
p.setDefaultTimeout(15000);
try{
  await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await hit(btn('Компас'));await hit(p.locator('[data-kind=drawing]'));
  await p.getByLabel('Шаблон чертежа').selectOption('a4');
  await hit(btn('Создать и открыть'));await p.locator('.kd-canvas').waitFor();
  await geom('bezier',[[45,115],[80,150],[130,80],[180,120]]);await stop();
  await geom('splinePoles',[[140,65],[120,90],[145,120],[145,145],[140,175]]);await stop();
  await geom('splinePoints',[[75,65],[65,100],[70,130],[75,165]]);await stop();
  await geom('bezier',[[160,170],[190,150],[215,180],[240,95]]);await stop();

  const d=p.locator('dialog.kd-rel');
  const field=t=>d.getByLabel(t,{exact:true});
  const select=i=>field('Построение').selectOption({index:i+1});
  const open=async i=>{
    await hit(btn('Параметрика и история'));await hit(d.getByRole('button',{name:/^Построения/}));await select(i);
  };
  const submit=async i=>{
    await hit(btn('Перестроить операцию'));
    await d.locator('fieldset:not([disabled])').waitFor();
    assert.deepEqual(await d.locator('[role=alert]').allTextContents(),[]);
    assert.equal(await field('Построение').evaluate(e=>e.selectedIndex),i+1);
  };
  const rules=()=>hit(d.locator('.kd-control-rules summary'));
  const add=()=>hit(btn('＋ Связь точек'));
  const close=()=>hit(btn('Закрыть параметрику'));
  const device=touch?'touch':'desktop';
  const snap=id=>p.screenshot({path:root+'/'+device+'-links-'+id+'.png'});
  const exportSheet=async stage=>{
    await save();await p.locator('.kd-title[data-document-dirty="false"]').waitFor();await p.reload();
    await entities.nth(3).waitFor({state:'attached'});await snap(stage);
    if(!touch)await hit(p.locator('.kd-menu').getByRole('button',{name:'Файл',exact:true}));
    else await hit(btn('Все команды · Ещё'));
    await hit(p.locator((touch?'.kd-palette ':'')+tool('draft.download')).first());
    await p.getByLabel('Имя файла').fill('Сплайны '+stage);
    const dl=p.waitForEvent('download');await hit(btn('Скачать'));
    const file=root+'/'+device+'-links-'+stage+'.asa-cad.json';
    await (await dl).saveAs(file);return JSON.parse(await readFile(file,'utf8')).sheets[0];
  };
  await geom('trim',[[106.875,115.625]],'Правка');await stop();
  assert.equal(await entities.count(),5);await open(0);
  await hit(btn('Восстановить вырезанный участок'));await submit(0);await close();
  assert.equal(await entities.count(),4);
  await geom('trim',[[180,120]],'Правка');await stop();
  await geom('trim',[[45,115]],'Правка');await stop();
  await open(0);await btn('Снять вторую границу').waitFor();await select(1);await rules();
  await add();await add();await field('Тип связи точек 2').selectOption('vertical');
  await add();await field('Тип связи точек 3').selectOption('dy');
  await field('Размер связи 3, мм').fill('30');
  await add();await field('Тип связи точек 4').selectOption('coincident');
  await field('Первая точка 4').selectOption('4');
  await field('Вторая кривая 4').selectOption({index:3});await field('Вторая точка 4').selectOption('0');
  await field('Тип связи точек 4').selectOption('smooth');
  await submit(1);await close();
  const before=await exportSheet('before');
  const controls=(s,i)=>s.features[i].plan.controls;
  assert.deepEqual(controls(before,1)[4],controls(before,3)[0]);
  await open(1);await rules();
  assert.equal(await field('Размер связи 3, мм').inputValue(),'30');
  await field('Размер связи 3, мм').fill('45');
  await field('Вес 3').fill('3');
  await submit(1);await select(3);
  await field('Точка 1 X').fill('155');await submit(3);await close();
  const after=await exportSheet('after');
  const [a,b]=controls(after,1);
  assert.ok(Math.abs(a[0]-b[0])<1e-6&&Math.abs(b[1]-a[1]-45)<1e-6);
  assert.equal(controls(after,1)[4][0],155);
  assert.deepEqual(controls(after,1)[4],controls(after,3)[0]);
  const [x,y]=controls(after,1)[4],u=controls(after,1)[3],v=controls(after,3)[1];
  assert.ok(Math.abs((x-u[0])*(y-v[1])-(y-u[1])*(x-v[0]))<.001);
  assert.ok((x-u[0])*(x-v[0])+(y-u[1])*(y-v[1])<0);
  assert.notDeepEqual(before.entities[0].points.at(-1),after.entities[0].points.at(-1));
  assert.deepEqual(before.entities[0].points[0],after.entities[0].points[0]);
  await open(1);await rules();
  assert.equal(await field('Размер связи 3, мм').inputValue(),'45');
  await field('Размер связи 3, мм').evaluate(e=>e.scrollIntoView({block:'center'}));
  await snap('rules');assert.ok(await d.evaluate(x=>x.scrollWidth<=x.clientWidth+1));
  await select(0);await btn('Снять вторую границу').waitFor();
  await d.locator('.kd-control-preview').evaluate(e=>e.scrollIntoView({block:'center'}));
  await snap('clip');
  await hit(btn('К точке 2'));
  assert.ok(await field('Точка 2 X').evaluate(el=>document.activeElement===el));
  await hit(btn('Ограничения · 4'));await hit(d.getByRole('button',{name:/Связи точек \(4\)/}));
  assert.equal(await field('Построение').evaluate(e=>e.selectedIndex),2);
  assert.deepEqual(errors,[]);
  console.log(device,'control chain and shared point, changing a cutter after reload, stable second end PASS');
}catch(e){
  await p.screenshot({path:root+'/links-error.png'});
  console.log(errors,await p.locator('.kd-status,[role=alert],.kd-features small').allTextContents());throw e;
}finally{await browser.close()}
