import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'

async function run(browser,phone){
  const {ctx,page,src,mem,errs,errorlog,db,homeID}=await setup(browser,phone)
  const {hit,ready}=partActions(page,phone)
  const screen=phone?'phone':'desktop'
  const shot=id=>page.screenshot({path:'dist/fusion-selection/'+screen+'-'+id+'.png'})
  const edit=page.locator('[data-edit-selection]')
  const panel=page.locator('.cad-construction')
  const part=mem.draft.document
  part.metadata.cadEditor='fusion'
  part.features[0].parameters.objects=[part.features[0].parameters.objects[0].children[0]]
  const input=structuredClone(part)
  input.title='Эталон'
  input.documentId='doc_component'
  const created=[]
  await page.route('**/api/projects',async route=>{
    if(route.request().method()!=='POST')return route.fallback()
    const {cadDocument:doc,title,cadKind}=route.request().postDataJSON()
    const id=cadKind==='assembly'?'83f65683-a0f1-46e6-9173-022ccf780423':'00ec338d-2056-4100-b187-62c02bc3afa3'
    const row=structuredClone(mem)
    row.project.id=row.draft.projectId=id
    row.project.title=title
    row.draft.revision=1;row.draft.document=doc
    db[id]=row;created.push(row)
    await route.fulfill({json:{project:row.project,created:true},status:201})
  })
  async function menu(id,panel='InsertPanel'){
    const group=page.locator('[data-native-group="'+panel+'"]')
    await group.scrollIntoViewIfNeeded()
    await page.waitForTimeout(100)
    await hit(group)
    await hit(page.locator('.live-ribbon-menu [data-item="'+id+'"]').first())
  }
  async function save(){
    const snapshot=page.waitForResponse(r=>r.url().endsWith('/snapshot')&&r.request().method()==='PUT'&&r.ok())
    await hit(page.locator('.live-quickbuttons [data-command-id="system.save"]'))
    await (await snapshot).finished()
    return mem.draft.document.features[0].parameters.objects
  }
  async function submit(){
    await hit(edit.locator('button[type=submit]'))
    await edit.waitFor({state:'hidden',timeout:15000})
  }
  async function importFile(){
    await edit.locator('input[type=file]').setInputFiles({name:'Деталь.asa-cad.json',
      mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))})
    await edit.getByText('Эталон · операций 1').waitFor()
  }
  async function anchor(id){
    await menu('JointOrigin','SolidCreatePanel')
    if(id)await panel.getByLabel('Сохранённые построения').selectOption(id)
    await panel.locator('#datum-field-0').fill(id?'44 0 0':'40 0 0')
    await hit(panel.getByRole('button',{name:id?'Применить':'Создать',exact:true}))
    await panel.waitFor({state:'hidden'})
    return save()
  }
  try{
    await page.goto(src);await ready('fusion',1);page.setDefaultTimeout(9500)
    await anchor()
    const id=mem.draft.document.constructions[0].id
    await menu('FusionImportCommandFromToolbar')
    await importFile()
    await edit.getByLabel('Начало соединения').selectOption(id)
    await submit()
    const added=await save()
    assert.equal(added[1].children[0].shape.x,40)
    assert.equal(added[1].component.anchor,id)
    await menu('FusionDuplicateWithJointsCommand')
    await submit()
    const duplicate=await save()
    assert.equal(duplicate[2].children[0].shape.x,70)
    assert.equal(duplicate[2].component.anchor,id)
    await page.reload();await ready('fusion',1)
    const shifted=await anchor(id)
    assert.deepEqual(shifted.slice(1).map(i=>i.children[0].shape.x),[44,74])
    await shot('anchors')
    await menu('PullDeriveCommand')
    await importFile()
    await edit.getByLabel('Сдвиг X').fill('-32')
    await submit()
    const derived=(await save())[3]
    assert.equal(derived.component.derived,true)
    input.features[0].parameters.objects[0].shape.width=13
    await menu('PullDeriveCommand')
    await importFile()
    await edit.getByLabel('Производная деталь').selectOption(derived.id)
    await edit.getByLabel('Сдвиг X').fill('-32')
    await submit()
    const updated=await save()
    assert.equal(updated.length,4)
    assert.equal(updated[3].children[0].shape.width,13)
    await menu('PushDeriveCommand','SolidCreatePanel')
    await submit()
    await page.waitForURL(/00ec338d-2056-4100-b187-62c02bc3afa3/)
    await ready('fusion',1)
    const copy=created[0].draft.document
    assert.notEqual(copy.documentId,part.documentId)
    assert.equal(copy.linkedDocuments.at(-1).documentId,part.documentId)
    assert.equal(copy.features[0].parameters.objects.length,4)
    await menu('NewAssemblyFromPartCommand','PartAssemblePanel')
    await submit()
    await page.waitForURL(/83f65683-a0f1-46e6-9173-022ccf780423/)
    await page.locator('.kd-assembly-view[data-state=ready] canvas').waitFor({timeout:22000})
    const assembly=created[1].draft.document
    assert.equal(assembly.kind,'assembly')
    assert.equal(assembly.occurrences[0].source.projectId,created[0].project.id)
    assert.equal(assembly.occurrences[0].part.documentId,copy.documentId)
    assert.equal(assembly.occurrences[0].part.features[0].parameters.objects.length,4)
    assert.equal(db[homeID].draft.document.features[0].parameters.objects.length,4)
    await shot('assembly')
    assert.deepEqual([errs,errorlog],[[],[]])
    console.log('PASS 6 Fusion component commands, paired movement, derived refresh and pinned assembly',screen)
  }catch(error){
    await shot('component-failure');console.log(errs,errorlog,await edit.allTextContents(),await panel.allTextContents())
    throw error
  }finally{await ctx.close()}
}
const browser=await chromium.launch()
try{for(const phone of [false,true])await run(browser,phone)}
finally{await browser.close()}
