import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'
import {clickFusionPlane} from '../m3/FusionBrowserHarness.mjs'
import {lug} from './lug-sample.mjs'

const input=process.env.ASA_CAD_LUG_INPUT
const model=input?JSON.parse(await readFile(input,'utf8')):await lug()
const dir=process.env.ASA_CAD_PROOF??'dist/projection-history'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
async function exercise(phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  Object.assign(mem.draft.document,structuredClone(model),{
    documentId:mem.draft.document.documentId,metadata:{cadEditor:'fusion'},title:'Проушина',
  })
  mem.project.title='Проушина'
  const {hit,click,ready,mode}=partActions(page,phone)
  const file=dir+'/'+(phone?'phone':'desktop')+'-lug-'
  const capture=name=>page.screenshot({path:file+name+'.png'})
  const L=s=>page.locator(s)
  async function save(){
    const snapshot=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/snapshot'))
    await click('Сохранить')
    assert.ok((await snapshot).ok())
    return structuredClone(mem.draft.document)
  }
  async function project(){
    await hit(L('[data-sketch-group="SketchCreatePanel"]'))
    await hit(L('.live-sketch-menu [data-native-dropdown="ProjectIncludeDropDown"]'))
    await hit(L('.live-sketch-menu [data-native-menu-command="ProjectNewCmd"]'))
    const form=L('.shape-entry[data-shape="sketch.project"]')
    await form.waitFor()
    assert.equal(await form.getByRole('alert').count(),0,await form.innerText())
    assert.ok(await form.getByLabel('Связать с моделью').isChecked())
    const b=await form.boundingBox()
    assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=page.viewportSize().width+1&&b.y+b.height<=page.viewportSize().height)
    return form
  }
  const leftRadius=s=>{
    const bore=s.entities.find(e=>e.type==='circle'&&Math.abs(e.data.center[0]+12)<1e-6)
    assert.ok(bore&&bore.data.construction,'Expected a single circular hole')
    assert.ok(s.entities.some(e=>e.type==='arc'&&e.data.radius===20))
    return bore.data.diameter/2
  }
  try{
    await page.goto(src)
    await ready('fusion',2)
    await hit(L('.live-top [data-command-id="part.sketch.create"]'))
    await clickFusionPlane(page,'XY')
    const form=await project()
    await capture('fusion')
    await hit(form.getByRole('button',{name:'ОК',exact:true}))
    await form.waitFor({state:'detached'})
    await hit(L('[data-palette-command="sketch.finish"]'))
    await L('.live-workarea[data-workspace="solid"]').waitFor()
    await mode('vassalite')
    const initial=await save(),a=initial.sketches.at(-1)
    assert.equal(a.projections[0].owner,initial.features.at(-1).id)
    const r=leftRadius(a)
    await page.reload()
    await ready('vassalite',2)
    await mode('kompas')
    const button=L('[data-feature-edit-id]').first()
    if(phone&&!await button.isVisible())await hit(L('.k-mobile-navigation').getByRole('button',{name:'Дерево',exact:true}))
    await hit(button)
    const kompas=L('.k-extrusion:visible')
    await kompas.getByLabel('Диаметр 1',{exact:true}).fill('16')
    await capture('kompas')
    await hit(kompas.locator('[data-param-commit]'))
    await kompas.waitFor({state:'hidden'})
    await mode('vassalite')
    const rebuilt=await save(),b=rebuilt.sketches.at(-1)
    assert.ok(Math.abs(leftRadius(b)-8)<.001&&r<7)
    assert.equal(b.projections[0].id,a.projections[0].id)
    assert.deepEqual(b.projections[0].outputs,a.projections[0].outputs)
    assert.deepEqual(rebuilt.features.map(f=>f.id),model.features.map(f=>f.id))
    await writeFile(file+'updated.asa-cad.json',JSON.stringify(rebuilt))
    await page.reload()
    await ready('vassalite',2)
    await capture('asa')
    await mode('fusion')
    await hit(L('.live-timeline button[data-timeline-sketch]').last())
    await L('.live-workarea[data-workspace="sketch"]').waitFor()
    await L('[data-testid="cad-sketch-overlay"][data-entity-count="'+b.entities.length+'"]').waitFor()
    await capture('reopened')
    const reopened=await project()
    await hit(reopened.getByRole('button',{name:'Разорвать связь'}))
    await reopened.waitFor({state:'detached'})
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[])
    console.log('PASS',phone?'touch':'desktop','lug, projected bore',r*2,'→',leftRadius(b)*2,'edges',a.entities.length,'→',b.entities.length)
  }catch(e){
    await capture('failed')
    console.log(await L('[role=alert]').allTextContents(),errs,errorlog)
    throw e
  }finally{await ctx.close()}
}
try{for(const phone of [false,true])await exercise(phone)}
finally{await browser.close()}
