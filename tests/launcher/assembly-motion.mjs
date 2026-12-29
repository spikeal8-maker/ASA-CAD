import assert from 'node:assert/strict'

/** One turn of the screw drives the second slide by -12 mm. The base has
 * already turned 90 degrees about X so the slides now travel in world Y. */
export async function transmission({page,click,hit,editor,saved,reopen,shot}){
  const row=page.locator('.kd-part-list tr').nth(1)
  await click('Изменить',row)
  for(const [axis,x] of [['X',70],['Y',0],['Z',0]]){
    await row.getByLabel(axis,{exact:true}).fill(String(x))
  }
  await click('Дублировать',row)
  await page.locator('.kd-part-list tr').nth(2).waitFor()
  await click('Создать соединение')
  await editor.getByLabel('Тип соединения').selectOption('slider')
  await editor.getByLabel('Передача движения').selectOption({index:1})
  await editor.getByLabel('Ведущий шаг',{exact:true}).fill('360')
  await editor.getByLabel('Ведомый шаг',{exact:true}).fill('-12')
  await page.locator('.kd-assembly-view[data-state=ready] canvas').waitFor({timeout:40000})
  await shot('transmission')
  await click('Соединить')
  let result=await saved()
  assert.equal(result.mates.length,2)
  assert.equal(result.mates[1].parameters.values.distance,-6)
  assert.ok(Math.abs(result.occurrences[2].transform.translation[1]-6)<1e-6)
  await reopen()
  const detach=page.getByRole('button',{name:'Разъединить',exact:true})
  await hit(detach.first())
  await page.getByText('Сначала отключите зависимую передачу движения.').waitFor()
  await click('Винтовое · 1 → 2')
  await editor.getByLabel('Поворот, °',{exact:true}).fill('90')
  await click('Применить')
  result=await saved()
  assert.equal(result.mates[1].parameters.values.distance,-3)
  assert.ok(Math.abs(result.occurrences[2].transform.translation[1]-3)<1e-6)
  await reopen()
  await shot('driven')
  await hit(detach.last())
  await click('Винтовое · 1 → 2')
  await editor.getByLabel('Поворот, °',{exact:true}).fill('180')
  await click('Применить')
  await editor.waitFor({state:'hidden'})
  return result
}
