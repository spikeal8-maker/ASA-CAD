import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'

const block=(id,width,height,x,z)=>({id,name:id,color:'#c42a32',z,
  shape:{kind:'box',width,length:40,height,x,y:0,wall:1,angle:0,cut:false}})
async function test(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const part=mem.draft.document
  part.metadata.cadEditor='fusion'
  part.features[0].parameters.objects=[block('first',30,1,15,0),block('second',1,12,32.5,3)]
  const {hit,ready,mode}=partActions(page,phone)
  const panel=page.locator('.cad-construction')
  const capture=name=>page.screenshot({path:'dist/panel-inspection/'+(phone?'phone':'desktop')+'-metal-'+name+'.png'})
  const action=id=>hit(page.locator('.k-command-ribbon [data-command-id="'+id+'"]').first())
  const submit=panel.locator('[type="submit"]')
  const field=i=>panel.locator('#datum-field-'+i)
  const open=async id=>{
    await hit(page.locator('[data-native-tab="SheetMetalTab"]'))
    const header=page.locator('[data-native-group="SheetMetalModifyPanel"]')
    await header.scrollIntoViewIfNeeded()
    await hit(header)
    await hit(page.locator('.live-ribbon-menu [data-item="'+id+'"]'))
    await panel.waitFor()
    assert.ok(await panel.evaluate(n=>{const r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}))
    await panel.locator('#construction-stock').selectOption('first')
  }
  async function volume(expected){
    await hit(submit)
    await panel.waitFor({state:'hidden',timeout:30000})
    await ready('fusion',1)
    await mode('kompas',1)
    await action('part.measure')
    const result=Number(await page.locator('[data-measure="volume"]').getAttribute('data-value'))
    assert.ok(Math.abs(result-expected)<.001,result+' ≠ '+expected)
    await hit(page.locator('.k-measure header button'))
  }
  try{
    page.setDefaultTimeout(7500)
    await page.goto(src)
    await ready('fusion',1)
    await open('FusionJoinByBendCommand')
    assert.ok(await submit.isDisabled())
    await panel.locator('#construction-partner').selectOption('second')
    await field(3).fill('18')
    assert.ok(await submit.isDisabled())
    await field(3).fill('3')
    assert.ok((await panel.textContent()).includes('29'))
    await capture('join')
    await hit(panel.getByRole('button',{name:'Свернуть параметры'}))
    assert.ok(await field(3).isHidden())
    assert.ok((await panel.boundingBox()).height<=64)
    await capture('preview')
    await hit(panel.getByRole('button',{name:'Развернуть параметры'}))
    assert.equal(await field(3).inputValue(),'3')
    await volume(40*(29+11+.5*(4*4-3*3)*12*Math.sin(Math.PI/24)))
    await action('system.undo')
    await ready('kompas',1)
    await mode('fusion',1)
    await open('FusionSheetMetalCornerCommand')
    await field(6).fill('0')
    await field(7).fill('0')
    assert.ok(await submit.isDisabled())
    await field(7).fill('1')
    await capture('corner')
    await volume(2028+480)
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS',phone?'phone':'desktop','join two sheets with R3, undo, close both walls, measured volumes')
  }catch(e){await capture('failed');throw e}
  finally{await ctx.close()}
}
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await test(browser,phone)}
finally{await browser.close()}
