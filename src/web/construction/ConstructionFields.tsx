import React from 'react';
import {images} from '../../contracts/construction/images';
import {formats} from '../../contracts/construction/files';
import {ImageField} from './ImageField';
import type {Geometry,Tool,FieldKind} from '../../contracts/construction/geometry';
import type {Construction} from '../../contracts/construction';
import {pickMode} from './values';

const presets:Partial<Record<FieldKind,string[]>>={
  plane:['0 0 0; 0 0 1','0 0 0; 0 -1 0','0 0 0; 1 0 0'],
  direction:['1 0 0','0 1 0','0 0 1'],
};
export const hints:Partial<Record<FieldKind,string>>={
  point:'X Y Z',direction:'X Y Z',plane:'Точка XYZ и нормаль XYZ через ;',line:'Начало XYZ и конец XYZ через ;',
  path:'Точки XYZ через ;',circle:'Центр XYZ и точка XYZ через ;',vertex:'Укажите ребро рядом с вершиной',
};
const errorText=(e:unknown)=>e instanceof Error?e.message:'Проверьте параметры';

type Props={
  tool:string;def:Tool;raw:string[];draft:{geometry?:Geometry;values?:string[]};
  profiles:{name:string;value:string}[];options:{item:Construction;value:string}[][];
  update(i:number,s:string):void;lock(b:boolean):void;warn(s:string):void;
  canPick:boolean;busy:boolean;target?:number;partner:string;begin(i:number):void;
};
export function ConstructionFields({tool:key,def,raw,draft,profiles,options,update,lock,warn,canPick,busy,target,partner,begin}:Props){
  return <>
      {def.fields.map(([label,kind,example],i)=>{
        if(i===0&&Object.hasOwn(images,key))return <ImageField key="image" value={raw[0]} busy={busy} lock={lock} update={v=>update(0,v)} warn={warn}/>;
        if(i===0&&formats[key])return <div key="file">
          <label htmlFor="construction-input">{formats[key].replaceAll(',',' · ')} · до 512 КБ</label>
          <input type="file" id="construction-input" accept={formats[key]} onChange={async e=>{
            const file=e.target.files?.[0];if(!file)return;
            lock(true);warn('');
            try{const {readLines}=await import('./readLines');update(0,await readLines(key,file));}
            catch(err){update(0,'');warn(errorText(err));}finally{lock(false);}
          }}/>
          <small>{draft.geometry?'Контуров — '+draft.geometry.paths.length:'Выберите файл'}. Кривые переводятся в ломаные.</small>
        </div>;
        const id='datum-field-'+i;
        if(partner&&key==='joinBend'&&i!==3&&i!==7)
          return <small key={id}>{label} · {draft.values?.[i]??'—'}</small>;
        const props={id,value:raw[i],onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>update(i,e.target.value),placeholder:example};
        return <div key={id}><label htmlFor={id}>{label}</label>
          <div className="construct-input">
            {kind==='path'||key==='table'&&kind==='text'?<textarea {...props} rows={2}/>:
              <input {...props} inputMode={kind==='number'?'decimal':'text'}/>}
            {canPick&&hints[kind]&&<button type="button" aria-pressed={target===i}
              onClick={()=>{begin(i);}}>{target===i?'Отмена':pickMode(kind)==='edge'?'Ребро':'Грань'}</button>}
            {(presets[kind]||options[i]?.length>0||(kind==='path'&&profiles.length>0))&&<select aria-label={'Источник · '+label} value="" onChange={e=>{
              if(e.target.value)update(i,e.target.value);
            }}>
              <option value="">Из…</option>
              {presets[kind]?.map((s,j)=><option value={s} key={s}>{(kind==='plane'?['XY','XZ','YZ']:['X','Y','Z'])[j]}</option>)}
              {kind==='path'&&profiles.map(({name,value},k)=><option key={k} value={value}>{name}</option>)}
              {options[i].map(({item,value})=><option key={item.id} value={value}>{item.name}</option>)}
            </select>}
          </div>
          {hints[kind]&&<small>{hints[kind]}</small>}
        </div>;
      })}
      {key==='imported'&&<input type="file" accept=".txt,.xyz" aria-label="Загрузить координаты" onChange={async e=>{
        const file=e.target.files?.[0];if(!file)return;
        if(file.size>8192)return warn('Файл больше 8 КБ');
        update(0,(await file.text()).trim());
      }}/>}
  </>;
}
