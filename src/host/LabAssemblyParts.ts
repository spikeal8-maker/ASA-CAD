import { parseCadDocument, type CadPartDocument } from '../contracts/document';

export interface LabPartChoice { id:string; title:string }
export interface LabPartSnapshot extends LabPartChoice { part:CadPartDocument; revision:number }
type Verify = () => Promise<string>;
type Candidate = LabPartChoice & {moduleKey?:string; scope?:string;status?:string;preview?:{descriptor?:{cadKind?:string}}};
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[\w-]+$/.test(id);

async function read(path:string, verify:Verify, request:typeof fetch) {
  await verify();
  const response = await request('/api/projects' + path, {
    credentials:'same-origin', cache:'no-store', redirect:'error',
  });
  if (!response.ok) throw Error('Детали ASA Lab недоступны. Обновите список.');
  const data = await response.json();
  await verify();
  return data;
}

/** The picker requires a positive kind. After a restore the descriptor can
 * be missing. Only an already pinned source may then be checked by reading
 * its authorized snapshot, without downloading unrelated projects. */
export async function labParts(verify:Verify, request = globalThis.fetch,
  pinnedSourceId?:string):Promise<LabPartChoice[]> {
  const result=await read('?scope=personal&module=cad&status=active',verify,request);
  if (!Array.isArray(result?.items)) throw Error('ASA Lab не вернула список деталей.');
  return result.items.filter((item:Candidate) => {
    const kind=item?.preview?.descriptor?.cadKind;
    return item?.moduleKey==='cad' && item.scope==='personal' && item.status==='active' &&
      validId(item.id) && typeof item.title==='string' &&
      (kind==='part'||(item.id===pinnedSourceId&&kind==null));
  }).map(({id,title}:LabPartChoice)=>({id,title}));
}

export async function labPartSnapshot(choice:LabPartChoice, verify:Verify,
  request=globalThis.fetch):Promise<LabPartSnapshot> {
  if (!validId(choice.id)) throw Error('Неверный идентификатор детали.');
  const data=await read('/'+encodeURIComponent(choice.id)+'/preview',verify,request);
  if (data?.projectId!==choice.id || data.moduleKey!=='cad' || !Number.isSafeInteger(data.revision) || data.revision<1)
    throw Error('ASA Lab не подтвердила редакцию детали.');
  const part=parseCadDocument(data.document);
  if (part.kind!=='part'||part.units!=='mm') throw Error('Выберите деталь в миллиметрах.');
  return {...choice,revision:data.revision,part};
}
