import { useState } from 'react';
import type { CadAssemblyDocument, CadSpecificationDocument, CadTextDocument } from '../../contracts/document';
import type { CadCommand, SpecRow } from '../../contracts/commands';
import { AssemblyWorkspace } from './AssemblyWorkspace';
import { DocumentBar, actionsFor, run } from './DocumentBar';
import type { WorkspaceProps } from './WorkspaceProps';

type Notes = CadTextDocument | CadSpecificationDocument | CadAssemblyDocument;
export function EngineeringNotes(props: WorkspaceProps & { doc: Notes }) {
  const {doc, app} = props;
  const [message,setMessage] = useState('');
  const rows = doc.kind==='specification' ? (doc.sections[0]?.rows ?? []) as SpecRow[] : [];
  async function edit(cmd:CadCommand) {
    const r = await app.execute(cmd);
    setMessage(r.error?.message ?? '');
  }
  const update = (rows:SpecRow[]) => edit({ id:'spec.rows',payload:{rows} });
  const actions = actionsFor(props, {
    'spec.addBaseObject':{enabled:doc.kind==='specification',
      execute:()=>update([...rows,{code:'',name:'',quantity:1,note:''}])},
  });
  if(doc.kind==='assembly')return <AssemblyWorkspace {...props} doc={doc}/>;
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
      </article>
    </main>
  </DocumentBar>;
}
