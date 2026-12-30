import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {simplifyMesh} from '../../application/MeshTolerance';
import {point,worldFacets} from '../../application/MeshOperations';
import type {V3} from '../../contracts/spatial';
import {PlaneEditor} from './MaterialLibrary';
import {applyMesh,type MeshInput} from './MeshApply';
import type {EditContext} from './SelectionContext';
import {patch,preselected} from './SelectionState';
import {nativeLabel} from './liveActions';

export function MeshDialog({context:c,close}:{context:EditContext;close:()=>void}){
  const node=useRef<HTMLDialogElement>(null);
  const {part,mode,choices}=c;
  const [selected,pick]=useState(()=>preselected(part,choices)?.[0]??choices[0]?.id);
  const item=choices.find(i=>i.id===selected);
  const stored=item?.shape?.source;
  const s=useMemo(()=>item&&mode!=='separate'?worldFacets(item):undefined,[item,mode]);
  const groups=[...new Set(s?.groups)].sort((a,b)=>a-b);
  const faces=s?s.indices.length/3:0;
  const [busy,working]=useState(false),[error,fail]=useState('');
  const [estimate,result]=useState('');
  const [changes,set]=useState<Partial<MeshInput>>({});
  const v:MeshInput={axis:2,offset:0,position:s?point(s.vertices,changes.index??0):[0,0,0],dims:[10,10,10],
    index:0,degrees:30,tolerance:0,target:Math.max(4,Math.floor(faces/2)),first:groups[0],second:groups[1],thickness:1,...changes};
  const title=nativeLabel(c.id);
  const update=(p:Partial<MeshInput>)=>{set({...changes,...p});fail('');result('');};
  useLayoutEffect(()=>{
    const dialog=node.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  useLayoutEffect(()=>{
    if(estimate||error)node.current?.querySelector('[role=status],[role=alert]')?.scrollIntoView({block:'nearest'});
  },[estimate,error]);
  const submit=async()=>{
    if(busy)return;
    working(true);fail('');
    try{
      await applyMesh(c,item,v);
      close();
      if(mode==='mergeGroups'||mode==='groupFaces')patch({groups:true});
    }catch(error){fail(error instanceof Error?error.message:'Не удалось применить операцию');working(false);}
  };
  const labels=(key:'position'|'dims')=>(key==='dims'?['Ширина','Длина','Высота']:['X','Y','Z']).map((label,i)=>
    <label key={label}>{label}, {part.units}<input type="number" step="any" required
      value={Number.isFinite(v[key][i])?v[key][i]:''} onChange={e=>{
        const values=[...v[key]] as V3;values[i]=e.target.valueAsNumber;
        update({[key]:values});
      }}/></label>);
  return <dialog ref={node} className="fusion-body-dialog" data-edit-selection={c.id} aria-label={title}
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
      <header>{title}</header>
      <div className="fb-fields"><fieldset disabled={busy}>
        {!c.add&&<label>Сетка<select aria-label="Сетка" value={selected}
          onChange={e=>{pick(e.target.value);set({});fail('');result('');}}>
          {choices.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
        </select></label>}
        {s&&<strong>Треугольников · {faces} Вершин · {s.vertices.length/3}</strong>}
        {mode==='base'&&<><p>Базовая сетка из 12 треугольников. Начало в центре основания.</p>{labels('position')}{labels('dims')}</>}
        {mode==='repair'&&<>
          <label>Исходный файл<input type="file" accept=".stl,.obj" required onChange={e=>update({file:e.target.files?.[0]})}/></label>
          <p>Удалятся повторы и вырожденные грани, согласуются направления нормалей и заполнятся треугольные разрывы.
            В проект добавятся только замкнутые оболочки.</p>
        </>}
        {mode==='separate'&&<p>Несвязные оболочки выбранной сетки станут отдельными телами.</p>}
        {mode==='reverseNormals'&&<p>{stored&&stored.format!=='step'&&stored.inward?
          'Нормали будут направлены наружу.':'Нормали будут направлены внутрь. Обратная сторона показана оранжевым.'}
          {' '}Направление сохраняется в STL и OBJ. Объём твёрдого тела останется прежним.</p>}
        {(mode==='meshCut'||mode==='section')&&<PlaneEditor units={part.units} value={v} update={update} sketch={mode==='section'}/>}
        {mode==='hollow'&&<>
          <label>Толщина стенки, {part.units}<input type="number" required min={0} step="any"
            value={v.thickness||''} onChange={e=>update({thickness:e.target.valueAsNumber})}/></label>
          <p>Внутренняя полость для выпуклой сетки с тремя опорными плоскостями в каждой вершине.</p>
        </>}
        {mode==='vertex'&&s&&<>
          <label>Номер вершины<input type="number" min={1} max={s.vertices.length/3} value={v.index+1||''}
            onChange={e=>{
              const index=e.target.valueAsNumber-1;
              update({index,position:point(s.vertices,index)});
            }} required/></label>
          {labels('position')}
        </>}
        {mode==='groupFaces'&&<label>Максимальный угол, °
          <input type="number" required min={0} max={180} step="any" value={Number.isFinite(v.degrees)?v.degrees:''}
            onChange={e=>update({degrees:e.target.valueAsNumber})}/></label>}
        {mode==='mergeGroups'&&(groups.length<2?<p>Сначала создайте хотя бы две группы граней.</p>:
          (['first','second'] as const).map(key=><label key={key}>{key==='first'?'Основная группа':'Присоединить группу'}
            <select value={v[key]} onChange={e=>update({[key]:Number(e.target.value)})}>
              {groups.map(n=><option key={n}>{n}</option>)}
            </select></label>))}
        {mode==='remesh'&&<p>Каждый треугольник будет разбит на четыре. Итоговое число граней · {faces*4}.</p>}
        {mode==='reduce'&&<>
          <label>Цель, треугольников<input type="number" min={4} max={faces-1} required value={v.target||''}
            onChange={e=>update({target:e.target.valueAsNumber})}/></label>
          <label>Допуск, {part.units}<input type="number" min={0} required step="any"
            value={Number.isFinite(v.tolerance)?v.tolerance:''} onChange={e=>update({tolerance:e.target.valueAsNumber})}/></label>
          <p>0 — только плоские участки. При положительном допуске сокращаются и криволинейные участки.
            Смещение исходных вершин ограничено допуском. Цель может быть недостижима.</p>
          <button type="button" onClick={()=>{
            fail('');result('');
            try{
              const n=simplifyMesh(s!,v.target,v.tolerance).indices.length/3;
              result('Треугольников: '+faces+' → '+n+(n>v.target?' · предел допуска':'')+' · замкнута');
            }catch(e){fail(e instanceof Error?e.message:String(e));}
          }}>Рассчитать</button>
          {estimate&&<p role="status">{estimate}</p>}
        </>}
        {error&&<p role="alert">{error}</p>}
      </fieldset></div>
      <footer>
        <button type="submit" disabled={busy||mode==='mergeGroups'&&groups.length<2}>Применить</button>
        <button type="button" disabled={busy} onClick={close}>Отмена</button>
      </footer>
    </form>
  </dialog>;
}
