import {useContext} from 'react';
import {serializeCadDocument,type CadPartDocument} from '../../contracts/document';
import type {CadUiAction} from '../CadUiAction';
import {useBodyExchange,importId} from '../exchange/useBodyExchange';
import {LocalEditorContext} from '../launcher/LocalEditorContext';
import {download as saveFile} from '../launcher/downloadFile';
import {ToolIcon} from './ToolIcon';

export function useFileTools(doc:CadPartDocument,get:(id:string)=>CadUiAction,busy:boolean,blocked:boolean){
  const local=useContext(LocalEditorContext);
  const {action,dialogs}=useBodyExchange(get,blocked||busy);
  const canvas=get('part.datum.canvas');
  const input=action(importId),output=action('system.export');
  const download=()=>saveFile(doc.title+'.asa-cad.json',serializeCadDocument(doc),'application/json');
  const controls=<>
    <button className="a3-import" data-command-id={input.id} aria-label="Импорт 3D" title={input.disabledReason??input.label}
      disabled={!input.enabled} onClick={()=>void input.execute()}><ToolIcon name="upload"/><span>Импорт 3D</span></button>
    <button className="a3-import" data-command-id={canvas.id} aria-label="Обвести рисунок" title="Рисунок · подложка и обводка"
      disabled={!canvas.enabled||busy||blocked} onClick={()=>void canvas.execute()}>
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <rect x="2.5" y="3" width="19" height="18" rx="2"/><circle cx="8" cy="8" r="2"/>
        <path d="M3 19l5-6 3 3 5-7 5 7"/>
      </svg><span>Рисунок</span>
    </button>
    <button className="a3-export" data-command-id={output.id} aria-label="Экспорт 3D" title={output.disabledReason??output.label}
      disabled={!output.enabled} onClick={()=>void output.execute()}><ToolIcon name="download"/><span>Экспорт 3D</span></button>
    {local&&<button className="a3-import" aria-label="Открыть проект" title="Открыть проект ASA CAD" disabled={busy}
      onClick={()=>local.choose('open',()=>{})}><ToolIcon name="open"/><span>Открыть</span></button>}
    <button className="a3-export" disabled={busy} aria-label="Скачать деталь" title="Скачать деталь ASA-CAD"
      onClick={download}><ToolIcon name="save"/><span>Скачать ASA</span></button>
  </>;
  return {download,controls,dialogs};
}
