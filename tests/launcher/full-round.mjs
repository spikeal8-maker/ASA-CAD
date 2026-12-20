import assert from 'node:assert/strict';
import { createFusionPart } from '../m3/FusionBrowserHarness.mjs';
import { home, clickWorld } from '../m3/fusion-solid-flow-support.mjs';

export async function checkFullRound(browser,phone){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},
    isMobile:phone,hasTouch:phone});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(14000);
  const L=s=>page.locator(s);
  const hit=l=>phone?l.tap():l.click();
  const k=id=>hit(L('.k-command-ribbon [data-command-id="'+id+'"]').first());
  const f=id=>hit(L('.live-top [data-native-command="'+id+'"]').first());
  const ready=n=>L('.cad-app[data-feature-count="'+n+'"][data-recompute-status=clean] [data-bounds*=","] canvas').waitFor({timeout:45000});
  const count=n=>L('[data-testid=cad-viewport][data-selected-faces="'+n+'"]').waitFor();
  const change=async (editor,n)=>{
    await page.getByLabel('Редактор детали',{exact:true}).selectOption(editor);
    await L('[data-mode="'+editor+'"] .cad-app').waitFor();
    await ready(n);
  };
  const shot=name=>process.env.ASA_FULL_ROUND_DIR&&page.screenshot({
    path:process.env.ASA_FULL_ROUND_DIR+'/'+(phone?'phone':'desktop')+'-'+name+'.png'});
  const expected=24000-40*25*(2-Math.PI/2);
  const volume=async (kompas,target=expected)=>{
    if(kompas)await k('part.measure');
    else await f('MeasureCommand');
    const metric=L('[data-measure="volume"]:visible');
    const amount=Number(await metric.getAttribute('data-value'));
    assert.ok(Math.abs(target-amount)<.001,'volume '+amount+' expected '+target);
    await hit(kompas?page.getByRole('button',{name:'Закрыть измерения'}):L('.live-measure-done'));
  };
  async function show(kompas,side){
    if(kompas&&side==='iso')await hit(L('[data-qa="iso"]'));
    else if(kompas){
      await hit(L('[data-qdrop="views"]'));
      await hit(L('.k-view-grid [data-command-id="view.'+side+'"]'));
    }else{
      await hit(L(phone?'.live-workspace-compact':'.live-workspace'));
      await hit(L('.live-ribbon-menu [data-item=views]'));
      await hit(L('.live-ribbon-menu [data-command-id="view.'+side+'"]'));
    }
    await L('[data-testid=cad-viewport][data-view-name="'+(side==='iso'?'isometric':side)+'"]').waitFor();
  }
  async function round(kompas){
    if(kompas)await k('part.fullFillet');
    else{
      await f('FusionFilletEdgesCommand');
      await hit(L('.live-parameters[data-command="part.fillet"]').getByRole('button',{name:'Полное скругление'}));
    }
    const panel=L(kompas?'[data-command-title="Полное скругление"]:visible':'.live-parameters[data-command="part.fullFillet"]:visible');
    const ok=panel.locator(kompas?'[data-param-commit]':'.live-commit');
    await count(0);await ok.waitFor();
    assert.equal(await ok.isDisabled(),true);
    for(const [i,[side,point]] of [['top',[0,0,10]],['right',[30,0,5]],['bottom',[0,0,0]]].entries()){
      await show(kompas,side);
      if(phone) {
        const covered=await page.getByTestId('cad-viewport').locator('canvas').evaluate(canvas=>{
          const r=canvas.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
          return [-12,0,12].some(d=>document.elementFromPoint(x,y+d)!==canvas);
        });
        assert.equal(covered,false,'The panel must leave the centre of the model accessible on '+side);
      }
      await clickWorld(page,point,phone);
      await count(i+1);
      if(!i){
        await clickWorld(page,point,phone);
        await count(0);
        await clickWorld(page,point,phone);
        await count(1);
      }
    }
    assert.equal(await ok.isEnabled(),true);
    await hit(panel.getByRole('button',{name:'Убрать грань 3'}));
    await count(2);
    assert.equal(await ok.isDisabled(),true);
    await clickWorld(page,[0,0,0],phone);await count(3);
    await show(kompas,'iso');
    await count(3);
    await shot(kompas?'kompas-three':'fusion-three');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await hit(ok);await ready(2);
    await volume(kompas);
  }
  try{
    await page.goto(home,{waitUntil:'networkidle',timeout:60000});
    const id=await createFusionPart(page,'Полное скругление 60 × 40 × 10');
    await hit(L('[data-native-group="SolidCreatePanel"]'));
    await hit(L('.live-ribbon-menu [data-native-menu-command="PrimitiveBox"]'));
    await hit(L('.live-box-parameters .live-commit'));
    await ready(1);
    await change('kompas',1);
    await round(true);
    await change('fusion',2);
    const quick=name=>hit(L('.live-quickbuttons [data-command-id="system.'+name+'"]'));
    await quick('undo');await ready(1);
    assert.equal(await L('.cad-app').getAttribute('data-stable-reference-count'),'0');
    await volume(false,24000);
    await round(false);
    await quick('undo');await ready(1);
    await quick('redo');await ready(2);
    await quick('save');
    await page.waitForFunction(id=>{
      const data=JSON.parse(localStorage.getItem('asa-cad-local-project:'+id+':state'));
      const part=data?.serializedDocument&&JSON.parse(data.serializedDocument);
      return part?.features[1]?.type==='full-fillet'&&part.stableReferences.length===3;
    },id);
    await page.reload();await ready(2);
    await change('kompas',2);
    await hit(L('[data-qa="iso"]'));
    await volume(true);
    await shot('round-reopened');
    assert.deepEqual(errors,[]);
    console.log('Full round, KOMPAS ↔ Fusion, face toggles, undo/redo, reopen PASS',phone,expected);
  }catch(e){
    await shot('round-failure');
    console.log((await L('body').innerText()).slice(-360),errors);throw e;
  }finally{await page.close();}
}
