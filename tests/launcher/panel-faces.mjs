import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {examples} from '../m3/edit-faces.ts'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'
import {clickWorld} from '../m3/fusion-solid-flow-support.mjs'

async function test(browser,phone,mode,replace){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const part=mem.draft.document
  const model=examples[+replace]
  Object.assign(part,structuredClone(model),{documentId:part.documentId,metadata:{cadEditor:mode}})
  const {hit,ready,mode:switchTo}=partActions(page,phone)
  const id=replace?'part.replaceFace':'part.removeFaces'
  const panel=page.locator('section[data-command="'+id+'"]')
  const capture=name=>page.screenshot({path:'dist/panel-inspection/'+(phone?'phone':'desktop')+'-'+mode+'-'+id+'-'+name+'.png'})
  const command=async(native)=>{
    if(mode==='kompas')return hit(page.locator('.k-command-ribbon [data-command-id="'+id+'"]').first())
    const group=page.locator('.live-group-title').filter({hasText:/Измен/}).first()
    await group.scrollIntoViewIfNeeded()
    await page.waitForTimeout(140)
    await hit(group)
    if(!native&&!replace)await hit(page.locator('[data-item="SimplifyDropDown"]'))
    await hit(page.locator('[data-native-menu-command="'+(native||(replace?'FusionReplaceFaceCommand':'FusionRemoveFacesCommand'))+'"]'))
  }
  try{
    page.setDefaultTimeout(7500)
    await page.goto(src)
    const n=model.features.length
    await ready(mode,n)
    await command()
    await panel.waitFor()
    await page.waitForTimeout(260)
    await clickWorld(page,[0,0,replace?20:10],phone)
    await page.locator('[data-face-count="1"]').waitFor()
    if(replace)await clickWorld(page,[20,0,10],phone)
    const submit=panel.getByRole('button',{name:'Применить'})
    await capture('picked')
    await hit(submit)
    await panel.waitFor({state:'hidden'})
    await ready(mode,n+1)
    if(mode==='fusion')await switchTo('kompas',n+1)
    await hit(page.locator('.k-command-ribbon [data-command-id="part.measure"]').first())
    const value=Number(await page.locator('[data-measure="volume"]').getAttribute('data-value'))
    assert.ok(Math.abs(value-24000)<.001,'Volume '+value)
    await hit(page.locator('.k-measure header button'))
    await hit(page.locator('.k-command-ribbon [data-command-id="system.undo"]').first())
    await ready('kompas',n)
    if(mode==='fusion'){
      await switchTo('fusion',n)
      await command(replace?'FusionSplitFaceCommand':'FusionPartingLineSplitCmd')
      const split=page.locator('section[data-command="'+(replace?'part.splitFace':'part.splitSilhouette')+'"]')
      await split.waitFor()
      await page.waitForTimeout(300)
      await clickWorld(page,[0,0,replace?20:10],phone)
      if(replace)await split.getByLabel('От центра, мм').fill('2')
      await hit(split.getByRole('button',{name:'Применить'}))
      await split.waitFor({state:'hidden'})
      await ready('fusion',n+1)
      await capture('split')
      await switchTo('kompas',n+1)
      await hit(page.locator('.k-command-ribbon [data-command-id="part.measure"]').first())
      const volume=Number(await page.locator('[data-measure="volume"]').getAttribute('data-value'))
      assert.ok(Math.abs(volume-(replace?28000:24000-250*Math.PI))<.001,'Volume '+volume)
      console.log('PASS',phone?'phone':'desktop',replace?'plane split':'silhouette split',volume)
    }
    if(replace&&mode==='kompas'){
      await hit(page.locator('[data-menu="Моделирование"]'))
      await hit(page.locator('.k-mi[aria-label="Дополнительные элементы"]'))
      await hit(page.locator('.k-mi[aria-label="Уклон от базовой линии"]'))
      const draft=page.locator('.draft-angle[data-command="part.draft"]')
      await draft.getByText('Базовое ребро').waitFor()
      await page.waitForTimeout(300)
      await clickWorld(page,[30,0,5],phone)
      await page.locator('[data-selection-mode="edge"]').first().waitFor()
      await clickWorld(page,[30,0,0],phone)
      await capture('draft')
      await hit(draft.getByRole('button',{name:'ОК'}))
      await draft.waitFor({state:'hidden'})
      await ready('kompas',n+1)
      await hit(page.locator('.k-command-ribbon [data-command-id="part.measure"]').first())
      const volume=Number(await page.locator('[data-measure="volume"]').getAttribute('data-value'))
      assert.ok(Math.abs(Math.abs(volume-28000)-2000*Math.tan(5*Math.PI/180))<.001,'Volume '+volume)
      console.log('PASS',phone?'phone':'desktop','draft by edge',volume)
    }
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS',phone?'phone':'desktop',mode,id,'volume 24000 + undo')
  }catch(e){await capture('failed');throw e}
  finally{await ctx.close()}
}
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{
  for(const phone of [false,true])for(const mode of ['kompas','fusion'])for(const replace of [false,true])
    await test(browser,phone,mode,replace)
}finally{await browser.close()}
