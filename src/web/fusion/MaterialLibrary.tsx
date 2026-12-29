import type {PartMaterial} from '../../contracts/partMaterial';
import type {EditOptions} from './SelectionApply';

const standard=[['Сталь',7.85],['Алюминий',2.7],['Медь',8.96],['Латунь',8.5],['Пластик ABS',1.04],['Пластик PLA',1.24]] as const;
export function materialChoices(library:PartMaterial[]){
  const rows=new Map<string,number>(standard);
  for(const {name,density} of library)rows.set(name,density);
  return [...rows];
}

type Props={value:EditOptions;update:(changes:Partial<EditOptions>)=>void};
export function MaterialLibrary({value:v,update}:Props){
  const rows=v.library??[];
  function change(index:number,fields:Partial<PartMaterial>){
    const material={...rows[index],...fields};
    const assigned=rows[index].name===v.material?.name&&rows[index].density===v.material.density;
    update({library:rows.map((row,i)=>i===index?material:row),...assigned&&{material}});
  }
  return <>
    <strong>Библиотека проекта · {rows.length} из 64</strong>
    <p>Плотность в г/см³. Материалы доступны в команде «Физический материал» этой детали.</p>
    {rows.map((m,i)=><div key={i}>
      <label>Название {i+1}<input required maxLength={96} value={m.name} onChange={e=>change(i,{name:e.target.value})}/></label>
      <label>Плотность {i+1}<input type="number" step="any" min={0} required max={1000} value={m.density||''}
        onChange={e=>change(i,{density:e.target.valueAsNumber})}/></label>
      <button type="button" onClick={()=>update({material:m})}>Назначить детали</button>
      <button type="button" onClick={()=>update({library:rows.filter((_,k)=>i!==k)})}>Изъять из списка</button>
    </div>)}
    <button type="button" disabled={rows.length>=64}
      onClick={()=>update({library:[...rows,{name:'Материал '+(rows.length+1),density:1}]})}>Добавить материал</button>
    <p>На детали · {v.material?v.material.name+' · '+v.material.density+' г/см³':'не назначен'}</p>
  </>;
}

type Plane=Pick<EditOptions,'axis'|'offset'>;
export function PlaneEditor({value:v,update,units,sketch}:{value:Plane;update:(p:Partial<Plane>)=>void;units:string;sketch?:boolean}){
  return <>
    <label>Плоскость<select value={v.axis} onChange={e=>update({axis:Number(e.target.value) as 0|1|2})}>
      <option value="0">YZ</option><option value="1">XZ</option><option value="2">XY</option>
    </select></label>
    <label>Смещение от центра по {'XYZ'[v.axis]}, {units}
      <input type="number" step="any" required value={Number.isFinite(v.offset)?v.offset:''}
        onChange={e=>update({offset:e.target.valueAsNumber})}/>
    </label>
    <p>{sketch?'На плоскости появится редактируемый контур текущего сечения.':'Обе части сохранятся отдельными телами.'}</p>
  </>;
}
