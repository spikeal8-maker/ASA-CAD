import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import path from 'node:path'
import {readDxf,writeDxf} from '../../src/web/kompas/drawing/dxf.ts'
import {visibleEntities} from '../../src/contracts/draftLayers.ts'
import {decodeDxf} from '../../src/web/kompas/drawing/DxfBlocks.ts'
const layers=[{name:'Деталь',visible:true},{name:'Размеры',visible:true},{name:'Скрытый',visible:false}]
const rows=[
  ['rectangle',[[30,120],[115,150]],{hatch:true}],
  ['ellipse',[[60,136],[70,149]],{solid:true}],
  ['circle',[[88,135],[95,135]],{centerMark:true}],
  ['arc',[[40,130],[45,130],[40,135]]],
  ['text',[[40,170]],{text:'Сталь 20 · Крышка',lettering:{height:5,rotation:30}}],
  ['linear',[[30,150],[115,150],[100,165]],{direction:'horizontal',measure:{decimals:2,upper:.1,lower:-.2}}],
  ['diameter',[[104,155]],{source:'draft_2'}],
  ['radius',[[54,137]],{source:'draft_3'}],
  ['angular',[[90,120],[100,120],[100,110],[105,115]]],
  ['leader',[[30,120],[24,112]],{text:'База'}],
  ['polyline',[[10,18],[50,24],[12,34],[10,18]],{hatch:true,layer:'Скрытый'}],
]
export const entities=rows.map(([type,points,extra],i)=>({id:'draft_'+i,style:i===3?'dashed':'main',
  layer:i<5?'Деталь':'Размеры',type,points,...extra}))
const before=JSON.stringify(entities)
const {text,omitted}=writeDxf(entities,layers)
assert.deepEqual(omitted,[])
assert.equal(JSON.stringify(entities),before)
for(const kind of ['DIMENSION','TEXT','ELLIPSE','HATCH','LAYER','LWPOLYLINE'])assert.ok(text.includes('\r\n'+kind+'\r\n'))
const {doc,skipped}=readDxf(text,'Крышка')
assert.deepEqual(skipped,[])
assert.deepEqual(JSON.parse(JSON.stringify(doc.entities)),entities)
assert.deepEqual(doc.layers,layers)
assert.equal(visibleEntities(doc.entities,doc.layers).length,10)
for(const sample of ['C:\\Projects\\Plate','ABC\\PDEF','  Кондуктор  ']){
  const text=writeDxf([{...entities[4],text:sample}],layers).text
  assert.equal(readDxf(text,'Путь').doc.entities[0].text,sample)
}
assert.throws(()=>writeDxf(entities,[{name:'A\n1',visible:true}]))
const inserted=rows=>[0,'SECTION',2,'BLOCKS',0,'BLOCK',2,'T21',10,3,20,2,...rows,0,'ENDBLK',0,'ENDSEC',
  0,'SECTION',2,'ENTITIES',0,'POINT',10,1,20,1,0,'INSERT',2,'T21',8,'Блок',10,30,20,12,50,90,0,'ENDSEC',0,'EOF'].join('\n')
const label=[0,'MTEXT',8,'0',10,5,20,2,40,5,1,'\\H5;{\\c16776960;Угол 75°}']
const block=readDxf(inserted(label),'Угол')
assert.deepEqual(block.skipped,[])
const note=block.doc.entities[1]
assert.equal(note.text,'Угол 75°')
assert.equal(note.layer,'Блок')
assert.deepEqual(note.points,[[30,14]])
assert.equal(note.lettering.rotation,90)
for(const bad of [[0,'INSERT',2,'T21'],Array.from({length:257},()=>label).flat()]){
  const {doc,skipped}=readDxf(inserted(bad),'Блок')
  assert.deepEqual(skipped,['INSERT'])
  assert.equal(doc.entities.length,1)
}
const sample=new File(['9\n$DWGCODEPAGE\n3\nANSI_1251\n0\nMTEXT\n1\n',Uint8Array.of(0xcd,0xee,0xf1),
  '\n0\nENDBLK\n0\nMTEXT\n1\nЛист\n0\nENDBLK\n'],'sample.dxf')
assert.match(await decodeDxf(sample),/Нос[\s\S]*Лист/)
if(process.env.ASA_K19_OUTPUT)await writeFile(path.join(process.env.ASA_K19_OUTPUT,'plate.dxf'),text)
console.log('PASS DXF: 3 named layers, hidden state, 4 dimension types, text, leader, ellipse and hatching')
