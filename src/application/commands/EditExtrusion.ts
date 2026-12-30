import type { CadCommand, CadCommandResult } from '../../contracts/commands';
import type { CadPartDocument } from '../../contracts/document';
import { rebindExtrusion } from './ProfileReferences';
import { editOperation } from './EditOperation';
import {readLimits,stopOf} from '../../contracts/PrismLimits';

type Edit = CadCommand<'feature.extrude' | 'feature.cutExtrude'>;
const special = ['hole', 'entrySide', 'entryPosition', 'bottom', 'coneAngle', 'start'] as const;
const invalid = (message: string): CadCommandResult =>
  ({ ok: false, changed: false, error: { code: 'CAD_INVALID_EXTRUSION_EDIT', message } });

/** Edit the existing history entry. Never copy a transient command payload into the document. */
export function editExtrusion(part: CadPartDocument, command: Edit): CadCommandResult {
  const { editId, sketchId } = command.payload;
  const target = part.features.find(f => f.id === editId);
  const type = command.id === 'feature.extrude' ? 'extrude' : 'cut-extrude';
  if (!target || target.type !== type || target.suppressed || !part.bodies.length) {
    return invalid('Операция не найдена, подавлена или имеет другой тип.');
  }
  const old = target.parameters;
  const sketch = part.sketches.find(s => s.id === sketchId);
  if (old.sketchId !== sketchId || !sketch) {
    return invalid('Для изменения операции нужен её исходный эскиз.');
  }
  const input: Record<string, unknown> = command.payload;
  if (special.some(key => old[key] !== undefined || input[key] !== undefined)) {
    return invalid('Для этой операции требуются специальные параметры отверстия или начального смещения.');
  }
  const {profileValues}=command.payload;
  if(profileValues&&Object.keys(profileValues).length){
    if(Object.keys(profileValues).some(k=>!k.startsWith('profile.')))return invalid('Выберите размер профиля.');
    // Both changes share one history record and one OCC replay. Keep the
    // original document intact if direction or cut bounds fail validation.
    const pending=structuredClone(part);
    const resize=editOperation(pending,{featureId:target.id,values:profileValues});
    const plain={...command,payload:{...command.payload,profileValues:undefined}} as Edit;
    const result=editExtrusion(pending,plain);
    if(!result.ok)return result;
    const changed=result.changed||resize.changed;
    if(changed)Object.assign(part,pending);
    return {ok:true,changed};
  }

  // Keep the exact identity, references and any unrelated parameters of the history entry.
  const next = { ...old };
  if (command.id === 'feature.extrude') {
    const { distance, symmetric, reverse, requireGrowth } = command.payload;
    if (!Number.isFinite(distance) || distance <= 0) return invalid('Высота должна быть больше нуля.');
    if ([symmetric, reverse, requireGrowth].some(v => v !== undefined && typeof v !== 'boolean') ||
        (symmetric && reverse)) return invalid('Проверьте направление выдавливания.');
    next.distance = distance;
    if (symmetric !== undefined || reverse) next.symmetric = symmetric ?? false;
    if (reverse !== undefined || symmetric) next.reverse = reverse ?? false;
    const keys=['backDistance','endPlane','slopeU','slopeV'];
    if(keys.some(k=>Object.hasOwn(input,k))){
      try{
        const values=readLimits({...input,symmetric:next.symmetric});
        if(values.endPlane)stopOf(part,values.endPlane);
        for(const k of keys)delete next[k];
        Object.assign(next,values);
      }catch(e){return invalid((e as Error).message);}
    }
    if (old.distance === distance && !!old.reverse === !!next.reverse && !!old.symmetric === !!next.symmetric&&
      keys.every(k=>old[k]===next[k])) {
      return { ok: true, changed: false };
    }
    if (requireGrowth) next.requireGrowth = true;
  } else {
    const { end, distance, anchor } = command.payload;
    if (end !== 'blind' && end !== 'through-all') return invalid('Проверьте способ выреза.');
    next.end = end;
    if (end === 'blind') {
      if (typeof distance !== 'number' || !Number.isFinite(distance) || distance <= 0) {
        return invalid('Глубина выреза должна быть больше нуля.');
      }
      if (anchor !== undefined && anchor !== 'profile' && anchor !== 'support') {
        return invalid('Проверьте привязку глухого выреза.');
      }
      next.distance = distance;
      if (anchor !== undefined) next.anchor = anchor;
      else if (old.end !== 'blind') {
        // A missing anchor on legacy blind cuts means a raw negative prism.
        // A newly bounded cut must instead start on the actual stock.
        next.anchor = ['XY', 'XZ', 'YZ'].includes(sketch.support) ? 'profile' : 'support';
      }
    } else {
      delete next.distance;
      delete next.anchor;
    }
    if (old.end === next.end && old.distance === next.distance && old.anchor === next.anchor) {
      return { ok: true, changed: false };
    }
  }
  if (target.type === 'extrude') rebindExtrusion(part, target, next);
  target.parameters = next;
  return { ok: true, changed: true };
}
