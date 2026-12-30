import {useState} from 'react';
import {readBodyFile} from '../../application/BodyImport';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import type {Construction} from '../../contracts/construction';
import type {SheetData,SheetExchange,ShellResult} from '../../contracts/construction/parametric';
import type {shellTopology} from '../../contracts/construction/seam';
import {stepExchange} from '../exchange/StepExchange';
import {getFusionMeasureHost} from '../fusion/FusionMeasureState';
import type {ConstructionProps} from './ConstructionPanel';
import {linkedShell} from '../../contracts/construction/bodyShell';

function kernel(){
  const host=getFusionMeasureHost();
  const adapter=host?.adapter as Partial<SheetExchange>|undefined;
  const doc=host?.app.getDocument();
  if(!adapter||doc?.kind!=='part'||doc.units!=='mm')throw Error('Для STEP нужна деталь в миллиметрах');
  return adapter;
}
function verifyShell(items:SheetData[],solid:boolean){
  const k=kernel();
  if(!k.surfaceShell)throw Error('Для сшивки дождитесь загрузки ядра');
  return k.surfaceShell(items,solid);
}
function download(data:Uint8Array,name:string){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([new Uint8Array(data)],{type:'model/step'}));
  link.download=name+'.step';
  try{link.click();}finally{window.setTimeout(()=>URL.revokeObjectURL(link.href),10000);}
}
export function SurfaceStep({tool,values}:SheetData){
  const [error,warn]=useState('');
  function save(){
    try{
      const k=kernel();
      if(!k.surfaceStep)throw Error('Дождитесь загрузки ядра');
      download(k.surfaceStep(tool,values),'Surface');warn('');
    }catch(e){warn(e instanceof Error?e.message:'Не удалось записать STEP');}
  }
  return <><button type="button" onClick={save}>Экспорт поверхности STEP</button>{error&&<small role="alert">{error}</small>}</>;
}

type Props=Pick<ConstructionProps,'part'|'app'|'close'>&{
  selected:Construction;mate:Construction[];raw:string[];topology:ReturnType<typeof shellTopology>;
  busy:boolean;lock(value:boolean):void;
};
type Report={raw:string[];message?:string;stats?:Pick<ShellResult,'area'|'volume'>};
export function ShellActions({part,app,selected,mate,raw,topology,busy,lock,close}:Props){
  const [state,set]=useState<Report>();
  const [linked,link]=useState(true);
  const drives=linkedShell(part,[selected,...mate]);
  const changed=raw!==selected.values,available=app.getCommandAvailability('feature.objects').enabled;
  const report=state?.raw===raw?state:undefined;
  async function check(action:'check'|'shell'|'solid'|'add'|'unlink'){
    if(busy)return;
    lock(true);
    try{
      if(app.getDocument()!==part||!part.constructions?.includes(selected))throw Error('Выберите поверхность заново');
      if(action==='unlink'||action==='add'&&linked){
        if(changed)throw Error('Сначала примените изменения оболочки');
        const payload=action==='unlink'?{op:'unlinkShell' as const,id:selected.id}:
          {op:'shellSolid' as const,id:selected.id,linked:true as const};
        if(await commitPartEdit(app,part,{id:'feature.construction',payload}))close();
        return;
      }
      const solid=action==='solid'||action==='add';
      const {data,area,volume}=verifyShell([{tool:selected.tool,values:raw},...mate],solid);
      set({raw,stats:{volume,area}});
      if(action==='check')return;
      if(action!=='add'){download(data,solid?'Solid':'Shell');return;}
      if(changed||!available)throw Error('Сначала примените изменения оболочки');
      const before=JSON.stringify(part);
      const file=new File([new Uint8Array(data)],'Тело из оболочки.step');
      const {bodies:[body]}=await readBodyFile(file,stepExchange());
      if(app.getDocument()!==part||JSON.stringify(part)!==before)throw Error('Документ изменился. Повторите создание тела.');
      if(new TextEncoder().encode(before+JSON.stringify(body)).length>8*1024*1024-8192)
        throw Error('Размер проекта превысит 8 МиБ. Сохраните тело отдельным файлом STEP.');
      if(await commitPartEdit(app,part,{id:'feature.construction',payload:{op:'shellSolid',id:selected.id,body}}))close();
    }catch(e){set({raw,message:e instanceof Error?e.message:'Ядро не смогло построить оболочку'});}
    finally{lock(false);}
  }
  return <div className="construction-surface">
    <strong>{topology.closed?'Замкнутая':'Открытая'} оболочка · граней {mate.length+1}</strong>
    <small>Сшито {topology.joins.length} кромок, свободных {topology.free}.</small>
    <button type="button" disabled={busy} onClick={()=>void check('check')}>Проверить оболочку</button>
    <button type="button" disabled={busy} onClick={()=>void check('shell')}>Экспорт оболочки STEP</button>
    {topology.closed&&<>
      <button type="button" disabled={busy} onClick={()=>void check('solid')}>Экспорт тела STEP</button>
      {drives?<><small>Связь активна. Правки оболочки перестроят связанные тела. Для расшивки сначала отвяжите их.</small>
        <button type="button" disabled={busy||changed} onClick={()=>void check('unlink')}>Отвязать тела от оболочки</button>
      </>:available?<><label><input type="checkbox" checked={linked} disabled={busy} onChange={e=>link(e.target.checked)}/>
        Связать с оболочкой</label>
        <button type="button" disabled={busy||changed} onClick={()=>void check('add')}>Создать тело из оболочки</button>
        <small>{changed?'Сначала примените изменения. ':''}{linked?'Правки оболочки перестроят тело.':'Добавится независимая копия STEP.'} Оболочка сохранится в построениях и скроется.</small>
      </>:<small>Для отдельного тела используйте экспорт STEP. В этой детали нет редактируемых исходных объектов.</small>}
    </>}
    {report?.stats&&<small data-shell-volume={report.stats.volume} data-shell-area={report.stats.area}>
      Площадь {+report.stats.area.toFixed(5)} мм²{report.stats.volume!==undefined&&' · объём '+ +report.stats.volume.toFixed(5)+' мм³'}
    </small>}
    {report?.message&&<small role="alert">{report.message}</small>}
  </div>;
}
