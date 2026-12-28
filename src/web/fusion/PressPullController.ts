import {prismSelection,type PrismPick} from './PressPullPrism';
import {prismError} from '../../contracts/facePrism';
import {useMemo,useRef,useState} from 'react';
import type {CadViewportPick} from '../../contracts/render';
import {serializeCadDocument,type CadPartDocument} from '../../contracts/document';
import {useEditorMode} from '../EditorMode';
import type {PartFeatureControllerOptions} from '../usePartFeatureController';
import {faceAxes,offsetError,type FaceAxis} from '../../application/commands/OffsetFace';
import {meshSource} from './FusionMeshExport';

const command='part.offsetFace';
type Selected=PrismPick|FaceAxis & {side:1|-1; label:string};

// The mesh index is only used to locate the clicked patch in this render.
// Every vertex must lie on the same editable support plane; a tangent point
// on a cylinder or an edge close to a different plane is insufficient.
function identify(part:CadPartDocument,pick:CadViewportPick):Selected|null{
  const source=meshSource();
  if(!source||source.part!==part||pick.kind!=='face')return null;
  const mesh=source.entries.find(e=>e.mesh.meshId===pick.meshId)?.mesh;
  const patch=mesh?.faceGroups.find(g=>g.faceIndex===pick.faceIndex);
  if(!mesh||!patch||patch.count<3)return null;
  const axes=faceAxes(part);
  // A modified object is rendered as one final body. faceAxes only returns
  // a target here when the source has exactly one editable block.
  const target=part.features[0]?.type!=='objects'?part.features[0]?.id:
    part.features.length===1?pick.meshId:axes[0]?.target;
  for(const axis of axes){
    if(axis.target!==target)continue;
    const n=axis.direction;
    for(const side of [-1,1] as const){
      const level=axis.low+(side>0?axis.size:0);
      const tolerance=Math.min(axis.size/5,Math.max(1e-5,Math.abs(level)*2e-7));
      let i=patch.start;
      for(;i<patch.start+patch.count;i++){
        const k=mesh.indices[i]*3,v=mesh.positions;
        if(Math.abs(v[k]*n[0]+v[k+1]*n[1]+v[k+2]*n[2]-level)>tolerance)break;
      }
      if(i===patch.start+patch.count){
        const a=n.findIndex(c=>Math.abs(c)>.999999);
        const label=a<0?'Локальная '+(side>0?'+':'−')+'XYZ'[axis.axis]:(side*n[a]>0?'+':'−')+'XYZ'[a];
        return {...axis,side,label};
      }
    }
  }
  return prismSelection(part,pick,mesh,patch);
}

export function usePressPullController(o:PartFeatureControllerOptions){
  const {app,document:doc,selectedPick,activeCommand}=o;
  const mode=useEditorMode();
  const running=useRef(false);
  const [busy,setBusy]=useState(false);
  const [text,setText]=useState('1');
  const [failure,setFailure]=useState('');
  const selected=useMemo(()=>activeCommand===command&&selectedPick&&doc.kind==='part'
    ?identify(doc,selectedPick):null,[activeCommand,doc,selectedPick]);
  const direct=app.getCommandAvailability('feature.offsetFace');
  const availability=direct.enabled||!app.executeReferenced?direct:app.getCommandAvailability('feature.facePrism');
  const disabledReason=mode!=='fusion'&&mode!=='kompas'?'Откройте КОМПАС или Fusion':
    activeCommand||o.activeSketchId?'Завершите текущую операцию':
    !availability.enabled?availability.reason??'Выберите подходящую деталь':
    !o.renderModelAvailable||app.getState().recompute.status!=='clean'?'Дождитесь перестроения модели':undefined;
  const number=text.trim().replace(',','.');
  const offset=/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(number)?Number(number):NaN;
  const problem=selected?('request' in selected?prismError(offset):offsetError(selected,offset)):
    selectedPick?'Укажите плоскую грань доступного тела':'';
  const valid=!!selected&&!busy&&!problem;
  const binding={enabled:!disabledReason,disabledReason,execute:()=>{
    if(disabledReason)return;
    setText('1');setFailure('');
    o.setActiveCommand(command);
    o.beginPartSelection('face');
    o.setActiveWorkspace('solid');
    o.setPanel('parameters');
    o.setNotice('Укажите плоскую грань модели');
  }};
  const commit=async()=>{
    if(!selected||!valid||running.current||doc!==app.getDocument())return;
    running.current=true;setBusy(true);setFailure('');
    let pending:string|undefined;
    const changed='Документ изменился. Проверьте дерево операций';
    try{
      const result='request' in selected
        ?await app.executeReferenced?.([selected.request],references=>({id:'feature.facePrism',payload:{references,offset}}))
        :await app.execute({id:'feature.offsetFace',payload:{target:selected.target,axis:selected.axis,side:selected.side,offset}});
      if(!result)throw Error('Ссылки на грани недоступны');
      if(!result.ok)throw Error(result.error?.message??'Не удалось изменить размер');
      if(app.getDocument()!==doc||!result.changed)throw Error(changed);
      pending=serializeCadDocument(doc);
      const rebuilt=await app.execute({id:'document.rebuild',payload:{}});
      if(app.getDocument()!==doc||serializeCadDocument(doc)!==pending)throw Error(changed);
      if(!rebuilt.ok)throw Error(rebuilt.error?.message??'Перестроение не выполнено');
      o.clearTransientSelection();o.setActiveCommand(null);
      o.setPanel(window.innerWidth<900?'closed':'tree');
      o.setNotice('Грань перемещена на '+offset+' мм');
    }catch(error){
      if(pending){
        if(app.getDocument()!==doc||pending!==serializeCadDocument(doc)){setFailure(changed);return;}
        const restored=await (app.discardLastChange?.()??app.undo()).catch(()=>null);
        if(!restored?.ok){setFailure('Не удалось откатить изменение. Проверьте деталь.');return;}
      }
      setFailure(error instanceof Error?error.message:'Ошибка перемещения грани');
    }finally{running.current=false;setBusy(false);}
  };
  return {binding,selected,offset,text,busy,valid,commit,error:failure||problem,
    change:(value:string)=>{setFailure('');setText(value);}};
}
