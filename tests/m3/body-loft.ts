import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
import {construct} from '../../src/contracts/construction';
import {solidSource} from '../../src/contracts/construction/solids';
import {shells} from '../../src/contracts/importedBody';
import {objectsOf} from '../../src/contracts/objects';
import {fixture,near,box,source} from './reference-fixture';

const {run,app,save,doc,build,core}=fixture();
const square='-10 -10 0; 10 -10 0; 10 10 0; -10 10 0';
const pentagon='-7 -8 10; 7 -8 10; 9 2 10; 0 9 10; -9 2 10';
const hex='-4 -6 20; 4 -6 20; 8 0 20; 4 6 20; -4 6 20; -8 0 20';
const notch='0 0 0; 12 0 0; 12 5 0; 4 5 0; 4 8 0; 0 8 0';
const values=[square,pentagon,hex];
const cmd=(values:string[],target?:string,tool='loft')=>run({id:'feature.construction',
  payload:{op:'create',name:'Переход',values,tool,target}});
function volume(v:string[]){
  const result=shells(solidSource(construct('loft',v)).shape.source);
  assert.equal(result.length,1);return result[0].volume;
}
try{
  near(volume([notch,notch.replaceAll(/ 0(?=;|$)/g,' 10')]),720);
  assert.throws(()=>volume([pentagon,square,hex]));
  const twisted=[square,'10 10 10; -10 10 10; -10 -10 10; 10 -10 10'];
  assert.throws(()=>volume(twisted),/Самопересечение/);
  const initial=save();
  assert.equal((await app.execute({id:'feature.construction',payload:{op:'create',name:'Перекрут',tool:'loft',values:twisted}})).ok,false);
  assert.equal(save(),initial);
  assert.throws(()=>volume([square,'0 0 1; 0 1 1; 1 0 1; 1 1 1']));
  await cmd(values);
  const old=volume(values);
  await build(old);
  const original=save();
  await app.replaceDocument(parseCadDocument(original));
  await build(old);
  const stock=objectsOf(doc())![0];
  assert.deepEqual(stock.construction?.values,values);
  const next=values.map(v=>v.replace('0 9 10','0 12 10'));
  const v=volume(next);
  assert.ok(v>old);
  await cmd(next,stock.id);
  await build(v);
  assert.equal(objectsOf(doc())?.length,1);
  assert.ok((await app.undo()).ok);
  await build(old);
  assert.ok((await app.redo()).ok);
  await app.replaceDocument(parseCadDocument(save()));
  await build(v);
  await run(source(box(60,25)));
  await cmd(values,'source','cutLoft');
  await build(60000-old);
  console.log('PASS OCC loft 4→5→6',old,'→',v,'mm³, reload, edit, undo, redo, subtract',core.getLastAnalysis()?.volume);
}finally{app.dispose();}
