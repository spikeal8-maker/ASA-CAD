import assert from 'node:assert/strict'
import {filletBtn,okBtn,panel,previewArc,radiusInput,surface} from '../m3/SketchFilletHarness.mjs'

export async function arc(p,hit,phone,save,shot){
  const L=s=>p.locator(s)
  await hit(L('[data-timeline-sketch]').last())
  const palette=L('.live-sketch-palette')
  await palette.waitFor()
  if(await palette.getAttribute('data-collapsed')!=='true')await hit(palette.locator('header button').first())
  async function pick(x,y){
    const [u,v]=await L('[data-sketch-layer=grid] > g').evaluate((g,[x,y])=>{
      const q=new DOMPoint(x,-y).matrixTransform(g.getScreenCTM())
      return [q.x,q.y]
    },[x,y])
    if(phone)await p.touchscreen.tap(u,v)
    else await p.mouse.click(u,v)
  }
  for(const radius of [2,3]){
    await hit(filletBtn(p))
    await panel(p).waitFor()
    await p.waitForTimeout(350)
    await pick(-4,8)
    await surface(p).locator('[data-fillet-selected=first]').waitFor()
    await pick(8,-4)
    await surface(p).locator('[data-fillet-selected=second]').waitFor()
    await radiusInput(p).fill(String(radius))
    await previewArc(p).waitFor()
    await shot('R'+radius)
    await hit(okBtn(p))
    await panel(p).waitFor({state:'hidden'})
  }
  if(await palette.getAttribute('data-collapsed')==='true')await hit(palette.locator('header button').first())
  await hit(L('[data-palette-command="sketch.finish"]'))
  await L('.live-workarea[data-workspace="solid"]').waitFor()
  const saved=await save()
  const entities=saved.sketches.at(-1).entities
  assert.equal(entities.length,3)
  assert.equal(entities.at(-1).data.radius,3)
}

export async function wizard(p,hit,phone,save,shot){
  const {pickWorld}=await import('./source-helpers.mjs')
  const L=s=>p.locator(s)
  const hole=L('.live-hole-wizard')
  const primary=hole.locator('.hole-primary')
  const stage=name=>L('.live-hole-wizard[data-hole-stage='+name+']').waitFor()
  await hit(L('.live-top [data-native-command=FusionHoleCommand]'))
  await stage('support')
  await hole.getByLabel('Тип отверстия').selectOption('countersink')
  await L('[data-testid=cad-viewport][data-selection-mode=face]').waitFor()
  await p.waitForTimeout(300)
  await pickWorld(p,phone,20,-8,12)
  await stage('circle')
  for(const x of [-14,14]){
    await hit(x<0?primary:hole.locator('.hole-add'))
    const circle=L('.live-parameters[data-command="sketch.circle"]')
    await L('[data-testid=cad-sketch-interaction][data-tool=circle]').waitFor()
    await p.waitForTimeout(300)
    const [u,v]=await L('[data-sketch-layer=grid] > g').evaluate((g,x)=>{
      const q=new DOMPoint(x,0).matrixTransform(g.getScreenCTM())
      return [q.x,q.y]
    },x)
    if(phone)await p.touchscreen.tap(u,v)
    else await p.mouse.click(u,v)
    await circle.getByLabel(/^Диаметр/).fill('6')
    if(phone)await hit(circle.locator('.live-commit'))
    else await p.keyboard.press('Enter')
    await circle.waitFor({state:'hidden'})
    await stage('finish')
  }
  await shot('two')
  await hit(primary)
  await stage('cut')
  await hole.locator('[data-hole-field=countersinkDiameter]').fill('10')
  await hit(primary)
  await hit(L('.live-parameters[data-command="part.cutExtrude"] .live-commit'))
  await stage('complete')
  await hit(primary)
  await shot('done')
  const saved=await save()
  assert.equal(saved.features[1].parameters.hole.kind,'countersink')
  assert.equal(saved.features[1].parameters.hole.diameter,10)
  assert.equal(saved.sketches.at(-1).entities.filter(e=>e.type==='circle').length,2)
}
