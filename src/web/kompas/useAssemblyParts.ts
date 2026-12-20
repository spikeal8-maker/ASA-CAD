import { useContext, useEffect, useState } from 'react';
import { LabMode } from '../launcher/LabMode';
import { LocalEditorContext } from '../launcher/LocalEditorContext';
import { labPartSnapshot, labParts, type LabPartChoice, type LabPartSnapshot } from '../../host/LabAssemblyParts';

/** A selected component is pinned before insertion. Changing a source in
 * another tab cannot silently alter a component already in the assembly. */
export function useAssemblyParts(enabled:boolean) {
  const lab = useContext(LabMode), verify=lab?.verify;
  const local = useContext(LocalEditorContext);
  const [choices,setChoices] = useState<LabPartChoice[]>([]);
  const [selected,select] = useState('');
  const [generation,refresh] = useState(0);
  const [snapshot,setSnapshot] = useState<LabPartSnapshot>();
  const [message,tell] = useState('');
  const localParts = enabled && !verify ? local?.projects().filter(p=>p.kind==='part') ?? [] : [];
  const parts = verify ? choices : localParts;
  const choice = parts.find(item=>item.id===selected) ?? parts[0];
  useEffect(()=>{
    if(!enabled||!verify)return;
    let current=true;
    setChoices([]);setSnapshot(undefined);tell('Загружаем детали…');
    void labParts(verify).then(candidates=>{
      if (!current) return;
      const items=candidates.filter(item=>item.id!==lab?.projectId);
      setChoices(items);
      tell(items.length?'':'Сохраните деталь в личных проектах ASA Lab.');
    }).catch(error=>{if(current)tell(error.message);});
    return ()=>{current=false;};
  },[enabled,verify,generation,lab?.projectId]);
  useEffect(()=>{
    if(!enabled||!verify||!choice)return;
    let current=true;
    setSnapshot(undefined);tell('Загружаем сохранённую деталь…');
    void labPartSnapshot(choice,verify).then(result=>{
      if (!current)return;
      setSnapshot(result);tell('');
    }).catch(error=>{if(current)tell(error.message);});
    return ()=>{current=false;};
  },[enabled,verify,choice]);
  const source = verify ? snapshot && snapshot.id===choice?.id
    ? {...snapshot,documentId:snapshot.part.documentId} : undefined
    : localParts.find(p=>p.id===choice?.id);
  return {parts,choice,source,select, message, title:lab?.title, verify,
    reload:verify?()=>refresh(n=>n+1):undefined};
}
