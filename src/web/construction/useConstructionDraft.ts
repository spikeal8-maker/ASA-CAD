import {useMemo} from 'react';
import {construct,type Construction} from '../../contracts/construction';
import type {CadPartDocument,CadSketch} from '../../contracts/document';
import type {CadRenderModel} from '../../contracts/render';
import {modelTools} from '../../contracts/construction/model';
import {shellTopology} from '../../contracts/construction/seam';
import {checkImage} from './ImageMesh';
import {Values} from '../../contracts/construction/geometry';
import {jointFields} from '../../contracts/construction/metalJoints';
import {objectsOf} from '../../contracts/objects';

export const errorText=(e:unknown)=>e instanceof Error?e.message:'Проверьте параметры';

export function useConstructionDraft(key:string,raw:string[],model:CadRenderModel|null|undefined,
  sketch:Readonly<CadSketch>|null,stock:string,partner:string,part:CadPartDocument,mate?:Construction[],selected?:Construction){
  return useMemo(()=>{
    try{
      if(Object.hasOwn(modelTools,key)&&!model)throw Error('Покажите тело и дождитесь перестроения');
      let values=raw;
      if(partner&&key==='joinBend'){
        const objects=objectsOf(part);
        const a=objects?.find(o=>o.id===stock),b=objects?.find(o=>o.id===partner);
        if(!a||!b||a===b)throw Error('Выберите полку XY и полку YZ с одинаковой шириной.');
        const fields=new Values(raw);
        values=jointFields(a,b,fields.pos(3),fields.n(7));
      }
      const geometry=construct(key,values,model);
      const shell=mate&&geometry.surface?shellTopology([{tool:key,values},...mate],selected):undefined;
      if(shell)geometry.surface!.seams=shell.joins.map(j=>j.points);
      if(geometry.image)checkImage(geometry.image,part,sketch,model);
      return {geometry,values,shell};}catch(e){return {message:errorText(e)};}
  },[key,raw,model,sketch,stock,partner,part,mate,selected]);
}
