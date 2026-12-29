import {useState} from 'react';
import {minus,type Pattern,type V3} from '../contracts/spatial';
import {layoutOf} from '../contracts/patternInstances';
import {coordinates} from './patternText';
import {Spacing} from './PathPicker';
import {PathControls,type PathDraft} from './PathControls';
import './patternCoordinates.css';

export function PatternCoordinates({value,change,draft}:{value:Pattern;change:(p:Pattern)=>void;draft:PathDraft}) {
  const [text,set]=useState(value.kind==='positions'?value.offsets.map(v=>v.join('; ')).join('\n'):'');
  if(value.templateId)return <>
    <small>Размещение и число копий задаёт массив-образец. Форма исходного тела изменяется отдельно.</small>
    <button type="button" onClick={()=>{
      const {templateId,...free}=value;
      change(free);
    }}>Отвязать от образца</button>
  </>;
  if(value.kind!=='positions')return <small>После применения параметры можно изменить отдельно.</small>;
  const path=value.layout==='path';
  return <div className="pattern-coordinates">
    {path&&<label>Всего фигур<input type="number" aria-label="Всего фигур" min={2} max={64} step={1} required
      value={Number.isFinite(value.count)?value.count:''} onChange={e=>change({...value,count:e.target.valueAsNumber})}/></label>}
    {path&&<Spacing value={value.spacing} set={spacing=>change({...value,spacing})}/>}
    {value.route?<><PathControls route={value.route} draft={draft} dirty={()=>change({...value})}/>
      <button type="button" aria-pressed={value.route.reverse}
        onClick={()=>change({...value,route:{...value.route!,reverse:!value.route!.reverse}})}>
        {value.route.reverse?'Обратное направление':'Прямое направление'}</button>
      <button type="button" onClick={()=>change(layoutOf(value))}>Отвязать путь</button>
    </>:value.guide?<><small>Путь следует за {value.guide.kind==='box'?'длиной ребра':'диаметром окружности'}.</small>
      <button type="button" onClick={()=>{
        const path:V3[]=[[0,0,0],...value.offsets];
        const last=path.pop()!;
        const offsets=path.reverse().map(p=>minus(p,last));
        set(offsets.map(v=>v.join('; ')).join('\n'));
        change({...value,offsets,guide:{...value.guide!,direction:value.guide!.direction===1?-1:1}});
      }}>
        Обратить путь ({value.guide.direction===1?'прямой':'обратный'})</button>
      <button type="button" onClick={()=>change(layoutOf(value))}>Отвязать путь от ребра</button>
    </>:<>
    <label>{path?'Узлы пути от начала':'Смещения копий'} X, Y, Z, мм
      <textarea required rows={4} maxLength={196608} value={text} spellCheck={false} onChange={e=>{
        const el=e.currentTarget;
        set(el.value);
        try {
          const offsets=coordinates(el.value,path?2048:598);
          el.setCustomValidity('');
          change({...value,offsets,count:path?value.count:offsets.length+1});
        } catch(error) {
          el.setCustomValidity((error as Error).message);
          change({...value,offsets:[]});
        }
      }}/>
    </label>
    <small>Одна строка на точку, например 20; 10; 0. {path?'Последняя точка 0; 0; 0 замыкает путь.':'Отсчёт от исходной фигуры.'}</small>
    </>}
  </div>;
}
