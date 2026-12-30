import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
import {type Block} from '../../src/contracts/objects';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {bindSection,checkSectionLayout,checkedSection,type SectionLayout} from '../../src/contracts/sheetSection';
import {sheetSection} from '../../src/application/SheetSection';
import {refreshSections} from '../../src/application/RefreshSections';
import {fixture,box} from './reference-fixture';
import type {CadDrawingSheet} from '../../src/contracts/document';
import {createCadId,type CadDraftId} from '../../src/contracts/ids';

const {run,app,save,core,doc,build}=fixture();
const plate=(height:number)=>{
  function hole(x:number,y:number):Block{
    const b=box(8,height+2,x);
    return {...b,id:'hole'+x,z:-1,shape:{...b.shape,kind:'cylinder',cut:true,length:8,y}};
  }
  return run({id:'feature.objects',payload:{objects:[{id:'support',name:'Опора',color:'#605040',
    mode:'union',children:[box(80,height),hole(-15,-5),hole(15,5)]}]}});
};
try{
  await plate(10);
  await app.replaceDocument(parseCadDocument(save()));
  await build();
  const model=()=>new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
  const paper={scale:1,width:420,height:297,stamp:60};
  const layout:SectionLayout={axis:1,offset:0,origin:[280,180],letter:'Б',reference:true,
    trace:[[-30,-5],[0,-5],[0,5],[30,5]],angle:45,hatch:true,pitch:4,flip:false};
  const cut=(plan:SectionLayout)=>sheetSection(model(),plan,paper);
  const contours=(plan:SectionLayout)=>cut({...plan,reference:false,hatch:false}).filter(g=>g.type==='polyline');
  for(const plan of [layout,{...layout,trace:[[-15,-5],[15,5]] as const}]){
    const loops=contours({...plan,trace:[...plan.trace!]});
    assert.equal(loops.length,3);
    const width=loops.reduce((sum,g)=>{
      const x=g.points.map(p=>p[0]);
      return sum+Math.max(...x)-Math.min(...x);
    },0);
    assert.ok(Math.abs(width-(plan===layout?80:80*Math.sqrt(10)/3)+16)<.14); // Two Ø8 holes, tessellated by OCC (24+ chords each).
  }
  const leaning=contours({...layout,trace:[[-30,10],[30,10]],inclination:30});
  const z=leaning.flatMap(g=>g.points.map(p=>p[1]));
  assert.ok(Math.abs(Math.max(...z)-Math.min(...z)-10/Math.cos(Math.PI/6))<1e-4);
  const owner='sheet',part={id:'plate',revision:1,documentId:doc().documentId};
  const items=bindSection(cut(layout),'key',{layout,owner,part,scale:1});
  const sheet={format:'A3',orientation:'landscape',scale:1,stamp:{form:'1'},
    entities:items.map(g=>({...g,id:createCadId<CadDraftId>('draft')}))} as CadDrawingSheet;
  const before=checkedSection(sheet.entities,'key').binding.signature;
  await plate(17);await build();
  refreshSections(sheet,model(),{...part,revision:2},owner);
  const {binding}=checkedSection(sheet.entities,'key');
  assert.notEqual(binding.signature,before);
  assert.deepEqual(binding.layout.trace,layout.trace);
  assert.equal(binding.part.revision,2);
  assert.throws(()=>checkSectionLayout({...layout,trace:[[1,2],[6,2],[8,5],[10,5]]}));
  assert.throws(()=>checkSectionLayout({...layout,inclination:90}));
  console.log('PASS OCC plate: diagonal + stepped through two holes, 30° inclination, refresh 10→17 mm');
}finally{app.dispose();}
