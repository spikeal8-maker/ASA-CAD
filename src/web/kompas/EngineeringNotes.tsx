import { useContext, useState } from 'react';
import type { CadAssemblyDocument, CadSpecificationDocument, CadTextDocument } from '../../contracts/document';
import type { CadCommand, SpecRow } from '../../contracts/commands';
import { LocalEditorContext } from '../launcher/LocalEditorContext';
import { DocumentBar, actionsFor, run } from './DocumentBar';
import type { WorkspaceProps } from './WorkspaceProps';

type Notes = CadTextDocument | CadSpecificationDocument | CadAssemblyDocument;
export function EngineeringNotes(props: WorkspaceProps & { doc: Notes }) {
  const {doc, app} = props;
  const local = useContext(LocalEditorContext);
  const [message,setMessage] = useState('');
  const [partId, choose] = useState('');
  const [xyz,place] = useState(['0','0','0']);
  const parts = doc.kind==='assembly' ? local?.projects().filter(p => p.kind==='part') ?? [] : [];
  const source = parts.find(p=>p.id===partId) ?? parts[0];
  const rows = doc.kind==='specification' ? (doc.sections[0]?.rows ?? []) as SpecRow[] : [];
  async function edit(cmd:CadCommand) {
    const r = await app.execute(cmd);
    setMessage(r.error?.message ?? '');
  }
  const update = (rows:SpecRow[]) => edit({ id:'spec.rows',payload:{rows} });
  const actions = actionsFor(props, {
    'spec.addBaseObject':{enabled:doc.kind==='specification',
      execute:()=>update([...rows,{code:'',name:'',quantity:1,note:''}])},
    'assembly.component.insert':{enabled:!!source,execute:()=>edit({id:'assembly.component',payload:{op:'add',placement:{
      name:source.title,source:{kind:'part',documentId:source.documentId,projectId:source.id,revision:source.revision},
      translation:xyz.map(Number) as [number,number,number],
    }}})},
  });
  return <DocumentBar info={props} actions={actions}>
    <main className="kd-notes">
      <article>
        <h1>{doc.title}</h1>
        {message && <p role="alert">{message}</p>}
        {doc.kind==='text' && <textarea aria-label="Текст документа" placeholder="Начните вводить текст…"
          value={String(doc.pages[0]?.text ?? '')} onChange={e=>void edit({id:'text.edit',payload:{text:e.target.value}})}/>}
        {doc.kind==='specification' && <>
          <table><thead><tr>{['Поз.','Обозначение','Наименование','Кол.','Примечание',''].map(h=><th key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r,i)=><tr key={i}><td>{i+1}</td>
              {(['code','name','quantity','note'] as const).map((field,j)=><td key={field}>
                <input aria-label={['Обозначение','Наименование','Количество','Примечание'][j]+' '+(i+1)}
                  type={field==='quantity'?'number':'text'} min={1} value={r[field]}
                  onChange={e=>void update(rows.map((other,n)=>n!==i ? other :
                    {...r,[field]:field==='quantity'?Number(e.target.value):e.target.value}))}/>
              </td>)}<td><button aria-label={'Удалить позицию '+(i+1)}
                onClick={()=>void update(rows.filter((_,k)=>k!==i))}>×</button></td></tr>)}</tbody>
          </table>
          <button onClick={()=>run(actions,'spec.addBaseObject')}>+ Добавить позицию</button>
        </>}
        {doc.kind==='assembly' && <>
          <h2>Состав сборки</h2>
          <p>Укажите сохранённую деталь и её положение в миллиметрах. Здесь доступен список компонентов без 3D-вида и сопряжений.</p>
          <div className="kd-component">
            {source ? <select aria-label="Деталь" value={source.id} onChange={e=>choose(e.target.value)}>
              {parts.map(p=><option key={p.id} value={p.id}>{p.title} · ред. {p.revision}</option>)}</select>
              : <span>Сначала сохраните деталь в локальном проекте.</span>}
            {['X','Y','Z'].map((name,i)=><label key={name}>{name} <input type="number" value={xyz[i]} onChange={e=>place(xyz.map((v,k)=>i===k ? e.target.value:v))}/></label>)}
            <button disabled={!source} onClick={()=>run(actions,'assembly.component.insert')}>Добавить компонент</button>
          </div>
          <table><thead><tr><th>Компонент</th><th>Редакция</th><th>X</th><th>Y</th><th>Z</th><th/></tr></thead>
            <tbody>{doc.occurrences.map(o=><tr key={o.id}><td>{o.name}</td><td>{o.source.revision}</td>
              {o.transform.translation.map((v,i)=><td key={i}>{v}</td>)}
              <td><button aria-label={'Удалить '+o.name} onClick={()=>void edit({id:'assembly.component',payload:{op:'remove',id:o.id}})}>×</button></td>
            </tr>)}</tbody>
          </table>
        </>}
      </article>
    </main>
  </DocumentBar>;
}
