import assert from 'node:assert/strict';
import {shells,checkSource,type FacetSource} from '../../src/contracts/importedBody';
import {simplifyMesh} from '../../src/application/MeshTolerance';
import {point,subdivide} from '../../src/application/MeshOperations';
import {minus} from '../../src/contracts/spatial';

export function sphereMesh(){
  let mesh:FacetSource={format:'obj',vertices:[10,0,0,0,10,0,-10,0,0,0,-10,0,0,0,10,0,0,-10],
    indices:[0,1,4,1,2,4,2,3,4,3,0,4,1,0,5,2,1,5,3,2,5,0,3,5],groups:[1,1,1,1,2,2,2,2]};
  for(let i=0;i<3;i++){
    mesh=subdivide(mesh);
    for(let n=0;n<mesh.vertices.length;n+=3){
      const f=10/Math.hypot(...point(mesh.vertices,n/3));
      for(let j=0;j<3;j++)mesh.vertices[n+j]*=f;
    }
  }
  return mesh;
}
const mesh=sphereMesh(),before=JSON.stringify(mesh);
checkSource(mesh);
assert.throws(()=>simplifyMesh(mesh,256,.001),/допуск/);
const result=simplifyMesh(mesh,256,2);
assert.equal(JSON.stringify(mesh),before);
checkSource(result);
const shell=shells(result);
assert.equal(shell.length,1);
assert.ok(shell[0].volume>shells(mesh)[0].volume*.85);
assert.deepEqual(new Set(result.groups),new Set([1,2]));
assert.equal(result.indices.length/3,256);
const points=Array.from({length:result.vertices.length/3},(_,n)=>point(result.vertices,n));
for(let n=0;n<mesh.vertices.length/3;n++){
  const p=point(mesh.vertices,n);
  const nearest=Math.min(...points.map(q=>Math.hypot(...minus(p,q))));
  assert.ok(nearest<=2);
  if(p[2]===0)assert.equal(nearest,0);
}
console.log('PASS curved mesh: 512 → 256, max tolerance 2, strict limit rejected, seam intact, closed');
