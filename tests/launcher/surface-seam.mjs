import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

export async function sewAndReopen({page,hit,ready,n,button,verify,save,shot,screen,output,example,mem,first,saved}){
  const pair=page.locator('canvas[data-surface-count="2"]')
  const dlg=page.locator('.cad-construction')
  const mark=page.locator('.construction-view [data-seam="joined"]')
  async function select(native){
    const group=native==='SurfaceLoft'?'SurfaceCreatePanel':'SurfaceModifyPanel'
    const header=page.locator('[data-native-group="'+group+'"]')
    await header.scrollIntoViewIfNeeded()
    await hit(header)
    await hit(page.locator('.live-ribbon-menu [data-item="'+native+'"]'))
    if(native!=='SurfaceLoft')await hit(button('Обработать гладкую поверхность'))
    await verify()
  }
  await select('FusionSurfaceStitchCommand')
  assert.ok(Number(await dlg.locator('[data-surface-seam]').getAttribute('data-surface-seam'))<1e-6)
  await shot('seam')
  await hit(button('Сшить'))
  await dlg.waitFor({state:'hidden'})
  await mark.waitFor({state:'attached'})
  await save()
  const [a,b]=mem.draft.document.constructions
  assert.equal(a.shellMate,b.id);assert.equal(b.shellMate,a.id)
  if(example)await writeFile(path.join(output,screen+'-sewn.asa-cad.json'),JSON.stringify(mem.draft.document,null,2))
  await page.reload()
  await ready('fusion',n)
  await pair.waitFor()
  await mark.waitFor({state:'attached'})
  await hit(page.locator('[data-native-tab="SurfaceTab"]'))
  await select('SurfaceLoft')
  await saved.selectOption(first.id)
  const exported=page.waitForEvent('download')
  await hit(button('Экспорт оболочки STEP'))
  const last=path.join(output,screen+'-shell.step')
  await (await exported).saveAs(last)
  const data=await readFile(last,'utf8')
  assert.equal(data.match(/OPEN_SHELL/g)?.length,1)
  assert.equal(data.match(/ADVANCED_FACE/g)?.length,2)
  await hit(button('Отмена'))
  await select('FusionSurfaceUnStitchCommand')
  await hit(button('Расшить'))
  await dlg.waitFor({state:'hidden'})
  await mark.waitFor({state:'detached'})
  await save()
  const pieces=mem.draft.document.constructions
  assert.deepEqual(pieces.map(p=>p.values),[a.values,b.values])
  assert.ok(pieces.every(p=>!p.shellMate))
  console.log('PASS',screen,'two faces, shell STEP, save and reopen, separate surfaces again')
}
