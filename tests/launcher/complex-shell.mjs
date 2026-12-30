import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {readBodyFile} from '../../src/application/BodyImport.ts'
import {cap,capVolume} from '../m3/cap-sample.ts'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'

const output=process.env.ASA_SHELL_PROOF||'dist/complex-shell'
await mkdir(output,{recursive:true})
const stock=process.env.ASA_SHELL_STOCK
async function test(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const {hit,ready,mode,click}=partActions(page,phone)
  const model=mem.draft.document
  if(stock){
    const file=new File([await readFile(stock)],path.basename(stock))
    model.features[0].parameters.objects=(await readBodyFile(file)).bodies
    mem.project.title=model.title='Ступенчатая опора'
  }
  const old=structuredClone(model.features[0].parameters.objects)
  model.metadata.cadEditor='fusion'
  const n=model.features.length
  const screen=phone?'phone':'desktop'
  const file=id=>path.join(output,screen+'-'+id)
  const shot=id=>page.screenshot({path:file(id+'.png')})
  const dlg=page.locator('.cad-construction')
  const button=text=>dlg.getByRole('button',{name:text,exact:true})
  const fields=i=>dlg.locator('#datum-field-'+i)
  const saved=dlg.getByLabel('Сохранённые построения')
  const surfaces=()=>mem.draft.document.constructions
  const objects=()=>mem.draft.document.features[0].parameters.objects
  const tab=()=>hit(page.locator('[data-native-tab="SurfaceTab"]'))
  const check=async()=>{
    await dlg.waitFor()
    const pos=await dlg.boundingBox()
    assert.ok(pos.x>=0&&pos.y>=0&&pos.x+pos.width<=page.viewportSize().width+1&&pos.y+pos.height<=page.viewportSize().height+1)
    assert.ok(await dlg.evaluate(node=>node.scrollWidth<=node.clientWidth+1))
  }
  async function save(){
    const reply=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/draft'))
    const [result]=await Promise.all([reply,click('Сохранить')])
    assert.ok(result.ok())
    assert.deepEqual(objects().slice(0,old.length),old)
    await page.waitForTimeout(300)
  }
  async function select(native){
    const edit=native.endsWith('StitchCommand')
    const group=edit?'SurfaceModifyPanel':'SurfaceCreatePanel'
    const header=page.locator('[data-native-group="'+group+'"]')
    await header.scrollIntoViewIfNeeded()
    await hit(header)
    await hit(page.locator('.live-ribbon-menu [data-item="'+native+'"]'))
    if(edit)await hit(button('Обработать гладкую поверхность'))
    await check()
  }
  async function apply(name){
    await hit(button(name))
    await dlg.waitFor({state:'hidden'})
  }
  async function measure(height){
    await hit(button('Проверить оболочку'))
    const v=Number(await dlg.locator('[data-shell-volume]').getAttribute('data-shell-volume'))
    assert.ok(Math.abs(v-capVolume(height))<1e-4,v+' mm³')
    await check()
  }
  async function download(solid){
    const download=page.waitForEvent('download')
    await hit(button(solid?'Экспорт тела STEP':'Экспорт оболочки STEP'))
    const out=file(solid?'cap.step':'closed.step')
    await (await download).saveAs(out)
    const data=await readFile(out,'utf8')
    assert.equal(data.includes('MANIFOLD_SOLID_BREP'),solid)
    assert.equal(data.match(/ADVANCED_FACE/g)?.length,6)
  }
  try{
    await page.goto(src)
    await ready('fusion',n)
    await tab()
    for(const {tool,name,values} of cap()){
      await select(tool==='lofted'?'SurfaceLoft':'FusionSurfacePatchCommand')
      if(tool==='lofted')await hit(button('+ Сечение'))
      for(const [i,s] of values.slice(0,-2).entries())await fields(i).fill(s)
      await dlg.getByLabel('Допуск сетки, мм').fill(values.at(-1))
      await hit(dlg.getByText('Имя и опоры',{exact:true}))
      await dlg.getByLabel('Имя построения').fill(name)
      await apply('Создать')
    }
    await select('FusionSurfaceStitchCommand')
    await hit(dlg.locator('.shell-choices input').nth(2))
    await dlg.locator('[data-free-edges="8"]').waitFor()
    await shot('partial')
    await apply('Сшить')
    await save()
    assert.equal(surfaces().filter(o=>o.shellMate).length,3)
    const first=surfaces()[0]
    await page.reload()
    await ready('fusion',n)
    await tab()
    await select('FusionSurfaceStitchCommand')
    await hit(button('Выбрать все'))
    await dlg.locator('[data-free-edges="0"]').waitFor()
    await shot('joined')
    await apply('Сшить')
    await save()
    assert.ok(surfaces().every(o=>o.shellMate))
    await mode('kompas',n)
    await hit(page.locator('[data-toolset="surfaces"]'))
    await hit(page.locator('.k-command-ribbon [data-command-id="part.datum.netCurves"]').first())
    await saved.selectOption(first.id)
    await measure(16.4)
    await fields(1).fill(cap()[0].values[1].replace('12 0 10','12 0 9'))
    assert.ok(await button('Применить').isDisabled())
    assert.match(await dlg.getByRole('alert').innerText(),/разорвёт шов/)
    await fields(1).fill(cap(22.8)[0].values[1])
    await measure(22.8)
    await shot('volume')
    await hit(button('Свернуть параметры'))
    await shot('preview')
    await hit(button('Развернуть параметры'))
    await apply('Применить')
    await save()
    assert.equal(surfaces()[0].values[1],cap(22.8)[0].values[1])
    await page.reload()
    await ready('kompas',n)
    await shot('reopened')
    await mode('fusion',n)
    await tab()
    await select('SurfaceLoft')
    await saved.selectOption(first.id)
    await measure(22.8)
    await download(false)
    await download(true)
    // Independent STEP copies retain their historic unsew workflow.
    await hit(dlg.getByLabel('Связать с оболочкой'))
    await apply('Создать тело из оболочки')
    await shot('added')
    await ready('fusion',n)
    await save()
    assert.ok(surfaces().every(s=>s.hidden&&s.shellMate))
    assert.equal(objects().length,old.length+1)
    assert.equal(objects().at(-1).shape.source.format,'step')
    await writeFile(file('solid.asa-cad.json'),JSON.stringify(mem.draft.document,null,2))
    await page.reload()
    await ready('fusion',n)
    await shot('solid')
    await tab()
    await select('SurfaceLoft')
    await saved.selectOption(first.id)
    await apply('Показать оболочку')
    await select('FusionSurfaceUnStitchCommand')
    await hit(dlg.getByLabel('Отделить только выбранную грань'))
    await shot('separate')
    await apply('Расшить')
    await save()
    assert.ok(!surfaces()[0].shellMate&&surfaces().slice(1).every(s=>s.shellMate))
    await page.reload()
    await ready('fusion',n)
    await tab()
    await select('FusionSurfaceUnStitchCommand')
    await apply('Расшить')
    await save()
    assert.ok(!surfaces().some(o=>o.shellMate))
    assert.deepEqual(surfaces().map(o=>o.values),cap(22.8).map(o=>o.values))
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS',screen,model.title,'six sheets, 3 + 3, 4000 → 4800 mm³, STEP shell + solid, reopen and unsew')
  }catch(e){await shot('failed');console.log(errs.slice(0,2),errorlog.slice(0,2),(await page.locator('body').innerText()).slice(-800));throw e}
  finally{await ctx.close()}
}
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await test(browser,phone)}
finally{await browser.close()}
