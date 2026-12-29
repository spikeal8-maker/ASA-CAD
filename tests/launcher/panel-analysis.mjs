import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'

const block=(id,x,kind='box')=>({id,name:id,color:'#c42a32',z:0,
  shape:{kind,width:10,length:10,height:10,x,y:0,wall:2,angle:0,cut:false}})
async function test(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  // Avatars are hosted by ASA Lab outside the isolated CAD distribution.
  await ctx.route('**/assets/avatars/default/*.webp',route=>route.fulfill({
    contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'
  }))
  const part=mem.draft.document
  part.metadata.cadEditor='kompas'
  part.features[0].parameters.objects=[block('A',0),block('B',5),block('C',18,'tube')]
  const {hit,ready,mode}=partActions(page,phone)
  const dlg=page.locator('dialog.cad-inspection')
  const close=()=>hit(dlg.getByRole('button',{name:'Закрыть'}))
  const volume=async()=>{
    assert.ok(Math.abs(Number(await dlg.locator('[data-volume]').getAttribute('data-volume'))-500)<.001)
    await close()
  }
  async function entry(id){
    const button=page.locator('[data-native-command="'+id+'"]').first()
    if(await button.count())return hit(button)
    const group=page.locator('.live-group-title').filter({hasText:/Провер/}).first()
    await group.scrollIntoViewIfNeeded()
    await page.waitForTimeout(120)
    await hit(group)
    await hit(page.locator('[data-native-menu-command="'+id+'"]'))
  }
  const capture=name=>page.screenshot({path:'dist/panel-inspection/'+(phone?'phone':'desktop')+'-'+name+'.png'})
  page.on('console',msg=>{if(msg.type()==='error')errs.push([msg.text(),msg.location()?.url])})
  try{
    page.setDefaultTimeout(7500)
    await page.goto(src)
    await ready('kompas',1)
    await hit(page.locator('.k-command-ribbon [data-command-id="part.interference"]').first())
    await volume()
    await mode('fusion',1)
    await entry('InterferenceCheckCommand')
    await volume()
    for(const name of ['CurvatureComb','CurvatureMap','Draft','EnvironmentMap','IsoCurve','Zebra','Accessibility','MinimumRadius']){
      await entry('Fusion'+name+'AnalysisCommand')
      const canvas=dlg.locator('canvas[data-inspected]')
      await canvas.waitFor()
      const box=await dlg.boundingBox()
      assert.ok(box.width<=page.viewportSize().width&&box.height<=page.viewportSize().height)
      assert.ok(await dlg.evaluate(node=>node.scrollWidth<=node.clientWidth+1))
      if(await dlg.locator('input').count())await dlg.locator('input').press('ArrowRight')
      if(await dlg.locator('select').count())await dlg.locator('select').selectOption('0')
      if(name==='MinimumRadius')assert.ok(Math.abs(Number(await dlg.locator('[data-min-radius]').getAttribute('data-min-radius'))-3)<.001)
      if(name==='Zebra'||name==='MinimumRadius'||name==='IsoCurve')await capture(name)
      const palette=await canvas.evaluate(node=>{
        const c=document.createElement('canvas')
        c.width=100;c.height=100
        const context=c.getContext('2d')
        context.drawImage(node,0,0,100,100)
        return new Set(new Uint32Array(context.getImageData(0,0,100,100).data.buffer)).size
      })
      assert.ok(palette>5,name+' has '+palette+' colors')
      await close()
    }
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS',phone?'phone':'desktop','KOMPAS and Fusion interference, all 8 surface inspections')
  }catch(e){await capture('analysis-failed');console.error(errs.slice(0,3));throw e}
  finally{await ctx.close()}
}
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await test(browser,phone)}
finally{await browser.close()}
