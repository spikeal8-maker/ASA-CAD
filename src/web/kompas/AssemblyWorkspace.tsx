import { useContext, useRef, useState } from 'react';
import type { CadAssemblyDocument, CadAssemblyOccurrence } from '../../contracts/document';
import type { ComponentEdit } from '../../contracts/commands';
import { checkAssemblyDraftSize } from '../../host/AsaLabCadProjectHost';
import { checkpointComponentUpdate } from '../../host/LabAssemblyRevisions';
import type { LabPartSnapshot } from '../../host/LabAssemblyParts';
import { editComponent } from '../../application/commands/AssemblyComponent';
import { LabMode } from '../launcher/LabMode';
import type { Joint } from '../../contracts/assemblyJoints';
import { isJoint } from '../../contracts/assemblyJoints';
import { CollisionPanel } from './CollisionPanel';
import { FourBarEditor } from './FourBarEditor';
import { JointEditor, JointList } from './JointEditor';
import { LocalEditorContext } from '../launcher/LocalEditorContext';
import { AssemblyView, type JointPreview } from './AssemblyView';
import { DocumentBar, actionsFor, run } from './DocumentBar';
import { useAssemblyParts } from './useAssemblyParts';
import { ComponentRow, Coordinates, validPoint, point } from './ComponentRow';
import { RevisionDialog } from './RevisionDialog';
import type { WorkspaceProps } from './WorkspaceProps';

