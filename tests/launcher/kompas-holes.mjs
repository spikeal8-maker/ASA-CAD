import assert from 'node:assert/strict';
import { createFusionPart } from '../m3/FusionBrowserHarness.mjs';
import { home, makeXYRectangleSketch, runExtrudeCase } from '../m3/fusion-solid-flow-support.mjs';
export async function checkKompasHoles(browser,phone) {
  const page=await browser.newPage({viewport:{width:1440,height:900},isMobile:phone,hasTouch:phone});
  page.setDefaultTimeout(15000);
  const hit=l=>phone?l.tap():l.click();
  const panel=page.locator('.k-hole:visible');
  const next=()=>hit(panel.locator('footer button'));
  const stage=s=>page.locator('.k-hole[data-hole-stage="'+s+'"]:visible').waitFor();
  const menu=label=>hit(page.locator('[data-menu="'+label+'"]'));
  const entry=label=>hit(page.locator('.k-mi[aria-label="'+label+'"]'));
  const field=(name,value)=>panel.getByLabel(name,{exact:true}).fill(String(value));
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.goto(home,{waitUntil:'networkidle',timeout:45000});
    const id=await createFusionPart(page,'Пластина с отверстиями');
    await makeXYRectangleSketch(page,60,40);
    const base=await runExtrudeCase(page,id,{direction:'forward', reverse:false,symmetric:false,
      bounds:{minX:-30,minY:-20,minZ:0,maxX:30,maxY:20,maxZ:10},boundsText:'-30,-20,0,30,20,10',label:'base'});
    await page.locator('.part-editor-select').selectOption('kompas');
    if(phone)await page.setViewportSize({width:375,height:812});
    const view=page.getByTestId('cad-viewport');
    const canvas=view.locator('canvas');
    await canvas.waitFor();
    const start=async label=>{
      await menu('Моделирование'); await entry('Отверстия'); await entry(label);
      await stage('support');
    };
    const cancel=async method=>{
      if(method==='editor'||method==='vassalite') {
        await page.locator('.part-editor-select').selectOption(method==='editor'?'fusion':method);
        await page.locator('.part-editor-select').selectOption('kompas');
      } else if(method==='undo') {
        await menu('Правка'); await entry('Отменить');
      } else if(method==='escape') await page.keyboard.press('Escape');
      else await hit(panel.getByRole('button',{name:'Закрыть мастер отверстия'}));
      await panel.waitFor({state:'hidden'});
      await page.locator('.cad-app[data-recompute-status="clean"][data-sketch-count="1"]'+
        '[data-feature-count="1"][data-active-sketch-id=""][data-stable-reference-count="0"]').waitFor();
      console.log('hole dismissed',method);
    };
    const unsaved=async()=>{
      const app=page.locator('.cad-app');
      await app.press('Control+s');
      await cancel('escape');
      await page.reload();
      await canvas.waitFor({timeout:60000});
      const saved=await page.evaluate(id=>JSON.parse(
        localStorage.getItem('asa-cad-local-project:'+id+':state')).serializedDocument,id);
      assert.deepEqual(JSON.parse(saved),base,'Ctrl+S must not persist a draft hole');
      assert.equal(await app.getAttribute('data-sketch-count'),'1');
      assert.equal(await app.getAttribute('data-stable-reference-count'),'0');
    };
    const cut=async (label,x,kind,stop)=>{
      await start(label);
      await hit(page.locator('.k-qa [data-qa=fit]'));
      const box=await canvas.boundingBox();
      const position={x:box.width*.42,y:box.height*.44};
      if(phone)await canvas.tap({position});else await canvas.click({position});
      await panel.getByText("Плоская грань выбрана",{exact:true}).waitFor();
      await next();
      await stage('circle');
      if(stop==='save-support')return unsaved();
      if(stop==='circle') {
        const tool=page.locator('.k-command-ribbon [data-command-id="sketch.line"]').first();
        assert.equal(await tool.getAttribute('aria-disabled'),'true');
        return cancel('close');
      }
      await field('Центр X',x);await field('Центр Y',0);await field('Диаметр',6);
      await next();
      if(stop==='diameter')return cancel('editor');
      await next();
      await stage('finish');
      if(stop==='save-circle'){
        if(!phone){
          await hit(page.locator('.kd-tab-close'));
          const dialog=page.locator('dialog[open]');
          await hit(dialog.getByText('Сохранить и выйти',{exact:true}));
          await dialog.getByRole('alert').waitFor();
          await hit(dialog.getByText('Остаться',{exact:true}));
          await dialog.waitFor({state:'hidden'});
          await stage('finish');
        }
        return unsaved();
      }
      if(stop==='vassalite')return cancel(stop);
      if(stop==='finish')return cancel('undo');
      if(kind==='counterbore'){await field('Диаметр цековки',10);await field('Глубина цековки',2);}
      if(kind==='countersink'){await field('Диаметр зенковки',10);await field('Угол зенковки',90);}
      await next();
      await stage('cut'); await panel.getByLabel('Способ',{exact:true}).waitFor();
      if(stop==='cut')return cancel(phone?'close':'escape');
      if (kind==='counterbore') {
        await panel.getByLabel('Способ',{exact:true}).selectOption('blind');
        await field('Глубина отверстия',1);
        await panel.getByRole('alert').waitFor();
        assert.ok(await panel.locator('footer button').isDisabled());
        await panel.getByLabel('Способ',{exact:true}).selectOption('through-all');
      }
      await next();
      await stage('complete');await next();
      console.log('hole done',label);
    };
    await start('Отверстие простое');
    await cancel('close');
    for(const step of ['save-support','save-circle','circle','diameter','vassalite','finish','cut'])await cut('Отверстие простое',0,'simple',step);
    await cut('Отверстие простое',-16,'simple');
    await cut('Отверстие с цековкой',0,'counterbore');
    await cut('Отверстие с зенковкой',16,'countersink');
    await menu('Правка');await entry('Отменить');
    await page.locator('.cad-app[data-feature-count="3"]').waitFor();
    await menu('Правка');await entry('Повторить');
    await page.locator('.cad-app[data-feature-count="4"]').waitFor();
    await menu('Файл');await entry('Сохранить');
    await page.waitForFunction(id=>{
      const data=JSON.parse(localStorage.getItem('asa-cad-local-project:'+id+':state'));
      return data?.serializedDocument && JSON.parse(data.serializedDocument).features.length===4;
    },id);
    await page.reload();
    await page.locator('.cad-app[data-feature-count="4"]').waitFor({timeout:30000});
    await view.locator('canvas').waitFor({timeout:60000});
    // After a narrow toolbar scrolls, synthetic mouseover can land on the
    // neighbouring menu. A touch must still activate the requested command.
    await menu('Диагностика');
    await page.locator('.k-pop[aria-label="Диагностика"]').waitFor();
    await entry('МЦХ модели');
    const volume=Number(await page.locator('.k-measure [data-measure=volume]').getAttribute('data-value'));
    // Three through bores, 10×2 cylindrical recess, 90° frustum Ø10→6.
    const removed=3*9*10 + (25-9)*2 + 2*(25+15+9)/3 - 9*2;
    assert.ok(Math.abs(volume - (24000-Math.PI*removed)) < .001,'volume '+volume);
    console.log('KOMPAS three holes, undo/redo, reload PASS',phone,volume);
    assert.deepEqual(errors,[]);
  }catch(e){console.log(e.message, (await page.locator('body').innerText()).slice(-340),errors); throw e;}
  finally{await page.close();}
}
