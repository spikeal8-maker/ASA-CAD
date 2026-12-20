import type { CadApplication } from '../contracts/application';
import type { CadCommand } from '../contracts/commands';
import type { CadStableReferenceId } from '../contracts/ids';
import type { CadReferenceCaptureRequest } from '../contracts/runtime';
import { serializeCadDocument } from '../contracts/document';
import type { CadViewportPick } from '../contracts/render';

const active = new WeakSet<CadApplication>();

/** Both shells capture the picked edge and its operation in a single history frame. */
export async function commitEdgeBlend(
  app: CadApplication, pick: CadViewportPick | null, kind: 'fillet' | 'chamfer',
  size: number, report: (message: string) => void,
): Promise<boolean> {
  const fillet = kind === 'fillet';
  const fail = (message: string) => { report(message); return false; };
  if (!Number.isFinite(size) || size <= 0) {
    return fail(fillet ? 'Радиус скругления должен быть больше 0' : 'Расстояние фаски должно быть больше 0');
  }
  if (pick?.kind !== 'edge' || !pick.sourceFeatureId) return fail('Выберите ребро модели');
  return commit(app,[{
    kind: 'edge', sourceFeatureId: pick.sourceFeatureId, point: pick.point, semanticRole: kind + '-edge',
  }], references => fillet
    ? { id: 'feature.fillet', payload: { references, radius: size } }
    : { id: 'feature.chamfer', payload: { references, distance: size } },
    fillet ? 'Перестроение скругления…' : 'Перестроение фаски…',
    fillet ? 'Скругление не построено. Уменьшите радиус или выберите другое ребро'
      : 'Фаска не построена. Уменьшите расстояние или выберите другое ребро', report);
}

export function commitFullFillet(app: CadApplication, picks: readonly CadViewportPick[],
  report: (message: string) => void): Promise<boolean> {
  if (picks.length !== 3 || picks.some(p=>p.kind!=='face'||!p.sourceFeatureId)) {
    report('Выберите две противоположные грани и торец');
    return Promise.resolve(false);
  }
  return commit(app,picks.map((p,i)=>({
    kind:'face',sourceFeatureId:p.sourceFeatureId!,point:p.point,semanticRole:'full-fillet-face-'+(i+1),
  })), references=>({id:'feature.fullFillet',payload:{references}}),
    'Перестроение полного скругления…','Проверьте три плоские грани и толщину торца',report);
}

async function commit(app:CadApplication, requests:CadReferenceCaptureRequest[],
  build:(references:CadStableReferenceId[])=>CadCommand, progress:string, failure:string,
  report:(message:string)=>void) {
  if (active.has(app)) return false;
  const fail = (message: string) => { report(message); return false; };
  const part = app.getDocument();
  const source = part.kind==='part' ? part.features.filter(f=>!f.suppressed).at(-1)?.id : undefined;
  if (!source || requests.some(p=>p.sourceFeatureId!==source)) return fail('Модель изменилась. Повторите выбор');
  if (!app.executeReferenced || !app.discardLastChange) return fail('Редактирование рёбер недоступно');
  active.add(app);
  let pending: string | undefined;
  try {
    const rebuild = () => app.execute({ id: 'document.rebuild', payload: {} });
    if (!['clean','warning'].includes(app.getState().recompute.status)) {
      const result = await rebuild();
      if (!result.ok || part !== app.getDocument()) return fail('Не удалось подготовить модель. Повторите выбор');
    }
    const result = await app.executeReferenced(requests,build);
    if (!result.ok || !result.changed) return fail(result.error?.message ?? 'Не удалось изменить ребро');
    pending = serializeCadDocument(app.getDocument());
    report(progress);
    const rebuilt=await rebuild();
    if (!rebuilt.ok) {
      if(requests.length===3 && rebuilt.error?.message && /[а-яА-Я]/.test(rebuilt.error.message))
        failure=rebuilt.error.message;
      throw Error();
    }
    return true;
  } catch {
    if (!pending) return fail('Не удалось определить геометрию. Повторите выбор');
    // Never roll back a different command or a document opened during the rebuild.
    if (pending !== serializeCadDocument(app.getDocument())) return fail('Модель изменилась. Проверьте дерево операций');
    const restored = await app.discardLastChange().catch(() => null);
    if (!restored?.ok) return fail('Не удалось восстановить модель после ошибки построения');
    return fail(failure);
  } finally {
    active.delete(app);
  }
}
