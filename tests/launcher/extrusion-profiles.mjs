import assert from 'node:assert/strict';
import {waitSolvedOverlay} from '../m3/M3BrowserHarness.mjs';
import {createFusionPart,clickFusionPlane} from '../m3/FusionBrowserHarness.mjs';
import {home,makeXYRectangleSketch,finishSketch,clickWorld,assertMeasure} from '../m3/fusion-solid-flow-support.mjs';

export async function checkExtrusionProfiles(browser,phone) {
  for(const editor of ['kompas','fusion']){
    const k=editor==='kompas';
    const page=await browser.newPage({viewport:{width:1440,height:900},hasTouch:phone,isMobile:phone});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(20000);
    const L=s=>page.locator(s);
    const hit=l=>phone?l.tap():l.click();
    const shot=name=>page.screenshot({path:'artifacts/launcher-browser/'+(phone?'phone':'desktop')+'-'+editor+'-profile-'+name+'.png'});
    const command=id=>hit(L((k?'.k-command-ribbon ':'.live-top ')+'[data-command-id="'+id+'"]').first());
    const panel=L(k?'.k-extrusion:visible':'.live-parameters:visible');
    const commit=panel.locator(k?'[data-param-commit]':'.live-commit');
    const ready=count=>L('.cad-app[data-feature-count="'+count+'"][data-recompute-status=clean] [data-bounds*=","] canvas').waitFor({timeout:60000});
    const select=async(id,name)=>{
      await panel.getByRole('combobox',{name:'Эскиз',exact:true}).selectOption(id);
      await panel.locator('[data-profile-id="'+id+'"]').waitFor();
      assert.equal(await panel.locator('[data-profile-id]').textContent(),name);
      await panel.locator((k?'[data-param-commit]':'.live-commit')+':enabled').waitFor();
    };
    try{
      await page.goto(home,{waitUntil:'networkidle',timeout:60000});
      const id=await createFusionPart(page,'Сечение и высота');
      const first=await makeXYRectangleSketch(page,60,40);
      await hit(L('.live-top [data-command-id="part.sketch.create"]'));
      await clickFusionPlane(page,'XY');
      await L('.cad-app[data-sketch-count="2"]').waitFor();
      const second=await L('.cad-app').getAttribute('data-active-sketch-id');
      await hit(L('.live-sketch-ribbon [data-native-command="ShapeRectangleTwoPoint"]'));
      const rect=L('.live-parameters[data-command="sketch.rectangle"]');
      await rect.locator('[data-rectangle-field="width"]').fill('20');
      await rect.locator('[data-rectangle-field="height"]').fill('10');
      await rect.locator('[data-rectangle-field="height"]').press('Enter');
      await waitSolvedOverlay(page,4,'rectangle');
      await finishSketch(page);
      if(k)await L('.part-editor-select').selectOption(editor);
      if(phone)await page.setViewportSize({width:390,height:844});
      const save=async count=>{
        if(k)await command('system.save');
        else await hit(L('.live-quickbuttons [data-command-id="system.save"]'));
        return page.waitForFunction(({id,count})=>{
          const state=JSON.parse(localStorage.getItem('asa-cad-local-project:'+id+':state'));
          const part=JSON.parse(state.serializedDocument);
          return part.features.length===count?part:null;
        },{id,count}).then(h=>h.jsonValue());
      };
      await command('part.extrude');
      await panel.waitFor();
      const height=panel.getByLabel(k?'Расстояние, мм':'Расстояние',{exact:true});
      await height.fill('12');
      await select(first,'Эскиз 1');
      assert.equal(await height.inputValue(),'12');
      await shot('height');
      await hit(commit);
      await ready(1);
      const base=(await save(1)).features[0];
      assert.equal(base.parameters.sketchId,first);
      assert.equal(base.parameters.distance,12);
      assert.equal(await page.getByTestId('cad-viewport').getAttribute('data-bounds'),'-30,-20,0,30,20,12');
      if(k){
        await hit(L('.k-qa [data-qa="iso"]'));
        await hit(L('[data-menu="Моделирование"]'));
        await hit(L('.k-mi[aria-label="Дополнительные элементы"]'));
        await hit(L('.k-mi[aria-label="Фаска"]'));
        const frame=L('[data-command-title="Фаска"]:visible');
        await frame.getByLabel('Расстояние, мм').fill('2');
        await clickWorld(page,[0,-20,12],phone);
        await hit(frame.locator('[data-param-commit]:enabled'));
      }else{
        await hit(L('.live-viewcube .cube-home'));
        await L('[data-testid=cad-viewport][data-view-name="isometric"]').waitFor();
        await hit(L('.live-top [data-native-command="FusionFilletEdgesCommand"]').first());
        const frame=L('.live-parameters[data-command="part.fillet"]');
        await frame.getByLabel('Радиус').fill('2');
        await L('[data-testid=cad-viewport][data-selection-mode="edge"] canvas').waitFor();
        // On the isometric target plane both Fusion projection modes agree.
        await clickWorld(page,[-26,-20,12],phone);
        await hit(frame.locator('.live-commit'));
      }
      await ready(2);
      await command('part.extrude');
      await select(second,'Эскиз 2');
      await height.fill('8');
      await hit(commit);
      await panel.locator('[role=alert]').filter({hasText:'не добавляет материал'}).waitFor();
      await ready(2);
      await height.fill('16');
      await panel.locator('[role=alert]').waitFor({state:'hidden'});
      await panel.getByRole('combobox',{name:'Операция'}).selectOption('cut');
      await select(second,'Эскиз 2');
      if(k)await hit(panel.getByRole('button',{name:'На глубину'}));
      else await panel.getByRole('combobox',{name:'Протяжённость'}).selectOption('blind');
      const depth=panel.getByLabel(k?'Глубина, мм':'Глубина',{exact:true});
      await depth.fill('4');
      await shot('depth');
      await hit(commit);
      await ready(3);
      const part=await save(3);
      assert.equal(part.features[1].type,k?'chamfer':'fillet');
      const cut=part.features[2];
      assert.equal(cut.type,'cut-extrude');
      assert.equal(cut.parameters.sketchId,second);
      assert.equal(cut.parameters.distance,4);
      const volume=60*40*12 - 20*10*4 - (k?60*2:60*4*(1-Math.PI/4));
      assertMeasure(part,{volume,bounds:{minX:-30,minY:-20,minZ:0,maxX:30,maxY:20,maxZ:12},featureCount:3},
        'profile-'+editor+'-'+(phone?'phone':'desktop'));
      assert.deepEqual(errors,[]);
      console.log('Profile selection, height and depth PASS',editor,phone);
    }catch(error){
      await shot('failure');
      console.log(errors, (await L('body').innerText()).slice(-230));
      throw error;
    } finally {await page.close();}
  }
}
