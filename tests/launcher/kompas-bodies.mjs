import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {clickWorld} from '../m3/fusion-solid-flow-support.mjs'
import {partActions} from './source-helpers.mjs'
import {drawingContours} from '../../src/application/DrawingContours.ts'
import {drawingSolid} from '../../src/application/DrawingSolid.ts'

const output=path.resolve(process.env.ASA_K19_OUTPUT??'dist/kompas-bodies')
await mkdir(output,{recursive:true})
const square='-10 -10 0; 10 -10 0; 10 10 0; -10 10 0'
const pentagon='-7 -8 10; 7 -8 10; 9 2 10; 0 9 10; -9 2 10'
const hex='-4 -6 20; 4 -6 20; 8 0 20; 4 6 20; -4 6 20; -8 0 20'
function source(key){
  const round=key==='round',face=key==='tilt'||round
  const points=round?[[8,6],[8,-5],[-8,-5],[-8,15],[0,15],[0,10]]:
    face?[[-20,0],[20,0],[20,14],[0,10],[0,20],[-20,20],[-20,0]]:[[-10,-10],[10,10]]
  const {loops}=drawingContours([{type:face?'polyline':'rectangle',points,style:'main',id:'draft_1'},
    ...round?[{type:'arc',points:[[0,0],[8,6],[0,10]],style:'main',id:'draft_2'}]:[]])
  const part=drawingSolid(loops[0],[],{title:'Опора',plane:face?'XZ':'XY',direction:face?'symmetric':'forward',
    distance:face?20:10,centered:false})
  if(!face)part.constructions=[{id:'ref_datum_1',tool:'plane',name:'Крышка',values:['0 0 15; -0.2 0 1','0']}]
  return part
}
async function check(browser,phone,key){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const {hit,ready,mode}=partActions(page,phone)
  const screen=phone?'phone':'desktop'
  const L=s=>page.locator(s)
  const shot=id=>page.screenshot({path:path.join(output,screen+'-'+key+'-'+id+'.png')})
  const part=mem.draft.document
  mem.project.title=key==='loft'?'Переход 4–5–6':key==='round'?'Крышка R10':'Опора'
  if(key!=='loft')Object.assign(part,source(key),{documentId:part.documentId,metadata:{cadEditor:'kompas'}})
  else{
    part.metadata.cadEditor='kompas'
    const body=structuredClone(part.features[0].parameters.objects[0].children[0])
    body.shape.x=30
    part.features[0].parameters.objects=[body]
  }
  const action=id=>hit(L('.k-command-ribbon [data-command-id="'+id+'"]').first())
  const measure=async expected=>{
    await action('part.measure')
    const actual=Number(await L('[data-measure="volume"]').getAttribute('data-value'))
    assert.ok(Math.abs(actual-expected)<.001,actual+' ≠ '+expected)
    await shot('volume')
    await hit(L('.k-measure header button'))
  }
  const save=async n=>{
    const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/snapshot'))
    await action('system.save')
    assert.ok((await saved).ok())
    await page.reload()
    await ready('kompas',n)
    return mem.draft.document
  }
  try{
    page.setDefaultTimeout(9500)
    await page.goto(src)
    await ready('kompas',1)
    if(key==='prism'){
      const edit=L('[data-feature-edit-id]').first()
      if(phone&&!await edit.isVisible())await hit(L('.k-mobile-navigation').getByRole('button',{name:'Дерево',exact:true}))
      await hit(edit)
      const panel=L('.k-extrusion:visible')
      await panel.getByLabel('Вторая сторона, мм').fill('3')
      await panel.getByLabel('Граница выдавливания').selectOption('ref_datum_1')
      await shot('limit')
      await hit(panel.locator('[data-param-commit]'))
      await panel.waitFor({state:'hidden'})
      await ready('kompas',1)
      const saved=await save(1)
      assert.equal(saved.features[0].parameters.endPlane,'ref_datum_1')
      assert.equal(saved.features[0].parameters.backDistance,3)
      await measure(7200)
      await mode('fusion',1)
      const feature=L('.live-timeline-feature[data-timeline-feature="'+saved.features[0].id+'"]')
      if(phone)await feature.tap();else await feature.dblclick()
      const fusion=L('.live-parameters[data-command="part.extrude"]')
      assert.equal(await fusion.getByLabel('Граница выдавливания').inputValue(),'ref_datum_1')
      await fusion.getByLabel('Вторая сторона').fill('4')
      await shot('fusion')
      await hit(fusion.locator('.live-commit'))
      await fusion.waitFor({state:'hidden'})
      await mode('kompas',1)
      await measure(7600)
    }else if(key==='tilt'||key==='round'){
      const round=key==='round'
      await action('part.replaceFace')
      const panel=L('section[data-command="part.replaceFace"]')
      await panel.waitFor()
      await page.waitForTimeout(300)
      await clickWorld(page,round?[-4,0,15]:[-10,0,20],phone)
      await L('[data-face-count="1"]').waitFor()
      await clickWorld(page,round?[6,0,8]:[10,0,12],phone)
      await L('[data-face-count="2"]').waitFor()
      await shot('picked')
      await hit(panel.getByRole('button',{name:'Применить'}))
      await panel.waitFor({state:'hidden'})
      await ready('kompas',2)
      await save(2)
      await measure(round?(128+100*Math.asin(.8))*20:8000)
    }else{
      const panel=L('.cad-construction')
      const open=async()=>{
        await hit(L('[data-menu="Моделирование"]'))
        await hit(L('.k-mi[aria-label="Добавить элемент"]'))
        await hit(L('.k-mi[aria-label="Элемент по сечениям"]'))
        await panel.waitFor()
      }
      const submit=async()=>{
        await hit(panel.locator('button[type="submit"]'))
        await panel.waitFor({state:'hidden',timeout:30000})
        await ready('kompas',1)
      }
      await open()
      await hit(panel.getByRole('button',{name:'+ Сечение',exact:true}))
      const field=i=>panel.locator('#datum-field-'+i)
      for(const [i,s] of [square,pentagon,hex].entries())await field(i).fill(s)
      await shot('preview')
      await submit()
      const doc=await save(1)
      const {objects}=doc.features[0].parameters
      assert.equal(objects.length,2)
      assert.deepEqual(objects[1].construction.values,[square,pentagon,hex])
      await open()
      await panel.locator('#construction-stock').selectOption(objects[1].id)
      assert.equal(await field(1).inputValue(),pentagon)
      await field(1).fill(pentagon.replace('0 9 10','0 12 10'))
      await shot('edit')
      await submit()
      await measure(8000+5466+2/3)
    }
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS',screen,key,'save, reopen, OCC volume')
  }catch(e){await shot('failed');console.error(errs,errorlog,await page.getByRole('alert').allTextContents());throw e}
  finally{await ctx.close()}
}
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])for(const key of ['round','prism','tilt','loft'])await check(browser,phone,key)}
finally{await browser.close()}
