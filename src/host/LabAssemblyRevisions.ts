import type { CadAssemblyDocument, CadAssemblyOccurrence } from '../contracts/document';
import { labParts, labPartSnapshot, type LabPartSnapshot } from './LabAssemblyParts';
import { sameJsonValue } from './sameJsonValue';

type Verify=()=>Promise<string>;
type Pin=Pick<CadAssemblyOccurrence,'source'|'part'>;

/** A reference in a file is never authority to fetch another project. Resolve
 * it only on request and only among the current actor's active personal parts. */
export async function checkComponentRevision(pin:Pin,verify:Verify,request=globalThis.fetch) {
  const {part,source}=pin;
  if(!part||source.kind!=='part'||source.documentId!==part.documentId||source.versionId!==undefined||
     !source.projectId||!Number.isSafeInteger(source.revision)||source.revision!<1)
    throw Error('У компонента нет доступного источника ASA Lab.');
  const choices=await labParts(verify,request,source.projectId);
  const choice=choices.find(item=>item.id===source.projectId);
  if(!choice)throw Error('Исходная деталь недоступна. В сборке осталась сохранённая копия.');
  const candidate=await labPartSnapshot(choice,verify,request);
  if(candidate.part.documentId!==source.documentId)
    throw Error('В исходном проекте теперь другой документ. Обновление отменено.');
  if(candidate.revision<source.revision!||
     (candidate.revision===source.revision&&!sameJsonValue(candidate.part,part)))
    throw Error('Сохранённая редакция не совпадает с источником. Обновление отменено.');
  return candidate;
}

type Guard={
  projectId:string; document:CadAssemblyDocument; pin:Pin; candidate:LabPartSnapshot;
  verify:Verify; current():boolean;
};

/** Checkpoint the complete old assembly using Project Core history. The
 * checkpoint API does not take a base revision. Verify the exact saved
 * assembly on either side and retain normal draft CAS for the next save. */
export async function checkpointComponentUpdate(input:Guard,request=globalThis.fetch){
  const {projectId,document,pin,candidate,verify}=input;
  if(!/^[\w-]+$/.test(projectId)||candidate.id!==pin.source.projectId||candidate.revision<=pin.source.revision!)
    throw Error('Проверьте выбранную редакцию.');
  const owner='/api/projects/'+encodeURIComponent(projectId);
  const check=async()=>{
    await verify();
    if(!input.current())throw Error('Сборка изменилась. Проверьте редакцию заново.');
  };
  const saved=async()=>{
    await check();
    const response=await request(owner+'/preview',{credentials:'same-origin',redirect:'error',cache:'no-store'});
    if(!response.ok)throw Error('Не удалось прочитать сохранённую сборку.');
    const data=await response.json();
    await check();
    if(data?.projectId!==projectId||data.moduleKey!=='cad'||data.document?.kind!=='assembly'||
       !Number.isSafeInteger(data.revision)||data.revision<1||
       !sameJsonValue(data.document,document))
      throw Error('Сборка на сервере отличается от открытой. Сохраните изменения и проверьте заново.');
    return data.revision as number;
  };
  const confirmSource=async()=>{
    const latest=await checkComponentRevision(pin,verify,request);
    if(latest.revision!==candidate.revision||!sameJsonValue(latest.part,candidate.part))
      throw Error('Исходная деталь изменилась. Проверьте новую редакцию перед обновлением.');
  };
  const before=await saved();
  await confirmSource();
  await check();
  const label='Перед обновлением «'+candidate.title.slice(0,100)+'» с ред. '+pin.source.revision+' до '+candidate.revision;
  const response=await request(owner+'/checkpoints',{
    method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',
    headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({label}),
  });
  if(!response.ok)throw Error('Не удалось сохранить предыдущую сборку в истории. Обновление отменено.');
  const {version}=await response.json();
  await check();
  if(version?.projectId!==projectId||!Number.isSafeInteger(version.versionNo)||version.versionNo<1||!version.id)
    throw Error('ASA Lab не подтвердила создание версии. Обновление отменено.');
  if(await saved()!==before)throw Error('Кто-то изменил сборку. Откройте её заново.');
  await confirmSource();
  await check();
  return version.versionNo as number;
}
