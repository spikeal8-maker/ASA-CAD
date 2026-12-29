import assert from 'node:assert/strict'
import {setup} from './lab-house.mjs'
import {makePart} from './lab-assembly-flow.mjs'
import {partActions} from './source-helpers.mjs'
import {createEmptyCadDocument} from '../../src/contracts/document.ts'
import {editComponent} from '../../src/application/commands/AssemblyComponent.ts'

// A component edit may mutate the live document in place. Old occurrence
// indexes must not survive the first render after moving or removing a part.
export async function verifyRemoval(browser,phone){
  const {ctx,page,src,mem,errs,errorlog}=await setup(browser,phone)
  const {hit}=partActions(page,phone)
  const model=createEmptyCadDocument('assembly')
  const part=makePart()
  for(const x of [100,0,10])editComponent(model,{op:'add',placement:{
    name:'Опора-'+x,translation:[x,0,0],part,source:{projectId:'slot',documentId:part.documentId,kind:'part',revision:1},
  }})
  mem.draft.document=model
  const panel=page.locator('.kd-contacts'),rows=page.locator('.kd-part-list tr')
  const result=panel.locator('.kd-contact-results'),third=rows.nth(2)
  const canvas=page.locator('.kd-assembly-view[data-state=ready] canvas')
  const click=(root,name)=>hit(root.getByRole('button',{name,exact:true}))
  const compute=async()=>{
    await click(panel,'Рассчитать')
    await result.waitFor({timeout:60000})
  }
  async function checkClear(){
    await result.waitFor({state:'hidden',timeout:3000})
    await canvas.waitFor({timeout:45000})
    assert.equal(await page.locator('.kd-assembly-view figcaption').count(),0)
  }
  const pixels=()=>canvas.evaluate(c=>{
    const temp=document.createElement('canvas')
    temp.width=c.width;temp.height=c.height
    const ctx=temp.getContext('2d')
    ctx.drawImage(c,0,0)
    const p=ctx.getImageData(0,0,c.width,c.height).data
    let warm=0,blue=0
    for(let i=0;i<p.length;i+=4){
      if(p[i]>p[i+2]*1.4&&p[i]>120)warm++
      if(p[i+2]>p[i]*1.4&&p[i+2]>80)blue++
    }
    return {warm,blue}
  })
  try{
    await page.goto(src)
    await canvas.waitFor({timeout:45000})
    await click(panel,'Проверка столкновений')
    await compute()
    assert.ok(Math.abs(Number(await panel.locator('[data-volume]').getAttribute('data-volume'))-2880)<.0001)
    await page.locator('.kd-assembly-view figcaption').waitFor()
    assert.ok((await pixels()).warm>20)
    await click(third,'Изменить')
    const move=async x=>{
      await third.getByLabel('X',{exact:true}).fill(String(x))
      await click(third,'Переместить')
      await third.locator('.kd-location').getByText('X '+x,{exact:true}).waitFor()
    }
    await move(50)
    await checkClear()
    await move(10)
    await compute()
    assert.equal(await panel.locator('[data-volume]').count(),1)
    await click(third,'Удалить Опора-10')
    await checkClear()
    assert.equal(await rows.count(),2)
    const {warm,blue}=await pixels()
    assert.ok(blue>20&&warm===0,JSON.stringify({warm,blue}))
    await compute()
    assert.equal(await panel.locator('[data-volume]').count(),0)
    assert.match(await result.innerText(),/Пересечений нет/)
    assert.deepEqual(errs,[]);assert.deepEqual(errorlog,[])
    console.log('PASS',phone?'phone':'desktop','discard stale pairs on move/remove, restored material and two-part rescan')
  }finally{await ctx.close()}
}
