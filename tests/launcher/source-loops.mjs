import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {fixture} from '../m3/reference-fixture.ts'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'

// A D-shaped lug with two bores. Only the first radius has a driver.
// The chamfer on the second bore must follow its centre and diameter.
async function lug(){
  const {run,app,doc,build,pick,save}=fixture()
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}})
    const draw=(name,data)=>run({id:'sketch.'+name,payload:{sketchId,...data}})
    await draw('line',{from:[-30,-20],to:[10,-20]})
    await draw('arc',{center:[10,0],start:[10,-20],end:[10,20]})
    await draw('line',{from:[10,20],to:[-30,20]})
    await draw('line',{from:[-30,20],to:[-30,-20]})
    await draw('circle',{center:[-12,0],diameter:8})
    const entityId=doc().sketches[0].entities.at(-1).id
    await run({id:'dimension.radius',payload:{sketchId,entityId,value:4}})
    await draw('circle',{center:[12,0],diameter:8})
    await draw('finish',{})
    await run({id:'feature.extrude',payload:{sketchId,distance:10}})
    await build()
    const result=await app.executeReferenced([pick([12,4,10])],references=>({
      id:'feature.chamfer',payload:{references,distance:1},
    }))
    assert.ok(result.ok,result.error?.message)
    await build()
    return JSON.parse(save())
  }finally{app.dispose()}
}

async function exercise(browser,phone,model){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  Object.assign(mem.draft.document,structuredClone(model),{
    documentId:mem.draft.document.documentId,metadata:{cadEditor:'vassalite'},title:'Проушина',
  })
  mem.project.title='Проушина'
  const {hit,click,ready,mode}=partActions(page,phone)
  async function preview(radius1,radius2,invalid=false){
    await page.waitForFunction(({area,invalid})=>{
      const state=document.querySelector('[data-testid=cad-viewport] canvas[data-preview-profile-area]')?.dataset
      return state?.previewProfileInvalid===String(invalid)&&Math.abs(Number(state.previewProfileArea)-area)<.001
    },{area:1600+Math.PI*(200-radius1**2-radius2**2),invalid},{timeout:8000})
  }
  const capture=name=>page.screenshot({path:'dist/source-continuity/'+(phone?'phone':'desktop')+'-loops-'+name+'.png'})
  const edit=async(box,label,n)=>{
    const input=box.getByLabel(label,{exact:true})
    await input.fill(String(n))
    assert.equal(Number(await input.inputValue()),n)
  }
  async function checkPanel(panel){
    if(!phone)return
    const dims=await panel.evaluate(el=>{
      const box=el.getBoundingClientRect()
      const field=el.querySelector('input[aria-label="Диаметр 1"]')
      const unit=field.nextElementSibling
      const rect=field.getBoundingClientRect(),mm=unit.getBoundingClientRect()
      const commit=el.querySelector('.live-commit,[data-param-commit]').getBoundingClientRect()
      return {
        fits:el.scrollWidth<=el.clientWidth+1&&box.left>=0&&box.right<=innerWidth&&box.height<=innerHeight*.35,
        compact:rect.width<=135&&rect.height>=32&&rect.height<=38,
        aligned:unit.textContent.trim()==='мм'&&mm.x>=rect.right-1&&mm.top<rect.bottom&&mm.bottom>rect.top,
        reachable:commit.top>=0&&commit.bottom<=innerHeight&&commit.right<=innerWidth&&commit.height>=40,
      }
    })
    assert.deepEqual(dims,{fits:true,compact:true,aligned:true,reachable:true})
  }
  try{
    await page.goto(src)
    await ready('vassalite',2)
    await click('История построения')
    await hit(page.locator('[data-edit-operation]').first())
    const dialog=page.locator('dialog[data-operation=extrude]')
    const apply=dialog.getByRole('button',{name:'Применить'})
    await edit(dialog,'Диаметр 1',10)
    await edit(dialog,'Центр 2 · X',-12)
    await hit(apply)
    await dialog.getByRole('alert').filter({hasText:'вложенность'}).waitFor()
    await edit(dialog,'Центр 2 · X',10)
    await edit(dialog,'Диаметр 2',12)
    await hit(apply)
    await dialog.waitFor({state:'hidden'})
    await mode('fusion')
    const timeline=page.locator('button[data-timeline-feature]').first()
    if(phone)await timeline.tap()
    else await timeline.dblclick()
    const fusion=page.locator('.live-parameters[data-command="part.extrude"]')
    assert.equal(Number(await fusion.getByLabel('Диаметр 1').inputValue()),10)
    await edit(fusion,'Расстояние',16)
    await preview(5,6)
    await edit(fusion,'Диаметр 2',40)
    await preview(5,6,true)
    await hit(fusion.locator('.live-commit'))
    await fusion.getByRole('alert').filter({hasText:'вложенность'}).waitFor()
    await edit(fusion,'Диаметр 2',14)
    await fusion.getByRole('alert').waitFor({state:'hidden'})
    await edit(fusion,'Центр 2 · Y',-3)
    await preview(5,7)
    await checkPanel(fusion)
    await capture('fusion')
    await hit(fusion.locator('.live-commit'))
    await fusion.waitFor({state:'hidden'})
    await mode('kompas')
    const button=page.locator('[data-feature-edit-id]').first()
    if(phone&&!await button.isVisible())await hit(page.locator('.k-mobile-navigation').getByRole('button',{name:'Дерево',exact:true}))
    await hit(button)
    const kompas=page.locator('.k-extrusion:visible')
    assert.equal(Number(await kompas.getByLabel('Диаметр 2').inputValue()),14)
    await edit(kompas,'Центр 2 · Y',0)
    await edit(kompas,'Диаметр 1',12)
    await preview(6,7)
    await checkPanel(kompas)
    await capture('kompas')
    await hit(kompas.locator('[data-param-commit]'))
    await kompas.waitFor({state:'hidden'})
    await mode('vassalite')
    const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/snapshot'))
    await click('Сохранить')
    assert.ok((await saved).ok())
    const doc=mem.draft.document
    assert.deepEqual(doc.features.map(f=>f.id),model.features.map(f=>f.id))
    assert.deepEqual(doc.stableReferences.map(r=>r.id),model.stableReferences.map(r=>r.id))
    assert.equal(doc.dimensions.length,2)
    assert.equal(doc.dimensions[0].id,model.dimensions[0].id)
    assert.equal(doc.dimensions[0].value,6)
    assert.equal(doc.dimensions[1].value,14)
    assert.deepEqual(doc.sketches[0].entities.at(-1).data.center,[10,0])
    assert.equal(doc.features[0].parameters.profileValues,undefined)
    await page.reload()
    await ready('vassalite',2)
    await capture('part')
    await mode('kompas')
    await hit(page.locator('.k-command-ribbon [data-command-id="part.measure"]').first())
    const volume=Number(await page.locator('.k-measure [data-measure="volume"]').getAttribute('data-value'))
    const expected=16*(1600+Math.PI*(200-36-49))-Math.PI*(7+1/3)
    assert.ok(Math.abs(volume-expected)<.001,volume+' ≠ '+expected)
    await capture('volume')
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS profile, arc, two bores, radius, chamfer, all editors, reopen',phone?'phone':'desktop',volume)
  }catch(e){await capture('failed');throw e}
  finally{await ctx.close()}
}
const model=await lug()
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await exercise(browser,phone,model)}
finally{await browser.close()}
