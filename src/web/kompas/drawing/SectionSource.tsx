import type { LabSection } from './LabSection';
import type { PartRef, Seed } from './sectionLinks';

type Props={
  parts:(PartRef&{title:string})[];
  id:string;link:boolean;lab?:LabSection;seed?:Seed;
  connect(link:boolean):void;select(id:string):void;
};

export function SectionSource({parts,id,seed,lab,link,connect,select}:Props){
  const part=lab?.ref??parts.find(p=>p.id===id);
  return <>
    {lab?<b>{lab.ref.title} · ред. {lab.ref.revision}</b>:seed?<b>{seed.part.title}</b>:
      <label>Деталь<select value={id} onChange={e=>select(e.target.value)}>
        {!part&&<option value={id}>Выберите деталь</option>}
        {parts.map(p=><option key={p.id} value={p.id}>{p.title} · ред. {p.revision}</option>)}
      </select></label>}
    {!seed&&!part&&<p>Выберите сохранённую деталь в этом браузере или постройте её командой 3D.</p>}
    {part&&<label><input type="checkbox" checked={link} onChange={e=>connect(e.target.checked)}/>Связать с деталью</label>}
    <small>{link&&part?(lab?'Сечение обновится вместе с видами детали.':
      'При открытии и после сохранения чертежа сечение обновится из местной детали.'):
      'Независимая копия. Для перестроения потребуется снова выбрать деталь.'}</small>
  </>;
}
