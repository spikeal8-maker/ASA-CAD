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
  await geom('line',[[105,70],[105,180]]);await stop();
  await geom('bezier',[[45,135],[85,180],[125,90],[165,135]]);await stop();
  await geom('trim',[[45,135]],'Правка');await stop();
  await geom('rectangle',[[185,85],[245,150]]);await stop();
  await geom('fillet',[[185,150]]);await stop();
  await geom('line',[[40,90],[150,90]]);await stop();
  await geom('trim',[[45,90]],'Правка');await stop();
  await geom('splinePoles',[[35,190],[85,155],[110,180],[175,180],[205,175]]);await stop();
  const d=p.locator('dialog.kd-rel');
  const field=name=>d.getByLabel(name,{exact:true});
  const reopen=async()=>{
    await save();await p.locator('.kd-title[data-document-dirty="false"]').waitFor();await p.reload();
    await entities.nth(5).waitFor({state:'attached'});
    await hit(btn('Параметрика и история'));await hit(d.getByRole('button',{name:/^Построения/}));
    assert.equal(await field('Построение').locator('option').count(),5);
  };
  const names=['Точка 2 Y','Радиус скругления, мм','Отступ от границы, мм','Вес 3'];
  const values=['171','12','8','2'];
  const select=i=>field('Построение').selectOption({index:i+1});
  await reopen();
  for(let i=0;i<4;i++){
    await select(i);
    if(!i)await btn('Снять усечение по границе').waitFor();
    await field(names[i]).fill(values[i]);
    await hit(btn('Перестроить операцию'));
    assert.deepEqual(await d.locator('[role=alert]').allTextContents(),[]);
  }
  await hit(btn('Закрыть параметрику'));await reopen();
  for(let i=0;i<4;i++){
    await select(i);assert.equal(await field(names[i]).inputValue(),values[i]);
    if(i===0)await btn('Снять усечение по границе').waitFor();
    assert.ok(await d.evaluate(x=>x.scrollWidth<=x.clientWidth+1));
    await p.screenshot({path:root+'/feature-'+(touch?'phone':'desktop')+'-'+i+'.png'});
  }
  await hit(btn('Закрыть параметрику'));
  assert.equal(await entities.count(),6);
  assert.deepEqual(errors,[]);
  console.log(touch?'touch':'desktop','Live Bezier trim, fillet, trim offset and spline weight after reopen PASS');
}catch(e){
  await p.screenshot({path:root+'/feature-error.png'});
  console.log(errors,await p.locator('.kd-status,[role=alert]').allTextContents(),await p.locator('.kd-features option:checked').allTextContents());throw e;
}finally{await browser.close();}