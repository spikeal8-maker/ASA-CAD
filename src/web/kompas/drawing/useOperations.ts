import { useState } from 'react';
import { type DraftEntity, type DraftGeometry, type Point } from '../../../contracts/drafting';
import type { CadApplication } from '../../../contracts/application';
import type { CadDraftId, CadSheetId } from '../../../contracts/ids';
import { corner, defaultOptions, type EditOp, orient, split, transform } from './operations';
import { isLinear } from './geometry';

export function useOperations(app:CadApplication,sheetId:CadSheetId|undefined,selected:DraftEntity|undefined,
  select:(id?:CadDraftId)=>void,warn:(error:string)=>void,finish:()=>void,
  commit:(g:DraftGeometry,id:CadDraftId)=>Promise<boolean>,gap:number) {
  const [values,set]=useState(defaultOptions);
  async function batch(add:DraftGeometry[],remove:CadDraftId[]=[]) {
    const r=await app.execute({id:'draft.batch',payload:{sheetId,add,remove}});
    if(r.ok)finish();else warn(r.error?.message??'Проверьте параметры операции');
  }
  function apply(op:EditOp) {
    try{
      if(!selected)throw Error('Сначала выберите объект');
      const list=transform(selected,op,values);
      if(op==='explode'||op==='divide')void batch(list,[selected.id]);
      else if(op==='polarArray'||op==='array'||values.copy)void batch(list);
      else if(list[0].type!==selected.type)void batch(list,[selected.id]);
      else void commit(list[0],selected.id);
    }catch(error){warn((error as Error).message);}
  }
  function pick(op:EditOp,p:Point,e?:DraftEntity) {
    if(!e)throw Error('Укажите объект на чертеже');
    if(op==='split')return void batch(split(e,p),[e.id]);
    if(op==='horizontal'||op==='vertical')return void commit(orient(e,op),e.id);
    if(op==='chamfer'||op==='fillet'){
      if(e.type==='rectangle')return void batch(corner(e,undefined,p,gap,op==='fillet'),[e.id]);
      if(!isLinear(e))throw Error('Укажите отрезок или прямоугольник');
      if(selected&&e.id!==selected.id)return void batch(corner(e,selected,p,gap,op==='fillet'),[e.id,selected.id]);
    }
    if(['parallel','perpendicular','equal'].includes(op)){
      if(!isLinear(e))throw Error('Укажите отрезок');
      if(selected&&e.id!==selected.id)return void commit(orient(e,op,selected),e.id);
    }
    select(e.id);
  }
  return {values,set,pick,apply,batch};
}
