import {useLayoutEffect,useRef,useState} from 'react';
import {meshLabel,meshSource,orientedEntries,type MeshSource} from './FusionMeshExport';
import {binaryStl,stlBaseName,millimetres} from './binaryStl';
import type {StepExchange} from '../../contracts/importedBody';
import {objFile} from '../exchange/objFile';
import './meshExport.css';

export function MeshExportDialog({source,close,step}:{source:MeshSource;close:()=>void;step?:StepExchange}){
  const ref=useRef<HTMLDialogElement>(null);
  const [name,setName]=useState(()=>stlBaseName(source.part.title)||'Деталь');
  const [choice,setChoice]=useState('');
  const [format,setFormat]=useState<'stl'|'obj'|'step'>('stl');
  const stepReady=!!step&&source.part.units==='mm';
  const [error,setError]=useState('');
  const selected=choice?source.entries.filter(item=>item.mesh.meshId===choice):source.entries;
  const bounds=selected.map(item=>item.mesh.objectBounds??source.model.bounds);
  const span=(lo:'minX'|'minY'|'minZ',hi:'maxX'|'maxY'|'maxZ')=>{
    const size=Math.max(...bounds.map(b=>b[hi]))-Math.min(...bounds.map(b=>b[lo]));
    return (size*millimetres[source.part.units]).toLocaleString('ru',{maximumFractionDigits:3});
  };
  const dimensions=[span('minX','maxX'),span('minY','maxY'),span('minZ','maxZ')].join(' × ');
  const filename=stlBaseName(name);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      }
    };
    window.addEventListener('keydown',escape,true);
    return()=>{window.removeEventListener('keydown',escape,true);dialog.close();};
  },[close]);

  const download=()=>{
    if(!filename||!selected.length)return;
    const current=meshSource();
    if(current?.part!==source.part||current.model!==source.model||
      current.entries.some((item,i)=>source.entries[i]?.mesh!==item.mesh)||
      current.entries.length!==source.entries.length){
      setError('Модель изменилась. Снова откройте экспорт.');
      return;
    }
    try{
      const oriented=orientedEntries(selected,source.part);
      const file=format==='step'?new Blob([new Uint8Array(step!.exportStep(source.part,selected.map(e=>e.mesh.meshId)))],{type:'model/step'}):
        format==='obj'?objFile(oriented,source.part.units):binaryStl(oriented.map(item=>item.mesh),source.part.units);
      const url=URL.createObjectURL(file);
      const link=document.createElement('a');
      link.href=url;
      link.download=filename+'.'+format;
      try{link.click();}finally{window.setTimeout(()=>URL.revokeObjectURL(url),10000);}
      close();
    }catch(err){setError(err instanceof Error?err.message:'Не удалось подготовить файл');}
  };

  return <dialog className="live-mesh-export" aria-label={meshLabel} ref={ref} onCancel={close}>
    <form onSubmit={event=>{event.preventDefault();download();}}>
      <header>Экспорт 3D</header>
      <div role="group" aria-label="Формат" className="body-formats">
        {(['stl','obj','step'] as const).map(f=><button type="button" key={f} disabled={f==='step'&&!stepReady}
          aria-pressed={format===f} onClick={()=>{setFormat(f);setError('');}}>{f.toUpperCase()}</button>)}
      </div>
      {!stepReady&&<p>STEP доступен для деталей в миллиметрах.</p>}
      <label>Тела
        <select value={choice} onChange={event=>{setChoice(event.target.value);setError('');}}>
          <option value="">Все видимые ({source.entries.length})</option>
          {source.entries.map(({mesh,name},i)=><option key={mesh.meshId} value={mesh.meshId}>{i+1}. {name}</option>)}
        </select>
      </label>
      <label>Имя файла
        <span><input value={name} onChange={event=>setName(event.target.value)} maxLength={128}
          aria-label="Имя файла" autoComplete="off"/><small>.{format}</small></span>
      </label>
      <p>{format==='step'?'Тела STEP':format==='stl'?'Двоичный STL':'Сетка OBJ'} · {dimensions} мм</p>
      <p>Для сохранения истории и параметров сохраните сам проект.</p>
      {selected.length>1&&<p>Сохраняется взаимное положение тел. Для единой оболочки сначала объедините фигуры.</p>}
      {error&&<p role="alert">{error}</p>}
      <footer>
        <button type="button" onClick={close}>Отмена</button>
        <button type="submit" disabled={!filename||!selected.length}>Скачать {format.toUpperCase()}</button>
      </footer>
    </form>
  </dialog>;
}
