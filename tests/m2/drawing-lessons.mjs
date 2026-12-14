import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {exercise,root} from './drawing-lab.mjs';

function lesson(id,title,code,work){
  return exercise(id,async ctx=>{
    const {p,action,key,button,draw,click,entities,canvas,snap,save}=ctx;
    p.setDefaultTimeout(12000);
    const plot=async(name,...points)=>{await draw('draft.'+name,...points);await key('Escape');};
    const note=async(text,x,y)=>{
      await action('draft.text');await p.getByLabel('Текст надписи').fill(text);
      await click(x,y);await key('Escape');
    };
    await action('drawing.stamp');
    for(const [k,v] of Object.entries({name:title,designation:code,material:'Сталь 20',group:'ASA CAD'})){
      await p.locator('[data-field='+k+']').click();await p.getByLabel('Текст ячейки').fill(v);
    }
    await button('Применить').click();
    await work({...ctx,plot,note});
    await action('draft.grid');await save();
    const n=await entities.count();await p.reload();await canvas.waitFor();
    assert.equal(await entities.count(),n);
    if(await p.locator('#kd-grid').count()&&await canvas.locator('rect[fill="url(#kd-grid)"]').count())await action('draft.grid');
    await snap(id);
    await action('draft.printPreview');
    await p.locator('dialog[open] svg').screenshot({path:root+'/'+id+'.png'});
    await button('Закрыть').click();
    const [svg]=await Promise.all([p.waitForEvent('download'),action('draft.svg')]);
    await svg.saveAs(root+'/'+id+'.svg');
    await action('draft.download');await p.getByLabel('Имя файла').fill(title);
    const [file]=await Promise.all([p.waitForEvent('download'),button('Скачать').click()]);
    await file.saveAs(root+'/'+id+'.asa-cad.json');
    const doc=JSON.parse(await readFile(await file.path(),'utf8'));
    assert.equal(doc.sheets[0].entities.length,n);
    assert.equal(doc.sheets[0].stamp.name,title);
    await action('draft.import');
    await p.locator('input[type=file]').setInputFiles(root+'/'+id+'.asa-cad.json');
    await button('Открыть в новой вкладке').click();
    await p.getByRole('tab',{selected:true,name:title}).waitFor();
    assert.equal(await entities.count(),n);
  });
}

await lesson('flange','Фланец','АСА.14.001',async({p,plot,note,button,click,action,entities,snap})=>{
  await button('Все команды · Геометрия').click();
  await plot('circleThree',[90,130],[150,190],[210,130]);
  await plot('circleTwo',[130,130],[170,130]);
  await plot('circleTwo',[190,130],[200,130]);
  await p.locator('.kd-ribbon nav button').first().click();
  await button('Все команды · Правка').click();
  await action('draft.polarArray');await click(200,130);
  for(const [name,v] of [['Центр X','150'],['Центр Y','130'],['Всего позиций','6']]){
    await p.getByLabel(name,{exact:true}).fill(v);
  }
  await button('Применить').click();
  const circles=await entities.locator('circle').evaluateAll(ns=>ns.map(n=>['cx','cy','r'].map(k=>Number(n.getAttribute(k)))));
  assert.deepEqual(circles.slice(0,2),[[150,130,60],[150,130,20]]);
  assert.equal(circles.length,8);
  for(const [i,[x,y,r]] of circles.slice(2).entries()){
    assert.ok(Math.abs(x-150-45*Math.cos(i*Math.PI/3))<.001);
    assert.ok(Math.abs(y-130-45*Math.sin(i*Math.PI/3))<.001&&Math.abs(r-5)<.001);
  }
  await p.locator('.kd-ribbon nav button').first().click();
  await action('draft.circle');
  await p.getByLabel('Стиль линии').selectOption('center');
  await click(150,130);await click(195,130);await p.keyboard.press('Escape');
  await action('drawing.annotation.centerMark');await click(210,130);await p.keyboard.press('Escape');
  await plot('dimension.diameter',[150,150],[70,175]);
  await plot('dimension.diameter',[210,130],[235,185]);
  await note('6 отв. Ø10',225,110);
  await note('по окружности Ø90',225,100);
});

await lesson('slot','Пластина с пазом','АСА.14.002',async({plot,entities,note,button,p})=>{
  await button('Все команды · Геометрия').click();
  await plot('centerRect',[150,130],[230,170]);
  await plot('arcThree',[120,140],[110,130],[120,120]);
  await plot('arcThree',[180,120],[190,130],[180,140]);
  await p.locator('.kd-ribbon nav button').first().click();
  await plot('line',[120,140],[180,140]);await plot('line',[120,120],[180,120]);
  await plot('circle',[90,130],[95,130]);
  await plot('copyVector',[95,130],[90,130],[210,130]);
  assert.equal(await entities.locator('circle').count(),2);
  const ends=await entities.locator('path').evaluateAll(ns=>ns.map(n=>[0,n.getTotalLength()].map(d=>{
    const p=n.getPointAtLength(d);return [Math.round(p.x),Math.round(p.y)];
  })));
  assert.deepEqual(ends,[[[120,140],[120,120]],[[180,120],[180,140]]]);
  await p.locator('[data-command-id="draft.line"]').first().click();
  await p.getByLabel('Стиль линии').selectOption('center');
  await p.keyboard.press('Escape');
  await plot('line',[65,130],[235,130]);
  await plot('dimension.linear',[70,170],[230,170],[150,185]);
  await plot('dimension.linear',[230,90],[230,170],[250,130]);
  await plot('dimension.linear',[120,120],[180,120],[150,100]);
  await plot('dimension.radius',[190,130],[205,155]);
  assert.equal(await p.locator('[data-type=radius]').count(),1);
  await plot('dimension.linear',[90,130],[210,130],[150,75]);
  await note('2 отв. Ø10',75,155);
});
