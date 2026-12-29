import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions,pickEdge} from './source-helpers.mjs'

async function test(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const doc=mem.draft.document
  doc.metadata.cadEditor='fusion'
  const block=doc.features[0].parameters.objects[0].children[0]
  Object.assign(block.shape,{x:0,y:0,width:60,length:40,height:2})
  doc.features[0].parameters.objects=[block]
  doc.title=block.name=mem.project.title='Пластина 60 × 40 × 2'
  const {hit,ready,mode}=partActions(page,phone)
  const screen=phone?'phone':'desktop'
  const capture=id=>page.screenshot({path:'dist/panel-inspection/'+screen+'-sheet-'+id+'.png'})
  const menu=async (group,id)=>{
    await hit(page.locator('[data-native-tab="SheetMetalTab"]'))
    const header=page.locator('[data-native-group="'+group+'"]')
    await header.scrollIntoViewIfNeeded()
    await hit(header)
    await hit(page.locator('.live-ribbon-menu [data-item="'+id+'"]'))
  }
  const action=id=>hit(page.locator('.k-command-ribbon [data-command-id="'+id+'"]').first())
  async function volume(expected){
    await action('part.measure')
    const result=Number(await page.locator('.k-measure [data-measure="volume"]').getAttribute('data-value'))
    assert.ok(Math.abs(result-expected)<.001,'Volume '+result+' expected '+expected)
    await hit(page.locator('.k-measure header button'))
  }
  try{
    page.setDefaultTimeout(7500)
    await page.goto(src)
    await ready('fusion',1)
    // Use the sheet conversion, not the original box. The two co-planar
    // triangles on each face must not become extra boundaries of a blend.
    await menu('SheetMetalCreatePanel','ConvertToSheetMetalCmd')
    const sheet=page.locator('.cad-construction')
    await sheet.locator('#construction-stock').selectOption(block.id)
    await hit(sheet.locator('[type="submit"]'))
    await sheet.waitFor({state:'hidden',timeout:20000})
    await ready('fusion',1)

    for(const [operation,field,value,removed] of [
      ['fillet','Радиус',.75,.75**2*(1-Math.PI/4)],
      ['chamfer','Расстояние',.6,.6**2/2],
    ]){
      // A 2 mm distance to the parallel opposite edge on a 60 mm sheet
      // is below the relative matching margin. The exact pick still wins.
      await pickEdge(page,phone,0,-20,2)
      const native=operation==='fillet'?'FusionSheetMetalFilletCommand':'FusionSheetMetalChamferCommand'
      await menu('SheetMetalModifyPanel',native)
      const panel=page.locator('.live-parameters[data-command="part.'+operation+'"]')
      const input=panel.getByLabel(field)
      const submit=panel.locator('.live-commit')
      await input.fill('0')
      assert.ok(await submit.isDisabled())
      await input.fill(String(value))
      await capture(operation)
      await hit(submit)
      await panel.waitFor({state:'hidden',timeout:20000})
      await ready('fusion',2)
      await mode('kompas',2)
      await volume(4800-60*removed)
      await action('system.undo')
      await ready('kompas',1)
      await volume(4800)
      await mode('fusion',1)
    }
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS',screen,'converted sheet 60x40x2, edge R0.75 and C0.6, analytic volumes and undo')
  }catch(e){await capture('failed');throw e}
  finally{await ctx.close()}
}

const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await test(browser,phone)}
finally{await browser.close()}
