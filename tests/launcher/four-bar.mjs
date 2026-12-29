import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {partActions} from './source-helpers.mjs'

const output=process.env.ASA_LOOP_OUTPUT||'test-results/four-bar'
const dist=path.resolve(process.env.ASA_CAD_DIST||'dist/asa')
const baseURL='https://local-assembly.invalid'
const key='asa-cad-local-project:mechanism:state'
function check(doc,angle,branch){
  assert.equal(doc.occurrences.length,4)
  assert.equal(doc.mates.length,3)
  assert.equal(doc.mates[0].parameters.values.angle,angle)
  assert.equal(doc.mates[0].parameters.loop.side,branch)
  const [,b,c,d]=doc.occurrences.map(o=>o.transform)
  for(const item of doc.occurrences){
    assert.equal(item.part.constructions.length,2)
    assert.equal(item.part.features[0].parameters.objects[0].children.length,5)
  }
  const at=(t,n)=>[0,1].map(i=>t.translation[i]+n*(i?2*t.rotationQuaternion[2]*t.rotationQuaternion[3]:
    1-2*t.rotationQuaternion[2]**2))
  const near=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-6))
  near(at(b,24),at(c,0));near(at(c,74),at(d,46))
  const [x,y]=at(c,0),[u,v]=at(c,74)
  near([x,y],[24*Math.cos(angle*Math.PI/180),24*Math.sin(angle*Math.PI/180)])
  assert.equal(Math.sign((86-x)*(v-y)+y*(u-x)),branch)
  assert.deepEqual(doc.occurrences.map(o=>o.transform.translation[2]),[0,4,8,4])
}
async function run(browser,phone){
  const viewport=phone?{width:390,height:844}:{width:1400,height:875}
  const ctx=await browser.newContext({baseURL,viewport,hasTouch:phone,isMobile:phone})
  const p=await ctx.newPage(),errs=[],screen=phone?'phone':'desktop'
  const shot=id=>p.screenshot({path:path.join(output,screen+'-'+id+'.png')})
  p.setDefaultTimeout(12500)
  const {hit,click,button}=partActions(p,phone)
  p.on('pageerror',err=>errs.push(err.message))
  await ctx.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url())
    if(origin!==baseURL||pathname.startsWith('/api/'))return route.abort()
    const file=pathname.startsWith('/cad/')?'index.html':pathname.slice(1)
    if(!/^[\w./-]+$/.test(file)||file.includes('..'))return route.abort()
    return route.fulfill({path:path.join(dist,file),headers:{
      'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp',
    }}).catch(()=>route.abort())
  })
  await p.addInitScript(key=>{
    if(localStorage.getItem(key))return
    const doc={schemaVersion:4,engineVersion:'0.1.0-m1',documentId:'doc_loop',title:'Привод',
      kind:'assembly',units:'mm',metadata:{cadEditor:'kompas'},linkedDocuments:[],variables:{},
      occurrences:[],mates:[],stableReferences:[]}
    localStorage.setItem(key,JSON.stringify({serializedDocument:JSON.stringify(doc),mutations:{},
      revision:0,launcher:{mode:'kompas'}}))
  },key)
  const stored=()=>p.evaluate(key=>JSON.parse(JSON.parse(localStorage.getItem(key)).serializedDocument),key)
  const ready=()=>p.locator('.kd-assembly-view[data-state=ready] canvas').waitFor({timeout:45000})
  const edit=()=>hit(p.locator('.kd-joints').getByRole('button',{name:/Четырёхзвенник/}))
  const angle=p.getByLabel('Угол кривошипа',{exact:true})
  const save=async()=>{
    await hit(p.locator('.kd-tabs [data-command-id="system.save"]'))
    await p.locator('.kd-title[data-document-dirty=false]').waitFor()
  }
  const wide=async()=>{
    const overflow=await p.locator('.kd-loop').evaluate(el=>el.scrollWidth-el.clientWidth)
    assert.ok(overflow<=1,'overflow '+overflow)
  }
  try{
    await p.goto('/cad/kompas/mechanism')
    await click('Пример четырёхзвенника')
    await ready();await save()
    const before=await stored()
    check(before,45,1)
    await edit();await wide();await shot('drive')
    await click('Пуск')
    await p.waitForFunction(()=>Number(document.querySelector('[aria-label="Угол кривошипа"]').value)>49)
    await click('Пауза')
    assert.deepEqual(await stored(),before)
    await angle.fill('105')
    await p.getByLabel('Ветвь замыкания').selectOption('-1')
    await shot('reverse')
    await click('Применить');await save()
    const after=await stored()
    check(after,105,-1)
    await writeFile(path.join(output,screen+'-closed.asa-cad.json'),JSON.stringify(after))
    await p.reload();await ready();await edit()
    assert.equal(await angle.inputValue(),'105')
    assert.equal(await p.getByLabel('Ветвь замыкания').inputValue(),'-1')
    await hit(p.locator('.kd-gap summary'))
    await p.getByLabel('C · коромысло → шатун').fill('20')
    assert.ok(await button('Применить').isDisabled())
    assert.match(await p.getByRole('alert').innerText(),/высоте/)
    await click('Подобрать зазор C')
    assert.equal(await p.getByLabel('C · коромысло → шатун').inputValue(),'4')
    await wide();await click('Отмена')
    assert.deepEqual(await stored(),after)
    await click('Разъединить');await click('Создать четырёхзвенник')
    await wide()
    assert.equal(await p.locator('.kd-loopbar').count(),4)
    await hit(p.locator('.kd-gap summary'))
    for(const input of await p.locator('.kd-gap input').all())await input.fill('4')
    await angle.fill('60')
    await click('Замкнуть механизм')
    await save();check(await stored(),60,1)
    await p.reload();await ready();await shot('recreated')
    // Undo may remove the selected pin while there are still four parts.
    await click('Разъединить')
    await hit(p.locator('.kd-part-list tr').first().getByRole('button',{name:'Изменить'}))
    await click('Дублировать')
    await click('Создать четырёхзвенник')
    const base=p.getByLabel('Стойка AD',{exact:true})
    await base.selectOption({index:4})
    await hit(p.locator('.kd-tabs [data-command-id="system.undo"]'))
    await base.locator('option').nth(4).waitFor({state:'detached'})
    assert.equal(await base.locator('option').count(),4)
    await click('Отмена')
    assert.deepEqual(errs,[])
    console.log('PASS',screen,'4R, playback, opposite branch, reload, rejected axial mismatch, fit, cancel, rebuild from pins')
  }catch(error){
    await shot('failure')
    console.error(screen,errs,(await p.locator('body').innerText()).slice(-660))
    throw error
  }finally{await ctx.close()}
}
await mkdir(output,{recursive:true})
const browser=await chromium.launch()
try{for(const phone of [false,true])await run(browser,phone)}finally{await browser.close()}
