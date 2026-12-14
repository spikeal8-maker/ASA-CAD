import assert from 'node:assert/strict';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';
import {mkdir} from 'node:fs/promises';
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
p.setDefaultTimeout(9000);
try{
  await p.goto(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/');
  await hit(btn('Компас'));await hit(p.locator('[data-kind=drawing]'));
  await p.getByLabel('Шаблон чертежа').selectOption('a4');
  await hit(btn('Создать и открыть'));await p.locator('.kd-canvas').waitFor();
  await geom('line',[[65,110],[85,110]]);await stop();
  await geom('circle',[[160,120],[170,120]]);await stop();
  const panel=p.locator('.kd-panel');
  const input=(key,n)=>panel.getByLabel(key,{exact:true}).fill(String(n));
  const apply=()=>hit(panel.getByRole('button',{name:'Применить',exact:true}));
  await geom('array',[[75,110]],'Правка');

  await input('Столбцов',2);await input('Строк',3);
  await input('Смещение X',35);await input('Смещение Y',20);
  await apply();assert.equal(await entities.count(),7);
  await geom('polarArray',[[170,120]],'Правка');
  if(touch&&!await panel.isVisible())await hit(p.locator('.kd-parameters'));
  await input('Центр X',185);await input('Центр Y',120);await input('Всего позиций',4);
  await apply();assert.equal(await entities.count(),10);
  const reopen=async n=>{
    await save();await p.locator('.kd-title[data-document-dirty="false"]').waitFor();await p.reload();
    await entities.nth(n-1).waitFor({state:'attached'});
    await hit(btn('Параметрика и история'));
  };
  const dialog=p.locator('dialog.kd-rel');
  const edit=(name,value)=>dialog.getByLabel(name,{exact:true}).fill(String(value));
  await reopen(10);
  await dialog.getByLabel('Объект 1').selectOption({index:1});
  await edit('Значение ограничения',26);
  await hit(btn('Добавить ограничение'));
  await dialog.locator('.kd-rel-list button').first().waitFor();
  await hit(btn('Массивы · 2'));
  await edit('Шаг Y, мм',24);await edit('Строк',2);
  await hit(btn('Перестроить массив').first());
  await edit('Всего позиций',6);await edit('Угол массива, °',270);
  await hit(btn('Перестроить массив').last());
  assert.deepEqual(await dialog.getByRole('alert').allTextContents(),[]);
  await hit(btn('Закрыть параметрику'));await reopen(10);
  await hit(btn('Массивы · 2'));
  for(const [name,value] of [['Шаг Y, мм','24'],['Строк','2'],['Всего позиций','6'],['Угол массива, °','270']])
    assert.equal(await dialog.getByLabel(name,{exact:true}).inputValue(),value);
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await p.screenshot({path:root+'/repeat-'+(touch?'phone':'desktop')+'.png'});
  await hit(btn('Закрыть параметрику'));
  const lengths=await entities.locator('line').evaluateAll(lines=>lines.map(l=>Math.hypot(
    l.x2.baseVal.value-l.x1.baseVal.value,l.y2.baseVal.value-l.y1.baseVal.value)));
  assert.equal(lengths.length,4);for(const l of lengths)assert.ok(Math.abs(l-26)<1e-4);
  assert.equal(await entities.count(),10);
  assert.deepEqual(errors,[]);
  console.log(touch?'touch':'desktop','grid and polar arrays with persisted master PASS');
}catch(e){
  await p.screenshot({path:root+'/repeat-error.png'});
  console.log(errors,await p.locator('.kd-status,[role=alert]').allTextContents());throw e;
}finally{await browser.close();}