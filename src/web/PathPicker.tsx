import {connections,type RouteChoice} from './pathModel';
import {modelPaths,type Path} from './fusion/SelectionPath';
import {meshSource} from './fusion/FusionMeshExport';
import {objectsOf} from '../contracts/objects';
import type {CadPartDocument} from '../contracts/document';
import type {RoutePiece} from '../contracts/patternRoute';
import './patternCoordinates.css';

export type PathInput={path?:Path;tail?:RoutePiece[];reverse:boolean;count:number;spacing?:number;linked?:boolean};
type Props={value:PathInput;paths:Path[];curves:RouteChoice[];update:(v:Partial<PathInput>)=>void;guide:boolean};

/** Rebinding is only offered for persistent source objects. A mesh of a
 * derived result has no stable body to follow across rebuilds. */
export function sourcePaths(part:CadPartDocument){
  const view=meshSource();
  if(!view||view.part.documentId!==part.documentId)return [];
  const ids=new Set(objectsOf(part)?.filter(o=>o.shape&&!o.shape.cut).map(o=>o.id));
  return modelPaths(view.entries.filter(e=>ids.has(e.mesh.meshId)));
}

export function Spacing({value,set}:{value?:number;set:(step?:number)=>void}){
  return <label>Шаг по пути, мм<input aria-label="Шаг по пути, мм" type="number" step="any"
    min={0} max={1000000} placeholder="Равномерно" inputMode="decimal" value={value??''}
    onChange={e=>set(e.target.valueAsNumber||undefined)}/></label>;
}

export function PathPicker({value:v,paths,curves,update,guide}:Props){
  const first=v.path?.piece,tail=v.tail??[];
  const more=first?connections(curves,[first,...tail]):[];
  const index=paths.findIndex(p=>first?p.piece?.id===first.id&&p.piece?.sketchId===first.sketchId:
    p.meshId===v.path?.meshId&&p.segment===v.path?.segment);
  const item=(id:string)=>curves.find(c=>c.piece.id===id);
  const distance=(v.path?.distance??0)+tail.reduce((n,p)=>n+(item(p.id)?.distance??0),0);
  return <div className="pattern-coordinates">
    <label>Траектория<select aria-label="Траектория" value={index} required
      onChange={e=>update({path:paths[Number(e.target.value)],tail:[]})}>
      {index<0&&<option value={-1} disabled>Выберите путь</option>}
      {paths.map((path,i)=><option value={i} key={i}>{path.label}</option>)}
    </select></label>
    {first&&<>
      {!v.path?.closed&&!tail.length&&<label className="fb-check">
        <input type="checkbox" checked={!!first.flip}
          onChange={e=>update({path:{...v.path!,piece:{...first,flip:e.target.checked}}})}/>
        Начать сборку пути с другого конца
      </label>}
      {tail.map(p=><small key={p.id}>{p.flip?'←':'→'} {item(p.id)?.label}</small>)}
      {!!more.length&&<label>Добавить участок<select aria-label="Добавить участок" value=""
        onChange={e=>{if(e.target.value)update({path:v.path,tail:[...tail,more[Number(e.target.value)].piece]});}}>
        <option value="">Продолжить путь…</option>
        {more.map((c,i)=><option value={i} key={c.piece.id}>{c.label}</option>)}
      </select></label>}
      {!!tail.length&&<button type="button" onClick={()=>update({tail:tail.slice(0,-1)})}>Убрать последний участок</button>}
      <small>Длина пути · {+distance.toFixed(3)} мм</small>
    </>}
    <label>Количество<input type="number" aria-label="Количество" min={2} max={64} required inputMode="numeric"
      value={v.count||''} onChange={e=>update({count:e.target.valueAsNumber})}/></label>
    <Spacing value={v.spacing} set={spacing=>update({spacing})}/>
    <label className="fb-check"><input type="checkbox" checked={v.reverse}
      onChange={e=>update({reverse:e.target.checked})}/>Обратное направление</label>
    <label className="fb-check"><input type="checkbox" checked={v.linked!==false}
      onChange={e=>update({linked:e.target.checked})}/>Связанные копии</label>
    <small role="status">{!v.path?'Создайте кривую, независимый эскиз или тело с рёбрами.':v.linked===false?
      'Копии независимы.':first?'Связь с кривой активна. Правка источника перестраивает массив.':
      guide?'Связь с ребром активна. Массив повторяет изменения размера и поворота тела.':
      'Путь без связи с ребром. Сохраняются текущие координаты. Копии связаны только с исходной фигурой.'}</small>
  </div>;
}
