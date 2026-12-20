import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkSavePart({page,hit,phone,mode,ready,id,stored,tab,snap}){
  const sourceId=id(), source=await stored(sourceId);
  const dialog=page.getByRole('dialog',{name:'Сохранить как'});
  const field=dialog.getByLabel('Название детали');
  const copy=dialog.getByRole('button',{name:'Создать копию'});
  const open=async()=>{
    if(phone)await hit(page.locator('.live-workspace-compact'));
    else await page.locator('.live-search').fill('сохранить как');
    await hit(page.locator('.live-search-results [data-command-id="system.saveAs"],.live-ribbon-menu [data-command-id="system.saveAs"]').first());
    await dialog.waitFor();
  };
  await open();
  await field.fill('  ');
  assert.equal(await copy.isDisabled(),true);
  await field.fill('Файл опоры');
  const file=page.waitForEvent('download');
  await hit(dialog.getByRole('button',{name:'Скачать файл'}));
  const download=await file;
  assert.equal(download.suggestedFilename(),'Файл опоры.asa-cad.json');
  const saved=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.deepEqual(saved,{...source.doc,title:'Файл опоры'});
  await mode('kompas');
  await ready();
  const kompas=async()=>{
    await hit(page.locator('[data-menu="Файл"]'));
    await hit(page.locator('.k-mi[aria-label="Сохранить как..."]'));
    await dialog.waitFor();
  };
  await kompas();
  await hit(dialog.getByRole('button',{name:'Отмена'}));
  await dialog.waitFor({state:'detached'});
  await kompas();
  const name='Копия опоры';
  await field.fill(name);
  await snap('save-as');
  await hit(copy);
  await dialog.waitFor({state:'detached'});
  assert.equal(id(),sourceId);
  await hit(tab(name));
  await ready();
  const next=await stored(id());
  assert.notEqual(id(),sourceId);
  assert.notEqual(next.doc.documentId,source.doc.documentId);
  assert.deepEqual(next.doc,{...source.doc,title:name,documentId:next.doc.documentId});
  assert.deepEqual(await stored(sourceId),source);
  assert.equal(await page.locator('.asa-link-button').count(),0);
  await page.reload();
  await ready();
  await snap('copied-support');
  await mode('vassalite');
  await page.locator('.a3-documents').waitFor();
  await snap('reopened-support');
  console.log('Save As · file, independent tab and reload PASS',phone);
}
