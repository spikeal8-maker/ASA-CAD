import assert from 'node:assert/strict';
import {createEmptyCadDocument,parseCadDocument,serializeCadDocument} from '../../src/contracts/document';
import {applyDocumentEdit} from '../../src/application/commands/DocumentEdits';
import {recognize} from '../../src/contracts/profileRecognition';
import {dimensionChain,gridCopies} from '../../src/web/kompas/drawing/dimensionChain';
import {defaultOptions} from '../../src/web/kompas/drawing/operations';

const doc=createEmptyCadDocument('drawing');
const sheet=doc.sheets[0];
const batch=(data,document=doc)=>applyDocumentEdit(document,{id:'draft.batch',
  payload:{sheetId:sheet.id,add:[],remove:[],...data}});
const leg=(u,v,radius=0)=>({u,v,radius,polar:false});
const {shapes}=dimensionChain([20,40],[0,0],[
  leg(10,0),leg(8,12,2),leg(10,0,1),leg(8,-12,1),leg(10,0,2)
],'main');
batch({add:shapes});
// Intersecting tangents can recover the two flat endpoints a few ulps apart.
for(const h of [14,16]){
  const {shapes}=dimensionChain([0,0],[0,0],[
    leg(10,0),leg(8,h,2),leg(10,0,1),leg(8,-h,1),leg(10,0,2)
  ],'main');
  const pair=shapes.concat(shapes.map(e=>({...e,points:e.points.map(([x,y])=>[x+60,y])})));
  const p=recognize(pair.map((e,i)=>({...e,id:'item'+i})));
  assert.ok(p&&Math.abs(p.height-h)<1e-6);
}
const copy=gridCopies(sheet.entities,{...defaultOptions,x:60,nx:3,ny:1},'');
batch({...copy,linkProfile:true});
const saved=serializeCadDocument(doc);
const [pattern]=sheet.patterns;
const id=pattern.rows[0][0];
const legacy=JSON.parse(saved);
delete legacy.sheets[0].patterns;
const restored=parseCadDocument(legacy);
const candidate=recognize(restored.sheets[0].entities);
assert.ok(candidate);
batch({profile:{op:'bind',pattern:candidate}},restored);
const resize=(height,pitch)=>batch({profile:{op:'resize',height,pitch,id}},restored);
const initial=serializeCadDocument(restored);
for(const [h,p] of [[0,60],[15,40],[12,-60],[1e8,60],[NaN,60]]){
  assert.throws(()=>resize(h,p));assert.equal(serializeCadDocument(restored),initial);
}
resize(18,65);
const reopened=parseCadDocument(serializeCadDocument(restored)).sheets[0];
const get=id=>reopened.entities.find(e=>e.id===id);
for(const [i,row] of pattern.rows.entries()){
  assert.ok(Math.abs(get(row[0]).points[0][0]-20-65*i)<1e-6);
  assert.ok(Math.abs(get(row[4]).points[0][1]-58)<1e-6);
}
const corrupted=JSON.parse(saved);
corrupted.sheets[0].patterns[0].rows[1][0]=id;
assert.throws(()=>parseCadDocument(corrupted));
batch({profile:{op:'detach',id}},restored);
assert.equal(restored.sheets[0].patterns.length,0);
assert.deepEqual(restored.sheets[0].entities,reopened.entities);
console.log('Legacy recognition, persisted profile, rebuild, atomic refusal and detach PASS');