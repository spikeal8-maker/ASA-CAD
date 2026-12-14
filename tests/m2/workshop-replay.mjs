import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {parseCadDocument,serializeCadDocument} from '../../src/contracts/document';
import {CadApplicationImpl} from '../../src/application/CadApplicationImpl';
const dir='test-results/kompas-drawing/workshop/';
const files=(await readdir(dir)).filter(n=>n.endsWith('-after.asa-cad.json'));
assert.equal(files.length,14);
for(const name of files){
  const doc=parseCadDocument(await readFile(dir+name,'utf8'));
  const original=doc.sheets[0],end=original.track.cursor;
  let app=new CadApplicationImpl(doc,{});
  const sheet=()=>app.getDocument().sheets[0];
  const replay=async index=>{
    const result=await app.execute({id:'draft.batch',payload:{add:[],remove:[],sheetId:original.id,param:{op:'replay',index}}});
    assert.ok(result.ok,name+' @ '+index+' '+result.error?.message);
    assert.equal(sheet().track.cursor,index);
    app=new CadApplicationImpl(parseCadDocument(serializeCadDocument(app.getDocument())),{});
  };
  for(let i=end-1;i>=0;i--)await replay(i);
  assert.equal(sheet().entities.length,0);
  for(let i=1;i<=end;i++)await replay(i);
  assert.deepEqual(sheet(),original);
  console.log(name,2*end,'persisted transitions PASS');
}