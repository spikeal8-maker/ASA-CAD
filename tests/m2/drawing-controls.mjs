import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { exercise } from './drawing-lab.mjs';

await exercise('controls',async({p,action,draw,save,snap,key,click,button,canvas,entities})=>{
  for(const name of ['Файл','Правка','Выделить','Вид','Вставка','Черчение','Оформление','Ограничения','Диагностика','Настройка','Приложения','Управление','Окно','Справка']){
    const b=p.locator('.kd-menu').getByRole('button',{name,exact:true});
    await b.click();assert.ok(await p.getByRole('menuitem').count());await key('Escape');
  }
  for(const name of ['Управление','Оформление','Черчение']){
    await p.locator('.kd-ribbon nav').getByRole('button',{name:new RegExp(name)}).click();
    assert.ok(await p.locator('.kd-ribbon .kd-tool').count()>10);
  }
  await action('draft.properties');await action('draft.tree');
  await action('draft.snap');assert.equal(await p.locator('[data-command-id="draft.snap"]').getAttribute('aria-pressed'),'false');
  await action('draft.snap');await action('draft.ortho');await draw('draft.line',[50,95],[90,105]);await key('Escape');
  assert.equal(await entities.locator('line').getAttribute('y2'),'95');await key('F8');
  await action('draft.select');await click(70,95);await action('draft.edit');
  await p.getByLabel('Длина',{exact:true}).fill('50');await button('Применить').click();
  assert.equal(await entities.locator('line').getAttribute('x2'),'100');
  const grip=canvas.locator('[data-grip="1"]');
  const box=await grip.boundingBox();
  const scale=await p.locator('[data-model]').evaluate(n=>n.getScreenCTM().a);
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();
  await p.mouse.move(box.x+box.width/2+20*scale,box.y+box.height/2,{steps:5});await p.mouse.up();
  assert.equal(await entities.locator('line').getAttribute('x2'),'120');
  await key('Control+z');assert.equal(await entities.locator('line').getAttribute('x2'),'100');
  await click(70,95);
  await action('draft.copy');assert.equal(await entities.count(),2);
  await action('draft.delete');assert.equal(await entities.count(),1);
  await action('system.undo');await action('system.redo');assert.equal(await entities.count(),1);
  await action('draft.zoomIn');assert.equal(await canvas.getAttribute('data-zoom'),'1.25');
  await action('draft.zoomOut');assert.equal(await canvas.getAttribute('data-zoom'),'1');
  const at=()=>p.locator('[data-model]').evaluate(n=>n.getScreenCTM().e);
  const x=await at();await action('draft.pan');await p.mouse.move(900,500);await p.mouse.down();
  await p.mouse.move(965,490,{steps:4});await p.mouse.up();assert.ok(Math.abs((await at())-x-65)<1);
  await action('view.fit');assert.ok(Math.abs((await at())-x)<1);await key('Escape');
  await draw('draft.polyline',[130,90],[170,110],[175,120]);await button('Завершить ломаную ↵').click();await key('Escape');
  await draw('draft.aux',[40,75],[80,75]);await key('Escape');await save();
  const [w,h,n,extra,style]=await printFrame(p,action);
  assert.deepEqual([w,h,n,extra],['297mm','210mm',2,0]);assert.match(style,/size:297mm 210mm/);
  await action('drawing.sheet');await p.locator('select[name=format]').selectOption('A3');
  await p.locator('select[name=scale]').selectOption('0.5');await button('Применить').click();
  assert.equal(await canvas.getAttribute('data-width'),'420');assert.match(await p.locator('[data-stamp]').textContent(),/1:2/);
  await save();await p.reload();await canvas.waitFor();
  assert.equal(await canvas.getAttribute('data-width'),'420');
  await p.setViewportSize({width:390,height:844});
  await p.locator('.kd-portable').getByRole('button',{name:'Все команды · Геометрия'}).click();await action('draft.circle');
  assert.equal(await canvas.getAttribute('data-mode'),'circle');await key('Escape');await snap('phone');
});

await exercise('ellipse-grip',async({p,draw,key,click,canvas,entities,save})=>{
  await draw('draft.ellipse',[80,100],[110,120]);await key('Escape');await click(110,100);
  const grip=canvas.locator('[data-grip="0"]');
  await grip.waitFor();
  const box=await grip.boundingBox();
  const scale=await p.locator('[data-model]').evaluate(n=>n.getScreenCTM().a);
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();
  await p.mouse.move(box.x+box.width/2+10*scale,box.y+box.height/2,{steps:4});await p.mouse.up();
  await save();await p.reload();await canvas.waitFor();
  const shape=await entities.locator('ellipse').evaluate(n=>['cx','cy','rx','ry'].map(k=>Number(n.getAttribute(k))));
  assert.deepEqual(shape,[90,100,30,20]);
});

async function printFrame(p,action){
  const printed=p.waitForEvent('frameattached');
  await p.evaluate(()=>{
    const observer=new MutationObserver(()=>{
      const f=document.querySelector('iframe[title="Печать чертежа"]');
      if(!f)return;
      const d=f.contentDocument;
      const svg=d.querySelector('svg');
      document.body.dataset.result=JSON.stringify([svg.getAttribute('width'),svg.getAttribute('height'),
        d.querySelectorAll('[data-entity]').length,d.querySelectorAll('[data-auxiliary],[data-pick],[data-hit],#kd-grid').length,d.querySelector('style').textContent]);
      observer.disconnect();
    });
    observer.observe(document.body,{childList:true});
  });
  await action('draft.print');await printed;
  return JSON.parse(await p.locator('body').getAttribute('data-result'));
}

await exercise('fragment-export',async({p,action,draw,key,button,canvas})=>{
  await action('system.new');await p.locator('[data-kind=fragment]').click();
  await button('Создать и открыть').click();await p.locator('[data-document-kind=fragment]').waitFor();
  await draw('draft.aux',[40,70],[80,70]);await key('Escape');
  const preview=p.locator('dialog[open] svg');
  await action('draft.printPreview');
  assert.equal(await preview.getAttribute('viewBox'),'0 0 300 200');
  assert.equal(await preview.locator('[data-entity]').count(),0);
  await button('Закрыть').click();
  await draw('draft.line',[60,90],[110,110]);await key('Escape');
  await action('view.fit');assert.ok(Number(await canvas.getAttribute('data-zoom'))>1);
  await action('draft.printPreview');
  assert.equal(await preview.getAttribute('viewBox'),'55 85 60 30');
  await button('Закрыть').click();
  const [download]=await Promise.all([p.waitForEvent('download'),action('draft.svg')]);
  const svg=await readFile(await download.path(),'utf8');
  assert.match(svg,/viewBox="55 85 60 30"/);assert.doesNotMatch(svg,/data-auxiliary/);
  const [w,h,n,extra,style]=await printFrame(p,action);
  assert.deepEqual([w,h,n,extra],['60mm','30mm',1,0]);assert.match(style,/size:60mm 30mm/);
  assert.equal(await canvas.locator('[data-auxiliary]').count(),1);
});
