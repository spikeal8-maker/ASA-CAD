import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {OpenCascadePartRuntime,PlaneGCSSketchSolverRuntime,SolvedSketchPartRuntimeAdapter} from '../../src';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {sheetSection} from '../../src/application/SheetSection';
import {sectionHatch} from '../../src/application/sectionHatch';
import {checkedSection,bindSection,type SectionLayout} from '../../src/contracts/sheetSection';
import {validateGeometry} from '../../src/contracts/drafting';
import {meshSection} from '../../src/application/meshSection';
import {drawingContours,interiorLoops} from '../../src/application/DrawingContours';
import {projectionSolid} from '../../src/application/ProjectionSolid';
import type {DraftEntity,Point} from '../../src/contracts/drafting';
import {createCadId,type CadDraftId} from '../../src/contracts/ids';

const square=(a:number,b:number):Point[]=>[[a,a],[b,a],[b,b],[a,b],[a,a]];
const strokes=sectionHatch([square(0,20),square(4,16),square(8,12),square(24,28)],0,4);
assert.deepEqual(strokes.filter(g=>g.points[0][1]===10).map(g=>g.points),
  [[[0,10],[4,10]],[[8,10],[12,10]],[[16,10],[20,10]]]);
assert.throws(()=>sectionHatch([square(0,2100)],0,1),/шаг/);
const entity=(type:'rectangle'|'circle',...points:Point[]):DraftEntity=>({
  type,points,id:createCadId<CadDraftId>('draft'),style:'main'
});
const base=entity('rectangle',[30,30],[110,80]),front=entity('rectangle',[30,100],[110,140]);
const {loops}=drawingContours([base,front,entity('circle',[85,50],[89,50]),entity('circle',[55,115],[60,115])]);
const view=(g:DraftEntity)=>{
  const outer=loops.find(l=>l.sources.has(g))!;
  return {outer,holes:interiorLoops(loops,outer).holes};
};
const views={top:view(base),front:view(front)};
const part=projectionSolid('Сечение',views,new Map([
  [views.top.holes[0],{entrySide:'max' as const,depth:18,bottom:'cone' as const,coneAngle:90}],
  [views.front.holes[0],{entrySide:'max' as const,depth:9,bottom:'sphere' as const}]
]));
const core=new OpenCascadePartRuntime(await initOpenCascade());
const runtime=new SolvedSketchPartRuntimeAdapter(core,new PlaneGCSSketchSolverRuntime());
try{
  const result=await runtime.recompute(part);
  assert.ok(result.ok,JSON.stringify(result.diagnostics));
  const model=new OpenCascadePartRenderAdapter(core).getRenderModel(part,{deflection:.05})!;
  for(const axis of [1,0,2] as const){
    const layout:SectionLayout={axis,offset:0,origin:[280,140],letter:'Б',reference:true,flip:false,hatch:true,angle:45,pitch:2.5};
    const paper={width:420,height:297,stamp:60,scale:1};
    const items=sheetSection(model,layout,paper);
    for(const g of items)validateGeometry(g);
    assert.deepEqual(items.filter(g=>g.type==='text').map(g=>g.text),['Б','Б','Б–Б']);
    const flipped=sheetSection(model,{...layout,flip:true},paper);
    const arrow=items.findIndex(g=>g.solid);
    assert.ok(arrow>0);
    const k=axis===0?0:1;
    const dx=(g:typeof items[number])=>g.points[0][k]-g.points[1][k];
    assert.equal(dx(items[arrow]),-dx(flipped[arrow]));
    const i=items.map(g=>g.type).lastIndexOf('polyline');
    for(const [j,[x,y]] of items[i].points.entries()){
      assert.ok(Math.abs(x+flipped[i].points[j][0]-560)<1e-5);
      assert.equal(y,flipped[i].points[j][1]);
    }
    const meta={owner:'project',layout,scale:1,part:{id:'local',revision:1,documentId:part.documentId}};
    const group=bindSection(items,'key',meta).map(g=>({...g,id:createCadId<CadDraftId>('draft')}));
    assert.equal(checkedSection(JSON.parse(JSON.stringify(group)),'key').binding.layout.letter,'Б');
    group.at(-1)!.text='Заменено';
    assert.throws(()=>checkedSection(group,'key'),/целиком/);
    assert.throws(()=>sheetSection(model,{...layout,origin:[300,40]},paper),/рамку/);
    assert.throws(()=>sheetSection(model,{...layout,offset:1000},paper),/Нет сечения/);
    assert.throws(()=>sheetSection(model,{...layout,pitch:0},paper),/штриховки/);
    assert.ok(sheetSection(model,{...layout,hatch:false,reference:false},paper)
      .every(g=>g.style==='main'&&!g.solid));
    const sample=meshSection(model,axis,0);
    for(let i=0;i<=400;i++){
      const offset=sample.low+(sample.high-sample.low)*i/400;
      const section=meshSection(model,axis,offset);
      assert.equal(section.open,'','open seam at '+'XYZ'[axis]+'='+offset);
      assert.match(section.paths,/^M.+Z$/,'empty section at '+'XYZ'[axis]+'='+offset);
      assert.ok(section.box.every(Number.isFinite));
    }
  }
  console.log('PASS 1203 closed mesh sections in three planes, including both range limits');
}finally{runtime.dispose();}