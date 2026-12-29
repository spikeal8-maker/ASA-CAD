import {useLayoutEffect,useRef,useState} from 'react';
import {commitSourceObjects} from '../application/CommitSourceObjects';
import type {CadApplication} from '../contracts/application';
import type {CadPartDocument} from '../contracts/document';
import {objectsOf,sameObjectData,type Item} from '../contracts/objects';
import {createCadUiActions} from './CadUiAction';
import {regenerate,replaceSource} from './vassalite/spatialItems';
import {SourceObjectFields} from './SourceObjectFields';
import {usePathDraft,type PathDraft} from './PathControls';
import {planForEdit} from './pathModel';
import './sourceObjects.css';

type Props = {app:CadApplication;part:Readonly<CadPartDocument>;close():void};
type Entry = {root:number;item:Item;label:string;locked:boolean};

/** Present only driving members, never generated copies or tessellation IDs. */
function sources(objects:Item[]) {
  const rows:Entry[]=[];
  function visit(item:Item,root:number,path:string,locked:boolean) {
    const parents=path?' / '+path:'', blocked=locked || !!item.locked;
    if(!item.children || item.pattern)rows.push({root,item,locked:blocked,
      label:item.name+(item.children?' · Массив':item.shape.cut?' · Отверстие':'')+(blocked?' · Закреплено':'')+parents});
    if(item.children)for(const child of item.children.slice(0,item.pattern?.stride))
      visit(child,root,item.name+parents,blocked);
  }
  objects.forEach((item,i)=>visit(item,i,'',false));
  return rows;
}

/** Keep changes to any number of sources in a single undo step. Apply pattern
 * edits from the outside in, then replaceSource rebuilds nested copies. */
function edited(objects:Item[],rows:Entry[],drafts:Map<string,Item>,path:PathDraft) {
  const next=objects.slice();
  for(const row of rows) {
    const draft=drafts.get(row.item.id);
    if(!draft || row.locked)continue;
    next[row.root]=replaceSource(next[row.root],draft.id,current=>{
      if(current.children && draft.children && draft.pattern)
        return regenerate(current,planForEdit(draft.pattern,path.part,current,path.edits));
      if(!current.children && !draft.children)return {...draft,name:draft.name.trim()};
      throw Error('Состав группы изменился. Откройте её заново.');
    });
  }
  return next;
}

export function SourceObjectsEditor({app,part,close}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [rows]=useState(()=>sources(objectsOf(part)??[]));
  const [snapshot]=useState(()=>objectsOf(part));
  const path=usePathDraft(part);
  const [selected,select]=useState(()=>rows.find(row=>!row.locked)?.item.id??rows[0]?.item.id);
  const [drafts,set]=useState(()=>new Map<string,Item>());
  const [error,warn]=useState('');
  const [busy,wait]=useState(false);
  const applying=useRef(false);
  const active=rows.find(row=>row.item.id===selected);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  async function submit() {
    if(applying.current || !drafts.size)return;
    applying.current=true;
    wait(true);warn('');
    try {
      const current=objectsOf(part);
      if(!current || part!==app.getDocument() || !sameObjectData(current,snapshot))
        throw Error('Исходные фигуры изменились. Откройте параметры заново.');
      const changed=edited(current,rows,drafts,path);
      if(await commitSourceObjects(app,part,changed,path.edits))close();
      else warn('Деталь изменилась. Откройте параметры заново.');
    } catch(e) { warn((e as Error).message); }
    finally { applying.current=false;wait(false); }
  }
  const id='feature.objects';
  const [save]=createCadUiActions([{id,labelRu:'Применить',milestone:'U2',status:'implemented',backendCommand:id}],
    {[id]:{enabled:!!drafts.size && !busy,execute:submit}});
  return <dialog ref={dialog} data-source-objects="" aria-label="Исходные фигуры ASA 3D"
    onCancel={e=>{e.preventDefault();if(!applying.current)close();}} onKeyDown={e=>e.stopPropagation()}>
    <form onSubmit={e=>{e.preventDefault();if(save.enabled)void save.execute();}}>
      <header><strong>Исходные фигуры ASA 3D</strong><span>мм</span></header>
      <fieldset disabled={busy}>
        <label>Фигура или массив
          <select value={selected} title={active?.label} onChange={e=>{warn('');select(e.target.value);}}>
            {rows.map(({item,label,locked})=><option key={item.id} value={item.id} disabled={locked}>{label}</option>)}
          </select>
        </label>
        {active && !active.locked
          ? <SourceObjectFields key={selected} source={active.item} value={drafts.get(selected)??active.item} draft={path}
              change={item=>{warn('');set(old=>new Map(old).set(item.id,item));}}/>
          : <p>Разблокируйте исходную фигуру в ASA 3D.</p>}
      </fieldset>
      <footer>
        {error && <div role="alert">{error}</div>}
        <button type="button" disabled={busy} onClick={close}>Отмена</button>
        <button type="submit" data-command-id={save.id} disabled={!save.enabled}>{busy?'Перестроение…':save.label}</button>
      </footer>
    </form>
  </dialog>;
}
