import assert from 'node:assert/strict';
import {editComponent} from '../../src/application/commands/AssemblyComponent';
import {positionAt} from '../../src/application/InspectionPositions';
import {parseCadDocument,serializeCadDocument,type CadAssemblyDocument} from '../../src/contracts/document';
import {jointFrame,type Joint} from '../../src/contracts/assemblyJoints';
import {barSpec,type FourBarSpec} from '../../src/contracts/fourBar';
import {composePose,rotate} from '../../src/contracts/jointTransforms';
import {minus} from '../../src/contracts/spatial';

import {spatialPair} from './spatial-pair';

const assembly=spatialPair();
const saved=serializeCadDocument(assembly);
const d=parseCadDocument(saved) as CadAssemblyDocument;
const joint=d.mates[3] as Joint;
const spec=barSpec(d,joint);
for(const side of [1,-1] as const){
  editComponent(d,{op:'fourBar',id:joint.id,spec:{...spec,side}});
  for(const driver of [0,3]){
    const sample=positionAt(d,{axis:'angle',id:d.mates[driver].id,steps:90,from:20,to:110});
    for(let i=0;i<=90;i++){
      const poses=sample(i/90).poses;
      const at=(bar:FourBarSpec['bars'][number])=>{
        const index=d.occurrences.findIndex(o=>o.id===bar.id);
        return composePose(poses[index],jointFrame(d.occurrences[index],bar.end));
      };
      const a=at(spec.bars[2]),b=at(spec.bars[3]);
      assert.ok(Math.hypot(...minus([...a.translation],[...b.translation]))<1e-6);
      assert.ok(Math.hypot(...minus(rotate(a.rotationQuaternion,[0,0,1]),rotate(b.rotationQuaternion,[0,0,1])))<1e-7);
    }
  }
}
const wrong=structuredClone(spec);
wrong.bars[1].end.origin=[0,3,0];
const previous=serializeCadDocument(d);
assert.throws(()=>editComponent(d,{op:'fourBar',id:joint.id,spec:wrong}),/пересекаются/);
assert.equal(serializeCadDocument(d),previous);
assert.equal(serializeCadDocument(assembly),saved);
console.log('PASS 364 poses, two closed stages, spherical axes, both branches, reopen, skew rejection');
