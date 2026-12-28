import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'

async function exercise(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const part=mem.draft.document
  part.features=[]; part.bodies=[]
  part.title=mem.project.title='Параметрическая пластина'
  const {hit,click,ready,mode}=partActions(page,phone)
  const capture=name=>page.screenshot({path:'dist/source-continuity/'+(phone?'phone':'desktop')+'-profile-'+name+'.png'})
  const dimensions=()=>page.locator('dialog.a3-history-sheet')
  const history=async()=>{
    await click('История построения')
    await dimensions().waitFor()
    assert.ok(await dimensions().evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth))
  }
  async function editSketch(value){
    const sheet=dimensions()
    await hit(sheet.locator('[data-dimension-id]').first())
    await sheet.locator('input').fill(String(value))
    await hit(sheet.getByRole('button',{name:'Применить'}))
    await sheet.locator('[data-dimension-id]').filter({hasText:value+' мм'}).first().waitFor()
    await click('Закрыть историю')
  }
  async function height(value){
    const modal=page.locator('dialog[data-operation=extrude]')
    const input=modal.getByLabel('Высота выдавливания')
    await input.fill(String(value))
    await capture('extrude')
    await hit(modal.getByRole('button',{name:'Применить'}))
    await modal.waitFor({state:'hidden'})
  }
  try{
    await page.goto(src)
    await click('Деталь')
    await click('Брусок')
    await click('Добавить')
    await ready('vassalite',1)
    await mode('fusion',1)
    await mode('kompas',1)
    await mode('vassalite',1)
    await history()
    await capture('history')
    await hit(dimensions().locator('[data-edit-operation]').first())
    await height(16)
    await history()
    await editSketch(72)
    await page.locator('.a3-editor[data-document-dirty=true][data-recompute-status=clean]').waitFor()
    const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/snapshot'))
    await click('Сохранить')
    assert.ok((await saved).ok())
    const changed=mem.draft.document
    assert.equal(changed.features[0].parameters.distance,16)
    assert.equal(changed.dimensions[0].value,72)
    assert.equal(changed.sketches.length,1)
    await page.reload()
    await ready('vassalite',1)
    await mode('kompas',1)
    await hit(page.locator('.k-command-ribbon [data-command-id="part.measure"]').first())
    const volume=Number(await page.locator('.k-measure [data-measure="volume"]').getAttribute('data-value'))
    const expected=72*changed.dimensions[1].value*16
    assert.ok(Math.abs(volume-expected)<.001,'volume '+volume+' expected '+expected)
    await capture('volume')
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS profile dimensions and extrusion in ASA 3D, reopen in Kompas',phone?'phone':'desktop',volume)
  }catch(e){await capture('failed');throw e}
  finally{await ctx.close()}
}
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await exercise(browser,phone)}
finally{await browser.close()}
