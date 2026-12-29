import {useLayoutEffect,useSyncExternalStore} from 'react';
import type {PartModelStageProps} from '../PartModelStage';
import type {CadPartDocument} from '../../contracts/document';
import {addFusionShellPick} from './FusionShellSession';
import {allKinds} from './SelectionGeometry';
import {SelectionQuery,kindLabels} from './SelectionQuery';
import {closeQuery,commit,patch,selectedFor,setStage,snapshot,stop,subscribeSelection} from './SelectionState';
import './SelectionPanel.css';

type Props={stage:PartModelStageProps|null;shell:CadPartDocument|null};
const labels={window:'Рамка',free:'Лассо',paint:'Кисть'};
export function SelectionPanel({stage,shell}:Props){
  const state=useSyncExternalStore(subscribeSelection,snapshot);
  useLayoutEffect(()=>{
    if(shell)for(const p of selectedFor(shell)){
      if(p.kind==='face'&&p.sourceFeatureId)addFusionShellPick(shell,{...p,sourceFeatureId:p.sourceFeatureId});
    }
    setStage(stage?.selectionMode==='none'?stage:null);
  });
  useLayoutEffect(()=>()=>setStage(null),[]);
  const {query,targets,kinds,mode,append}=state;
  const shown=!!(state.ready&&(query||mode||targets.length||kinds!==allKinds));
  useLayoutEffect(()=>{
    if(!shown)return;
    const escape=(event:KeyboardEvent)=>{
      if(event.key!=='Escape'||document.querySelector('dialog[open]')||
        (event.target instanceof Element&&event.target.closest('.live-menu,.live-search')))return;
      event.preventDefault();event.stopImmediatePropagation();
      if(snapshot().query)closeQuery();else stop(true);
    };
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[shown]);
  if(!shown||!stage)return null;
  if(query)return <SelectionQuery key={query} query={query}/>;
  const name=[mode&&labels[mode],kinds!==allKinds&&kinds.map(k=>kindLabels[k]).join(' + ')].filter(Boolean).join(' · ');
  return <section className="fusion-selection-tools" role="toolbar" aria-label="Текущий выбор"
    data-selection-mode={mode??'click'} data-selection-count={targets.length}>
    <span>{name||'Выбрано'} · <b>{targets.length}</b></span>
    <button type="button" aria-label="Добавлять к выделению" title="Добавлять к выделению" aria-pressed={append}
      onClick={()=>patch({append:!append})}>＋</button>
    {!!targets.length&&<button type="button" aria-label="Очистить выбор" onClick={()=>commit([])}>Снять</button>}
    {(name||append)&&<button type="button" aria-label="Обычный выбор" onClick={()=>stop(false)}>Готово</button>}
  </section>;
}
