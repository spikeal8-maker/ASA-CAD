import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {setup} from './lab-house.mjs';
import {partActions} from './source-helpers.mjs';
import {launchFusionBrowser} from '../m3/FusionBrowserHarness.mjs';
import {spatialPair} from '../m1b/spatial-pair.ts';
import {bearing,delta,thinStop} from '../m3/stop-fixture.ts';

const dir=process.env.ASA_CONTACT_OUTPUT||'test-results/assembly-contact';
await mkdir(dir,{recursive:true});
async function verify(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone);
  const {hit}=partActions(page,phone);
  const file=label=>path.join(dir,(phone?'phone':'desktop')+'-'+label);
  const shot=label=>page.screenshot({path:file(label+'.png')});
  const $=s=>page.locator(s);
  const ready=()=>$('.kd-assembly-view[data-state=ready] canvas').waitFor({timeout:55000});
  async function load(model){
    mem.project.title=model.title;mem.draft.document=structuredClone(model);
    if(page.url()==='about:blank')await page.goto(src);else await page.reload();
    await ready();
  }
  try{
    await load(await thinStop());
    const panel=$('.kd-contacts'),result=panel.locator('.kd-contact-results');
    const press=name=>hit(panel.getByRole('button',{name,exact:true}));
    await press('Проверка столкновений');
    await panel.locator('select').selectOption({index:1});
    for(const [label,value] of [['От, °',0],['До, °',80],['Интервалы',1]])await panel.getByLabel(label).fill(String(value));
    await press('Рассчитать');
    await result.waitFor({timeout:80000});
    await press('Первый контакт');
    const angle=Number(await result.getAttribute('data-position'));
    assert.ok(Math.abs(angle-(bearing-delta))<.00001,String(angle));
    await shot('thin');
    await press('Следующее положение');
    assert.ok(Number(await result.locator('[data-volume]').getAttribute('data-volume'))>0);
    await load(spatialPair());
    const edit=()=>hit($('.kd-joints').getByRole('button',{name:/Четырёхзвенник/}).last());
    await edit();
    const input=page.getByLabel('Угол кривошипа',{exact:true});
    await input.fill('94');
    await $('.kd-loop output').filter({hasText:'Сферический'}).waitFor();
    assert.ok(await $('.kd-loop').evaluate(el=>el.scrollWidth-el.clientWidth<=1));
    await shot('spherical');
    await hit($('.kd-loop .kd-jsave'));
    const snapshot=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/snapshot'));
    await hit($('.kd-tabs [data-command-id="system.save"]'));
    assert.ok((await snapshot).ok());
    assert.equal(mem.draft.document.mates[3].parameters.values.angle,94);
    await writeFile(file('spherical.asa-cad.json'),JSON.stringify(mem.draft.document));
    await page.reload();await ready();await edit();
    assert.equal(await input.inputValue(),'94');
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[]);
    console.log('PASS',phone?'phone':'desktop',angle,'deg, two closed stages, spherical driver restored');
  }catch(e){await shot('scenario-failure');console.error(errs,errorlog,(await $('body').innerText()).slice(-470));throw e;}
  finally{await ctx.close();}
}
const browser=await launchFusionBrowser();
try{for(const phone of [false,true])await verify(browser,phone);}
finally{await browser.close();}
