import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

const origin=new URL(process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/').origin;
const fixture=JSON.parse(await readFile(new URL('../../spec/integration/m3x/v1/projects.json',import.meta.url)));
const examples=await Promise.all(['pyramid.stl','wedge.obj','spacer.step'].map(async name=>({
  name,mimeType:'application/octet-stream',buffer:await readFile(new URL('./models/'+name,import.meta.url)),
})));
const browser=await chromium.launch();
async function verify(phone){
  const viewport=phone?{width:390,height:844}:{width:1440,height:900};
  const page=await browser.newPage({viewport,isMobile:phone,hasTouch:phone});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(20000);
  const {project,draft}=structuredClone(fixture.open.response);
  const path='/api/projects/'+project.id;
  let loads=0;
  await page.route('**/api/**',route=>{
    const req=route.request(),url=new URL(req.url()).pathname;
    if(url==='/api/class-join/me')return route.fulfill({json:{authenticated:true,student:{seatId:'learner'}}});
    if(url===path&&req.method()==='GET'){loads++;return route.fulfill({json:{project,draft}});}
    if(url===path+'/draft'&&req.method()==='PUT'){
      const body=req.postDataJSON();
      assert.equal(body.baseRevision,draft.revision);
      draft.document=body.document;draft.revision++;
      return route.fulfill({json:{draft}});
    }
    if(url===path+'/snapshot'&&req.method()==='PUT')return route.fulfill({json:{}});
    errors.push(url);
    return route.abort();
  });
  const hit=locator=>phone?locator.tap():locator.click();
  const btn=name=>page.getByRole('button',{name,exact:true});
  const click=name=>hit(btn(name));
  const dialog=page.locator('dialog.body-import');
  const ready=n=>page.locator('.a3-editor[data-recompute-status="clean"][data-objects="'+n+'"]').waitFor();
  const save=async()=>{
    await click('Сохранить');
    await page.locator('.a3-editor[data-document-dirty=false]').waitFor();
  };
  const snap=async label=>{
    if(process.env.ASA_EXCHANGE_DIR)await page.screenshot({path:process.env.ASA_EXCHANGE_DIR+'/'+label+'-'+viewport.width+'.png'});
  };
  try{
    await page.goto(origin+'/cad/projects/'+project.id+'?editor=vassalite');
    await ready(0);
    await click('Импорт 3D');
    await dialog.locator('input[type=file]').setInputFiles([...examples,{name:'empty.stl',mimeType:'model/stl',buffer:Buffer.alloc(0)}]);
    await dialog.getByRole('alert').waitFor();
    assert.equal(await btn('Добавить в деталь').isDisabled(),true);
    await click('Убрать файлы с ошибками');
    await dialog.getByRole('checkbox').check();
    await snap('import');
    const box=await dialog.boundingBox();
    assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=viewport.width&&box.y+box.height<=viewport.height);
    await click('Добавить в деталь');
    await ready(3);
    await click('Отменить');await ready(0);
    await click('Повторить');await ready(3);
    await click('Список объектов');
    await click('Выбрать · wedge');
    await click('Координаты и размеры');
    const width=page.getByLabel('Ширина X',{exact:true});
    assert.equal(await width.inputValue(),'24');
    await width.fill('28');
    await click('Применить');
    await width.waitFor({state:'detached'});
    await ready(3);
    const [shot]=await Promise.all([page.waitForRequest(r=>r.url().endsWith('/snapshot')),save()]);
    const {sourceRevision,imageDataUrl}=shot.postDataJSON();
    assert.equal(sourceRevision,draft.revision);
    assert.match(imageDataUrl,/^data:image\/(webp|png);base64,/);
    if(process.env.ASA_EXCHANGE_DIR)await writeFile(process.env.ASA_EXCHANGE_DIR+'/card-bodies-'+viewport.width+'.webp',
      Buffer.from(imageDataUrl.split(',')[1],'base64'));
    const saved=draft.document.features[0].parameters.objects;
    assert.deepEqual(saved.map(item=>item.shape.source.format),['stl','obj','step']);
    assert.equal(saved[1].shape.width,28);
    await page.reload();
    await ready(3);
    assert.equal(loads,2);
    await snap('reopened');
    const exportFile=async format=>{
      const output=page.locator('.live-mesh-export');
      await output.getByRole('button',{name:format,exact:true}).click();
      assert.equal(await output.locator('option').count(),4);
      await snap('export-'+format);
      const [download]=await Promise.all([page.waitForEvent('download'),click('Скачать '+format)]);
      assert.ok(download.suggestedFilename().endsWith('.'+format.toLowerCase()));
      return readFile(await download.path());
    };
    await click('Экспорт 3D');
    const step=await exportFile('STEP');
    assert.ok(step.toString().startsWith('ISO-10303-21;'));
    await page.locator('.part-editor-select').selectOption('fusion');
    const model=page.locator(phone?'.live-workspace-compact':'.live-workspace');
    await hit(model);
    await hit(page.locator('[data-native-menu-command="ThreeDprintCmdDef"]'));
    const bytes=await exportFile('STL');
    assert.ok(bytes.readUInt32LE(80)>14);
    assert.equal(bytes.length,84+50*bytes.readUInt32LE(80));
    await hit(model);
    await hit(page.locator('.live-ribbon-menu').getByText(/Импорт 3D/));
    await dialog.locator('input[type=file]').setInputFiles([{name:'reopened.stl',mimeType:'model/stl',buffer:bytes}]);
    await dialog.getByText(/Файлов 1 · тел 3/).waitFor();
    await click('Отмена');
    await page.locator('.part-editor-select').selectOption('kompas');
    await hit(page.locator('.k-main-menu-items [data-menu="Файл"]'));
    await hit(page.locator('.k-pop').getByText('Экспорт',{exact:true}));
    const obj=await exportFile('OBJ');
    assert.equal(obj.toString().match(/^o /gm)?.length,3);
    assert.deepEqual(errors,[]);
    console.log('PASS hosted import, undo, edit, reopen and 3 exports',viewport);
  }catch(e){
    await snap('failed');
    console.error(errors,(await page.locator('body').innerText()).slice(-600));
    throw e;
  }finally{await page.close();}
}
try{await verify(false);await verify(true);}finally{await browser.close();}
