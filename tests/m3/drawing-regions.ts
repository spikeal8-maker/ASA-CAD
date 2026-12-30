import assert from 'node:assert/strict';
import {createCadId,type CadDraftId} from '../../src/contracts/ids';
import {type Point,type DraftEntity} from '../../src/contracts/drafting';
import {createEmptyCadDocument,serializeCadDocument,parseCadDocument} from '../../src/contracts/document';
import {drawingContours} from '../../src/application/DrawingContours';
import {replaySolid,restoreSolid,selectedProfile,selectedRegions,updateSolid,type SolidRecipe} from '../../src/application/DrawingSolidRecipe';
import {buildPrismProfiles} from '../../src/application/SketchProfile';
import {fixture} from './reference-fixture';

const sheet=createEmptyCadDocument('fragment');
const e=(type:DraftEntity['type'],...points:Point[]):DraftEntity=>({type,id:createCadId<CadDraftId>('draft'),points,style:'main'});
sheet.entities=[e('rectangle',[40,50],[100,90]),e('circle',[65,73],[75,73]),e('circle',[65,73],[70,73]),
  e('circle',[65,73],[67,73]),e('rectangle',[120,50],[136,70]),e('circle',[127,60],[130,60])];
const {loops}=drawingContours(sheet.entities);
const recipe:SolidRecipe={kind:'single',profile:selectedProfile({outer:loops[0],holes:[]}),
  options:{title:'Пластина',plane:'XY',direction:'symmetric',distance:8,centered:true},
  regions:selectedRegions(loops),thin:false,bridge:false};
const doc=replaySolid(sheet,recipe,'Две пластины и втулка');
const {app,save,build,doc:read}=fixture(doc);
const volume=(size:number)=>(60*40+size*20-Math.PI*(100-25+4+9))*8;
try{
  assert.equal(restoreSolid(loops,recipe).omit.length,0);
  assert.deepEqual(buildPrismProfiles(doc.sketches[0]).map(p=>p.holes.length),[1,1,1]);
  await app.replaceDocument(parseCadDocument(serializeCadDocument(doc)));
  await build(volume(16));
  const link={source:'sheet',documentId:sheet.documentId,revision:1,recipe};
  const sourceId=doc.sketches[0].id;
  sheet.entities[4].points[1]=[142,70];
  const next=updateSolid(sheet,read(),link);
  assert.equal(next.sketches[0].id,sourceId);
  await app.replaceDocument(next);
  await build(volume(22));
  const snapshot=save();
  sheet.entities[5].points=[[110,60],[113,60]];
  assert.throws(()=>updateSolid(sheet,read(),link),/вложенность/);
  sheet.entities.pop();
  assert.throws(()=>updateSolid(sheet,read(),link),/удалён/);
  assert.equal(save(),snapshot);
  console.log('PASS OCC 3 regions with 4 nesting levels, height 8 mm, volume',volume(16),'→',volume(22),'mm³');
}finally{app.dispose();}
