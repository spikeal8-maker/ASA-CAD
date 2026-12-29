import {useLayoutEffect,useMemo,useState} from 'react';
import {allKinds,body,extents,matchesName,type Kind,type Target} from './SelectionGeometry';
import {meshSource} from './FusionMeshExport';
import {closeQuery,commit,patch,priority,scene,snapshot,type Query} from './SelectionState';
import {validVolume,type Volume} from './SelectionVolume';

const titles={name:'Выбрать по имени',size:'Выбрать тела по размеру',boundary:'Выбрать по границе',
  region:'Исходная грань и граница',filters:'Фильтры выбора'};
export const kindLabels={body:'Тела',face:'Грани',edge:'Рёбра'};

export function SelectionQuery({query}: {query:Query}){
  const state=snapshot(),api=scene()!;
  const rows=useMemo(()=>{
    const names=new Map(meshSource()?.entries.map(e=>[e.mesh.meshId,e.name]));
    return api.records.map(({source},i)=>({source,box:extents(source),name:names.get(source.meshId)??'Тело '+(i+1)}));
  },[api]);
  const anchor=rows.find(r=>r.source.meshId===state.anchor)??rows[0];
  const [values,set]=useState({
    keyword:'',min:0,max:Math.ceil(Math.max(...rows.map(r=>r.box.diagonal))),kinds:state.kinds,
    shape:'box' as Volume['shape'],outside:false,crossing:false,
    x:Math.ceil(anchor.box.x),y:Math.ceil(anchor.box.y),z:Math.ceil(anchor.box.z),radius:Math.ceil(anchor.box.diagonal/2),
  });
  const update=(patch:Partial<typeof values>)=>set({...values,...patch});
  const center=useMemo(()=>query==='boundary'?api.center(anchor.source):anchor.box.center,[anchor,api,query]);
  const {keyword,min,max,kinds,shape,outside,crossing}=values;
  const {seed,barriers,pickSeed}=state;
  const queryResult=useMemo(()=>{
    if(query==='filters'||query==='region')return null;
    const volume:Volume|undefined=query==='boundary'?{...values,center}:undefined;
    const error=query==='size'&&(!Number.isFinite(min+max)||min<0||max<min)?'Проверьте диапазон размеров':
      volume&&!validVolume(volume)?'Размеры должны быть больше нуля':'';
    const targets:Target[]=error?[]:rows.filter(({source,box,name})=>query==='name'?matchesName(name,keyword):
      query==='size'?box.diagonal>=min&&box.diagonal<=max:api.within(source,volume!)).map(row=>body(row.source));
    return {targets,error,volume:error?undefined:volume};
  },[query,values,rows,center,api]);
  useLayoutEffect(()=>{
    if(queryResult)patch({preview:queryResult.targets,volume:queryResult.volume});
  },[queryResult]);
  const result=queryResult?.targets??state.preview??[];
  const valid=query==='filters'?kinds.length>0:!!result.length;
  const apply=()=>{
    if(!valid)return;
    if(query==='filters')priority(kinds.length===allKinds.length?allKinds:kinds);
    else commit(result,state.append?'add':'replace');
  };
  function number(id:'min'|'max'|'x'|'y'|'z'|'radius',label:string){
    return <label>{label}<input type="number" step="any" min={0} inputMode="decimal" aria-label={label}
      value={Number.isFinite(values[id])?values[id]:''} onChange={e=>update({[id]:e.currentTarget.valueAsNumber})}/></label>;
  }
  function toggle(kind:Kind){
    return <label key={kind}><input type="checkbox" checked={kinds.includes(kind)}
      onChange={e=>update({kinds:e.target.checked?[...kinds,kind]:kinds.filter(k=>k!==kind)})}/>{kindLabels[kind]}</label>;
  }
  return <form className="fusion-selection-query" role="dialog" aria-label={titles[query]}
    onSubmit={e=>{e.preventDefault();apply();}} onKeyDown={e=>e.stopPropagation()}>
    <header>{titles[query]}</header>
    <div>
      {query==='name'&&<input type="search" autoFocus aria-label="Имя тела" placeholder="Часть имени тела"
        value={keyword} onChange={e=>update({keyword:e.target.value})}/>}
      {query==='filters'&&allKinds.map(toggle)}
      {query==='size'&&<>
        <small>Диагональ габаритной рамки, мм</small>
        {number('min','От')}{number('max','До')}
      </>}
      {query==='boundary'&&<>
        <label>Центр<select aria-label="Центр границы" value={anchor.source.meshId}
          onChange={e=>patch({anchor:e.target.value})}>
          {rows.map(({source,name},i)=><option key={source.meshId} value={source.meshId}>{i+1}. {name}</option>)}
        </select></label>
        <label>Форма<select aria-label="Форма границы" value={shape}
          onChange={e=>update({shape:e.target.value as Volume['shape']})}>
          <option value="box">Параллелепипед</option><option value="cylinder">Цилиндр</option>
          <option value="sphere">Сфера</option>
        </select></label>
        {shape!=='sphere'&&number('x','X, мм')}
        {shape==='box'?<>{number('y','Y, мм')}{number('z','Z, мм')}</>:number('radius','Радиус, мм')}
        <label>Выбрать<select aria-label="Положение" value={outside?'out':'in'} onChange={e=>update({outside:e.target.value==='out'})}>
          <option value="in">Внутри</option><option value="out">Снаружи</option>
        </select></label>
        <label><input type="checkbox" checked={crossing} onChange={e=>update({crossing:e.target.checked})}/>Включить пересечённые</label>
      </>}
      {query==='region'&&<>
        <button type="button" aria-pressed={!pickSeed} onClick={()=>patch({pickSeed:false})}>Граница · {barriers.length}</button>
        <button type="button" aria-pressed={pickSeed} onClick={()=>patch({pickSeed:true})}>Исходная грань {seed?'✓':''}</button>
        <small>{pickSeed?'Выберите грань внутри границы':'Укажите на модели грани или рёбра границы'}</small>
        {seed&&barriers.length>0&&!result.length&&<small>Выберите другую грань на том же теле</small>}
      </>}
      {queryResult?.error&&<small role="alert">{queryResult.error}</small>}
      {query!=='filters'&&<output aria-live="polite">Выбрано · {result.length}</output>}
    </div>
    <footer><button type="submit" disabled={!valid}>ОК</button><button type="button" onClick={closeQuery}>Отмена</button></footer>
  </form>;
}
