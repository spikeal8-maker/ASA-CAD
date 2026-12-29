import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {partColor} from '../../contracts/partColor';
import {libraryOf,materialOf} from '../../contracts/partMaterial';
import {MaterialLibrary,materialChoices,PlaneEditor} from './MaterialLibrary';
import type {EditContext} from './SelectionContext';
import {applyEdit,type EditOptions} from './SelectionApply';
import {modelPaths} from './SelectionPath';
import {guideOf} from '../../contracts/patternGuide';
import {preselected,selectedFor} from './SelectionState';
import {nativeLabel} from './liveActions';
import {meshSource} from './FusionMeshExport';
import './fusionBodyTools.css';

export function SelectionEditDialog({context:c,close}:{context:EditContext;close:()=>void}){
  const node=useRef<HTMLDialogElement>(null);
  const {part,mode,combined,choices,excluded}=c;
  const materials=useMemo(()=>materialChoices(libraryOf(part)),[part]);
  const [ids,pick]=useState(()=>new Set(preselected(part,choices)??[]));
  const [busy,working]=useState(false),[error,fail]=useState('');
  const [v,set]=useState<EditOptions>(()=>{
    const first=choices.find(i=>ids.has(i.id))??choices[0];
    return {color:c.all?partColor(part)??'#b4b8c0':first?.color??'#b4b8c0',material:materialOf(part)??null,
      operation:'union',restore:!!excluded.length&&!choices.length,target:first?.id??'',axis:2,offset:0,
      library:mode==='library'?libraryOf(part):undefined,
      primitive:'box',factor:mode==='smooth'?.12:2,count:3,reverse:false};
  });
  const paths=useMemo(()=>mode==='path'?modelPaths(meshSource()?.entries??[]):[],[mode]);
  const edge=selectedFor(part).find(p=>p.kind==='edge');
  const currentPath=v.path??paths.find(p=>p.meshId===edge?.meshId&&edge.kind==='edge'&&p.segment===edge.segmentIndex)??paths[0];
  const rows=v.restore?excluded:choices;
  const title=nativeLabel(c.id);
  const update=(patch:Partial<EditOptions>)=>{set({...v,...patch});fail('');};
  const valid=(c.all&&mode!=='removeFeatures')||ids.size>=(combined?2:1);
  const submit=async()=>{
    if(!valid||busy)return;
    working(true);fail('');
    try{
      const changed=await applyEdit(c,ids,{...v,path:currentPath});
      if(!changed)throw Error('Документ был заменён');
      close();
    }catch(error){fail(error instanceof Error?error.message:'Не удалось применить операцию');working(false);}
  };
  useLayoutEffect(()=>{
    const dialog=node.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const material=v.material;
  const choose=(patch:{name?:string;density?:number})=>update({material:{name:'',density:1,...material,...patch}});
  return <dialog ref={node} className="fusion-body-dialog" data-edit-selection={c.id} aria-label={title}
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
      <header>{title}</header>
      <div className="fb-fields"><fieldset disabled={busy}>
        {mode==='removeFeatures'&&<>
          <strong>Операции построения</strong>
          <div className="fb-seeds">{part.features.slice(1).map(f=><label key={f.id} className="fb-check">
            <input aria-label={f.name} type="checkbox" checked={ids.has(f.id)} onChange={e=>{
              const next=new Set(ids);
              if(e.target.checked)next.add(f.id);else next.delete(f.id);
              pick(next);fail('');
            }}/>{f.name}
          </label>)}</div>
          <p>Эскизы сохранятся. Если есть зависимые операции, выберите их вместе.</p>
        </>}
        {excluded.length>0&&<label className="fb-check">
          <input type="checkbox" checked={v.restore} onChange={e=>{pick(new Set());update({restore:e.target.checked});}}/>
          Восстановить исключённые тела
        </label>}
        {!c.all&&<>
          <strong>{v.restore?'Исключённые тела':'Исходные тела'} · {ids.size} из {rows.length}</strong>
          <div className="fb-seeds">
            {rows.map(item=><label key={item.id} className="fb-check">
              <input aria-label={item.name} type="checkbox" checked={ids.has(item.id)} onChange={e=>{
                const next=new Set(ids);
                if(e.target.checked)next.add(item.id);else next.delete(item.id);
                if(!next.has(v.target))update({target:[...next][0]??''});
                pick(next);fail('');
              }}/><i style={{background:item.color}}/>{item.name}
            </label>)}
          </div>
        </>}
        {combined&&<>
          <label>Операция<select value={v.operation} onChange={e=>update({operation:e.target.value as EditOptions['operation']})}>
            <option value="union">Объединение</option><option value="cut">Вырезание</option><option value="common">Пересечение</option>
          </select></label>
          {v.operation==='cut'&&<label>Целевое тело<select value={v.target} onChange={e=>update({target:e.target.value})}>
            {rows.filter(i=>ids.has(i.id)).map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
          </select></label>}
        </>}
        {mode==='library'&&<MaterialLibrary value={v} update={update}/>}
        {mode==='split'&&<PlaneEditor value={v} update={update} units={part.units}/>}
        {mode==='material'&&<>
          <label>Материал всей детали<select value={!material?'none':materials.findIndex(m=>m[0]===material.name&&m[1]===material.density)}
            onChange={e=>{
              const m=materials[Number(e.target.value)];
              update({material:m?{name:m[0],density:m[1]}:e.target.value==='none'?null:{name:'Свой материал',density:1}});
            }}>
            <option value="none">Не назначен</option>
            {materials.map(([name],index)=><option key={name} value={index}>{name}</option>)}
            <option value="-1">Свой материал</option>
          </select></label>
          {material&&<>
            <label>Название<input value={material.name} required maxLength={96} onChange={e=>choose({name:e.target.value})}/></label>
            <label>Плотность, г/см³<input value={material.density||''} required type="number" step="any" min={0} inputMode="decimal"
              onChange={e=>choose({density:e.target.valueAsNumber})}/></label>
            <p>Плотность используется для расчёта массы в измерениях модели. Значения из списка ориентировочные.</p>
          </>}
        </>}
        {mode==='color'&&<label>{c.all?'Цвет детали':'Цвет выбранных тел'}
          <input type="color" value={v.color} onChange={e=>update({color:e.target.value})}/>
        </label>}
        {mode==='replace'&&<label>Вписать в габариты<select value={v.primitive}
          onChange={e=>update({primitive:e.target.value as EditOptions['primitive']})}>
          <option value="box">Параллелепипед</option><option value="cylinder">Цилиндр</option>
          <option value="sphere">Эллипсоид</option>
        </select></label>}
        {(mode==='smooth'||mode==='meshScale')&&<label>{mode==='smooth'?'Коэффициент сглаживания':'Коэффициент масштаба'}
          <input type="number" min={0} step="any" required inputMode="decimal" value={Number.isFinite(v.factor)?v.factor:''}
            onChange={e=>update({factor:e.target.valueAsNumber})}/>
        </label>}
        {mode==='path'&&<>
          <label>Траектория<select value={paths.indexOf(currentPath)} onChange={e=>update({path:paths[Number(e.target.value)]})}>
            {paths.map((path,i)=><option value={i} key={i}>{path.label}</option>)}
          </select></label>
          <label>Количество<input type="number" min={2} max={64} required inputMode="numeric"
            value={v.count||''} onChange={e=>update({count:e.target.valueAsNumber})}/></label>
          <label className="fb-check"><input type="checkbox" checked={v.reverse}
            onChange={e=>update({reverse:e.target.checked})}/>Обратное направление</label>
          <label className="fb-check"><input type="checkbox" checked={v.linked!==false}
            onChange={e=>update({linked:e.target.checked})}/>Связанные копии</label>
          <p>{!currentPath?'Выберите видимое тело с рёбрами':v.linked===false?
            'Копии независимы.':guideOf(c.items.find(i=>i.id===currentPath.meshId),currentPath.points)?
            'Копии связаны с исходной фигурой и размером ребра.':
            'Копии следуют за исходной фигурой. Путь сохраняется по текущим координатам ребра.'}</p>
        </>}
        {mode==='tessellate'&&<p>Тело заменится треугольной сеткой по текущему разбиению. Исходную форму можно вернуть отменой.</p>}
        {mode==='convert'&&<p>Фасетное тело будет сохранено в STEP с плоскими гранями треугольников.</p>}
        {mode==='replace'&&<p>Исходная геометрия будет заменена выбранным примитивом.</p>}
        {error&&<p role="alert">{error}</p>}
      </fieldset></div>
      <footer>
        <button type="submit" disabled={!valid||busy||mode==='path'&&!currentPath}>{mode==='delete'?'Удалить':'Применить'}</button>
        <button type="button" disabled={busy} onClick={close}>Отмена</button>
      </footer>
    </form>
  </dialog>;
}
