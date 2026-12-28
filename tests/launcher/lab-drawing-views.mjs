import assert from 'node:assert/strict'
import {readFile,mkdir} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'

const sheet=JSON.parse(await readFile(new URL('../fixtures/schema/v4-drawing.json',import.meta.url)))
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
async function run(phone,mode){
  const {ctx,page,src,mem,initial,homeID,sheetID,db,errs,errorlog}=await setup(browser,phone)
  const file=db[sheetID]=structuredClone(mem)
  file.project.id=file.draft.projectId=sheetID
  file.project.title=sheet.title
  file.draft.document=structuredClone(sheet)
  file.draft.document.metadata.cadEditor=mode
  file.draft.document.sheets[0].entities=[]
  const urls=[]
  let allowed=true
  page.on('request',req=>{
    const url=new URL(req.url())
    if(url.pathname.endsWith('/preview'))urls.push(url.pathname)
  })
  await page.route(url=>url.pathname==='/api/projects',async route=>{
    const req=route.request()
    assert.equal(req.method(),'GET')
    assert.deepEqual(Object.fromEntries(new URL(req.url()).searchParams),{scope:'personal',module:'cad',status:'active'})
    const own={...mem.project,preview:{descriptor:{cadKind:'part'}}}
    await route.fulfill({json:{items:[
      {...own,id:'classroom',scope:'classroom',title:'В классе'},
      {...own,id:'archived',status:'archived',title:'Архив'},
      {...own,id:'other',moduleKey:'blocks',title:'Блоки'},
      {...own,id:'unknown',preview:{},title:'Без типа'},
      {...own,id:sheetID,title:'Текущий документ'},
      {...own,id:'assembly',title:'Сборка',preview:{descriptor:{cadKind:'assembly'}}},
      ...(allowed?[own]:[])
    ]}})
  })
  const hit=el=>phone?el.tap():el.click()
  const button=name=>page.getByRole('button',{name,exact:true})
  const dialog=page.getByRole('dialog',{name:'Вид с модели'})
  const lines=page.locator('.kd-canvas [data-entity]')
  const count=async n=>page.waitForFunction(n=>document.querySelectorAll('.kd-canvas [data-entity]').length===n,n)
  const action=id=>hit(page.locator((phone?'.kd-tabs':'.kd-ribbon')+' [data-command-id="'+id+'"]').first())
  const standard=mode==='kompas'
  const command=standard?'draft.standard':'draft.view'
  const snap=async label=>{
    const dir=process.env.ASA_CAD_VIEW_SHOTS
    if(!dir)return
    await mkdir(dir,{recursive:true})
    await page.screenshot({path:path.join(dir,label+'-'+mode+(phone?'-touch':'')+'.png')})
  }
  try{
    await page.goto(src.replace(homeID,sheetID))
    await page.locator('.asa-editor-root[data-mode="'+mode+'"] .kd-canvas').waitFor()
    if(phone)await hit(button('Все команды · Ещё'))
    const surface=page.locator((phone?'dialog.kd-palette':'.kd-ribbon')+' [data-command-id="'+command+'"]')
    assert.ok(await surface.isEnabled(),mode+' '+command)
    await hit(surface)
    await dialog.locator('select[name=part]').waitFor()
    assert.deepEqual(await dialog.locator('select[name=part] option').allTextContents(),[mem.project.title])
    assert.equal(await dialog.locator('[name=view]').inputValue(),standard?'standard':'front')
    const build=async()=>{
      await hit(button('Построить вид'))
      await dialog.locator('[data-projection], [role=alert]').first().waitFor({timeout:60000})
      assert.equal(await dialog.locator('[role=alert]').count(),0,await dialog.innerText())
    }
    await build()
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    if(phone)assert.ok(await dialog.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.width<=344&&r.height<=innerHeight*.65&&el.querySelector('input').clientHeight>=30
    }),'the drawing dialog should leave the sheet visible')
    assert.ok(await dialog.locator('polyline[stroke-dasharray]').count()>0)
    assert.ok((await dialog.locator('[data-projection] g').boundingBox()).height>110)
    assert.ok(await dialog.getByLabel('Расположение на листе').isVisible())
    const n=await dialog.locator('polyline').count()
    if(standard)assert.equal(n,34)
    await snap('preview')
    if(!phone){
      // Revoke access or change the model between preview and insertion.
      if(standard)allowed=false
      else mem.draft.revision++
      const previous=urls.length
      await hit(button('Вставить на лист'))
      await dialog.getByRole('alert').waitFor()
      assert.match(await dialog.getByRole('alert').textContent(),standard?/не найдена/:/изменилась/)
      if(standard)assert.equal(urls.length,previous)
      assert.equal(await lines.count(),0)
      allowed=true
      await build()
    }
    await hit(button('Вставить на лист'))
    await count(n)
    assert.ok(urls.length>=2&&urls.every(path=>path==='/api/projects/'+homeID+'/preview'))
    // Select an individual edge, delete it, undo deletion and undo/redo the
    // entire inserted view. All edits use the visible controls on each device.
    if(phone)await hit(button('Дерево'))
    await hit(page.locator('.kd-tree button').first())
    await hit(page.locator('.kd-panel [data-command-id="draft.delete"]'))
    await count(n-1)
    await action('system.undo')
    await count(n)
    await action('system.undo')
    await count(0)
    await action('system.redo')
    await count(n)
    const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/snapshot'))
    await action('system.save')
    assert.ok((await saved).ok())
    assert.equal(file.draft.document.sheets[0].entities.length,n)
    assert.equal(file.draft.document.sheets[0].track.cursor,1)
    assert.deepEqual(file.draft.document.modelReferences,[])
    assert.deepEqual(mem.draft.document,initial)
    await page.reload()
    await count(n)
    await snap('result')
    assert.deepEqual(errs,[])
    assert.ok(errorlog.every(item=>!phone&&item.operation==='project_read'))
    console.log('PASS',mode,phone?'390x844 touch':'1400x875 desktop',command,n,'editable strokes, access, undo, redo, save, reopen')
  }catch(e){
    await snap('failed')
    console.error(mode,phone,errs,(await page.locator('body').innerText()).slice(-400))
    throw e
  }finally{await ctx.close()}
}
try{for(const phone of [false,true])for(const mode of ['kompas','fusion'])await run(phone,mode)}
finally{await browser.close()}
