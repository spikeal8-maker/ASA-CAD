import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {setup} from './lab-house.mjs'
import {verifyRemoval} from './contact-deletion.mjs'
import {partActions} from './source-helpers.mjs'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {insertStop,sleeveAssembly} from '../m3/contact-sample.ts'
import {createEmptyCadDocument} from '../../src/contracts/document.ts'
import {editComponent} from '../../src/application/commands/AssemblyComponent.ts'

const dir=process.env.ASA_CONTACT_OUTPUT||'test-results/assembly-contact'
await mkdir(dir,{recursive:true})
const tube=await sleeveAssembly()
const link=createEmptyCadDocument('assembly',{title:'Четырёхзвенник'})
editComponent(link,{op:'exampleLoop'})
async function run(browser,phone){
  const {ctx,page,src,mem,errs,errorlog,requests}=await setup(browser,phone)
  const {hit}=partActions(page,phone)
  const mode=phone?'phone':'desktop',panel=page.locator('.kd-contacts')
  const result=panel.locator('.kd-contact-results')
  const file=name=>path.join(dir,mode+'-'+name)
  const shot=async label=>{await page.screenshot({path:file(label+'.png')})}
  const press=label=>hit(panel.getByRole('button',{name:label,exact:true}))
  const compute=async()=>{
    await press('Рассчитать')
    await result.or(panel.getByRole('alert')).waitFor({timeout:80000})
    assert.equal(await panel.getByRole('alert').count(),0,await panel.textContent())
    assert.ok(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1))
  }
  const load=async(model,label)=>{
    mem.project.title=model.title
    mem.draft.document=structuredClone(model)
    await writeFile(file(label+'.asa-cad.json'),JSON.stringify(model))
    if(page.url()==='about:blank')await page.goto(src)
    else await page.reload()
    await page.locator('.kd-assembly-view[data-state=ready] canvas').waitFor({timeout:55000})
    await press('Проверка столкновений')
    assert.ok(await panel.evaluate(n=>n.getBoundingClientRect().right<=innerWidth+1))
  }
  try{
    await load(tube,'shaft')
    await panel.getByLabel('Зазор до, мм').fill('4')
    await compute()
    const pair=panel.locator('[data-gap]')
    assert.ok(Math.abs(Number(await pair.getAttribute('data-gap'))-4)<1e-5)
    await shot('clearance')
    await press('К исходному виду')
    await panel.locator('select').selectOption({index:1})
    await panel.getByLabel('Зазор до, мм').fill('0')
    await compute()
    assert.equal(await result.getAttribute('data-position'),'-20')
    assert.ok(Number(await pair.getAttribute('data-volume'))>0)
    await shot('collision')
    const slider=panel.getByLabel('Положение механизма')
    await slider.fill('10')
    await panel.getByText('Касание',{exact:true}).waitFor()
    await shot('touching')
    const bothVisible=await page.locator('.kd-assembly-view canvas').evaluate(c=>{
      const temp=document.createElement('canvas')
      temp.width=c.width;temp.height=c.height
      const ctx=temp.getContext('2d')
      ctx.drawImage(c,0,0)
      // The centre of the pin must remain visible through the housing,
      // not just its tip projecting above the top face.
      const p=ctx.getImageData(0,c.height/3,c.width,c.height/3).data
      let red=0,orange=0
      for(let i=0;i<p.length;i+=4){
        const [r,g,b]=[p[i],p[i+1],p[i+2]]
        if(r>115&&g<r*.42&&b>g)red++
        if(r>115&&g>r*.43&&g>b*1.6)orange++
      }
      return {red,orange}
    })
    assert.ok(bothVisible.red>200&&bothVisible.orange>200,JSON.stringify(bothVisible))
    await slider.fill('12')
    assert.equal(await pair.count(),0)
    await press('Первое пересечение')
    assert.equal(await result.getAttribute('data-position'),'-20')
    await press('К исходному виду')
    assert.equal(await page.locator('.kd-assembly-view figcaption').count(),0)
    assert.deepEqual(tube,mem.draft.document)
    await load(link,'link')
    await panel.locator('select').selectOption({index:1})
    await panel.getByLabel('От, °').fill('15')
    await panel.getByLabel('До, °').fill('110')
    await panel.getByLabel('Интервалы').fill('5')
    await compute()
    await press('Следующее положение')
    assert.equal(await result.getAttribute('data-position'),'34')
    await shot('mechanism')
    await press('Пуск')
    await page.waitForFunction(()=>document.querySelector('.kd-contact-results').dataset.position!=='34')
    await press('Пауза')
    assert.deepEqual(link,mem.draft.document)
    const stop=structuredClone(link)
    await insertStop(stop)
    await load(stop,'stop')
    await panel.locator('select').selectOption({index:1})
    await panel.getByLabel('От, °').fill('30')
    await panel.getByLabel('До, °').fill('150')
    await panel.getByLabel('Интервалы').fill('12')
    await compute()
    await press('Первый контакт')
    const contact=Number(await result.getAttribute('data-position'))
    assert.ok(contact>50&&contact<70,String(contact))
    await shot('first-contact')
    await press('Следующее положение')
    for(let i=0;i<6&&Number(await result.getAttribute('data-position'))<90;i++)await press('Следующее положение')
    assert.equal(await result.getAttribute('data-position'),'90')
    assert.ok(Math.abs(Number(await pair.getAttribute('data-volume'))-48)<1e-4)
    await shot('impact')
    await press('К исходному виду')
    assert.deepEqual(requests,[])
    assert.deepEqual(stop,mem.draft.document)
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[])
    console.log('PASS',mode,'OCC bore gap, intermediate collision, tangency, four-bar playback, zero project writes')
  }catch(e){await shot('failed');console.log((await panel.textContent({timeout:500}).catch(()=>''))?.slice(-250),errs,errorlog);throw e}
  finally{await ctx.close()}
}
const browser=await chromium.launch()
try{for(const phone of [false,true]){await run(browser,phone);await verifyRemoval(browser,phone)}}
finally{await browser.close()}
