import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'

async function run(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const part=mem.draft.document,feature=part.features[0],stock=feature.parameters.objects[0].children[0]
  part.title=mem.project.title='Связанные ряды'
  stock.name='Исходная пластина'
  Object.assign(stock.shape,{x:20,width:10,length:8,height:4})
  feature.parameters.objects=[stock]
  const {hit,click,ready,mode}=partActions(page,phone)
  const screen=phone?'phone':'desktop'
  const shot=name=>page.screenshot({path:'dist/source-transform/'+screen+'-'+name+'.png'})
  const panel=page.locator('dialog.fusion-body-dialog')
  const field=name=>panel.getByLabel(name,{exact:true})
  const set=(name,n)=>field(name).fill(String(n))
  const apply=panel.getByRole('button',{name:'Применить'})
  async function commit(){
    await hit(apply)
    await panel.waitFor({state:'hidden'})
  }
  async function menu(...labels){
    await hit(page.locator('[data-menu="Моделирование"]'))
    for(const label of labels)await hit(page.locator('.k-mi[aria-label="'+label+'"]'))
    await panel.waitFor()
  }
  async function bodyTool(id,title){
    // Both paths must open the same command. Cancel the menu form and
    // actually apply the transform from the expanded ribbon.
    await menu(title)
    await hit(panel.getByRole('button',{name:'Отмена',exact:true}))
    await panel.waitFor({state:'hidden'})
    const body=page.locator('.k-cmd-panel[aria-label="Элементы тела"]')
    await hit(body.locator('.k-caret-btn'))
    const drop=page.locator('.k-panel-drop')
    await drop.waitFor()
    assert.ok(await drop.evaluate(el=>{
      const box=el.getBoundingClientRect()
      return box.left>=0 && box.right<=innerWidth && box.top>=0 && box.bottom<=innerHeight
    }),'expanded body panel must fit inside the viewport')
    if(id==='part.scale')await shot('body-panel')
    await hit(drop.locator('[data-command-id="'+id+'"]'))
    await drop.waitFor({state:'detached'})
    await panel.waitFor()
  }
  async function save(){
    await click('Сохранить')
    await page.locator('.a3-editor[data-document-dirty="false"]').waitFor()
    return mem.draft.document.features[0].parameters.objects
  }
  async function volume(expected){
    await hit(page.locator('.k-command-ribbon [data-command-id="part.measure"]').first())
    const actual=Number(await page.locator('.k-measure [data-measure="volume"]').getAttribute('data-value'))
    assert.ok(Math.abs(actual-expected)<.001,'Volume '+actual+' expected '+expected)
    await click('Закрыть измерения')
  }
  try{
    await page.goto(src)
    await ready('vassalite',1)
    await mode('kompas',1)
    await hit(page.locator('.k-command-ribbon [data-command-id="part.pattern.grid"]').first())
    await set('Количество 1',2)
    await set('Шаг 1, мм',0)
    assert.ok(await apply.isDisabled())
    await set('Шаг 1, мм',20)
    await shot('grid')
    await commit()
    await volume(640)
    await mode('fusion',1)
    await hit(page.locator('[data-native-group="SolidModifyPanel"]'))
    await hit(page.locator('.live-ribbon-menu [data-native-menu-command="ModifyScale"]'))
    await set('Коэффициент масштаба',-1)
    assert.ok(await apply.isDisabled())
    await set('Коэффициент масштаба',2)
    await hit(panel.getByRole('button',{name:'Центр выбранных тел'}))
    for(const [key,value] of [['X',30],['Y',0],['Z',2]])
      assert.equal(Number(await field(key).inputValue()),value)
    await shot('scale')
    await commit()
    await mode('vassalite',1)
    const [scaled]=await save()
    assert.deepEqual(scaled.pattern.step,[40,0,0])
    assert.deepEqual(scaled.children.map(c=>[c.shape.x,c.shape.width,c.z]),[[10,20,-2],[50,20,-2]])
    await page.reload()
    await ready('vassalite',1)
    await mode('kompas',1)
    await volume(5120)
    await bodyTool('part.scale','Масштабировать')
    await set('X',30)
    await set('Z',2)
    await set('Коэффициент масштаба',.5)
    await commit()
    await bodyTool('part.moveObjects','Изменить положение')
    await set('Y',6)
    await commit()
    await hit(page.locator('.k-command-ribbon [data-command-id="part.copyObjects"]').first())
    assert.ok(await apply.isDisabled())
    await set('Y',20)
    await commit()
    await menu('Массивы','Зеркальный массив')
    await commit()
    await menu('Массивы','Массив по концентрической сетке')
    await set('Количество',2)
    await commit()
    await volume(2560)
    if(phone)await hit(page.locator('.k-mobile-navigation').getByRole('button',{name:'Дерево'}))
    await hit(page.locator('button[data-edit-objects]:visible').first())
    const source=page.locator('dialog[data-source-objects]')
    await source.getByLabel('Фигура или массив').selectOption(stock.id)
    await source.getByLabel('Ширина X',{exact:true}).fill('12')
    await hit(source.getByRole('button',{name:'Применить'}))
    await source.waitFor({state:'hidden'})
    await mode('vassalite',1)
    const items=await save()
    const blocks=items.flatMap(item=>item.children.flatMap(c=>c.children??[c]))
    assert.equal(new Set(blocks.map(b=>b.id)).size,8)
    assert.equal(blocks.filter(b=>b.shape.width===12).length,4)
    assert.equal(items.find(i=>i.pattern.kind==='circular').children[0].id,scaled.id)
    await page.reload()
    await ready('vassalite',1)
    await click('Показать всё')
    await shot('opened')
    await mode('kompas',1)
    await volume(2816)
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS linked grid, scale, move, copy, reflect, ring and source edit after reopen',screen)
  }catch(error){
    await shot('failure')
    throw error
  }finally{await ctx.close()}
}
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await run(browser,phone)}
finally{await browser.close()}
