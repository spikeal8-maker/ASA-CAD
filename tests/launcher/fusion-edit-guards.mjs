import assert from 'node:assert/strict'
import {register} from '../../vendor/toubkal/node_modules/tsx/dist/cjs/api/index.mjs'

const ts=register({namespace:'fusion-edit-guards'})
const load=name=>ts.require('../../src/'+name+'.ts',import.meta.url)
const {createEmptyCadDocument,serializeCadDocument}=load('contracts/document')
const {objectsFeature}=load('application/commands/ObjectsFeature')
const {changeMaterial}=load('application/commands/PartMaterial')
const {configure}=load('application/commands/PartConfiguration')
const {removeFeatures}=load('application/commands/RemoveFeatures')
const {resolveRules}=load('contracts/configurations')
const {followWall}=load('contracts/WallLinks')
ts.unregister()
const part=createEmptyCadDocument('part')
const box={id:'host',name:'Цилиндр',color:'#114433',z:0,shape:{
  kind:'cylinder',cut:false,width:24,height:22,length:24,x:0,y:0,wall:1,angle:0}}
const text={kind:'text',text:'I',x:0,y:0,width:4,length:10,height:1,angle:0,wall:1,cut:false,
  outlines:[{outline:[[-.5,-.5],[-.5,.5],[.5,.5],[.5,-.5]],holes:[]}]}
const {value,z}=followWall(text,box,{host:box.id,level:.5,azimuth:0})
const mark={id:'mark',name:'Надпись',color:'#445566',z,shape:value}
const apply=(objects,excluded)=>objectsFeature(part,{id:'feature.objects',payload:{objects,excluded}})
assert.equal(apply([box,mark]).changed,true)
const before=serializeCadDocument(part)
assert.throws(()=>apply([mark],[box]),/опорная поверхность/)
assert.equal(serializeCadDocument(part),before)
const other={...box,id:'different'}
assert.equal(apply([other],[box,mark]).changed,true)
assert.equal(apply([other,box,mark],[]).changed,true)
assert.equal(part.features[0].parameters.objects[2].shape.wrapLink.host,box.id)
const broken={...part,metadata:{...part.metadata,materialLibrary:'invalid',configurations:'invalid'}}
const snapshot=JSON.stringify(broken)
assert.throws(()=>configure(broken,{table:{rows:[],rules:[]}}),/несовместима/)
assert.throws(()=>changeMaterial(broken,null,[]),/несовместима/)
assert.equal(JSON.stringify(broken),snapshot)
const condition={from:'a',operator:'>',threshold:4,to:'b',value:5,enabled:true}
assert.throws(()=>resolveRules({values:{a:8,b:2}},[condition,{...condition,value:6}]),/разные значения/)
part.features.push({id:'cut',name:'Вырез',inputReferences:[]},{id:'downstream',name:'Грани',inputReferences:['ref']})
part.stableReferences.push({id:'ref',ownerFeatureId:'cut'})
const history=structuredClone(part)
assert.throws(()=>removeFeatures(part,['cut']),/Грани/)
assert.deepEqual(part,history)
removeFeatures(part,['cut','downstream'])
assert.equal(part.features.length,1)
assert.equal(part.stableReferences.length,0)
console.log('PASS linked text archive, corrupt metadata, rule conflicts and dependent operations')
