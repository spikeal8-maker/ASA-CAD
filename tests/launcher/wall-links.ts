import assert from 'node:assert/strict';
import {validateObjects,type Block,type Collection,type Item} from '../../src/contracts/objects';
import {followWall,remapWalls} from '../../src/contracts/WallLinks';
import {spin,identity} from '../../src/contracts/spatial';
import {rigid,regenerate} from '../../src/web/vassalite/spatialItems';
import {cylinderControl} from '../../src/web/vassalite/Diameter';

export async function verifyWalls(body:Block,mark:Block,build:(...items:Item[])=>Promise<number>){
  const link={host:body.id,azimuth:-Math.PI/2,level:.5};
  const relief={...mark,shape:{...mark.shape,wrapLink:link}};
  const pair=[body,relief];
  const group:Collection={name:'Табличка',mode:'union',id:'both',color:body.color,children:pair};
  for(const kind of ['tube','cylinder'] as const)for(const cut of [false,true]){
    const host={...body,shape:{...body.shape,kind,basis:spin(identity[0],24)}};
    const label={...relief,shape:{...relief.shape,cut}};
    const root={...group,children:[host,label]};
    for(const diameter of [60,84,42]){
      const changed=cylinderControl([root],root,identity)!.resize(root,diameter) as Collection;
      const base=await build(changed.children[0]);
      const withLabel=await build(changed);
      // 30 x 8 mm contour with a 15 x 4 mm hole and 2 mm radial relief.
      const expected=360*((cut?-1:1)+2/diameter);
      assert.ok(Math.abs(withLabel-base-expected)<.02,kind+' / '+cut+' / '+diameter);
    }
  }
  const copy=rigid(group,[0,0,0],identity,[50,0,0],true) as Collection;
  remapWalls([group],[copy]);
  assert.equal(copy.children[1].shape?.wrapLink?.host,copy.children[0].id);
  const array=regenerate({...group,mode:'group'},{kind:'linear',count:3,stride:2,step:[72,0,0]});
  for(const i of [1,3,5])assert.equal(array.children[i].shape?.wrapLink?.host,array.children[i-1].id);
  const detached=rigid(relief,[0,0,0],identity,[50,0,0],true) as Block;
  remapWalls([relief],[detached]);
  assert.equal(detached.shape.wrapLink,undefined);
  assert.equal(relief.shape.wrapLink,link);
  const keep=structuredClone(relief);
  assert.throws(()=>validateObjects([keep]),/опорная/);
  validateObjects([keep],pair);
  assert.equal(keep.shape.wrapLink,undefined);
  assert.equal(keep.shape.wrapRadius,30);
  const tiny={...body,shape:{...body.shape,width:8}};
  const shrunk=followWall(relief.shape,tiny,link).value;
  assert.ok(shrunk.width<8*Math.PI);
  assert.equal(followWall(shrunk,body,shrunk.wrapLink!).value.width,30);
  const oval={...body,shape:{...body.shape,independent:true as const,length:40}};
  assert.throws(()=>validateObjects([oval,relief],pair),/круглый профиль/);
  const invalid=structuredClone(relief);
  invalid.shape.wrapLink.level=2;
  assert.throws(()=>validateObjects([body,invalid]),/привязка/);
  console.log('PASS attached lettering, copies and tilted cylinder/tube volumes');
}
