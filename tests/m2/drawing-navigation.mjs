import assert from 'node:assert/strict';
import { exercise } from './drawing-lab.mjs';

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
