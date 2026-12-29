import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'
import {clickFusionPlane} from '../m3/FusionBrowserHarness.mjs'

const dir=process.env.ASA_SURFACE_PROOF??'dist/surface-links'
await mkdir(dir,{recursive:true})
const sample=process.env.ASA_SURFACE_MODEL&&JSON.parse(await readFile(process.env.ASA_SURFACE_MODEL,'utf8'))
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
async function run(phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const {hit,ready,click,mode}=partActions(page,phone)
  const doc=mem.draft.document
  if(sample)Object.assign(doc,structuredClone(sample),{documentId:doc.documentId})
  doc.metadata.cadEditor='fusion'
  mem.project.title=doc.title
  const n=doc.features.length
  const file=dir+'/'+(phone?'phone':'desktop')+'-iso'
  const surface={id:'ref_datum_wing',name:'Обтекатель',tool:'lofted',
    values:['-20 0 0; 0 0 6; 20 0 0','-20 10 0; 0 10 17; 20 10 0','-20 20 0; 0 20 15; 20 20 0','@uv1','0.08']}
  doc.constructions=[surface]
  const L=s=>page.locator(s)
  async function save(){
    const wait=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/snapshot'))
    await click('Сохранить')
    assert.ok((await wait).ok())
    return structuredClone(mem.draft.document)
  }
  try{
    await page.goto(src)
    await ready('fusion',n)
    await hit(L('.live-top [data-command-id="part.sketch.create"]'))
    await clickFusionPlane(page,'XY')
    await hit(L('[data-sketch-group="SketchCreatePanel"]'))
    await hit(L('.live-sketch-menu [data-native-dropdown="ProjectIncludeDropDown"]'))
    await hit(L('.live-sketch-menu [data-native-menu-command="SketchIsoparametricCurve"]'))
    const form=L('.shape-entry')
    await form.getByLabel('Поверхность',{exact:true}).selectOption(surface.id)
    assert.ok(await form.getByLabel('Связать с моделью').isChecked())
    assert.equal(await form.getByRole('alert').count(),0,await form.innerText())
    await page.screenshot({path:file+'.png'})
    await hit(form.getByRole('button',{name:'ОК → 3D'}))
    await L('.live-workarea[data-workspace="solid"]').waitFor()
    await mode('vassalite',n)
    const old=(await save()).constructions.at(-1)
    assert.equal(old.link.surface,surface.id)
    assert.equal(old.link.ratio,.5)
    await page.reload()
    await ready('vassalite',n)
    await mode('kompas',n)
    await hit(L('[data-toolset="surfaces"]'))
    await hit(L('.k-command-ribbon [data-command-id="part.datum.netCurves"]').first())
    const dialog=L('.cad-construction')
    await dialog.getByLabel('Сохранённые построения').selectOption(surface.id)
    await dialog.locator('#datum-field-1').fill(surface.values[1].replace('10 17','10 22'))
    await hit(dialog.getByRole('button',{name:'Применить'}))
    await dialog.waitFor({state:'hidden'})
    const changed=await save(),next=changed.constructions.at(-1)
    assert.equal(next.id,old.id)
    assert.equal(next.link.surface,surface.id)
    assert.notEqual(next.values[0],old.values[0])
    assert.deepEqual(changed.features,doc.features)
    await writeFile(file+'.asa-cad.json',JSON.stringify(changed))
    await page.reload()
    await ready('kompas',n)
    await L('.construction-view [data-construction="chain"]').waitFor({state:'attached'})
    await page.screenshot({path:file+'-updated.png'})
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[])
    console.log('PASS',phone?'touch':'desktop','associative UV curve from Fusion → ASA 3D → КОМПАС, 17 → 22 mm, same curve ID')
  }catch(e){
    await page.screenshot({path:file+'-failed.png'})
    console.log(errs,errorlog,await L('[role=alert]').allTextContents())
    throw e
  }finally{await ctx.close()}
}
try{for(const phone of [false,true])await run(phone)}
finally{await browser.close()}
