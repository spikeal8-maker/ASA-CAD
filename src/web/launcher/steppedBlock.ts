import {createEmptyCadDocument} from '../../contracts/document';
import {type DraftGeometry,type Point,linkDimension} from '../../contracts/drafting';
import {createCadId,type CadDraftId} from '../../contracts/ids';

/** Editable exercise, created in model millimetres. No saved part or mesh. */
export function steppedBlock(){
  const doc=createEmptyCadDocument('drawing',{title:'Ступенчатая опора'});
  const sheet=doc.sheets[0];
  sheet.stamp.designation='АСА.14.003';
  sheet.stamp.material='Алюминий';
  function add(g:DraftGeometry){
    const id=createCadId<CadDraftId>('draft');
    sheet.entities.push({...linkDimension(g,sheet.entities),id});
    return id;
  }
  const dimension=(...points:Point[])=>add({type:'linear',style:'thin',points});
  add({type:'rectangle',points:[[94,70],[174,120]],style:'main'});
  add({type:'polyline',style:'main',points:[[94,143],[174,143],[174,163],[124,163],[124,183],[94,183],[94,143]]});
  add({type:'polyline',style:'main',points:[[204,143],[254,143],[254,183],[214,183],[214,163],[204,163],[204,143]]});
  const cross=add({type:'circle',points:[[144,153],[149,153]],style:'main',centerMark:true});
  const vertical=add({type:'circle',points:[[109,90],[113,90]],style:'main',centerMark:true});
  add({type:'polyline',style:'dashed',points:[[105,183],[105,170.5],[113,170.5],[113,183]]});
  add({type:'polyline',style:'dashed',points:[[139,70],[139,77],[149,77],[149,70]]});
  add({type:'linear',direction:'vertical',style:'thin',points:[[105,183],[109,170.5],[100,176]]});
  add({type:'linear',direction:'vertical',style:'thin',points:[[149,70],[144,77],[158,73]]});
  dimension([94,183],[174,183],[134,199]);
  dimension([94,143],[94,183],[77,163]);
  dimension([94,70],[94,120],[77,95]);
  dimension([204,183],[254,183],[229,199]);
  dimension([254,143],[254,183],[273,163]);
  dimension([94,183],[124,183],[109,191]);
  dimension([174,143],[174,163],[184,153]);
  dimension([204,163],[214,163],[209,175]);
  add({type:'linear',direction:'horizontal',style:'thin',points:[[94,143],[144,153],[119,133]]});
  add({type:'linear',direction:'vertical',style:'thin',points:[[144,153],[174,143],[193,148]]});
  add({type:'linear',direction:'horizontal',style:'thin',points:[[94,120],[109,90],[101,126]]});
  add({type:'linear',direction:'vertical',style:'thin',points:[[94,70],[109,90],[85,80]]});
  add({type:'diameter',style:'thin',source:cross,points:[[164,177]]});
  add({type:'diameter',style:'thin',source:vertical,points:[[137,108]]});
  return doc;
}
