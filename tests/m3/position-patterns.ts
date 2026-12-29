import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
import {objectsOf,validateObjects,type Item,type Collection,type Block} from '../../src/contracts/objects';
import {regenerate,replaceSource} from '../../src/contracts/patternInstances';
import {patternOnPath} from '../../src/web/fusion/SelectionPath';
import {transform,defaults} from '../../src/web/fusion/FusionObjectOps';
import {patternCopies,coordinates} from '../../src/web/kompas/patternCopies';
import {fixture,box,near} from './reference-fixture';

const pad=(id:string,x:number,y:number):Block=>({...box(4,4,x),id,name:id,shape:{...box(4,4,x).shape,length:4,y}});
const parts=[pad('lead',0,0),pad('mate',0,25),pad('points',0,50)];
const table=coordinates('X;Y;Z\n12;0;0\n23,5; 0; 0');
assert.equal(patternCopies(parts,parts[0],table).length,5);
const base=patternCopies(parts,parts[0],table,undefined,true);
const first=base[0] as Collection;
assert.throws(()=>patternCopies(parts,parts[0],[[0,0,0]],undefined,true),/совпадающую/);
const dependent=patternCopies(base,parts[1],first,undefined,true);
const scene=patternCopies(dependent,parts[2],[[20,50,2]],[0,50,2],true,'points');
const duplicate=(items:Item[])=>transform(items,new Set(items.map(v=>v.id)),'FusionMoveCommand',{...defaults,x:100,copy:true});
const cloned=duplicate(scene);
validateObjects(cloned);
assert.equal((cloned[4] as Collection).pattern?.templateId,cloned[3].id);
const t=fixture();
const {app,doc,save,run,build}=t;
const get=()=>objectsOf(doc())!;
const apply=(objects:Item[])=>run({id:'feature.objects',payload:{objects}});
const blocked=async(objects:Item[])=>{
  const before=save();
  assert.equal((await app.execute({id:'feature.objects',payload:{objects}})).ok,false);
  assert.equal(save(),before);
};
try{
  await apply(scene);
  await build(64*8);
  await app.replaceDocument(parseCadDocument(save()));
  const old=get() as Collection[];
  const p=old[0].pattern!;
  assert.ok(p.kind==='positions');
  assert.equal(old[1].pattern?.templateId,old[0].id);
  assert.equal(old[2].children[1].shape?.x,20);
  await blocked(old.slice(1));
  await blocked([{...old[0],pattern:{...p,templateId:old[1].id}},...old.slice(1)]);
  const changed=regenerate(old[0],{...p,count:4,offsets:[[9,0,0],[19,0,0],[31,0,0]]});
  const lead=replaceSource(changed,'lead',seed=>({...seed as Block,shape:{...seed.shape!,height:6}}));
  await apply([lead,...old.slice(1)]);
  await build(4*4*6*4+64*6);
  const updated=get() as Collection[];
  for(const [i,c] of updated.slice(0,2).entries()){
    assert.equal(c.children[1].id,old[i].children[1].id);
    assert.deepEqual(c.children.map(v=>v.shape?.x),[0,9,19,31]);
    assert.equal(c.children[2].shape?.height,i===0?6:4);
  }
  await app.undo();await build(64*8);
  await app.redo();await build(4*4*6*4+64*6);
  console.log('PASS K119–121: table, point, sample, follower and seed edits, deletion guard, cycles, OCC volumes');

  const block=pad('driver',0,0);block.shape.width=36;
  const seed=pad('copy',0,-50);
  const path={meshId:block.id,segment:5,label:'Ребро',distance:36,closed:false,
    points:[[-18,2,4],[18,2,4]] as [number,number,number][]};
  const items=[block,seed];
  const self=patternOnPath([block],path,3,false);
  const clone=duplicate([self])[1] as Collection;
  validateObjects([clone]);
  assert.ok(clone.pattern?.kind==='positions');
  assert.equal(clone.pattern.guide?.body,clone.children[0].id);
  const mirrored=transform([self],new Set([self.id]),'MirrorCommand',{...defaults,axis:0,offset:60})[1] as Collection;
  await apply([mirrored]);
  assert.deepEqual(get()[0].children!.map(o=>o.shape?.x),[120,102,84]);
  assert.equal(patternOnPath([seed],path,3,false,false,items).pattern,undefined);
  await apply([block,patternOnPath([seed],path,3,false,true,items)]);
  await build(36*16+3*64);
  await app.replaceDocument(parseCadDocument(save()));
  const array=get()[1] as Collection,pattern=array.pattern!;
  assert.ok(pattern.kind==='positions'&&pattern.guide?.kind==='box');
  await blocked([array]);
  await apply([{...block,shape:{...block.shape,width:45}},regenerate(array,{...pattern,count:4})]);
  await build(45*16+4*64);
  assert.deepEqual(get()[1].children!.map(o=>o.shape?.x),[0,15,30,45]);

  const rim:Block={...block,shape:{...block.shape,kind:'tube',wall:2}};
  const ring={...path,closed:true,points:[[18,0,4],[0,18,4],[-18,0,4],[0,-18,4],[18,0,4]] as typeof path.points};
  const part=patternOnPath([seed],ring,4,false,true,[rim,seed]);
  assert.ok(part.pattern?.kind==='positions'&&part.pattern.guide?.kind==='rim');
  await apply([rim,part]);
  await build(Math.PI*(18**2-16**2)*4+4*64);
  await app.replaceDocument(parseCadDocument(save()));
  await apply([{...rim,shape:{...rim.shape,width:40}},get()[1]]);
  await build(Math.PI*(20**2-18**2)*4+4*64);
  near(get()[1].children![2].shape!.x,-40);
  const invalid=structuredClone(get()) as Collection[];
  (invalid[1].pattern as typeof pattern).guide!.direction=0 as 1;
  assert.throws(()=>validateObjects(invalid),/траекторию/);
  const poly={...path,meshId:'other',points:[[0,0,0],[12,0,0],[12,8,0]] as typeof path.points};
  const chain=patternOnPath([seed],poly,3,true);
  assert.deepEqual(chain.children.map(c=>[c.shape!.x,c.shape!.y]),[[0,-50],[-2,-58],[-12,-58]]);
  console.log('PASS F011: path, length and rim diameter after reload, direction, polyline, OCC volumes');
}finally{app.dispose();}
