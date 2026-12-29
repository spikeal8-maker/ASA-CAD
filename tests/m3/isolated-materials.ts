import assert from 'node:assert/strict';
import { parseCadDocument } from '../../src';
import type { CadRenderModel } from '../../src/contracts/render';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';
import { OccConverter } from '../../vendor/toubkal/src/services/OccConverter';
import { box, fixture, near, source } from './reference-fixture';

type Test=ReturnType<typeof fixture>;
// Compare the split meshes with an independent triangulation of the final
// OCC shape. Local buffer indices may change; each lifted vertex, its normal
// and its global face index must still identify the very same triangle.
function geometry(test:Test,model:CadRenderModel){
  const {oc,shape}=test.view();
  const whole=OccConverter.shapeToThreeGeometry(oc,shape,.1,.002);
  try{
    const raw=whole.userData.faceGroups;
    const indices=whole.getIndex()!.array;
    const positions=whole.getAttribute('position').array,normals=whole.getAttribute('normal').array;
    let face=0,offset=0,fillets=0;
    for(const mesh of model.meshes){
      assert.equal(mesh.sourceFeatureId,test.doc().features.at(-1)!.id);
      assert.equal(mesh.normals.length,mesh.positions.length);
      let local=0;
      for(const group of mesh.faceGroups){
        const {revolution,...range}=group;
        assert.deepEqual(range,{faceIndex:face,start:local,count:raw[face].count});
        if(revolution){
          fillets++;
          const {radii,angle,center,top,u,v}=revolution;
          near(radii[0],2);near(radii[1],2);near(angle,Math.PI/2);
          near(Math.hypot(...top.map((x,i)=>x-center[i])),60);
          // The two generators of the quarter cylinder must stay on the
          // actual OCC mesh after rotating the source and splitting by colour.
          for(const origin of [center,top])for(const axis of [u,v]){
            const point=origin.map((x,i)=>x+2*axis[i]);
            assert.ok(mesh.indices.slice(local,local+group.count).some(vertex=>
              point.every((x,i)=>Math.abs(mesh.positions[vertex*3+i]-x)<.0001)
            ));
          }
        }
        assert.equal(raw[face].face,face);
        assert.equal(raw[face].start,offset+local);
        local+=group.count;
        face++;
      }
      assert.equal(local,mesh.indices.length);
      for(const vertex of mesh.indices){
        assert.ok(vertex*3+2<mesh.positions.length);
        const index=indices[offset++];
        for(let i=0;i<3;i++){
          assert.equal(mesh.positions[vertex*3+i],positions[index*3+i]);
          assert.equal(mesh.normals[vertex*3+i],normals[index*3+i]);
        }
      }
    }
    assert.equal(fillets,1,'one analytic R2 face');
    assert.equal(face,13,'seven filleted faces and six untouched faces');
    assert.equal(offset,indices.length);
  }finally{whole.dispose();}
}

const plate=box(60,10,-55),other={...box(26,10,54),id:'copy',color:'#205db3'};
const volume=(60+26)*40*10-60*(4-Math.PI);
async function check(test:Test,renderer:OpenCascadePartRenderAdapter,isolated=true){
  await test.build(volume);
  const model=renderer.getRenderModel(test.doc())!;
  assert.ok(model?.objectDisplay);
  assert.equal(model.objectDisplay.isolated,isolated);
  assert.equal(model.objectDisplay.meshes.length,2,'source objects remain editable');
  assert.equal(model.meshes.length,isolated?2:1);
  if(isolated){
    for(const block of [plate,other]){
      const mesh=model.meshes.find(m=>m.meshId===block.id);
      assert.ok(mesh?.objectBounds);
      assert.equal(mesh.color,block.color);
      assert.equal(mesh.faceGroups.length,block===plate?7:6);
      near((mesh.objectBounds.minX+mesh.objectBounds.maxX)/2,block.shape.x);
      near((mesh.objectBounds.minY+mesh.objectBounds.maxY)/2,block.shape.y);
    }
    near(test.area([plate.shape.x,plate.shape.y,10]),60*38);
    near(test.area([other.shape.x,other.shape.y,10]),26*40);
  }else{
    assert.ok(![plate.id,other.id].includes(model.meshes[0].meshId));
  }
  geometry(test,model);
}

const test=fixture(),renderer=new OpenCascadePartRenderAdapter(test.core);
try{
  await test.run(source(plate,other));
  await test.build();
  const r=await test.app.executeReferenced([test.pick([-55,-20,10])],references=>({
    id:'feature.fillet',payload:{references,radius:2},
  }));
  assert.ok(r.ok,r.error?.message);
  await check(test,renderer);
  plate.shape.angle=90;
  await test.run(source(other,plate));
  await check(test,renderer);
  other.color='#4bcd7c';
  await test.run(source(other,plate));
  await check(test,renderer);
  const reopened=fixture(parseCadDocument(test.save()));
  try{await check(reopened,new OpenCascadePartRenderAdapter(reopened.core));}
  finally{reopened.app.dispose();}
  console.log('PASS isolated materials, R2, reordered sources, 90°, repaint, reopen, all 13 OCC faces');

  // Parallel plates separated by 30√2 > 40 mm along their local Y axis.
  // Their world bounding boxes overlap, so a colour assignment is ambiguous.
  Object.assign(plate.shape,{x:0,y:0,angle:45});
  Object.assign(other.shape,{x:-30,y:30,angle:45});
  await test.run(source(plate,other));
  await check(test,renderer,false);
  console.log('PASS ambiguous bounds keep one full mesh, two editable sources, all original triangles');
}finally{test.app.dispose();}
