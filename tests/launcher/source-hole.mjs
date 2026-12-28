import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions,pickWorld} from './source-helpers.mjs'
import {clickWorld} from '../m3/fusion-solid-flow-support.mjs'

async function run(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const part=mem.draft.document,feature=part.features[0],plate=feature.parameters.objects[0].children[0]
  part.title=mem.project.title=plate.name='Пластина под сверление'
  Object.assign(plate.shape,{width:60,length:40,height:10})
  feature.parameters.objects=[plate]
  const {hit,click,ready,mode}=partActions(page,phone)
  const screen=phone?'phone':'desktop'
  const shot=name=>page.screenshot({path:'dist/source-hole/'+screen+'-'+name+'.png'})
  async function fusion(){
    const tool=page.locator('.live-top [data-native-command="FusionHoleCommand"]')
    const wizard=page.locator('.live-hole-wizard')
    const next=()=>hit(wizard.locator('.hole-primary'))
    await hit(tool)
    await wizard.waitFor()
    await shot('support')
    await page.locator('.live-workarea[data-plane-pick=off] [data-testid=cad-viewport][data-selection-mode=face]').waitFor()
    await pickWorld(page,phone,0,0,10)
    await wizard.locator('[data-hole-step=circle].current').waitFor()
    await next()
    const circle=page.locator('.live-parameters[data-command="sketch.circle"]')
    await page.locator('[data-testid=cad-sketch-interaction][data-tool=circle]').waitFor()
    const [x,y]=await page.locator('[data-sketch-layer=grid] > g').first().evaluate(g=>{
      const p=new DOMPoint(0,0).matrixTransform(g.getScreenCTM())
      return [p.x,p.y]
    })
    if(phone)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
    const diameter=circle.getByLabel(/^Диаметр/)
    await diameter.fill('12')
    await diameter.press('Enter')
    await wizard.locator('[data-hole-step=finish].current').waitFor()
    await next()
    await wizard.locator('[data-hole-step=cut].current').waitFor()
    const type=wizard.getByLabel('Тип отверстия')
    await type.selectOption('counterbore')
    await wizard.locator('[data-hole-field=counterboreDiameter]').fill('20')
    await next()
    const cut=page.locator('.live-parameters[data-command="part.cutExtrude"]')
    await cut.waitFor()
    const commit=cut.locator('.live-commit')
    const fields=phone?cut:wizard
    const counterbore=fields.locator('[data-hole-field=counterboreDiameter]')
    assert.equal(await wizard.isVisible(),!phone)
    assert.equal(await counterbore.inputValue(),'20')
    if(phone){
      for(const size of [{width:320,height:568},{width:568,height:320},page.viewportSize()]){
        await page.setViewportSize(size)
        await hit(counterbore)
        await counterbore.fill('12')
        assert.ok(await commit.isDisabled())
        await counterbore.fill('20')
        await cut.getByLabel('Протяжённость').selectOption('blind')
        const depth=cut.getByLabel('Глубина',{exact:true})
        await hit(depth)
        await depth.fill('7')
        await hit(cut.getByLabel('Глубина цековки'))
        await cut.getByLabel('Глубина цековки').fill('4')
        assert.ok(await commit.isEnabled())
        assert.ok(await cut.evaluate(n=>n.scrollWidth===n.clientWidth&&document.documentElement.scrollWidth===innerWidth))
        await shot('cut-'+size.width)
        await cut.getByLabel('Протяжённость').selectOption('through-all')
      }
    }
    await fields.getByLabel('Тип отверстия').selectOption('simple')
    await hit(commit)
    await wizard.locator('[data-hole-step=cut].passed').waitFor()
    await next()
    await wizard.waitFor({state:'hidden'})
    await ready('fusion',2)
    await shot('fusion')
  }
  async function kompas(){
    const panel=page.locator('.k-hole:visible')
    const next=()=>hit(panel.locator('footer button'))
    const field=(label,value)=>panel.getByLabel(label,{exact:true}).fill(String(value))
    const stage=s=>page.locator('.k-hole[data-hole-stage="'+s+'"]:visible').waitFor()
    await hit(page.locator('.k-command-ribbon [data-command-id="part.hole.simple"]').first())
    await stage('support')
    await page.locator('[data-testid=cad-viewport][data-selection-mode=face]').waitFor()
    await clickWorld(page,[16,0,10],phone)
    await panel.getByText('Плоская грань выбрана',{exact:true}).waitFor()
    await next()
    await stage('circle')
    await field('Центр X',16)
    await field('Центр Y',0)
    await field('Диаметр',8)
    await next()
    await next()
    await stage('finish')
    await next()
    await stage('cut')
    await panel.getByLabel('Способ',{exact:true}).waitFor()
    await next()
    await stage('complete')
    await next()
    await ready('kompas',3)
    await shot('kompas')
  }
  async function measure(width,height,radii){
    await hit(page.locator('.k-command-ribbon [data-command-id="part.measure"]').first())
    const volume=Number(await page.locator('.k-measure [data-measure="volume"]').getAttribute('data-value'))
    const expected=height*(40*width-Math.PI*radii.reduce((s,r)=>s+r*r,0))
    assert.ok(Math.abs(volume-expected)<.001,'Volume '+volume+' expected '+expected)
    await click('Закрыть измерения')
  }
  try{
    await page.goto(src)
    await ready('vassalite',1)
    await click('Показать всё')
    await mode('fusion',1)
    await fusion()
    await mode('kompas')
    await measure(60,10,[6])
    await kompas()
    await measure(60,10,[6,4])
    await mode('vassalite',3)
    await click('История построения')
    await hit(page.locator('[data-edit-operation="'+feature.id+'"]'))
    const source=page.locator('dialog[data-source-objects]')
    await source.getByLabel('Ширина X',{exact:true}).fill('72')
    await source.getByLabel('Высота Z',{exact:true}).fill('14')
    await hit(source.getByRole('button',{name:'Применить'}))
    await source.waitFor({state:'hidden'})
    await click('Сохранить')
    await page.locator('.a3-editor[data-document-dirty="false"]').waitFor()
    const doc=mem.draft.document
    assert.deepEqual(doc.features.map(f=>f.type),['objects','cut-extrude','cut-extrude'])
    assert.deepEqual(doc.sketches.map(s=>s.entities[0].data.diameter),[12,8])
    for(const [i,s] of doc.sketches.entries()){
      assert.equal(doc.features[i+1].parameters.sketchId,s.id)
      assert.equal(doc.features[i+1].parameters.end,'through-all')
      assert.ok(doc.stableReferences.some(r=>r.id===s.support))
    }
    await page.reload()
    await ready('vassalite',3)
    await click('Показать всё')
    await shot('reopened')
    await mode('kompas',3)
    await measure(72,14,[6,4])
    await mode('vassalite',3)
    const ids=doc.features.map(f=>f.id)
    for(const diameter of [10,9]){
      await click('История построения')
      await hit(page.locator('[data-edit-operation="'+ids[2]+'"]'))
      const params=page.locator('dialog[data-operation="cut-extrude"]')
      await params.getByLabel('Диаметр отверстия').fill(String(diameter))
      await shot('change-diameter')
      await hit(params.getByRole('button',{name:'Применить'}))
      await params.waitFor({state:'hidden'})
    }
    await click('Сохранить')
    await page.locator('.a3-editor[data-document-dirty="false"]').waitFor()
    const final=mem.draft.document
    assert.deepEqual(final.features.map(f=>f.id),ids)
    assert.equal(final.sketches[1].dimensionIds.length,1)
    assert.equal(final.dimensions.find(d=>d.id===final.sketches[1].dimensionIds[0])?.value,9)
    assert.deepEqual(final.sketches.map(s=>s.entities[0].data.diameter),[12,9])
    await page.reload()
    await ready('vassalite',3)
    await mode('kompas',3)
    await measure(72,14,[6,4.5])
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS Fusion and KOMPAS through holes on ASA 3D source, resize, reopen and volume',screen)
  }catch(e){
    await shot('failure')
    throw e
  }finally{await ctx.close()}
}

const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await run(browser,phone)}
finally{await browser.close()}
