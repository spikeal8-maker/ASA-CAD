import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'
import {fixture} from '../m3/reference-fixture.ts'
import {sphereMesh} from '../m3/fusion-curve-mesh.ts'
import {meshBlock} from '../../src/application/MeshOperations.ts'
import {shells} from '../../src/contracts/importedBody.ts'

const out=process.env.ASA_F19_OUT??'test-results/fusion19'
await mkdir(out,{recursive:true})
async function model(stage){
  if(stage==='history'&&process.env.ASA_F19_PART)return JSON.parse(await readFile(process.env.ASA_F19_PART))
  const {app,save,run,build,pick}=fixture()
  try{
    if(stage==='mesh'){
      const block=meshBlock({id:'s',name:'Сфера',color:'#267bbb'},sphereMesh())
      await run({id:'feature.objects',payload:{objects:[block]}})
      return JSON.parse(save())
    }
    await run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:12}})
    await build()
    if(stage==='wizard')return JSON.parse(save())
    const support=await app.captureReference(pick([0,0,12],'face'))
    const sketchId=await run({id:'sketch.create',payload:{support}})
    if(stage==='arc'){
      await run({id:'sketch.arc',payload:{sketchId,center:[-10,0],start:[0,0],end:[-10,10]}})
      await run({id:'sketch.arc',payload:{sketchId,center:[0,-10],start:[10,-10],end:[0,0]}})
      await run({id:'sketch.finish',payload:{sketchId}})
      return JSON.parse(save())
    }
    for(const x of [-14,14])await run({id:'sketch.circle',payload:{sketchId,center:[x,0],diameter:6}})
    await run({id:'sketch.finish',payload:{sketchId}})
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all',anchor:'support',
      hole:{kind:'countersink',diameter:10,angle:90}}})
    await build()
    return JSON.parse(save())
  }finally{app.dispose()}
}

async function run(browser,phone,stage,source){
  const {ctx,page:p,mem,src,requests,errs,errorlog}=await setup(browser,phone)
  const {hit,ready}=partActions(p,phone)
  const L=s=>p.locator(s)
  const screen=phone?'phone':'desktop'
  const shot=id=>p.screenshot({path:path.join(out,screen+'-'+stage+'-'+id+'.png')})
  const save=async()=>{
    const done=p.waitForResponse(r=>r.url().endsWith('/draft')&&r.request().method()==='PUT'&&r.ok())
    await hit(L('.live-quickbuttons [data-command-id="system.save"]'))
    await (await done).finished()
    await p.waitForTimeout(300)
    return mem.draft.document
  }
  const doc=mem.draft.document=structuredClone(source)
  doc.metadata.cadEditor='fusion'
  mem.project.title=doc.title
  const open=()=>ready('fusion',doc.features.length)
  async function menu(panel,id){
    const group=L('[data-native-group="'+panel+'"]')
    await group.scrollIntoViewIfNeeded()
    await p.waitForTimeout(220)
    await hit(group)
    await hit(L('.live-ribbon-menu [data-item="'+id+'"]'))
  }
  try{
    await p.goto(src)
    await open()
    if(stage==='history'){
      const action=k=>hit(L('[data-timeline-control='+k+']'))
      const wait=()=>L('.fu-history-view[data-status=ready] canvas').waitFor({timeout:42000})
      await action('start');await wait();await shot('first')
      await action('forward');await wait();await shot('second')
      await action('back');await wait()
      await action('play')
      await L('.fu-history header').filter({hasText:'Шаг '+doc.features.length+' из'}).waitFor({timeout:45000})
      await wait();await shot('last')
      await action('end')
      await hit(L('.fu-history-close'))
      await open()
      assert.deepEqual(requests,[])
    }else if(stage==='parameters'){
      const tile=L('[data-timeline-feature]').last()
      if(phone)await hit(tile)
      else await tile.dblclick()
      await L('[name="hole.diameter"]').fill('12')
      await hit(L('.cad-operation-edit button[type=submit]'))
      await L('.cad-operation-edit').waitFor({state:'hidden'})
      await open()
      await menu('SolidModifyPanel','ChangeParameterCommand')
      const X=L('[data-parameter-row]').first(),Y=L('[data-parameter-row]').nth(1)
      await X.locator('textarea').fill('Ширина')
      await Y.locator('textarea').fill('Длина')
      await Y.locator('input').fill('ширина / 2')
      await X.locator('input').fill('Длина')
      await L('[data-parameters-error]').filter({hasText:'Цикл'}).waitFor()
      assert.ok(await L('[data-parameters-ok]').isDisabled())
      await X.locator('input').fill('66')
      await shot('formulas')
      await hit(L('[data-parameters-ok]'))
      await L('[data-parameters-ok]').waitFor({state:'hidden'})
      await open()
      const saved=await save()
      assert.deepEqual(saved.dimensions.map(d=>d.value).slice(0,2),[66,33])
      assert.equal(saved.features[1].parameters.hole.diameter,12)
      await p.reload();await open();await shot('reopened')
    }else if(stage==='wizard'){
      const {wizard}=await import('./fusion-fillet-arc.mjs')
      await wizard(p,hit,phone,save,shot)
    }else if(stage==='mesh'){
      await hit(L('[data-native-tab=ParaMeshOuterTab]'))
      await menu('ParaMeshModifyPanel','ParaMeshReduceCommand')
      const dialog=L('[data-edit-selection=ParaMeshReduceCommand]')
      await dialog.getByLabel('Допуск, mm').fill('2')
      await hit(dialog.getByText('Рассчитать',{exact:true}))
      await dialog.getByRole('status').filter({hasText:'→ 256'}).waitFor()
      await shot('calculated')
      await hit(dialog.locator('button[type=submit]'))
      await dialog.waitFor({state:'hidden'})
      await open()
      const saved=await save()
      const mesh=saved.features[0].parameters.objects[0].shape.source
      assert.equal(mesh.indices.length,768)
      assert.equal(shells(mesh).length,1)
      await p.reload();await open();await shot('reopened')
    }else{
      const {arc}=await import('./fusion-fillet-arc.mjs')
      await arc(p,hit,phone,save,shot)
    }
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS',stage,screen,requests.length,doc.title)
  }catch(e){await shot('error');console.error(stage,screen,errs,errorlog,e.message);process.exitCode=1}
  finally{await ctx.close()}
}
const browser=await chromium.launch()
try{
  for(const stage of process.argv.length>2?process.argv.slice(2):['history','parameters','mesh','arc','wizard']){
    const doc=await model(stage)
    for(const phone of [false,true])await run(browser,phone,stage,doc)
  }
}finally{await browser.close()}
