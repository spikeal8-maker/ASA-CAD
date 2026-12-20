import assert from 'node:assert/strict';
import { exercise } from '../m2/drawing-lab.mjs';

// A default-layer segment can carry layer:undefined until it is saved as JSON.
await exercise('tab-history',async({p,draw,key,button,entities,canvas,action})=>{
  const selector=p.locator('.part-editor-select');
  const tab=name=>p.getByRole('tab',{name,exact:true});
  const active=name=>p.locator('.kd-title').getByRole('tab',{name,exact:true}).waitFor();
  const first='Новый чертеж',second=first+' 2';
  const initial=p.url();
  await draw('draft.rectangle',[80,90],[180,150]);
  await key('Escape');
  await draw('draft.explode',[130,150]);
  await button('Применить').click();
  await key('Escape');
  assert.equal(await entities.count(),4);
  await button('Создать документ в новой вкладке').click();
  await button('Создать и открыть').click();
  await active(second);
  await selector.selectOption('fusion');
  await tab(first).click();
  await active(first);
  await canvas.waitFor();
  assert.equal(await entities.count(),4);
  assert.ok(await p.locator('.kd-ribbon [data-command-id="system.undo"]').first().isEnabled(),'Lost undo on tab return');
  await action('system.undo');
  await p.locator('[data-entity][data-type=rectangle]').waitFor();
  await tab(second).click();
  await active(second);
  assert.equal(await selector.inputValue(),'fusion');

  // A newer save in a different window must invalidate the suspended history.
  const [other]=await Promise.all([
    p.waitForEvent('popup'),p.evaluate(url=>{window.open(url,'_blank');},initial),
  ]);
  try {
    await other.getByRole('button',{name:'Добавить лист',exact:true}).click();
    await other.getByRole('button',{name:'Лист 2 · A4',exact:true}).waitFor();
    await other.locator('.kd-ribbon [data-command-id="system.save"]').first().click();
    await other.locator('.kd-title[data-document-dirty=false]').waitFor();
  } finally { await other.close(); }
  await tab(first).click();
  await button('Лист 2 · A4').waitFor();
  for(const op of ['undo','redo'])
    assert.ok(await p.locator('.kd-ribbon [data-command-id="system.'+op+'"]').first().isDisabled());
});
