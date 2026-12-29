import assert from 'node:assert/strict';
import {clickFusionPlane,createFusionPart,launchFusionBrowser,newFusionPage,assertNoPageErrors,saveFusionDocument} from './FusionBrowserHarness.mjs';
import {newTouchPage} from './M3BrowserHarness.mjs';
import {home,makeXYRectangleSketch} from './fusion-solid-flow-support.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGP4z7DoPwgDABcHBUGpRb7eAAAAAElFTkSuQmCC','base64');
const browser=await launchFusionBrowser();
try {
  for(const phone of [false,true]){
    const {page,errors}=phone?await newTouchPage(browser):await newFusionPage(browser);
    const $=s=>page.locator(s);
    const press=async b=>phone?b.tap():b.click();
    page.setDefaultTimeout(9500);
    const panel=$('.cad-construction');
    const activate=async id=>{
      await press($('[data-native-group="InsertPanel"]'));
      await press($('.live-ribbon-menu [data-item="'+id+'"]'));
      await panel.waitFor();
    };
    const upload=panel.locator('#construction-image');
    const create=panel.locator('button[type="submit"]');
    const painted=async count=>$('.cad-viewport-canvas[data-raster-count="'+count+'"]').waitFor();
    const ready=async()=>$('.cad-app[data-feature-count="1"][data-recompute-status=clean] [data-bounds*=","] canvas').waitFor({timeout:60000});
    try{
      await page.goto(home,{waitUntil:'networkidle',timeout:45000});
      const pid=await createFusionPart(page,'Растровые изображения');
      await makeXYRectangleSketch(page,60,40);
      await press($('.live-top [data-command-id="part.extrude"]').first());
      const extrude=$('.live-parameters[data-command="part.extrude"]');
      await extrude.getByLabel('Расстояние',{exact:true}).fill('10');
      await press(extrude.locator('.live-commit'));
      await ready();
      for(const [i,id] of ['FusionAddEditDecalCommand','FusionAddCanvasCommand'].entries()){
        await activate(id);
        await upload.setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('<svg></svg>')});
        await panel.getByRole('alert').waitFor();
        assert.ok(await create.isDisabled());
        await upload.setInputFiles({name:'swatch.png',mimeType:'image/png',buffer:png});
        await panel.locator('img').waitFor();
        await panel.locator('#datum-field-1').fill(i?'0 0 15; 0 0 1':'0 0 10; 0 0 1');
        await panel.locator('#datum-field-2').fill(i?'16':'72');
        await painted(i+1);
        await press(create);
        await panel.waitFor({state:'detached'});
        await ready();await painted(i+1);
      }
      const project=await saveFusionDocument(page,pid);
      assert.deepEqual(project.document.constructions.map(c=>c.tool),['decal','canvas']);
      assert.ok(project.document.constructions.every(c=>c.values[0].startsWith('data:image/png;base64,')));
      await page.reload({waitUntil:'networkidle',timeout:45000});
      await ready();
      await painted(2);
      const canvas=$('.cad-viewport-canvas').first();
      const screenshot=await canvas.screenshot();
      const pink=await page.evaluate(async data=>{
        const i=new Image();i.src='data:image/png;base64,'+data;await i.decode();
        const c=document.createElement('canvas');c.width=i.width;c.height=i.height;
        const ctx=c.getContext('2d');ctx.drawImage(i,0,0);
        const pixels=ctx.getImageData(0,0,c.width,c.height).data;
        let found=0;
        for(let k=0;k<pixels.length;k+=4)if(pixels[k]>225&&pixels[k+1]<25&&pixels[k+2]>130)found++;
        return found;
      },screenshot.toString('base64'));
      assert.ok(pink>50,'visible decal pixels '+pink);
      await activate('FusionAddCanvasCommand');
      await panel.getByLabel('Сохранённые построения').selectOption(project.document.constructions[1].id);
      await press(panel.getByRole('button',{name:'Удалить'}));
      await panel.waitFor({state:'detached'});
      await ready();await painted(1);
      await press($('.live-top [data-command-id="part.sketch.create"]'));
      await clickFusionPlane(page,'XY');
      await $('.cad-app[data-sketch-count="2"]').waitFor();
      await press($('[data-sketch-group="InsertPanel"]'));
      await press($('.live-sketch-menu [data-native-menu-command="FusionAddCanvasCommand"]'));
      await panel.waitFor();
      await upload.setInputFiles({name:'swatch.png',mimeType:'image/png',buffer:png});
      await panel.locator('img').waitFor();
      await panel.locator('#datum-field-1').fill('0 0 0; 0 1 0');
      await panel.getByRole('alert').waitFor();
      assert.ok(await create.isDisabled());
      await panel.locator('#datum-field-1').fill('0 0 0; 0 0 1');
      await press(create);
      await panel.waitFor({state:'detached'});
      const saved=(await saveFusionDocument(page,pid)).document;
      const local=saved.constructions.at(-1);
      assert.equal(local.tool,'canvas');
      assert.equal(local.sketchId,saved.sketches.at(-1).id);
      await $('[data-annotation="'+local.id+'"] image').waitFor({state:'attached'});
      assertNoPageErrors(errors,'Raster constructions');
      console.log('PASS',phone?'touch':'desktop','decal, canvas, invalid file, save, reopen, delete, sketch canvas; decal pixels:',pink);
    }catch(error){if(await panel.count())console.error(await panel.innerText());throw error;}
    finally{await page.context().close();}
  }
}finally{await browser.close();}
