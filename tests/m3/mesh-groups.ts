import assert from 'node:assert/strict';
import {point,reducePlanar,subdivide} from '../../src/application/MeshOperations';
import {clipMesh} from '../../src/application/MeshPlane';
import {checkSource,shells,type FacetSource} from '../../src/contracts/importedBody';
import {cross,minus} from '../../src/contracts/spatial';

const cube:FacetSource={
  format:'obj',vertices:[0,0,0,10,0,0,10,10,0,0,10,0,0,0,10,10,0,10,10,10,10,0,10,10],
  indices:[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7],
  // Deliberately assign different groups to coplanar halves of each square.
  groups:Array.from({length:12},(_,i)=>i+10),
};
function areas(s:FacetSource){
  checkSource(s);
  const a=new Map<number,number>();
  for(let i=0;i<s.indices.length;i+=3){
    const [x,y,z]=s.indices.slice(i,i+3).map(n=>point(s.vertices,n));
    const k=s.groups![i/3];
    a.set(k,(a.get(k)??0)+Math.hypot(...cross(minus(y,x),minus(z,x)))/2);
  }
  return a;
}
const detailed=subdivide(subdivide(cube));
const before=structuredClone(detailed);
const reduced=reducePlanar(detailed,12);
assert.ok(reduced.indices.length<detailed.indices.length);
assert.deepEqual(areas(reduced),areas(cube));
assert.deepEqual(before,detailed);
const halves=([-1,1] as const).map(sign=>clipMesh(cube,2,4,sign).body);
const [a,b]=halves.map(areas);
assert.equal(a.get(1),100);
assert.equal(b.get(1),100);
for(const [id,area] of areas(cube))assert.equal((a.get(id)??0)+(b.get(id)??0),area);
for(const [i,body] of halves.entries())assert.ok(Math.abs(shells(body)[0].volume-[400,600][i])<1e-8);
console.log('PASS mesh groups retained on coplanar seams, separate caps and 400/600 mm³ halves');
