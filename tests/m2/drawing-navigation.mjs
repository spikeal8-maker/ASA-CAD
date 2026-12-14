import assert from 'node:assert/strict';
import { exercise } from './drawing-lab.mjs';

await exercise('drawing-tabs',async({p,action,key,button,canvas,entities,snap})=>{
  await action('draft.line');
  for(const [x,y] of [['30','50'],['90,5','75']]){
    await p.getByLabel('Координата X, мм').fill(x);
    await p.getByLabel('Координата Y, мм').fill(y);await key('Enter');
  }
  await key('Escape');
  assert.equal(await entities.locator('line').getAttribute('x2'),'90.5');
  await button('Создать документ в новой вкладке').click();
  assert.equal(await p.getByLabel('Название проекта').inputValue(),'Новый чертеж 2');
  await button('Создать и открыть').click();
  const active=(name)=>p.getByRole('tab',{name,exact:true,selected:true}).waitFor();
  await active('Новый чертеж 2');assert.equal(await entities.count(),0);
  await p.reload();await canvas.waitFor();await active('Новый чертеж 2');
  await p.getByRole('tab',{name:'Новый чертеж',exact:true}).click();await active('Новый чертеж');
  await entities.waitFor();assert.equal(await entities.locator('line').getAttribute('x2'),'90.5');
  await p.getByLabel('Масштаб экрана, %').fill('135');await key('Enter');
  assert.equal(await canvas.getAttribute('data-zoom'),'1.35');
  await p.getByTitle('Свернуть ленту',{exact:true}).click();
  assert.equal(await p.locator('.kd-ribbon').isVisible(),false);
  await p.getByTitle('Развернуть ленту',{exact:true}).click();
  await action('view.fit');await snap('live-tabs');
  await action('draft.newSheet');await button('Лист 2 · A4').waitFor();
  await p.getByRole('tab',{name:'Новый чертеж 2'}).click();await active('Новый чертеж 2');
  await p.getByRole('tab',{name:'Новый чертеж',exact:true}).click();await active('Новый чертеж');
  assert.equal(await button('Лист 2 · A4').getAttribute('aria-pressed'),'true');
  await action('draft.newSheet');await button('Закрыть Новый чертеж').click();
  await button('Остаться').click();await active('Новый чертеж');
  await action('drawing.sheet');await p.locator('input[name=designation]').fill('Исправленный лист');
  await p.getByRole('tab',{name:'Новый чертеж 2'}).click();await active('Новый чертеж 2');
  await p.getByRole('tab',{name:'Новый чертеж',exact:true}).click();await active('Новый чертеж');
  await action('drawing.sheet');assert.equal(await p.locator('input[name=designation]').inputValue(),'Исправленный лист');
},null);

await exercise('navigation',async({p,action,key,button,canvas,entities})=>{
  const label=()=>p.locator('[data-cell=designation]');
  await action('drawing.stamp');await p.getByLabel('Текст ячейки').fill('АСА.09.301');
  await p.goBack();await button('Сохранить и выйти').click();
  await button('Продолжить: Новый чертеж').click();await canvas.waitFor();
  assert.match(await label().textContent(),/АСА.09.301/);
  await action('drawing.stamp');await p.getByLabel('Текст ячейки').fill('АСА.10.410');
  await key('Control+s');await p.locator('dialog[open]').waitFor({state:'hidden'});
  await p.locator('.kd-title[data-document-dirty="false"]').waitFor();await p.reload();await canvas.waitFor();
  assert.match(await label().textContent(),/АСА.10.410/);
  await action('draft.import');
  const data='0\nSECTION\n2\nENTITIES\n0\nLINE\n10\n1060\n20\n1150\n11\n1100\n21\n1180\n0\nENDSEC\n0\nEOF\n';
  await p.locator('input[type=file]').setInputFiles({name:'remote.dxf',mimeType:'application/dxf',buffer:Buffer.from(data)});
  await button('Открыть в новой вкладке').click();await entities.waitFor();
  await p.waitForFunction(()=>{
    const a=document.querySelector('[data-entity]')?.getBoundingClientRect();
    const b=document.querySelector('.kd-canvas')?.getBoundingClientRect();
    return a&&b&&a.top>b.top&&a.left>b.left&&a.right<b.right&&a.bottom<b.bottom;
  },null,{timeout:3500});
});
