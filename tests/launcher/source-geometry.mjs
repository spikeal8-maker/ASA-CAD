import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions,pickEdge} from './source-helpers.mjs'

// Use a union with a nested pattern of actual cuts. Both the drive geometry
// and its finishing operation must remain editable in either feature editor.
function makePlate(mem){
  const part=mem.draft.document,feature=part.features[0]
  const [group]=feature.parameters.objects,[plate]=group.children
  part.title=mem.project.title='Пластина с отверстиями'
  plate.name='Пластина'
  Object.assign(plate.shape,{width:60,length:40,height:10})
  const holes={id:'bores',name:'Ряд отверстий',mode:'group',color:plate.color,
    pattern:{count:3,stride:1,kind:'linear',step:[18,0,0]},
    children:[-18,0,18].map((x,i)=>({
      id:'hole'+i,name:'Вырез',color:plate.color,z:-2,
      shape:{...plate.shape,kind:'cylinder',cut:true,width:8,length:8,height:14,x}
    }))}
  group.name='Слияние'
  group.children=[plate,holes]
  feature.parameters.objects=[group]
  return plate.id
}

async function run(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const plateId=makePlate(mem)
  const {hit,click,ready,mode}=partActions(page,phone)
  const screen=phone?'phone':'desktop'
  const shot=name=>page.screenshot({path:'dist/source-geometry-ui/'+screen+'-'+name+'.png'})
  const source=page.locator('dialog[data-source-objects]')
  const choose=id=>source.getByLabel('Фигура или массив').selectOption(id)
  const fill=(label,value)=>source.getByLabel(label,{exact:true}).fill(String(value))
  const tree=page.locator('.k-mobile-navigation').getByRole('button',{name:'Дерево'})
  const apply=dialog=>hit(dialog.getByRole('button',{name:'Применить',exact:true}))
  async function commit(dialog){
    await apply(dialog)
    await dialog.waitFor({state:'hidden'})
  }
  async function editSources(){
    await hit(page.locator('button[data-edit-objects]:visible').first())
    await source.waitFor()
    // The part, the array and the driving hole, without generated copies.
    assert.equal(await source.locator('select').first().locator('option').count(),3)
  }
  async function setRadius(editor,from,to){
    if(editor==='kompas'){
      const item=page.locator('.k-row-edit[data-feature-edit-id]:not([data-edit-objects]):visible').first()
      if(phone&&!await item.isVisible())await hit(tree)
      await hit(item)
    }else if(editor==='vassalite'){
      const fillet=mem.draft.document.features[1]
      await click('История построения')
      await hit(page.locator('[data-edit-operation="'+fillet.id+'"]'))
    }else{
      const item=page.locator('button[data-timeline-feature]:not([data-edit-objects])').first()
      if(phone)await item.tap()
      else await item.dblclick()
    }
    const dialog=page.locator('dialog[data-operation="fillet"]')
    const field=dialog.getByLabel('Радиус',{exact:true})
    assert.equal(await field.inputValue(),String(from))
    await field.fill(String(to))
    await shot('edit-'+editor)
    await commit(dialog)
    await ready(editor,2)
  }
  async function measure(width,radius,diameter){
    await hit(page.locator('.k-command-ribbon [data-command-id="part.measure"]').first())
    const volume=Number(await page.locator('.k-measure [data-measure="volume"]').getAttribute('data-value'))
    // Four through holes and one fillet along the full width of the plate.
    const expected=width*(400-radius**2*(1-Math.PI/4))-4*Math.PI*(diameter/2)**2*10
    assert.ok(Math.abs(volume-expected)<.001,'Volume '+volume+' expected '+expected)
    await click('Закрыть измерения')
  }
  try{
    await page.goto(src)
    await ready('vassalite',1)
    await click('Показать всё')
    await mode('fusion',1)
    await pickEdge(page,phone)
    await hit(page.locator('[data-surface-action="part.fillet"]'))
    const panel=page.locator('.live-parameters[data-command="part.fillet"]')
    await panel.getByLabel('Радиус').fill('2')
    await hit(panel.locator('.live-commit'))
    await ready('fusion',2)
    await shot('initial')
    await setRadius('fusion',2,3)
    await editSources()
    await choose('bores')
    await fill('Шаг X',0)
    await apply(source)
    await source.getByRole('alert').waitFor()
    await fill('Всего фигур',4)
    await fill('Шаг X',12)
    await shot('array')
    await commit(source)
    await mode('kompas')
    await measure(60,3,8)
    if(phone)await hit(tree)
    await editSources()
    await choose('hole0')
    await fill('Диаметр',6)
    await shot('diameter')
    await choose(plateId)
    await fill('Ширина X',62)
    await commit(source)
    await ready('kompas',2)
    await setRadius('kompas',3,4)
    await mode('vassalite')
    await click('Сохранить')
    await page.locator('.a3-editor[data-document-dirty="false"]').waitFor()
    const [base,fillet]=mem.draft.document.features
    const [plate,holes]=base.parameters.objects[0].children
    assert.equal(fillet.parameters.radius,4)
    assert.equal(plate.shape.width,62)
    assert.deepEqual(holes.children.map(c=>c.shape.x),[-18,-6,6,18])
    assert.deepEqual(holes.children.slice(0,3).map(c=>c.id),['hole0','hole1','hole2'])
    assert.ok(holes.children.every(c=>c.shape.width===6&&c.shape.cut))
    await page.reload()
    await ready('vassalite',2)
    await click('Показать всё')
    await shot('opened')
    await mode('kompas')
    await measure(62,4,6)
    await mode('vassalite')
    await setRadius('vassalite',4,3)
    await click('Сохранить')
    await page.locator('.a3-editor[data-document-dirty="false"]').waitFor()
    assert.equal(mem.draft.document.features[1].parameters.radius,3)
    await mode('kompas')
    await measure(62,3,6)
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS nested cut pattern, source edits, R2 → R3 → R4 → R3 and reopened volume',screen)
  }catch(e){
    await shot('failure')
    throw e
  }finally{await ctx.close()}
}

const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await run(browser,phone)}
finally{await browser.close()}
