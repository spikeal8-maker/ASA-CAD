import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

function volume([x,y,z],[u,v,w],[a,b,c]){
  return (x*(v*c-b*w)+y*(w*a-u*c)+z*(u*b-v*a))/6
}
function obj(file){
  let total=0
  const p=[]
  for(const row of file.toString().split('\n')){
    const [tag,...data]=row.trim().split(/\s+/)
    if(tag==='v')p.push(data.map(Number))
    if(tag==='f')total+=volume(...data.map(k=>p[Number(k)-1]))
  }
  return total
}
function stl(file){
  let total=0
  const p=i=>[0,4,8].map(n=>file.readFloatLE(i+n))
  for(let i=84;i<file.length;i+=50)total+=volume(p(i+12),p(i+24),p(i+36))
  return total
}

/** A file round-trip checks real triangle order, independently of the
 * application's solid model which always uses positive signed volume. */
export async function verifyWinding(page,hit,phone,id,expected){
  const model=page.locator(phone?'.live-workspace-compact':'.live-workspace')
  for(const format of ['STL','OBJ']){
    await hit(model)
    await hit(page.locator('[data-native-menu-command="ThreeDprintCmdDef"]'))
    const dialog=page.locator('.live-mesh-export')
    await hit(dialog.getByRole('button',{name:format,exact:true}))
    await dialog.locator('select').selectOption(id)
    const [download]=await Promise.all([page.waitForEvent('download'),hit(dialog.locator('button[type=submit]'))])
    const file=await readFile(await download.path())
    const value=(format==='STL'?stl:obj)(file)
    assert.ok(Math.abs(value-expected)<1e-5,format+' signed volume '+value)
  }
}
