import assert from 'node:assert/strict';
import {exercise} from './drawing-lab.mjs';

await exercise('sheet-removal',async({p,action,button,draw,key,save,canvas,entities})=>{
  const sheet=i=>button('Лист '+i+' · A4');
  const remove=button('Удалить текущий лист');
  assert.ok(await remove.isDisabled());
  await draw('draft.line',[40,90],[100,90]);await key('Escape');
  await action('draft.newSheet');await draw('draft.circle',[90,90],[120,90]);await key('Escape');
  await action('draft.newSheet');await sheet(2).click();
  await remove.click();await button('Отмена').click();assert.equal(await entities.count(),1);
  await remove.click();await button('Удалить лист').click();
  await sheet(2).waitFor({state:'detached'});assert.equal(await entities.locator('line').count(),1);
  await key('Control+z');await sheet(2).click();assert.equal(await entities.locator('circle').count(),1);
  await key('Control+y');await sheet(2).waitFor({state:'detached'});
  await sheet(3).click();await action('draft.removeSheet');await button('Удалить лист').click();
  await save();await p.reload();await canvas.waitFor();
  assert.equal(await p.locator('.kd-pages button').count(),1);
  assert.equal(await entities.locator('line').count(),1);assert.ok(await remove.isDisabled());
});

await exercise('construction',async({p,action,button,draw,click,key,entities,snap})=>{
  await button('Все команды · Геометрия').click();await snap('geometry-menu');
  const one=async(name,...points)=>{
    const n=await entities.count();
    await draw('draft.'+name,...points);
    assert.equal(await entities.count(),n+1,name+' '+await p.locator('.kd-status').innerText());
    await key('Escape');
  };
  const undo=()=>key('Control+z');
  for(const [id,points] of Object.entries({
    tiltedRect:[[50,80],[120,95],[105,140]],halfPoint:[[40,100],[60,120]],
    diamond:[[85,100],[155,100],[120,145]],triEllipse:[[110,120],[140,120],[110,145]],
    guideX:[[95,125]],guideY:[[80,90]],bisector:[[90,90],[150,90],[90,120]],normalMid:[[60,85],[150,110]]
  })){
    await one(id,...points);await undo();
  }
  await one('guideX',[65,105]);await one('guideY',[130,90]);
  await one('circleTwo',[130,105],[160,105]);
  const center=await entities.last().locator('circle').evaluate(n=>[+n.getAttribute('cx'),+n.getAttribute('cy')]);
  assert.ok(Math.abs(center[0]-145)<1e-6&&Math.abs(center[1]-105)<1e-6);
  await undo();await undo();await undo();
  await draw('draft.circleThree',[45,80],[65,80],[95,80]);
  assert.match(await p.locator('.kd-status').innerText(),/вне одной прямой/);
  await click(65,100);assert.equal(await entities.count(),1);await key('Escape');await undo();
  await one('line',[40,90],[130,90]);
  await one('parallelLine',[60,90],[60,110],[115,135]);
  assert.equal(await entities.last().locator('line').getAttribute('y2'),'110');await undo();
  await one('normalLine',[60,90],[60,90],[120,140]);await undo();await undo();
  await one('circleTwo',[70,120],[110,120]);
  await one('tangentLine',[110,120],[160,120],[100,145]);
  const [x,y]=await entities.last().locator('line').evaluate(e=>['x2','y2'].map(k=>Number(e.getAttribute(k))));
  assert.ok(Math.abs(Math.hypot(x-90,y-120)-20)<1e-6);
  assert.ok(Math.abs((x-90)*(x-160)+(y-120)**2)<1e-5);
  await undo();
  await p.locator('.kd-ribbon nav button').first().click();await button('Все команды · Правка').click();
  await draw('draft.divide',[110,120]);await p.getByLabel('Число частей').fill('4');
  await button('Применить').click();assert.equal(await entities.count(),4);await undo();await undo();
  await p.locator('.kd-ribbon nav button').first().click();
  await one('rectangle',[80,90],[180,150]);
  await draw('draft.explode',[130,150]);await button('Применить').click();
  assert.equal(await entities.count(),4);await key('Escape');
  await draw('draft.reflectLine',[130,150],[50,120],[220,120]);
  assert.equal(await entities.first().locator('line').count(),1);
  assert.deepEqual(await entities.locator('line').evaluateAll(ns=>ns.map(n=>+n.getAttribute('y1')).sort((a,b)=>a-b)),[90,90,90,150]);
  await undo();await undo();assert.equal(await entities.locator('polyline').count(),1);
});

await exercise('lesson-library',async({p,button,canvas,entities})=>{
  for(const [name,n] of [['Фланец',13],['Пластина с пазом',14]]){
    await button('ASA CAD — на главную').click();
    await p.locator('.workshop-lessons button').filter({hasText:name}).click();
    await canvas.waitFor();
    assert.equal(await entities.count(),n);
    assert.equal(await p.getByRole('tab',{name,selected:true}).count(),1);
  }
  await button('ASA CAD — на главную').click();await p.getByLabel('Найти проект').fill('флан');
  assert.equal(await p.locator('.asa-launcher-project').count(),1);
});
