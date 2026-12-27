import {useContext,useState} from 'react';
import type { CadDocument } from '../../contracts/document';
import { LabProjectCopy } from '../../host/LabProjectCopy';
import { AsaLabCadProjectHost } from '../../host/AsaLabCadProjectHost';
import { LabMode } from './LabMode';
import { CadNavigationContext } from './CadNavigation';
import { reportCadFailure } from '../../browser/LabDiagnostics';

/** Shared by Save As, Import, Drawing from Part and Part from Drawing. */
export function useLabCopy(){
  const lab=useContext(LabMode), navigation=useContext(CadNavigationContext);
  const [copy]=useState(()=>new LabProjectCopy());
  if(!lab||!navigation)return undefined;
  return async (input:CadDocument|((revision:number)=>CadDocument),title:string,open=true)=>{
    const linked=typeof input==='function';
    try {
      if(linked)lab.saved.forDrawing=true;
      if(open && !await lab.prepare.current?.())throw Error('Сначала сохраните изменения текущего проекта.');
    } finally { if(linked)delete lab.saved.forDrawing; }
    const revision=lab.saved.read?.();
    if(linked&&!revision)throw Error('Сохраните исходную модель перед созданием чертежа.');
    const doc=linked?input(revision!):input;
    const {projectId,document,created}=await copy.create(doc,title,lab.mode,lab.verify);
    if(created && document.kind==='drawing'){
      // A card failure cannot invalidate the new project. The revision check
      // prevents a concurrent edit or replay from receiving an older picture.
      try{
        const imageDataUrl=await lab.renderPreview(document,AbortSignal.timeout(5000));
        if(imageDataUrl){
          await lab.verify();
          const host=new AsaLabCadProjectHost({projectId});
          await host.saveSnapshot({imageDataUrl,sourceRevision:1});
        }
      }catch{reportCadFailure('render');}
    }
    if(open)await navigation.leaveLab({projectId});
  };
}
