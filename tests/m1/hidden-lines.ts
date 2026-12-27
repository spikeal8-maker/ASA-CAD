import assert from 'node:assert/strict';
import { projectDrawing } from '../../src/application/drawingViews';
import { visibleEdges, type Edge, type Facet } from '../../src/application/edgeVisibility';
import { meshSection } from '../../src/application/meshSection';
import { sheetSection } from '../../src/application/SheetSection';
import { validateGeometry, type DraftGeometry, type Point } from '../../src/contracts/drafting';
import { box, house, scene } from './houseFixture';

// An edge goes through a sloping triangle at x=5 and leaves its image at x=9.
const edge:Edge=[[0,0,0],[10,0,0]];
const ramp:Facet=[[0,-1,-5],[10,-1,5],[5,4,0]];
assert.deepEqual(visibleEdges([edge],[ramp]),{
  main:[[[0,0],[5,0]],[[9,0],[10,0]]],dashed:[[[5,0],[9,0]]]
});
// A nearer partial edge wins over the hidden line, in either traversal direction.
const cover:Facet[]=[[[2,-1,1],[8,-1,1],[8,1,1]],[[2,-1,1],[8,1,1],[2,1,1]]];
const near:Edge=[[6,0,2],[4,0,2]];
for(const order of [[near,edge],[edge,near]]){
  assert.deepEqual(visibleEdges(order,cover),{
    main:[[[0,0],[2,0]],[[4,0],[6,0]],[[8,0],[10,0]]],
    dashed:[[[2,0],[4,0]],[[6,0],[8,0]]]
  });
}
// Small openings are preserved without depending on a pixel grid.
const slit=visibleEdges([edge],[
  [[0,0,1],[3.001,0,1],[0,2,1]], [[3.003,0,1],[10,0,1],[10,2,1]]
]);
assert.equal(slit.main.length,1);
assert.ok(Math.abs(slit.main[0][1][0]-slit.main[0][0][0]-.002)<1e-8);

function stylesAt(lines:DraftGeometry[],[x,y]:Point){
  const found:string[]=[];
  for(const g of lines)for(let i=1;i<g.points.length;i++){
    const [a,b]=g.points[i-1],[u,v]=g.points[i];
    if(Math.abs((x-a)*(v-b)-(y-b)*(u-a))<1e-5 && (x-a)*(x-u)+(y-b)*(y-v)<0)
      found.push(g.style);
  }
  return found;
}

const {core,frame}=await scene();
try{
  const model=await frame(house());
  const front=projectDrawing(model,'front',[0,20.75],0,0);
  assert.deepEqual(stylesAt(front,[9,8]),['dashed']); // inner wall
  assert.deepEqual(stylesAt(front,[-10,8]),['main']);
  assert.deepEqual(stylesAt(front,[7.1,8]),['main']); // doorway
  assert.deepEqual(stylesAt(front,[-5,6]),['main']);  // window
  assert.deepEqual(stylesAt(front,[0,20]),['main']);  // roof and lintel coincide
  const side=projectDrawing(model,'left',[0,20.75],0,0);
  assert.deepEqual(stylesAt(side,[9.5,15]),['dashed']);
  const top=projectDrawing(model,'top',[0,0],0,0);
  assert.deepEqual(stylesAt(top,[9,1]),['dashed']); // covered by another body
  assert.deepEqual(stylesAt(top,[9,9]),['main']);    // roof ridge
  const iso=projectDrawing(model,'iso',[0,0],0,0);
  assert.ok(iso.some(e=>e.style==='dashed')&&iso.some(e=>e.style==='main'));
  const all=projectDrawing(model,'standard',[0,0],0,15);
  for(const g of [...all,...iso])validateGeometry(g);
  assert.equal(all.length,front.length+side.length+top.length);
  const old=projectDrawing(model,'standard',[0,0],0,15,'mm',true);
  assert.equal(old.length,42);
  assert.ok(old.every(g=>g.style==='main'));

  // The same vertical edge crosses the bottom and top of the window:
  // only the middle must become visible, and the roof hides it from above.
  const inside=await frame([...house(),box('Post',-5,0,0,1,1,20)]);
  const post=projectDrawing(inside,'front',[0,20.75],0,0);
  for(const z of [1,17])assert.deepEqual(stylesAt(post,[-4.5,z]),['dashed']);
  assert.deepEqual(stylesAt(post,[-4.5,12]),['main']);
  assert.deepEqual(stylesAt(projectDrawing(inside,'top',[0,0],0,0),[-4.5,0]),['dashed']);

  for(const axis of [0,1,2] as const){
    const offset=axis===2?18:0;
    const cut=meshSection(model,axis,offset);
    assert.equal(cut.open,'');
    assert.equal(cut.contours.length,axis===2?2:3);
    for(let i=0;i<400;i++){
      const sample=meshSection(model,axis,cut.low+(cut.high-cut.low)*i/400);
      assert.equal(sample.open,'');
      assert.ok(sample.contours.length);
    }
    const lines=sheetSection(model,{axis,offset,origin:[125,120],letter:'А',reference:false,
      flip:false,hatch:true,angle:0,pitch:2.5},{width:297,height:210,scale:1});
    for(const g of lines)validateGeometry(g);
    const fill=lines.filter(g=>g.style==='thin');
    assert.ok(fill.length>0);
    if(axis===2)assert.ok(fill.every(e=>Math.abs(e.points[1][0]-e.points[0][0])<=1+1e-6));
  }
  const openings=projectDrawing(model,'section',[0,0],11,0);
  assert.equal(openings.length,2);
  assert.ok(openings.every(g=>g.style==='main'));
  assert.equal(meshSection(model,2,20).contours.length,1); // start of the roof
  assert.equal(meshSection(model,2,41.5).contours.length,0); // apex is a single point

  const block=await frame([box('Cube',0,0,0,20,20,20)]);
  // One face identifier per triangle, as on faceted imports.
  for(const mesh of block.meshes)mesh.faceGroups=Array.from({length:mesh.indices.length/3},
    (_,i)=>({faceIndex:i,start:i*3,count:3}));
  const outline=projectDrawing(block,'standard',[0,0],0,15);
  assert.equal(outline.length,3);
  assert.ok(outline.every(g=>g.style==='main'&&g.points.length===5));
  const ball=await frame([box('Ball',0,0,0,20,20,20,false,'sphere')]);
  const circles=projectDrawing(ball,'standard',[0,0],0,15);
  assert.equal(circles.length,3);
  assert.ok(circles.every(g=>g.points.length>8&&g.style==='main'));
  console.log('PASS hidden edges, depth crossings, overlapping strokes, sections through the hollow house and legacy recognition');
}finally{core.dispose();}
