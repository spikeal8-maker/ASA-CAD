import assert from 'node:assert/strict'
import {fixture} from '../m3/reference-fixture.ts'

// A D-shaped lug with two bores. Only the first radius has a driver.
// The chamfer on the second bore must follow its centre and diameter.
export async function lug(){
  const {run,app,doc,build,pick,save}=fixture()
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}})
    const draw=(name,data)=>run({id:'sketch.'+name,payload:{sketchId,...data}})
    await draw('line',{from:[-30,-20],to:[10,-20]})
    await draw('arc',{center:[10,0],start:[10,-20],end:[10,20]})
    await draw('line',{from:[10,20],to:[-30,20]})
    await draw('line',{from:[-30,20],to:[-30,-20]})
    await draw('circle',{center:[-12,0],diameter:8})
    const entityId=doc().sketches[0].entities.at(-1).id
    await run({id:'dimension.radius',payload:{sketchId,entityId,value:4}})
    await draw('circle',{center:[12,0],diameter:8})
    await draw('finish',{})
    await run({id:'feature.extrude',payload:{sketchId,distance:10}})
    await build()
    const result=await app.executeReferenced([pick([12,4,10])],references=>({
      id:'feature.chamfer',payload:{references,distance:1},
    }))
    assert.ok(result.ok,result.error?.message)
    await build()
    return JSON.parse(save())
  }finally{app.dispose()}
}
