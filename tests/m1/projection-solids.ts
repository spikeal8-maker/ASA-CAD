import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument, type CadPartDocument } from '../../src';
import { type DraftEntity, type DraftGeometry, type Point } from '../../src/contracts/drafting';
import { createCadId, type CadDraftId } from '../../src/contracts/ids';
import { drawingContours, interiorLoops } from '../../src/application/DrawingContours';
import { projectionSolid } from '../../src/application/ProjectionSolid';
import { selectedViews, type SolidRecipe } from '../../src/application/DrawingSolidRecipe';
import { linkedDrawingHost,refreshDrawingPart } from '../../src/browser/LinkedDrawingHost';
import { LocalCadProjects } from '../../src/host/LocalCadProjects';

class Memory implements Storage {
  map=new Map<string,string>();
  get length(){return this.map.size;}
  key(i:number){return [...this.map.keys()][i]??null;}
  setItem(k:string,v:string){this.map.set(k,v);}
  getItem(k:string){return this.map.get(k)??null;}
  removeItem(k:string){this.map.delete(k);}
  clear(){this.map.clear();}
}

const core=new OpenCascadePartRuntime(await initOpenCascade());
const runtime=new SolvedSketchPartRuntimeAdapter(core,new PlaneGCSSketchSolverRuntime());
async function volume(part:CadPartDocument){
  const reopened=parseCadDocument(serializeCadDocument(part));
  const result=await runtime.recompute(reopened);
  assert.ok(result.ok,JSON.stringify(result.diagnostics));
  return core.getLastAnalysis()!.volume;
}
const near=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-3,x+' != '+y);
const e=(type:DraftGeometry['type'],...points:Point[]):DraftEntity=>({type,id:createCadId<CadDraftId>('draft'),points,style:'main'});
const base=e('rectangle',[30,30],[110,80]);
const front=e('polyline',[30,100],[110,100],[110,120],[60,120],[60,140],[30,140],[30,100]);
const left=e('polyline',[135,100],[185,100],[185,140],[145,140],[145,120],[135,120],[135,100]);
const hole=e('circle',[80,110],[85,110]);
const bore=e('circle',[45,50],[49,50]);
const doc=createEmptyCadDocument('fragment');
doc.entities=[base,front,left,hole,bore];
const {loops}=drawingContours(doc.entities);
function view(g:DraftEntity){
  const outer=loops.find(l=>l.sources.has(g))!;
  return {outer,holes:interiorLoops(loops,outer).holes};
}
const views={front:view(front),left:view(left),top:view(base)};
const recipe:SolidRecipe={kind:'views',views:selectedViews(views),thin:false,bridge:false};
const generated=projectionSolid('Ступень',views);
try{
  const area=80000+30*40*20-Math.PI*(25*50+16*40);
  near(await volume(generated),area);
  near(await volume(projectionSolid('Без плана',{front:views.front,left:views.left})),104000-25*Math.PI*50);
  near(await volume(projectionSolid('Без бокового вида',{front:views.front,top:views.top})),110000-Math.PI*(25*50+16*40));
  assert.throws(()=>projectionSolid('Наложение',{front:views.front,top:views.front}),/наложений/);
  assert.throws(()=>projectionSolid('Ошибка',{front:views.left,top:views.top}),/Ширина/);
  const triangle=(...p:Point[])=>({outer:drawingContours([e('polyline',...p,p[0])]).loops[0],holes:[]});
  assert.throws(()=>projectionSolid('Несовместимые силуэты',{
    top:triangle([30,30],[110,30],[30,80]),front:triangle([30,100],[110,100],[110,140]),
    left:triangle([135,100],[185,100],[135,140])
  }),/Несовместимые проекции/);
  const projects=new LocalCadProjects(new Memory());
  // A second transverse bore must not disappear inside an existing cut.
  const pair=createEmptyCadDocument('fragment');
  const extra=e('circle',[60,110],[63,110]);
  pair.entities=[base,front,hole,extra,bore];
  const both=()=>{
    const p=drawingContours(pair.entities).loops;
    const face=p.find(l=>l.sources.has(front))!;
    return {top:view(base),front:{outer:face,holes:interiorLoops(p,face).holes}};
  };
  const id=projects.importDocument(pair,'kompas'),partId=crypto.randomUUID();
  const valid=projectionSolid('Пара',both());
  projects.copyDraft(valid,partId,valid.title,'kompas',{id,doc:pair,recipe:{...recipe,views:selectedViews(both())}});
  const reports:string[]=[];
  const pairEditor=linkedDrawingHost(projects,id,()=>'kompas',msg=>reports.push(msg),volume);
  for(const [rev,x] of [85,88,80].entries()){
    extra.points=[[x,110],[x+3,110]];
    assert.throws(()=>projectionSolid('Конфликт',both()),/пересекаются|вложенные/);
    await pairEditor.save({document:pair,baseRevision:rev,mutationId:crypto.randomUUID()});
    assert.match(reports.at(-1)!,/пересекаются|вложенные/);
    assert.equal(projects.link(partId)?.revision,0);
    assert.equal((await projects.host(partId,'kompas').load()).revision,0);
  }
  const source=projects.importDocument(doc,'kompas'),target=crypto.randomUUID();
  projects.copyDraft(generated,target,generated.title,'fusion',{id:source,doc,recipe});
  const read=async()=>{const {document}=await projects.host(target,'fusion').load();assert.ok(document.kind==='part');return document;};
  const first=await read(),messages:string[]=[];
  const editor=linkedDrawingHost(projects,source,()=>'kompas',text=>messages.push(text),volume);
  const save=(n:number)=>editor.save({document:doc,baseRevision:n,mutationId:crypto.randomUUID()});
  hole.points[1]=[86,110];await save(0);
  const second=await read();
  near(await volume(second),area-11*Math.PI*50);
  assert.equal(first.documentId,second.documentId);
  assert.deepEqual(first.features.map(f=>f.id),second.features.map(f=>f.id));
  assert.equal(projects.list().find(p=>p.id===target)?.mode,'fusion');
  assert.equal(projects.link(target)?.revision,1);
  base.points[1]=[113,80];await save(1);
  assert.match(messages.at(-1)!,/Ширина/);
  assert.deepEqual(await read(),second);
  base.points[1]=[110,80];hole.points[1]=[83,110];await save(2);
  assert.equal(projects.link(target)?.revision,3);
  near(await volume(await read()),area+16*Math.PI*50);
  doc.entities=doc.entities.filter(g=>g!==hole);await save(3);
  assert.match(messages.at(-1)!,/контур удалён/);
  doc.entities.push(hole);hole.points[1]=[84,110];
  await projects.host(source,'kompas').save({document:doc,baseRevision:4,mutationId:crypto.randomUUID()});
  const old=projects.link(target)!;
  await assert.rejects(refreshDrawingPart(projects,target,async part=>{
    await volume(part);projects.links.unlink(target,old);
  }),/изменился/);
  assert.equal(projects.link(target),undefined);
  near(await volume(await read()),area+16*Math.PI*50);
  const other=crypto.randomUUID();
  projects.copyDraft(await read(),other,'Ручная','kompas',{id:source,doc,recipe});
  await save(5);
  const snapshot=await projects.host(other,'kompas').load();
  doc.title='Оформление';
  await projects.host(source,'kompas').save({document:doc,baseRevision:6,mutationId:crypto.randomUUID()});
  await linkedDrawingHost(projects,other,()=>'kompas',msg=>messages.push(msg),volume).load();
  assert.match(messages.at(-1)!,/Связь обновлена/);
  assert.equal((await projects.host(other,'kompas').load()).revision,snapshot.revision);
  assert.equal(projects.link(other)?.revision,7);
  const manual=projects.host(other,'kompas');
  const current=await manual.load();
  current.document.title='Другая деталь';
  await manual.save({document:current.document,baseRevision:current.revision,mutationId:crypto.randomUUID()});
  assert.equal(projects.link(other),undefined);
  console.log('PASS orthogonal solids, PlaneGCS + OCC, exact volumes, linked rebuild, manual edit, conflict and unlink');
}finally{runtime.dispose();}
