import type {DrawingRule} from '../../../contracts/drawingRules';
import type {Plan} from '../../../contracts/drawingFeatures';
import type {Layout} from '../../../contracts/drawingRepeats';
import {gridCopies} from './dimensionChain';
import { useState } from 'react';
import { type DraftEntity, type DraftGeometry, type Point } from '../../../contracts/drafting';
import type { CadApplication } from '../../../contracts/application';
import type { CadDraftId, CadSheetId } from '../../../contracts/ids';
import { corner, defaultOptions, type EditOp, orient, split, transform } from './operations';
import { isLinear } from './geometry';

export function useOperations(app:CadApplication,sheetId:CadSheetId|undefined,selected:DraftEntity|undefined,
  select:(id?:CadDraftId)=>void,warn:(error:string)=>void,finish:()=>void,
  commit:(g:DraftGeometry,id:CadDraftId)=>Promise<boolean>,gap:number,rules:DrawingRule[]) {
  const [persist,bind]=useState(true);
  const [values,set]=useState(defaultOptions);
  const [last,remember]=useState<CadDraftId[]>([]);
  async function batch(add:DraftGeometry[],remove:CadDraftId[]=[],chain=false,copySources?:CadDraftId[],linkProfile=false) {
    const r=await app.execute({id:'draft.batch',payload:{sheetId,add,remove,copySources,linkProfile}});
    if(r.ok){
      if(chain)remember((r.createdIds??[]) as CadDraftId[]);
      finish();
    }else warn(r.error?.message??'Проверьте параметры операции');
    return r.ok;
  }
  async function changePlan(key:CadDraftId,plan:Plan,name:string){
    const param={op:'modify' as const,key,plan,name};
    const r=await app.execute({id:'draft.batch',payload:{sheetId,add:[],remove:[],param}});
    if(r.ok)finish();else warn(r.error?.message??'Проверьте параметры построения');
  }
  async function buildPlan(plan:Plan,name:string,style?:DraftGeometry['style'],layer?:string){
    const param={op:'build' as const,plan,name,style,layer};
    const r=await app.execute({id:'draft.batch',payload:{sheetId,add:[],remove:[],param}});
    if(r.ok){if(plan.kind==='path')remember(r.createdIds as CadDraftId[]);finish();}
    else warn(r.error?.message??'Проверьте параметры построения');
    return r.ok;
  }
  async function repeat(source:DraftEntity[],layout:Layout){
    const param={op:'repeat' as const,sources:source.map(e=>e.id),layout};
    const r=await app.execute({id:'draft.batch',payload:{sheetId,add:[],remove:[],param}});
    if(r.ok)finish();else warn(r.error?.message??'Проверьте параметры массива');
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
  function constrain(e:DraftEntity,kind:'horizontal'|'vertical'|'parallel'|'perpendicular'|'equal',ref?:DraftEntity){
    const oriented=orient(e,kind,ref);
    if(!persist||e.type!=='line'||ref&&ref.type!=='line')return void commit(oriented,e.id);
    const ids=ref?[ref.id,e.id]:[e.id];
    const param={op:'solve' as const,rules:[...rules,{kind,ids}],seed:{id:e.id,points:oriented.points}};
    void app.execute({id:'draft.batch',payload:{sheetId,add:[],remove:[],param}}).then(r=>{
      if(r.ok)finish();else warn(r.error?.message??'Проверьте ограничения');
    });
  }
  function pick(op:EditOp,p:Point,e?:DraftEntity) {
    if(!e)throw Error('Укажите объект на чертеже');
    if(op==='split')return void batch(split(e,p),[e.id]);
    if(op==='horizontal'||op==='vertical')return constrain(e,op);
    if(op==='chamfer'||op==='fillet'){
      if(op==='fillet'&&(e.type==='rectangle'||selected&&selected.id!==e.id&&isLinear(e)&&isLinear(selected)))
        return void buildPlan({kind:'round',sides:e.type==='rectangle'?[e]:[e,selected!],point:p,radius:gap},'Скругление');
      if(e.type==='rectangle')return void batch(corner(e,undefined,p,gap,op==='fillet'),[e.id]);
      if(!isLinear(e))throw Error('Укажите отрезок или прямоугольник');
      if(selected&&e.id!==selected.id)return void batch(corner(e,selected,p,gap,op==='fillet'),[e.id,selected.id]);
    }
    if(op==='parallel'||op==='perpendicular'||op==='equal'){
      if(!isLinear(e))throw Error('Укажите отрезок');
      if(selected&&e.id!==selected.id)return constrain(e,op,selected);
    }
    select(e.id);
  }
  function array(source:DraftEntity[],intervals:string,link=false){
    try{
      const {add,copySources}=gridCopies(source,values,intervals);
      void batch(add,[],false,copySources,link);
    }
    catch(e){warn((e as Error).message);}
  }
  return {values,set,pick,apply,batch,array,last,buildPlan,changePlan,repeat,persist,bind};
}
