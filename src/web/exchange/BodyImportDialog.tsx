import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {importBodies,importEstimate,placeBodies,readBodyFile,type BodyFile} from '../../application/BodyImport';
import {maxReadFaces} from '../../application/MeshReader';
import type {CadApplication} from '../../contracts/application';
import type {CadPartDocument} from '../../contracts/document';
import {maxFaces,maxStepBytes,type StepExchange} from '../../contracts/importedBody';
import './bodyImport.css';

export type ImportTarget={
  app:CadApplication;part:Readonly<CadPartDocument>;snapshot:string;step?:StepExchange;
};
type Row={file:File;data?:BodyFile;error?:string};
const describe=(error:unknown)=>error instanceof Error?error.message:'Не удалось прочитать модель';
function info({bodies,bounds:b,triangles:t}:BodyFile){
  const size=[b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ].map(n=>+n.toFixed(3)).join(' × ');
  return (bodies.length>1?'Тел '+bodies.length+' · ':'')+size+' мм'+
    (t?' · Треугольники '+t.before+(t.before===t.after?'':' → '+t.after):'');
}

export function BodyImportDialog({target,close,fit}:{target:ImportTarget;close():void;fit():void}){
  const ref=useRef<HTMLDialogElement>(null);
  const generation=useRef(0);
  const [rows,setRows]=useState<Row[]>([]);
  const [progress,setProgress]=useState('');
  const [error,setError]=useState('');
  const [grid,setGrid]=useState(false);
  const [reduce,setReduce]=useState(0);
  const [tolerance,setTolerance]=useState(0);
  const [committing,setCommitting]=useState(false);
  const locked=useRef(false);
  const files=useMemo(()=>rows.flatMap(r=>r.data?[r.data]:[]),[rows]);
  const bad=rows.length-files.length;
  const count=files.reduce((n,f)=>n+f.bodies.length,0);
  const busy=committing||!!progress;
  const check=useMemo(()=>{
    if(!files.length||bad)return;
    try{return {size:importEstimate(target.part,target.snapshot,placeBodies(files,grid)).size};}
    catch(e){return {error:describe(e)};}
  },[files,grid,bad,target]);
  const ready=!!check?.size&&!busy;
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>{generation.current++;dialog.close();};
  },[]);

  async function inspect(list:File[],goal=reduce,mm=tolerance){
    if(!list.length||busy)return;
    const id=++generation.current;
    setError('');
    setRows([]);
    if(list.length>600||list.reduce((n,f)=>n+f.size,0)>32*1024*1024){
      setError('За один раз выберите до 600 файлов общим размером до 32 МиБ');
      return;
    }
    const next:Row[]=[];
    for(const [i,file] of list.entries()){
      if(id!==generation.current)return;
      setProgress('Чтение '+(i+1)+' из '+list.length+' · '+file.name);
      try{
        const data=await readBodyFile(file,target.step,i,false,goal||undefined,goal?mm:0);
        next.push({file,data});
      }catch(err){next.push({file,error:describe(err)});}
    }
    if(id===generation.current){setProgress('');setRows(next);}
  }
  async function submit(){
    if(!ready||locked.current)return;
    locked.current=true;
    setCommitting(true);
    setError('');
    try{
      await importBodies(target.app,target.part,target.snapshot,placeBodies(files,grid));
      close();
      fit();
    }catch(err){setError(describe(err));}
    finally{locked.current=false;setCommitting(false);}
  }
  return <dialog className="body-import" aria-label="Импорт 3D" ref={ref}
    onCancel={event=>{event.preventDefault();if(!locked.current)close();}}>
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
      <header>Импорт 3D</header>
      <p>Добавьте модели к текущей детали. Отменить весь импорт можно одним действием.</p>
      <label className="body-import-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{
        e.preventDefault();void inspect(Array.from(e.dataTransfer.files));
      }}>
        <b>Выберите или перетащите файлы</b>
        <span>STL, OBJ в миллиметрах · STEP, STP</span>
        <input type="file" aria-label="Выберите 3D-файлы" accept=".stl,.obj,.step,.stp" multiple disabled={busy}
          onChange={e=>{void inspect(Array.from(e.target.files??[]));e.target.value='';}}/>
      </label>
      <label>Упрощение STL и OBJ<select disabled={busy} value={reduce} onChange={e=>{
        const v=+e.target.value;setReduce(v);void inspect(rows.map(r=>r.file),v);
      }}>
        <option value="0">Сохранить грани</option>
        {[maxFaces,4096,1024,256,4].map(n=><option key={n} value={n}>{n===4?'До минимума':'Цель · '+n}</option>)}
      </select></label>
      {!!reduce&&<>
        <label>Допуск смещения<select value={tolerance} disabled={busy} onChange={e=>{
          const v=+e.target.value;setTolerance(v);void inspect(rows.map(r=>r.file),reduce,v);
        }}>
          <option value="0">Только плоскости</option>
          {[.01,.05,.1,.25,.5,1].map(n=><option key={n} value={n}>{n} мм</option>)}
        </select></label>
        <p>До {maxReadFaces} треугольников на входе. Фактическое число граней может быть выше цели.
          {!!tolerance&&' Форма может измениться в пределах допуска. Проверяются замкнутость и объём (до 1 %).'}</p>
      </>}
      <p>До 600 замкнутых тел, {maxFaces} треугольников STL и OBJ в детали, до {maxStepBytes/1048576} МиБ на файл STEP. Материалы OBJ не загружаются.</p>
      {progress&&<p role="status">{progress}</p>}
      {!!rows.length&&<>
        <strong>Файлов {rows.length} · тел {count}{bad?' · ошибок '+bad:''}</strong>
        <ul>{rows.map(({file:{name},data,error},i)=><li key={i}>
          <div><b>{name}</b>{data?<p>{info(data)}</p>:<p role="alert">{error}</p>}</div>
          <button type="button" aria-label={'Убрать '+name} disabled={busy}
            onClick={()=>{setError('');setRows(rows.filter((_,j)=>j!==i));}}>×</button>
        </li>)}</ul>
        {bad>0&&<button type="button" disabled={busy} onClick={()=>setRows(rows.filter(r=>r.data))}>Убрать файлы с ошибками</button>}
        <label><input type="checkbox" disabled={busy} checked={grid} onChange={e=>setGrid(e.target.checked)}/> Разложить файлы по сетке на плоскости XY</label>
        <p>{grid?'Взаимное расположение тел внутри файла сохранится.':'Сохраняются исходные координаты. Фигуры могут совпадать.'}</p>
        {check?.size&&<p>Оценка размера проекта · {check.size<1048576?Math.ceil(check.size/1024)+' КиБ':
          (check.size/1048576).toLocaleString('ru-RU',{maximumFractionDigits:2})+' МиБ'} из 8 МиБ</p>}
        {check?.error&&<p role="alert">{check.error}</p>}
      </>}
      {error&&<p role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={committing} onClick={close}>Отмена</button>
        <button type="submit" disabled={!ready}>{committing?'Построение…':'Добавить в деталь'}</button>
      </footer>
    </form>
  </dialog>;
}
