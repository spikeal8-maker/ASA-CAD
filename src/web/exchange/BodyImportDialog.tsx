import {useLayoutEffect,useRef,useState} from 'react';
import {importBodies,placeBodies,readBodyFile,type BodyFile} from '../../application/BodyImport';
import type {CadApplication} from '../../contracts/application';
import type {CadPartDocument} from '../../contracts/document';
import type {StepExchange} from '../../contracts/importedBody';
import './bodyImport.css';

export type ImportTarget={
  app:CadApplication;part:Readonly<CadPartDocument>;snapshot:string;step?:StepExchange;
};
type Row={name:string;data?:BodyFile;error?:string};
const describe=(error:unknown)=>error instanceof Error?error.message:'Не удалось прочитать модель';
function info({bodies,bounds:b}:BodyFile){
  const size=[b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ].map(n=>+n.toFixed(3)).join(' × ');
  return (bodies.length>1?'Тел '+bodies.length+' · ':'')+size+' мм';
}

export function BodyImportDialog({target,close,fit}:{target:ImportTarget;close():void;fit():void}){
  const ref=useRef<HTMLDialogElement>(null);
  const generation=useRef(0);
  const [rows,setRows]=useState<Row[]>([]);
  const [progress,setProgress]=useState('');
  const [error,setError]=useState('');
  const [grid,setGrid]=useState(false);
  const [committing,setCommitting]=useState(false);
  const locked=useRef(false);
  const files=rows.flatMap(r=>r.data?[r.data]:[]);
  const bad=rows.length-files.length;
  const count=files.reduce((n,f)=>n+f.bodies.length,0);
  const busy=committing||!!progress;
  const ready=!!files.length&&!bad&&!busy;
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>{generation.current++;dialog.close();};
  },[]);

  async function inspect(list:File[]){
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
        const data=await readBodyFile(file,target.step,i);
        next.push({name:file.name,data});
      }catch(err){next.push({name:file.name,error:describe(err)});}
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
      <p>Нужны замкнутые тела. В детали до 600 объектов, до 8192 треугольников STL и OBJ, до 4 МиБ STEP (2 МиБ на файл). Материалы OBJ не загружаются.</p>
      {progress&&<p role="status">{progress}</p>}
      {!!rows.length&&<>
        <strong>Файлов {rows.length} · тел {count}{bad?' · ошибок '+bad:''}</strong>
        <ul>{rows.map(({name,data,error},i)=><li key={i}>
          <div><b>{name}</b>{data?<p>{info(data)}</p>:<p role="alert">{error}</p>}</div>
          <button type="button" aria-label={'Убрать '+name} disabled={busy}
            onClick={()=>{setError('');setRows(rows.filter((_,j)=>j!==i));}}>×</button>
        </li>)}</ul>
        {bad>0&&<button type="button" disabled={busy} onClick={()=>setRows(rows.filter(r=>r.data))}>Убрать файлы с ошибками</button>}
        <label><input type="checkbox" disabled={busy} checked={grid} onChange={e=>setGrid(e.target.checked)}/> Разложить файлы по сетке на плоскости XY</label>
        <p>{grid?'Взаимное расположение тел внутри файла сохранится.':'Сохраняются исходные координаты. Фигуры могут совпадать.'}</p>
      </>}
      {error&&<p role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={committing} onClick={close}>Отмена</button>
        <button type="submit" disabled={!ready}>{committing?'Построение…':'Добавить в деталь'}</button>
      </footer>
    </form>
  </dialog>;
}
