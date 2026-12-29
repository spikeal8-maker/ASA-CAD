import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions,pickWorld} from './source-helpers.mjs'

const browser=await chromium.launch()
try{
for(const phone of [false,true]){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const {hit,ready,mode,click}=partActions(page,phone)
  const name=phone?'phone':'desktop'
  const shot=id=>page.screenshot({path:'dist/construction/'+name+'-'+id+'.png'})
  const doc=mem.draft.document
  doc.metadata.cadEditor='fusion'
  const stock=doc.features[0].parameters.objects[0].children[0]
  Object.assign(stock.shape,{width:40,length:30,height:10})
  doc.features[0].parameters.objects=[stock]
  const panel=page.locator('.cad-construction')
  const button=text=>panel.getByRole('button',{name:text,exact:true})
  const selected=panel.getByLabel('Сохранённые построения')
  const view=page.locator('.construction-view')
  const group=page.locator('[data-native-group="ConstructionPanel"]')
  const menu=async id=>{
    await group.scrollIntoViewIfNeeded()
    await hit(group)
    await hit(page.locator('.live-ribbon-menu [data-item="'+id+'"]'))
    await panel.waitFor()
    assert.ok(await panel.evaluate(n=>{const r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}))
  }
  const save=async()=>{
    const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/draft'))
    await click('Сохранить')
    assert.ok((await saved).ok())
    await page.waitForTimeout(250)
  }
  const kAction=async tool=>{
    const loc=page.locator('.k-command-ribbon button[data-command-id="part.datum.'+tool+'"]').first()
    await loc.scrollIntoViewIfNeeded()
    await hit(loc)
    await panel.waitFor()
  }
  try{
    await page.goto(src)
    await ready('fusion',1)
    page.setDefaultTimeout(5800)
    await menu('ConstructionPlaneOffsetFromPlaneCommand')
    await panel.getByLabel('Смещение, мм',{exact:true}).fill('8,5')
    await hit(button('Грань'))
    await pickWorld(page,phone,0,0,10)
    await page.waitForFunction(()=>document.querySelector('#datum-field-0')?.value.includes('10;'))
    await view.locator('g[data-id=preview] path[d^=M]').first().waitFor({state:'attached'})
    await shot('fusion-offset')
    await hit(button('Создать'))
    await panel.waitFor({state:'hidden'})
    await save()
    const plane=mem.draft.document.constructions[0]
    assert.equal(plane.tool,'plane')
    assert.equal(plane.values[1],'8,5')
    await page.reload()
    await ready('fusion',1)
    await view.locator('[data-construction=plane]').waitFor({state:'attached'})
    await mode('kompas',1)
    await kAction('plane')
    await selected.selectOption(plane.id)
    await panel.getByLabel('Смещение, мм',{exact:true}).fill('15')
    await hit(button('Применить'))
    await panel.waitFor({state:'hidden'})
    await kAction('linear')
    await panel.locator('#datum-field-0').fill('-20 -15 10; 20 -15 10')
    await panel.locator('#datum-field-1').fill('-7')
    await hit(button('Создать'))
    await view.getByText('40',{exact:true}).waitFor()
    await shot('kompas-dimension')
    await kAction('plane')
    await selected.selectOption(plane.id)
    await hit(button('Эскиз на плоскости'))
    await page.locator('.cad-app[data-sketch-count="1"]:not([data-active-sketch-id=""])').waitFor()
    await save()
    const changed=mem.draft.document
    assert.equal(changed.constructions.length,2)
    assert.equal(changed.constructions[0].values[1],'15')
    assert.equal(changed.sketches[0].support,plane.id)
    assert.equal(changed.features.length,1)
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[])
    console.log('PASS',name,'Fusion pick face/offset → save/reopen → KOMPAS edit, dimension, sketch on plane')
  }catch(e){
    await shot('failure')
    console.error(name,await panel.textContent({timeout:300}).catch(()=>''),errs,errorlog)
    throw e
  }finally{await ctx.close()}
}
}finally{await browser.close()}
