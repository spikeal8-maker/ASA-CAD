import assert from 'node:assert/strict'
import {readFile,mkdir} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {partActions} from './source-helpers.mjs'
import {makePart} from './lab-assembly-flow.mjs'

const output=process.env.ASA_JOINT_OUTPUT||'test-results/assembly-joints'
const dist=path.resolve(process.env.ASA_CAD_DIST||'dist/asa')
const models=process.env.ASA_JOINT_MODELS
const part=async name=>models?JSON.parse(await readFile(path.join(models,name+'.asa-cad.json'),'utf8')):
  {...makePart(),title:name,documentId:'doc_'+name}
const baseURL='https://local-assembly.invalid'
async function run(browser,phone){
  const ctx=await browser.newContext({baseURL,viewport:phone?{width:390,height:844}:{width:1400,height:875},hasTouch:phone,isMobile:phone})
  const page=await ctx.newPage(),errs=[],screen=phone?'phone':'desktop'
  const shot=id=>page.screenshot({path:path.join(output,screen+'-local-'+id+'.png')})
  const {hit,ready,mode}=partActions(page,phone)
  const click=name=>hit(page.getByRole('button',{name,exact:true}))
  const stored=()=>page.evaluate(()=>{
    const key=location.pathname.split('/').at(-1)
    return JSON.parse(JSON.parse(localStorage.getItem('asa-cad-local-project:'+key+':state')).serializedDocument)
  })
  page.on('pageerror',err=>errs.push(err.message))
  await ctx.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url())
    if(origin!==baseURL||pathname.startsWith('/api/'))return route.abort()
    const file=pathname.startsWith('/cad/')?'index.html':pathname.slice(1)
    if(!/^[\w./-]+$/.test(file)||file.includes('..'))return route.abort()
    return route.fulfill({path:path.join(dist,file),headers:{
      'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp',
    }}).catch(()=>route.abort())
  })
  const a=await part('sleeve'),b=await part('support')
  const datum='ref_datum_joint'
  a.constructions=[...(a.constructions||[]),{id:datum,tool:'jointOrigin',name:'Центр',values:['0 0 0']}]
  await page.addInitScript(([a,b])=>{
    for(const [id,part,n] of [['one',a,0],['two',b,2]]){
      const key='asa-cad-local-project:'+id+':state'
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({
        serializedDocument:JSON.stringify(part),mutations:{},revision:n,launcher:{mode:'kompas'},
      }))
    }
  },[a,b])
  try{
    await page.goto('/cad/kompas/one')
    await ready('kompas',a.features.length)
    await mode('fusion',a.features.length)
    page.setDefaultTimeout(14000)
    const group=page.locator('[data-native-group="PartAssemblePanel"]')
    await group.scrollIntoViewIfNeeded();await hit(group)
    await hit(page.locator('.live-ribbon-menu [data-item="NewAssemblyFromPartCommand"]').first())
    await hit(page.locator('[data-edit-selection] button[type=submit]'))
    const readyCanvas=()=>page.locator('.kd-assembly-view[data-state=ready] canvas').waitFor({timeout:40000})
    await readyCanvas()
    const pinned=(await stored()).occurrences[0]
    assert.equal(pinned.source.versionId,'local:'+pinned.source.revision)
    assert.equal(pinned.source.projectId,'local:one')
    assert.deepEqual(pinned.part.features,a.features)
    await page.getByLabel('Деталь',{exact:true}).selectOption('two')
    await page.locator('.kd-component').getByLabel('X',{exact:true}).fill('60')
    await click('Добавить компонент')
    await readyCanvas()
    await click('Создать соединение')
    const editor=page.locator('.kd-jeditor'),view=page.locator('.kd-assembly-stage')
    await hit(editor.locator('summary').first())
    await click('Точка на модели')
    await view.scrollIntoViewIfNeeded()
    const bounds=await view.boundingBox()
    for(const [x,y] of [[.23,.62],[.25,.55],[.2,.46],[.18,.38],[.29,.37],[.22,.31],[.35,.49]]){
      const offset={x:x*bounds.width,y:y*bounds.height}
      if(phone)await view.locator('canvas').tap({position:offset})
      else await view.locator('canvas').click({position:offset})
      if(await view.getAttribute('data-picking')==='false')break
    }
    assert.equal(await view.getAttribute('data-picking'),'false','face not selected')
    assert.ok(!await editor.getByRole('checkbox').first().isChecked())
    await shot('picked')
    await click('Отмена')
    await click('Создать соединение')
    await page.getByLabel('Тип соединения').selectOption('slider')
    const x=editor.getByLabel('Ведущая деталь · X',{exact:true})
    const link=editor.getByLabel('Ведущая деталь · привязка',{exact:true})
    await hit(editor.locator('summary').first())
    await x.fill('')
    await link.selectOption(datum)
    await hit(editor.getByRole('checkbox').first())
    await page.getByLabel('Ход, мм',{exact:true}).fill('16')
    await click('Соединить')
    await page.locator('.kd-jeditor').waitFor({state:'hidden'})
    await hit(page.locator('.kd-tabs [data-command-id="system.save"]'))
    await page.waitForFunction(()=>{
      const k=location.pathname.split('/').at(-1)
      return JSON.parse(JSON.parse(localStorage.getItem('asa-cad-local-project:'+k+':state')).serializedDocument).mates.length===1
    })
    await page.reload();await readyCanvas()
    const changed=await stored()
    assert.equal(changed.occurrences[1].source.versionId,'local:2')
    assert.deepEqual(changed.occurrences[1].part.features,b.features)
    assert.deepEqual(changed.occurrences[1].transform.translation,[60,0,16])
    assert.equal(changed.mates[0].parameters.kind,'slider')
    assert.deepEqual(changed.mates[0].parameters.base.origin,[0,0,0])
    assert.equal(changed.mates[0].parameters.base.anchor,datum)
    await shot('reopened')
    await hit(page.locator('.kd-joints').getByRole('button',{name:/Поступательное/}))
    await hit(editor.locator('summary').first())
    await link.selectOption('')
    assert.equal(await x.inputValue(),'0')
    await click('Отмена')
    // Previous local releases stored a bare source reference. Resolve
    // only its exact revision, leaving the original assembly unchanged.
    await page.evaluate(()=>{
      const k=location.pathname.split('/').at(-1)
      const record=JSON.parse(localStorage.getItem('asa-cad-local-project:'+k+':state'))
      const doc=JSON.parse(record.serializedDocument)
      doc.occurrences=doc.occurrences.slice(0,1);doc.mates=[]
      const item=doc.occurrences[0]
      delete item.part;delete item.source.versionId;item.source.projectId='one'
      record.serializedDocument=JSON.stringify(doc)
      localStorage.setItem('asa-cad-local-project:archive:state',JSON.stringify(record))
    })
    await page.goto('/cad/kompas/archive')
    await click('Закрепить локальную деталь')
    await readyCanvas()
    assert.deepEqual(errs,[])
    console.log('PASS',screen,'local KOMPAS → Fusion → assembly, pins',pinned.source.versionId,'and local:2, slider, save/reload')
  }catch(e){
    await shot('failure')
    console.error(screen,page.url(),errs,(await page.locator('body').innerText()).slice(-400))
    throw e
  }finally{await ctx.close()}
}
await mkdir(output,{recursive:true})
const browser=await chromium.launch()
try{for(const phone of [false,true])await run(browser,phone)}finally{await browser.close()}