export function AssemblyWorkspace(props:WorkspaceProps & {doc:CadAssemblyDocument}){
  const {doc,app}=props;
  const lab=useContext(LabMode),local=useContext(LocalEditorContext);
  const [selected,configure]=useState<Joint|'new'|'loop'>();
  const [preview,show]=useState<JointPreview>();
  const joint=typeof selected==='string'?undefined:doc.mates.find((m):m is Joint=>isJoint(m)&&m.id===selected?.id);
  const working=doc.occurrences.length>=2&&(selected==='new'||!!joint||selected==='loop'&&doc.occurrences.length>=4);
  const Editor=selected==='loop'||joint?.parameters.loop?FourBarEditor:JointEditor;
  function open(j?:Joint){configure(j??'new');warn('');}
  function close(){configure(undefined);warn('');}
  const {source,choice,parts,select,reload,title,message:status}=useAssemblyParts(true);
  const [message,tell]=useState(''),[error,warn]=useState('');
  const [xyz,place]=useState(['0','0','0']);
  const [review,inspect]=useState<CadAssemblyOccurrence>();
  const [busy,wait]=useState(false);
  const editing=useRef(false);
  const valid=validPoint(xyz);
  function check(payload:ComponentEdit){
    if(!lab)return;
    // A snapshot may be several MiB. Validate the proposed wire size before
    // publishing the operation, including copies and bulk updates.
    const draft={...doc,occurrences:doc.occurrences.map(o=>({...o,transform:{...o.transform}}))};
    editComponent(draft,payload);
    checkAssemblyDraftSize(draft);
  }
  async function apply(payload:ComponentEdit){
    const r=await app.execute({id:'assembly.component',payload});
    if(!r.ok)throw Error(r.error?.message??'Не удалось изменить сборку.');
  }
  async function perform(payload:ComponentEdit){
    if(editing.current)return false;
    editing.current=true;wait(true);warn('');tell('');
    try{
      if(lab&&payload.op==='add')await lab.verify();
      if(local&&!lab&&payload.op==='add'){
        const source=payload.placement.source;
        const part=await local.session.part(source.projectId!,source.revision!);
        payload={op:'add',placement:{...payload.placement,part,
          source:{...source,projectId:'local:'+source.projectId,versionId:'local:'+source.revision}}};
      }
      if(app.getDocument()!==doc)throw Error('Открыта другая сборка.');
      check(payload);
      await apply(payload);return true;
    }catch(e){warn((e as Error).message);return false;}
    finally{editing.current=false;wait(false);}
  }
  async function edit(payload:ComponentEdit){await perform(payload);}
  async function pin(item:CadAssemblyOccurrence){
    const {projectId,revision}=item.source;
    if(!local||lab||!projectId||revision===undefined)return;
    try{
      const part=await local.session.part(projectId,revision);
      await edit({op:'pinLocal',id:item.id,projectId,revision,part});
    }catch{warn('Локальная деталь «'+item.name+'» редакции '+revision+' недоступна. Ссылка сохранена.');}
  }
  const actions=actionsFor(props,{
    'assembly.component.insert':{enabled:!!source&&valid&&!busy&&!working,execute:async()=>{
      if(!source||!valid)return;
      await edit({op:'add',placement:{
        name:source.title,source:{kind:'part',documentId:source.documentId,projectId:source.id,revision:source.revision},
        translation:point(xyz),...('part' in source?{part:source.part}:{}),
      }});
    }},
  });
  const matches=review ? doc.occurrences.filter(o=>o.source.projectId===review.source.projectId&&
    o.source.documentId===review.source.documentId&&o.source.revision===review.source.revision) : [];
  async function update(candidate:LabPartSnapshot,all:boolean){
    if(!lab||!review||editing.current)throw Error('Сначала завершите редактирование.');
    const payload:ComponentEdit={op:'refresh',ids:(all?matches:[review]).map(o=>o.id),projectId:candidate.id,
      from:review.source.revision!,revision:candidate.revision,part:candidate.part};
    const captured=doc.occurrences;
    const current=()=>app.getDocument()===doc&&doc.occurrences===captured&&captured.includes(review);
    if(!current())throw Error('Состав сборки изменился. Проверьте редакцию заново.');
    check(payload);
    editing.current=true;wait(true);warn('');tell('');
    try{
      if(!await lab.prepare.current?.())throw Error('Сначала сохраните изменения сборки.');
      const version=await checkpointComponentUpdate({
        projectId:lab.projectId,document:doc,pin:review,candidate,verify:lab.verify,current,
      });
      if(!current())throw Error('Сборка изменилась. Обновление отменено.');
      await apply(payload);
      inspect(undefined);reload?.();
      tell('Применена редакция '+candidate.revision+'. Предыдущая сборка доступна в истории проекта как версия №'+version+'.');
    }finally{editing.current=false;wait(false);}
  }
  return <DocumentBar info={props} actions={actions}>
    <main className="kd-notes kd-assembly" data-joint-edit={working}>
      <article>
        <h1>{title??doc.title}</h1>
        <div className="kd-build">
          <AssemblyView doc={doc} preview={preview}/>
          <section>
            {working?<>
              {error&&<p role="alert">{error}</p>}
              <Editor key={JSON.stringify([doc.occurrences.map(o=>o.id),joint])} doc={doc} joint={joint} apply={perform} disabled={busy} preview={show} close={close} setPendingEdit={props.setPendingEdit}/>
            </>:<>
            {!doc.occurrences.length&&doc.units==='mm'&&<div className="kd-loop-launch">
              <button disabled={busy} onClick={()=>void edit({op:'exampleLoop'})}>Пример четырёхзвенника</button>
              <small>Четыре детали с отверстиями и приводом</small>
            </div>}
            {doc.occurrences.length>=4&&<div className="kd-loop-launch">
              <button disabled={busy} onClick={()=>{configure('loop');warn('');}}>Создать четырёхзвенник</button>
            </div>}
            {doc.occurrences.length>=2&&<>
              <CollisionPanel doc={doc} preview={show} disabled={busy}/>
              <JointList doc={doc} disabled={busy} apply={perform} open={open}/>
            </>}
            <div className="kd-component">
              <header><h2>Добавить деталь</h2>{reload&&<button onClick={reload} disabled={busy}>Обновить список</button>}</header>
              {choice?<select aria-label="Деталь" value={choice.id} onChange={e=>select(e.target.value)}>
                {parts.map(p=><option key={p.id} value={p.id}>{p.title}{source?.id===p.id?' · ред. '+source.revision:''}</option>)}
              </select>:!lab&&<p>Сначала сохраните деталь в локальном проекте.</p>}
              {status&&<p role="status">{status}</p>}
              <Coordinates values={xyz} set={place}/>
              <button disabled={busy||!source||!valid} onClick={()=>run(actions,'assembly.component.insert')}>Добавить компонент</button>
            </div>
            <header><h2>Состав сборки</h2><span>{doc.occurrences.filter(o=>o.visible&&!o.suppressed).length} из {doc.occurrences.length} видно</span></header>
            {error&&<p role="alert">{error}</p>}
            {message&&<p role="status">{message}</p>}
            <div className="kd-part-list">
              <table aria-label="Компоненты"><tbody>{doc.occurrences.map((o,i)=>
                <ComponentRow key={o.id} item={o} index={i} disabled={busy} edit={edit}
                  pin={local&&!lab&&!o.part&&o.source.projectId&&o.source.revision!==undefined?()=>void pin(o):undefined}
                  linked={doc.mates.some(m=>isJoint(m)&&!m.suppressed&&m.occurrenceIds[1]===o.id)}
                  review={lab&&o.part&&!o.source.versionId?()=>inspect(o):undefined}/>
              )}</tbody></table>
            </div>
            </>}
          </section>
        </div>
        {lab&&review&&<RevisionDialog item={review} count={matches.length}
          verify={lab.verify} close={()=>inspect(undefined)} update={update}/>}
      </article>
    </main>
  </DocumentBar>;
}
