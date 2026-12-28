import assert from 'node:assert/strict'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions,pickEdge} from './source-helpers.mjs'

async function run(browser,phone,multiple){
  const {ctx,page,src,mem,homeID,errs,errorlog}=await setup(browser,phone)
  const plate=mem.draft.document,feature=plate.features[0],source=feature.parameters.objects[0].children[0]
  Object.assign(source.shape,{width:60,length:40,height:10})
  feature.parameters.objects=[source]
  if(multiple){
    const cube=structuredClone(source)
    cube.id=cube.name='Cube'
    cube.color='#009abc'
    Object.assign(cube.shape,{x:48,width:12,length:12,height:6})
    feature.parameters.objects.push(cube)
  }
  plate.title=mem.project.title=source.name='Пластина с обработанным ребром'
  const {hit,button,click,ready,mode}=partActions(page,phone)
  const property=name=>page.getByLabel(name+' в свойствах',{exact:true})
  const screen=phone?'phone':'desktop'
  const shot=name=>page.screenshot({path:path.join('dist/source-continuity',screen+(multiple?'-pair-':'-')+name+'.png')})
  async function bounds(width,height){
    await page.waitForFunction(([w,h])=>{
      const b=document.querySelector('.a3-editor[data-recompute-status=clean] [data-bounds]')?.dataset.bounds?.split(',').map(Number)
      return b?.length===6&&[w,40,h].every((v,i)=>Math.abs(b[i+3]-b[i]-v)<.0001)
    },[width,height])
  }
  async function measure(width,height){
    await mode('kompas')
    await hit(page.locator('.k-command-ribbon [data-command-id="part.measure"]').first())
    const volume=Number(await page.locator('.k-measure [data-measure="volume"]').getAttribute('data-value'))
    // A single longitudinal R2 removes a square minus a quadrant.
    const expected=width*(40*height-(4-Math.PI))+(multiple?12*12*6:0)
    assert.ok(Math.abs(volume-expected)<.001,'R2 volume '+volume+' expected '+expected)
    await shot('volume-'+width+'x'+height)
    await click('Закрыть измерения')
    await mode('vassalite')
    await bounds(multiple?84:width,height)
  }
  async function select(width){
    await click('Показать всё')
    await hit(page.locator('.a3-stage canvas'))
    await button('Изменить X').waitFor()
    await button('Изменить высоту').waitFor()
    assert.equal(await property('Ширина').inputValue(),String(width))
    assert.ok(await property('Высота').isEditable())
  }
  async function change(field,n){
    await field.fill(String(n))
    await field.press('Enter')
  }
  async function editSource(editor,label,from,to){
    await mode(editor)
    if(phone&&editor==='kompas')await hit(page.locator('.k-mobile-navigation').getByRole('button',{name:'Дерево'}))
    await hit(page.locator('button[data-edit-objects]:visible').first())
    const dialog=page.locator('dialog[data-source-objects]')
    const field=dialog.getByLabel(label,{exact:true})
    assert.equal(await field.inputValue(),String(from))
    await field.fill(String(to))
    await shot(editor+'-edit')
    await hit(dialog.getByRole('button',{name:'Применить',exact:true}))
    await dialog.waitFor({state:'hidden'})
  }
  async function save(){
    const response=part=>page.waitForResponse(r=>r.request().method()==='PUT'&&
      new URL(r.url()).pathname==='/api/projects/'+homeID+'/'+part)
    const [draft,snapshot]=await Promise.all([response('draft'),response('snapshot'),click('Сохранить')])
    assert.ok(draft.ok()&&snapshot.ok())
    const {sourceRevision,imageDataUrl}=snapshot.request().postDataJSON()
    assert.equal(sourceRevision,mem.draft.revision)
    assert.match(imageDataUrl,/^data:image\/(webp|png);base64,/)
    await page.locator('.a3-editor[data-document-dirty=false]').waitFor()
    return imageDataUrl
  }
  let identities
  async function saveAndReopen(width,height){
    await save()
    const stored=mem.draft.document
    assert.equal(stored.documentId,plate.documentId)
    assert.equal(stored.metadata.cadEditor,'vassalite')
    assert.deepEqual(stored.features.map(f=>f.type),['objects','fillet'])
    const [base,round]=stored.features
    const [box]=base.parameters.objects
    assert.equal(box.id,source.id)
    assert.deepEqual([box.shape.width,box.shape.length,box.shape.height],[width,40,height])
    assert.equal(round.parameters.radius,2)
    assert.deepEqual(round.inputReferences,stored.stableReferences.map(r=>r.id))
    assert.equal(stored.stableReferences.length,1)
    assert.equal(stored.stableReferences[0].ownerFeatureId,base.id)
    const ref=stored.stableReferences[0]
    assert.deepEqual([ref.locator.length,...ref.locator.mid],[width,box.shape.x,-20,height])
    const ids=[base.id,round.id,ref.id,stored.bodies[0].id]
    identities??=ids
    assert.deepEqual(ids,identities)
    await page.reload()
    await ready('vassalite',2)
    await bounds(width,height)
  }
  try{
    await page.goto(src)
    await ready('vassalite',1)
    await click('Показать всё')
    await mode('kompas',1)
    await mode('fusion',1)
    await pickEdge(page,phone)
    await hit(page.locator('[data-surface-action="part.fillet"]'))
    const panel=page.locator('.live-parameters[data-command="part.fillet"]')
    await panel.getByLabel('Радиус').fill('2')
    await shot('radius')
    await hit(panel.locator('.live-commit'))
    await ready('fusion',2)
    if(multiple){
      await mode('vassalite')
      await select(60)
      await button('Показать исходные фигуры').waitFor()
      await click('Показать исходные фигуры')
      await button('Показать результат операций').waitFor()
      await select(60)
      await change(property('Высота'),12)
      await bounds(84,12)
      await shot('sources')
      const card=await save()
      const [plate,cube]=mem.draft.document.features[0].parameters.objects
      assert.equal(plate.shape.height,12)
      assert.deepEqual(cube,feature.parameters.objects[1])
      await click('Показать результат операций')
      await button('Показать исходные фигуры').waitFor()
      await shot('result')
      assert.ok(card===await save(),'The ASA Lab card must show the finished part in both views')
      await page.reload()
      await ready('vassalite',2)
      await measure(60,12)
      assert.deepEqual(errs,[])
      assert.deepEqual(errorlog,[])
      console.log('PASS multiple sources, identical final cards and R2 after reopen',screen)
      return
    }
    await measure(60,10)
    await select(60)
    await shot('source')
    await change(property('Ширина'),80)
    await bounds(80,10)
    await click('Отменить')
    await bounds(60,10)
    await click('Повторить')
    await bounds(80,10)
    await saveAndReopen(80,10)
    await measure(80,10)
    await select(80)
    await click('Изменить высоту')
    await click('Высота Z на поле')
    await change(page.getByLabel('Изменить высоту · значение',{exact:true}),14)
    await bounds(80,14)
    await shot('changed')
    await saveAndReopen(80,14)
    await measure(80,14)
    await editSource('kompas','Ширина X',80,76)
    await editSource('fusion','Высота Z',14,12)
    await measure(76,12)
    await saveAndReopen(76,12)
    await select(76)
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    await click('Сделать отверстием')
    await page.locator('.a3-feedback').filter({hasText:/исходное тело/}).waitFor()
    // R2 cannot fit on a 1 mm wall. Keep the saved dimensions and edge.
    await change(property('Высота'),1)
    await page.locator('.a3-feedback').filter({hasText:/скруглен|ребр|не удалось|проверь/i}).waitFor()
    assert.doesNotMatch(await page.locator('.a3-feedback').innerText(),/stable .* reference unresolved/i)
    await page.locator('.a3-editor[data-document-dirty=false]').waitFor()
    assert.equal(await property('Высота').inputValue(),'12')
    await change(property('Высота'),15)
    await bounds(76,15)
    await measure(76,15)
    assert.deepEqual(errs,[])
    console.log('PASS source edit in three editors, R2 volume, undo/redo, reopen and rejected removal',screen)
  }catch(e){
    await shot('failure')
    throw e
  }finally{await ctx.close()}
}

const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])for(const multiple of [false,true])await run(browser,phone,multiple)}
finally{await browser.close()}
