import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'
import {transmission} from './assembly-motion.mjs'
import {makePart} from './lab-assembly-flow.mjs'

const output=process.env.ASA_JOINT_OUTPUT||'test-results/assembly-joints'
const models=process.env.ASA_JOINT_MODELS
const part=async name=>models?JSON.parse(await readFile(path.join(models,name+'.asa-cad.json'),'utf8')):
  {...makePart(),title:name,documentId:'doc_'+name}
const close=(v,n)=>assert.ok(Math.abs(v-n)<1e-6,v+' != '+n)
const assemblyId='83f65683-a0f1-46e6-9173-022ccf780423',secondId='00ec338d-2056-4100-b187-62c02bc3afa3'
async function run(browser,phone){
  const {page,ctx,mem,src,db,errs,errorlog}=await setup(browser,phone)
  const {hit,ready}=partActions(page,phone)
  const mode=phone?'phone':'desktop'
  const shot=id=>page.screenshot({path:path.join(output,mode+'-'+id+'.png')})
  const button=(name,root=page)=>root.getByRole('button',{name,exact:true})
  const click=(name,root)=>hit(button(name,root))
  const editor=page.locator('.kd-jeditor')
  const assembly=()=>db[assemblyId].draft.document
  const scene=page.locator('.kd-assembly-view[data-state=ready] canvas')
  const loaded=()=>scene.waitFor({timeout:45000})
  const saved=async()=>{
    await loaded()
    const preview=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/snapshot')&&r.ok(),{timeout:30000})
    const r=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/draft')&&r.ok())
    await hit(page.locator('.kd-tabs [data-command-id="system.save"]'))
    await (await r).finished()
    await (await preview).finished()
    await page.locator('.kd-title[data-document-dirty=false]').waitFor()
    return assembly()
  }
  const reopen=async()=>{
    const before=structuredClone(assembly())
    await page.waitForLoadState('networkidle')
    await page.reload();await loaded()
    assert.deepEqual(assembly(),before)
  }
  const first=await part('sleeve'),second=await part('support')
  first.metadata.cadEditor='fusion'
  mem.draft.document=first;mem.project.title=first.title
  const other=db[secondId]=structuredClone(mem)
  Object.assign(other.project,{id:secondId,title:second.title,scope:'personal',moduleKey:'cad',status:'active'})
  Object.assign(other.draft,{projectId:secondId,document:second})
  await page.route('**/api/projects*',async route=>{
    const req=route.request()
    if(req.method()==='GET')return route.fulfill({json:{items:[{...other.project,preview:{descriptor:{cadKind:'part'}}}]}})
    if(req.method()!=='POST')return route.fallback()
    const {cadDocument:doc,title}=req.postDataJSON()
    const row=db[assemblyId]=structuredClone(mem)
    row.project.id=row.draft.projectId=assemblyId;row.project.title=title
    row.draft.revision=1;row.draft.document=doc
    return route.fulfill({json:{project:row.project,created:true},status:201})
  })
  try{
    await page.goto(src);await ready('fusion',first.features.length)
    page.setDefaultTimeout(11000)
    const group=page.locator('[data-native-group="PartAssemblePanel"]')
    await group.scrollIntoViewIfNeeded();await hit(group)
    await hit(page.locator('.live-ribbon-menu [data-item="NewAssemblyFromPartCommand"]').first())
    await hit(page.locator('[data-edit-selection] button[type=submit]'))
    await page.waitForURL('**/cad/projects/'+assemblyId+'*')
    await loaded()
    const add=page.locator('.kd-component')
    await add.getByLabel('X',{exact:true}).fill('55')
    await click('Добавить компонент')
    await loaded()
    await click('Создать соединение')
    const angle=editor.getByLabel('Поворот, °',{exact:true})
    const before=await scene.screenshot()
    await angle.fill('90')
    assert.notDeepEqual(await scene.screenshot(),before,'expected live motion')
    await editor.getByLabel('Поворот, ° · пределы').check()
    await editor.getByLabel('Поворот, ° · максимум').fill('85')
    assert.ok(await button('Соединить').isDisabled())
    await editor.getByLabel('Поворот, ° · максимум').fill('120')
    await shot('revolute')
    await click('Соединить')
    await editor.waitFor({state:'hidden'})
    const hinge=await saved()
    assert.equal(hinge.mates.length,1)
    assert.equal(hinge.mates[0].parameters.kind,'revolute')
    close(hinge.occurrences[1].transform.translation[1],55)
    close(hinge.occurrences[1].transform.rotationQuaternion[2],Math.SQRT1_2)
    assert.deepEqual(hinge.occurrences[1].part.features,second.features)
    await reopen()
    const row=page.locator('.kd-part-list tr').first()
    await click('Изменить',row)
    await row.getByLabel('Ось',{exact:true}).selectOption('X')
    await click('Повернуть',row)
    await row.getByLabel('X',{exact:true}).fill('7')
    await click('Переместить',row)
    const adjusted=await saved()
    close(adjusted.occurrences[1].transform.translation[0],7)
    close(adjusted.occurrences[1].transform.translation[2],55)
    await reopen()
    await click('Вращательное · 1 → 2')
    assert.equal(await angle.inputValue(),'90')
    await editor.getByLabel('Тип соединения').selectOption('screw')
    await editor.getByLabel('Шаг, мм/оборот',{exact:true}).fill('6')
    await angle.fill('180')
    await shot('screw')
    await click('Применить')
    const screw=await saved()
    close(screw.occurrences[1].transform.translation[0],-48)
    close(screw.occurrences[1].transform.translation[1],-3)
    close(screw.occurrences[1].transform.translation[2],0)
    await reopen()
    await click('Отключить')
    assert.equal((await saved()).mates[0].suppressed,true)
    await click('Включить')
    const restored=await saved()
    assert.deepEqual(restored.occurrences,screw.occurrences)
    await shot('reopened')
    await writeFile(path.join(output,mode+'-joint.asa-cad.json'),JSON.stringify(restored,null,2))
    const driven=await transmission({page,click,hit,editor,saved,reopen,shot})
    await writeFile(path.join(output,mode+'-motion.asa-cad.json'),JSON.stringify(driven,null,2))
    await click('Разъединить')
    const free=await saved()
    assert.equal(free.mates.length,0)
    assert.deepEqual(free.occurrences[1].transform,screw.occurrences[1].transform)
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[])
    console.log('PASS',mode,first.title,second.title,'Fusion → assembly, live motion, limits, reload, parent rotation and move, screw, suppress, restore, rack ratio, detach')
  }catch(e){
    await shot('failure')
    console.error(mode,page.url(),errs,errorlog,(await page.locator('body').innerText()).slice(-400))
    throw e
  }finally{await ctx.close()}
}
await mkdir(output,{recursive:true})
const browser=await chromium.launch()
try{for(const phone of [false,true])await run(browser,phone)}finally{await browser.close()}
