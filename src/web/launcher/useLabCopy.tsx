import {useContext,useState} from 'react';
import type { CadDocument } from '../../contracts/document';
import { LabProjectCopy } from '../../host/LabProjectCopy';
import { AsaLabCadProjectHost } from '../../host/AsaLabCadProjectHost';
import { LabMode } from './LabMode';
import { CadNavigationContext } from './CadNavigation';

/** Shared by Save As, Import, Drawing from Part and Part from Drawing. */
export function useLabCopy(){
  const lab=useContext(LabMode), navigation=useContext(CadNavigationContext);
  const [copy]=useState(()=>new LabProjectCopy());
  if(!lab||!navigation)return undefined;
  return async (doc:CadDocument,title:string,open=true)=>{
    if(open && !await lab.prepare.current?.())throw Error('Сначала сохраните изменения текущего проекта.');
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
      }catch{ /* Optional thumbnail. */ }
    }
    if(open)await navigation.leaveLab({projectId});
  };
}
