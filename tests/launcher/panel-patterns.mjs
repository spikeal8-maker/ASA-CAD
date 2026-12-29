import assert from 'node:assert/strict'
import {chromium} from '../../vendor/toubkal/node_modules/playwright-core/index.mjs'
import {setup} from './lab-house.mjs'
import {partActions} from './source-helpers.mjs'

const block=(id,x,y=0)=>({id,name:id,color:'#c42a32',z:0,
  shape:{kind:'box',width:10,length:10,height:10,x,y,wall:1,angle:0,cut:false}})
async function test(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const part=mem.draft.document
  part.metadata.cadEditor='kompas'
  part.features[0].parameters.objects=[block('A',0),block('B',5),
    {id:'sample',name:'Образец',color:'#c42a32',mode:'group',children:[block('C',30),block('D',30,20)],
     pattern:{kind:'linear',stride:1,count:2,step:[0,20,0]}}]
  const {hit,ready}=partActions(page,phone)
  const action=async id=>hit(page.locator('.k-command-ribbon [data-command-id="'+id+'"]').first())
  async function menu(...labels){
    await hit(page.locator('[data-menu="'+labels[0]+'"]'))
    for(const text of labels.slice(1)){
      const item=page.locator('.k-mi[aria-label="'+text+'"]')
      assert.equal(await item.getAttribute('aria-disabled'),null,text+' '+await item.getAttribute('data-dis'))
      await hit(item)
    }
  }
  async function volume(expected){
    await ready('kompas',1)
    await action('part.measure')
    const result=Number(await page.locator('[data-measure="volume"]').getAttribute('data-value'))
    assert.ok(Math.abs(result-expected)<.001,result+' ≠ '+expected)
    await hit(page.locator('.k-measure header button'))
  }
  const dlg=page.locator('dialog.k-pattern')
  const edit=page.locator('dialog[data-edit-selection]')
  const submit=async panel=>{
    await hit(panel===dlg?panel.getByRole('button',{name:'Создать массив'}):panel.locator('[type="submit"]'))
    await panel.waitFor({state:'detached'})
  }
  const pick=async name=>hit(edit.getByLabel(name,{exact:true}))
  const capture=name=>page.screenshot({path:'dist/panel-inspection/'+(phone?'phone':'desktop')+'-'+name+'.png'})
  const arrays=name=>menu('Моделирование','Массивы',name)
  try{
    page.setDefaultTimeout(7500)
    await page.goto(src)
    await ready('kompas',1)
    const report=page.locator('.k-inspection')
    for(const text of ['Проверка гладкости','Проверка непрерывности','Взаимное отклонение']){
      await menu('Диагностика',text)
      await report.getByLabel('Ребро 1').selectOption({index:1})
      await report.getByLabel('Ребро 2').selectOption({index:2})
      const metric=text==='Проверка гладкости'?'angle':text==='Проверка непрерывности'?'gap':'deviation'
      const value=Number(await report.locator('[data-measure="'+metric+'"]').getAttribute('data-value'))
      assert.ok(Number.isFinite(value))
      await hit(report.getByRole('button',{name:'Закрыть'}))
    }
    await menu('Моделирование','Булева операция')
    await pick('A');await pick('B')
    await edit.locator('select').first().selectOption('common')
    await submit(edit)
    await volume(2500)
    await action('system.undo')
    await ready('kompas',1)
    await menu('Моделирование','Удалить тело/поверхность')
    await pick('B')
    await submit(edit)
    await volume(3000)
    await menu('Моделирование','Разрезать')
    await pick('A')
    await submit(edit)
    await volume(3000)
    await action('system.undo')
    await ready('kompas',1)
    await arrays('Массив по таблице')
    const linked=dlg.getByLabel('Связанные копии')
    assert.ok(await linked.isChecked())
    await hit(linked)
    await dlg.locator('textarea').fill('0;0;0')
    await hit(dlg.getByRole('button',{name:'Создать массив'}))
    await dlg.getByRole('alert').waitFor()
    await dlg.locator('input[type=file]').setInputFiles({name:'offsets.csv',mimeType:'text/csv',
      buffer:Buffer.from('X;Y;Z\n-20;0;0\n-40;0;0')})
    await capture('table')
    await submit(dlg)
    await volume(5000)
    await arrays('Массив по точкам')
    assert.ok(await linked.isChecked())
    await hit(linked)
    await dlg.locator('textarea').fill('0; -30; 5')
    await submit(dlg)
    await volume(6000)
    await arrays('Массив по образцу')
    await submit(dlg)
    await volume(7000)
    await menu('Приложения','Материалы и сортаменты','Выбрать материал...')
    await edit.locator('select').first().selectOption('Сталь')
    await submit(edit)
    await volume(7000)
    await menu('Моделирование','Преобразовать в полигональный объект')
    await hit(edit.locator('.fb-seeds input').last())
    await submit(edit)
    await volume(7000)
    await arrays('Массив вдоль кривой')
    await hit(edit.locator('.fb-seeds input').nth(2))
    await capture('path')
    await submit(edit)
    await ready('kompas',1)
    assert.deepEqual(errs,[])
    assert.deepEqual(errorlog,[])
    console.log('PASS',phone?'phone':'desktop','boolean, delete, table, points, sample, material, tessellation, path')
  }catch(e){await capture('patterns-failed');throw e}
  finally{await ctx.close()}
}
const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})
try{for(const phone of [false,true])await test(browser,phone)}
finally{await browser.close()}
