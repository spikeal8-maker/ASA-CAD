import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'
import {checkLabCopy} from './lab-region-copy.mjs'
import {createEmptyCadDocument,parseCadDocument} from '../../src/contracts/document.ts'
import {readDxf} from '../../src/web/kompas/drawing/dxf.ts'
import {buildPrismProfiles} from '../../src/application/SketchProfile.ts'

const output=path.resolve(process.env.ASA_K19_OUTPUT??'dist/kompas-regions')
await mkdir(output,{recursive:true})
const plate=()=>{
  const doc=createEmptyCadDocument('drawing')
  const s=doc.sheets[0]
  s.layers=['Очерки','Размеры','Скрытый'].map((name,i)=>({name,visible:i!==2}))
  const add=(type,points,info={})=>s.entities.push({type,id:'draft_'+s.entities.length,points,style:'main',layer:'Очерки',...info})
  add('rectangle',[[40,150],[100,190]],{hatch:true})
  add('circle',[[65,173],[75,173]])
  add('circle',[[65,173],[70,173]])
  add('circle',[[65,173],[67,173]])
  add('rectangle',[[120,150],[136,170]])
  add('circle',[[127,160],[130,160]])
  add('text',[[50,220]],{text:'Сталь 20',layer:'Размеры'})
  add('linear',[[40,190],[100,190],[70,200]],{direction:'horizontal',layer:'Размеры'})
  add('line',[[40,160],[100,160]],{style:'dashed',layer:'Скрытый'})
  return doc
}
async function check(browser,phone,section){
  const {ctx,page,src,mem,sheetID,db,errs,errorlog}=await setup(browser,phone)
  const {hit,click,ready}=partActions(page,phone)
  const screen=phone?'phone':'desktop'
  const shot=id=>page.screenshot({path:path.join(output,screen+'-'+id+'.png')})
  const part=mem.draft.document
  mem.project.title=section?'Плита с двумя отверстиями':'Пластины'
  if(section){
    part.title=mem.project.title
    const block=(id,x,y,z,width,length,height,cut=false)=>({id,name:id,color:'#427da1',z,
      shape:{kind:cut?'cylinder':'box',x,y,width,length,height,cut,wall:1,angle:0}})
    part.metadata.cadEditor='kompas'
    part.features[0].parameters.objects=[{id:'support',name:'Опора',mode:'union',color:'#427da1',children:[
      block('Plate',0,0,0,80,40,10),block('Cut1',-15,-5,-1,8,8,12,true),block('Cut2',15,5,-1,8,8,12,true)]}]
  }else mem.draft.document={...plate(),title:'Пластины',documentId:part.documentId}
  try{
    page.setDefaultTimeout(10500)
    await page.goto(src)
    if(section){
      await ready('kompas',1)
      await click('Чертёж из детали')
      await click('Создать чертёж')
      await click('Сечение на листе')
      const panel=page.locator('dialog.kd-section-form')
      await panel.getByLabel('Плоскость').selectOption('trace')
      await panel.getByLabel('Линия сечения XY, мм').fill('-30 -5; 0 -5; 0 5; 30 5')
      const marks=panel.getByLabel('Линия сечения и стрелки')
      if(!await marks.isChecked())await hit(marks)
      await panel.getByLabel('Центр X, мм').fill('210')
      await panel.getByLabel('Центр Y, мм').fill('88')
      await shot('steps')
      await click('Вставить на лист')
      await panel.waitFor({state:'hidden'})
      const save=part=>page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/'+sheetID+'/'+part))
      await Promise.all([save('draft'),save('snapshot'),page.keyboard.press('Control+s')])
      const items=db[sheetID].draft.document.sheets[0].entities.filter(g=>g.sectionKey)
      assert.equal(items[0].sectionView.layout.trace.length,4)
      assert.equal(items.filter(g=>g.type==='polyline'&&!g.solid&&g.points[0][0]===g.points.at(-1)[0]).length,3)
      await page.reload()
      await page.locator('.kd-canvas').waitFor()
      await shot('steps-saved')
      console.log('PASS',screen,'two holes, stepped section, three closed loops and reopen')
    }else{
      await page.locator('.kd-canvas').waitFor()
      if(phone)await click('Все команды · Ещё')
      await hit(page.locator('[data-command-id="draft.dxf"]:visible').first())
      const [file]=await Promise.all([page.waitForEvent('download'),click('Скачать')])
      const dxf=readDxf(await readFile(await file.path(),'utf8'),'Пластины').doc
      assert.deepEqual(dxf.layers,mem.draft.document.sheets[0].layers)
      assert.deepEqual(JSON.parse(JSON.stringify(dxf.entities)),mem.draft.document.sheets[0].entities)
      await hit(page.locator('.kd-viewbar [data-command-id="draft.toPart"]'))
      const panel=page.locator('dialog.kd-solid')
      await hit(panel.getByLabel('Несколько контуров'))
      assert.equal(await panel.locator('polygon.outer').count(),3)
      assert.equal(await panel.locator('polygon.hole').count(),3)
      await shot('regions')
      await click('Построить 3D')
      const download=panel.getByRole('button',{name:'Скачать деталь'})
      await download.waitFor({timeout:60000})
      await shot('regions-3d')
      const [partFile]=await Promise.all([page.waitForEvent('download'),hit(download)])
      const reopened=parseCadDocument(await readFile(await partFile.path(),'utf8'))
      assert.deepEqual(buildPrismProfiles(reopened.sketches[0]).map(p=>p.holes.length),[1,1,1])
      await checkLabCopy({ctx,page,panel,db,mem,ready,click,shot,reopened})
      console.log('PASS',screen,'DXF 9 entities, 3 layers, 3 solid regions with 3 holes')
    }
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
  }catch(e){await shot('failed');console.error(errs,errorlog,await page.getByRole('alert').allTextContents());throw e}
  finally{await ctx.close()}
}
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])for(const section of [false,true])await check(browser,phone,section)}
finally{await browser.close()}
