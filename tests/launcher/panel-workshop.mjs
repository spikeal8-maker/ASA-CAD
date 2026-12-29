import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'

const browser=await chromium.launch()
try{
for(const phone of [false,true]){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const {hit,ready,mode}=partActions(page,phone)
  const doc=mem.draft.document
  doc.metadata.cadEditor='fusion'
  const stock=doc.features[0].parameters.objects[0].children[0]
  Object.assign(stock.shape,{x:-35,width:20,length:16,height:1})
  doc.features[0].parameters.objects=[stock]
  const panel=page.locator('.cad-construction')
  const shot=id=>page.screenshot({path:'dist/construction/'+(phone?'phone':'desktop')+'-'+id+'.png'})
  const button=text=>panel.getByRole('button',{name:text,exact:true})
  const done=async(name='Создать')=>{
    await hit(button(name))
    await panel.waitFor({state:'hidden',timeout:30000})
    await ready('fusion',1)
  }
  async function tab(id){await hit(page.locator('[data-native-tab="'+id+'"]'))}
  async function menu(group,id){
    const header=page.locator('[data-native-group="'+group+'"]')
    await header.scrollIntoViewIfNeeded()
    await hit(header)
    await hit(page.locator('.live-ribbon-menu [data-item="'+id+'"]'))
    await panel.waitFor()
    assert.ok(await panel.evaluate(n=>{const r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}))
  }
  async function save(){
    const a=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/draft')&&r.ok())
    const b=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/snapshot')&&r.ok())
    await hit(page.locator('.live-quickbuttons [data-command-id="system.save"]'))
    await (await a).finished()
    await (await b).finished()
    return mem.draft.document.features[0].parameters.objects
  }
  const field=i=>panel.locator('#datum-field-'+i)
  const close=()=>hit(button('Закрыть'))
  try{
    await page.goto(src)
    await ready('fusion',1)
    page.setDefaultTimeout(7500)
    await menu('SolidCreatePanel','SurfaceSculpt')
    await field(0).fill('100 0 0')
    assert.ok(await button('Создать').isDisabled())
    await field(0).fill('0 0 5')
    await shot('cell')
    await done()
    await menu('InsertPanel','SketchImportSVG')
    const file=panel.locator('#construction-input')
    await file.setInputFiles({name:'outline.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="30mm" height="10mm" viewBox="0 0 30 10"><rect width="30" height="10"/></svg>')})
    await done()
    await tab('SheetMetalTab')
    await menu('SheetMetalModifyPanel','FusionSheetMetalRulesLibraryCommand')
    await field(0).fill('1.5')
    await done()
    await menu('SheetMetalCreatePanel','FusionSheetMetalFlangeCommand')
    await panel.getByLabel('Загрузить правило').selectOption({index:1})
    await field(0).fill('20 0 0')
    assert.equal(await field(2).inputValue(),'1.5')
    await shot('flange')
    await done()
    const before=await save()
    assert.equal(before.length,3)
    assert.equal(before[1].construction.tool,'cell')
    assert.equal(before[2].construction.values[2],'1.5')
    await page.reload()
    await ready('fusion',1)
    await tab('SheetMetalTab')
    await menu('SheetMetalModifyPanel','FusionSheetmetalUnfoldCommand')
    await panel.getByLabel('Исходная операция').selectOption(before[2].id)
    assert.equal(await field(2).inputValue(),'1.5')
    await done('Применить')
    const flat=await save()
    assert.equal(flat.length,3)
    assert.equal(flat[2].id,before[2].id)
    assert.ok(Math.abs(flat[2].shape.width-(30+12+Math.PI*(2+.44*1.5)/2))<.0001)
    assert.equal(mem.draft.document.constructions[0].tool,'svg')
    await tab('ToolsTab')
    await menu('NESTPanel','MSFNestAuthoringCmd')
    await panel.getByText(/разной толщины/).waitFor()
    await panel.getByLabel('Толщина листа').selectOption('1.5')
    await panel.getByText('На листе 1 из 3 заготовок').waitFor()
    await close()
    await tab('AutomationTab')
    await menu('GraphExecutorPanel','FusionGraphExecutorAddinPaletteCmd')
    await panel.getByText('a = 10 · b = 20').waitFor()
    await done('Построить')
    const built=await save()
    assert.equal(built.length,4)
    assert.equal(built[3].shape.width,20)
    await mode('kompas',1)
    await mode('fusion',1)
    await tab('PlasticTab')
    await menu('PlasticPartsSetupPanel','FusionManagePlasticRuleCommand')
    await field(0).fill('3')
    await done()
    await menu('PlasticPartsInspectPanel','DesignAdviceCmd')
    await panel.getByText(/Толщина 2 → 3/).waitFor()
    await close()
    await menu('PlasticPartsSetupPanel','FusionAssignPlasticRuleCommand')
    await done('Применить к проверенным фигурам')
    const applied=await save()
    assert.equal(applied[3].shape.length,3)
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[])
    console.log('PASS',phone?'touch':'mouse','boundary, SVG, bend rule → reload → unfold, layout, graph, plastic advice/apply')
  }catch(e){
    await shot('workshop-failure')
    console.error(await panel.allTextContents(),errs,errorlog)
    throw e
  }finally{await ctx.close()}
}
}finally{await browser.close()}
