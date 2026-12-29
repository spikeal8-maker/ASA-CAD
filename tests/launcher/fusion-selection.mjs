import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions,pickWorld} from './source-helpers.mjs'

async function run(browser,phone){
  const {ctx,page,src,mem,errs,errorlog,requests}=await setup(browser,phone)
  const part=mem.draft.document,feature=part.features[0],stock=feature.parameters.objects[0].children[0]
  Object.assign(part.metadata,{cadEditor:'fusion'})
  feature.parameters.objects=[-24,0,24].map((x,i)=>({
    ...stock,id:'stock'+i,name:['Левый','Опора','Правый'][i],
    shape:{...stock.shape,x,width:i===1?16:10,length:12,height:10},
  }))
  const {hit,ready}=partActions(page,phone)
  const screen=phone?'phone':'desktop'
  const shot=name=>page.screenshot({path:'dist/fusion-selection/'+screen+'-'+name+'.png'})
  const canvas=page.locator('.live-scene canvas[data-camera-snapshot]')
  const q=page.locator('.fusion-selection-query'),tools=page.locator('.fusion-selection-tools')
  const ok=()=>hit(q.getByRole('button',{name:'ОК',exact:true}))
  const count=async n=>page.locator('[data-selection-count="'+n+'"]').waitFor()
  const touch=phone?await ctx.newCDPSession(page):null
  async function drag(points){
    const [[x,y],...rest]=points
    if(touch){
      const send=(type,touchPoints)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints})
      await send('touchStart',[{x,y}])
      for(const [x,y] of rest)await send('touchMove',[{x,y}])
      await send('touchEnd',[])
    }else{
      await page.mouse.move(x,y);await page.mouse.down()
      for(const [x,y] of rest)await page.mouse.move(x,y,{steps:5})
      await page.mouse.up()
    }
  }
  async function menu(id,panel='SelectPanel'){
    const group=page.locator('[data-native-group="'+panel+'"]')
    await group.scrollIntoViewIfNeeded()
    await page.waitForTimeout(120)
    await hit(group)
    const item=id=>page.locator('.live-ribbon-menu [data-item="'+id+'"]')
    if(id.includes('Priority'))await hit(item('SelectionPriorityCommandsDropDown'))
    else if(/By|Seed/.test(id))await hit(item('SelectionToolsDropDown'))
    await hit(item(id))
  }
  try{
    await page.goto(src)
    await ready('fusion',1);await canvas.waitFor()
    page.setDefaultTimeout(6200)
    await menu('SelectByNameCommand')
    await q.locator('[type=search]').fill('ОПо')
    await q.locator('output').getByText(/1/).waitFor()
    await ok();await count(1)
    await menu('SelectByInvertCommand');await count(2)
    await shot('invert')
    await menu('FusionMoveCommand','SolidModifyPanel')
    const panel=page.locator('dialog.fusion-body-dialog')
    const chosen=await panel.locator('.fb-seeds input:checked').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label')))
    assert.deepEqual(chosen,['Левый','Правый'])
    await hit(panel.getByRole('button',{name:'Отмена'}))
    await menu('FusionSelectBodiesBySizeCommand')
    await q.getByLabel('До').fill('20')
    assert.match(await q.locator('output').innerText(),/2/)
    await ok();await count(2)
    await menu('SelectByBoundaryCommand')
    await q.getByLabel('Центр границы').selectOption({index:1})
    await q.getByLabel('Форма границы').selectOption('sphere')
    await q.getByLabel('Радиус, мм').fill('16')
    assert.match(await q.locator('output').innerText(),/1/)
    await shot('boundary');await ok();await count(1)
    await page.keyboard.press('Escape')
    await tools.waitFor({state:'hidden'})
    const [u,v]=await canvas.evaluate(c=>{
      const s=JSON.parse(c.dataset.cameraSnapshot)
      const p=new DOMMatrix(s.projectionMatrix).multiply(new DOMMatrix(s.viewMatrix)).transformPoint({x:0,y:0,z:10})
      return [s.rect.left+(1+p.x/p.w)*s.rect.width/2,s.rect.top+(1-p.y/p.w)*s.rect.height/2]
    })
    for(const [mode,points] of [
      ['selectWindow',[[u+8,v-8],[u-8,v+8]]],
      ['selectFreeForm',[[u+8,v-8],[u+8,v+8],[u-8,v+8],[u-8,v-8]]],
      ['selectPaint',[[u-8,v],[u+8,v]]],
    ]){
      await menu(mode);await drag(points);await count(1);await shot(mode)
      await hit(tools.getByLabel('Очистить выбор'))
    }
    await hit(tools.getByLabel('Обычный выбор'))
    for(const [kind,y,surface] of [['Body',0,''],['Face',0,'face'],['Edge',-6,'edge']]){
      await menu('Select'+kind+'PriorityCommand')
      await pickWorld(page,phone,0,y,10)
      await count(1)
      assert.equal(await page.locator('[data-selected-surface]').first().getAttribute('data-selected-surface'),surface)
      await hit(tools.getByLabel('Обычный выбор'))
    }
    await menu('SelectionFilterCommand')
    await hit(q.getByText('Тела',{exact:true}));await hit(q.getByText('Рёбра',{exact:true}))
    await ok();await pickWorld(page,phone,0,-6,10);await count(1)
    await hit(tools.getByLabel('Обычный выбор'));await page.keyboard.press('Escape')
    await menu('FusionSelectSeedAndBoundaryFacesCommand')
    await pickWorld(page,phone,0,0,10)
    await hit(q.getByRole('button',{name:/Исходная грань/}))
    await pickWorld(page,phone,0,-6,5)
    assert.match(await q.locator('output').innerText(),/5/)
    await shot('region');await ok();await count(5)
    assert.deepEqual([requests,errs,errorlog],[[],[],[]])
    console.log('PASS 12 Fusion selection actions, hand-off to Move and no project writes',screen)
  }catch(error){
    await shot('failure');console.log(errs,errorlog)
    throw error
  }finally{await ctx.close()}
}
const browser=await chromium.launch()
try{for(const phone of [false,true])await run(browser,phone)}
finally{await browser.close()}
