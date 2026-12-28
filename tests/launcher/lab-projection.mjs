import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'

const output=path.resolve('dist/linked')
await mkdir(output,{recursive:true})
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
async function run(phone){
  const {ctx,page,src,mem,initial,homeID,sheetID,db,errs,errorlog}=await setup(browser,phone)
  const button=name=>page.getByRole('button',{name,exact:true})
  const hit=async name=>phone?button(name).tap():button(name).click()
  const capture=async name=>page.screenshot({path:path.join(output,name+(phone?'-phone':'')+'.png')})
  const ready=mode=>page.locator('.asa-editor-root[data-mode="'+mode+'"] .cad-app[data-recompute-status=clean][data-feature-count="1"]').waitFor({timeout:45000})
  const bounds=()=>page.getByTestId('cad-viewport').getAttribute('data-bounds')
  const drawing=()=>db[sheetID].draft.document
  const lines=()=>drawing().sheets[0].entities
  const section=()=>lines().find(e=>e.sectionView)?.sectionView
  // The card is sent separately after the draft has been acknowledged. A
  // reload between the two aborts the PUT and legitimately logs a failure.
  const save=async(id=sheetID)=>{
    const revision=db[id].draft.revision+1
    const response=part=>page.waitForResponse(r=>r.request().method()==='PUT'&&
      new URL(r.url()).pathname==='/api/projects/'+id+'/'+part)
    const isSheet=id===sheetID
    const [draft,card]=await Promise.all([
      response('draft'),response('snapshot'),
      isSheet?page.keyboard.press('Control+s'):hit('Сохранить')
    ])
    assert.ok(draft.ok()&&card.ok())
    assert.equal((await draft.json()).draft.revision,revision)
    assert.equal(card.request().postDataJSON().sourceRevision,revision)
    await page.locator((isSheet?'.kd-title':'.a3-editor')+'[data-document-dirty="false"]').waitFor()
  }
  try{
    await page.goto(src)
    await ready('vassalite')
    // Convert with unsaved edits as well as a clean source.
    if(!phone){
      await page.keyboard.press('Control+a')
      await page.locator('.a3-editor[data-selected="2"]').waitFor()
      await page.keyboard.press('ArrowRight')
      await page.locator('.a3-editor[data-document-dirty=true][data-recompute-status=clean]').waitFor()
    }
    const original=await bounds()
    await page.locator('.part-editor-select').selectOption('kompas')
    await ready('kompas')
    await hit('Чертёж из детали')
    await page.locator('dialog.part-sheet').waitFor()
    assert.equal(await page.locator('dialog.part-sheet polyline[stroke-dasharray]').count(),16)
    await hit('Создать чертёж')
    await button('К модели').waitFor()
    const dest=page.url()
    const persisted=structuredClone(mem.draft.document)
    assert.equal(persisted.metadata.cadEditor,'vassalite')
    assert.equal(persisted.documentId,initial.documentId)
    assert.equal(persisted.kind,'part')
    if(phone)assert.deepEqual(persisted,initial)
    else assert.notDeepEqual(persisted.features,initial.features)
    assert.ok(dest.includes(sheetID))
    assert.equal(drawing().modelReferences[0].projectId,homeID)
    assert.equal(drawing().modelReferences[0].revision,mem.draft.revision)
    assert.equal(lines().filter(e=>e.style==='dashed').length,16)
    await hit('Сечение на листе')
    await button('Вставить на лист').waitFor()
    await capture('cut')
    await hit('Вставить на лист')
    await page.locator('dialog.kd-section-form').waitFor({state:'hidden'})
    // Saving makes the sheet clean and schedules its own source check.
    // Do not race a page reload against that GET or count an aborted
    // request as a failure of the projection. Check both reads separately.
    const sourceResponse=()=>page.waitForResponse(r=>r.request().method()==='GET'&&
      new URL(r.url()).pathname==='/api/projects/'+homeID+'/preview')
    const [savedCheck]=await Promise.all([sourceResponse(),save()])
    assert.ok(savedCheck.ok())
    assert.equal((await savedCheck.json()).revision,mem.draft.revision)
    await page.locator('[data-command-id="draft.openSource"]:enabled').first().waitFor()
    assert.ok(section()?.layout?.hatch)
    const previous=section().signature
    await capture('section')
    // Let the automatic revision check finish before the user taps the
    // same control that is disabled while the source is being checked.
    const [check]=await Promise.all([sourceResponse(),page.reload()])
    assert.ok(check.ok())
    assert.equal((await check.json()).revision,mem.draft.revision)
    await hit('К модели')
    await ready('vassalite')
    assert.equal(await bounds(),original)
    assert.deepEqual(mem.draft.document,persisted)
    // Resize the actual roof in ASA 3D without modifying a fixture revision.
    await hit('Показать всё')
    await page.waitForTimeout(500)
    await capture('house')
    const area=await page.getByTestId('cad-viewport').boundingBox()
    const x=area.x+area.width/2,y=area.y+area.height*.41
    if(phone)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
    const field=page.getByLabel('Высота в свойствах',{exact:true})
    assert.equal(await field.inputValue(),'21.5')
    await field.fill('29.5')
    await field.press('Enter')
    await page.locator('.a3-editor[data-document-dirty=true][data-recompute-status=clean]').waitFor()
    await save(homeID)
    assert.equal(mem.draft.document.features[0].parameters.objects[1].shape.height,29.5)
    assert.deepEqual(mem.draft.document.features[0].parameters.objects[0],persisted.features[0].parameters.objects[0])
    await page.goto(dest)
    await page.getByText('Виды обновлены',{exact:false}).first().waitFor()
    await save()
    await capture('updated')
    assert.equal(drawing().modelReferences[0].revision,mem.draft.revision)
    assert.equal(section().part.revision,mem.draft.revision)
    assert.notEqual(section().signature,previous)
    assert.equal(section().owner,sheetID)
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    if(!phone){
      // Zoom the actual viewport around the views, preserving their aspect.
      const pivot=await page.locator('.kd-canvas [data-model]').evaluate(g=>{
        const p=new DOMPoint(210,160).matrixTransform(g.getScreenCTM())
        return {x:p.x,y:p.y}
      })
      await page.mouse.move(pivot.x,pivot.y)
      for(let i=0;i<2;i++)await page.mouse.wheel(0,-200)
      await page.waitForFunction(()=>Number(document.querySelector('.kd-canvas').dataset.zoom)>2)
      await page.mouse.move(10,100)
      await capture('detail')
      // A newer save while the drawing stays open must not require reload.
      mem.draft.document.features[0].parameters.objects[1].shape.height=27
      mem.draft.revision++
      const version=mem.draft.revision
      await page.evaluate(({id,revision})=>{
        const sender=new BroadcastChannel('asa-cad-saved-v1')
        sender.postMessage({id,revision})
        sender.close()
      },{id:homeID,revision:version})
      await page.getByText('Виды обновлены · версия '+version,{exact:false}).first().waitFor()
      await save()
      assert.equal(section().part.revision,version)
      // Copy of a sheet must reject another document at the same project ID.
      const before=structuredClone(drawing())
      mem.draft.document.documentId='doc_other'
      mem.draft.revision++
      await hit('Обновить виды')
      await page.getByRole('alert').filter({hasText:'Исходная модель заменена'}).waitFor()
      assert.deepEqual(drawing(),before)
      assert.ok(await page.locator('.kd-title[data-document-dirty="false"]').isVisible())
      assert.deepEqual(errs,[])
    }
    console.log('PASS',phone?'390x844 touch':'1400x875 desktop','ASA 3D → sheet → section → model → roof +8 mm → automatic projection and section')
  }catch(error){
    await capture('failed')
    console.error(errs,errorlog.map(e=>e.code),(await page.locator('body').innerText()).slice(-400))
    throw error
  }finally{await ctx.close()}
}
try{for(const phone of [false,true])await run(phone)}
finally{await browser.close()}
