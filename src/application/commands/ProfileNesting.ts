import type {CadSketch} from '../../contracts/document';
import type {CadSketchEntityId} from '../../contracts/ids';
import {refreshSketchPatterns} from '../../contracts/sketchPatterns';
import {analyzePrismProfiles,type CadProfileLoop,type CadSketchProfile} from '../SketchProfile';

function parents(profiles:CadSketchProfile[]){
  const map=new Map<CadSketchEntityId,string>();
  const ids=(loop:CadProfileLoop)=>loop.circle?[loop.circle.entityId]:loop.segments.map(s=>s.entityId);
  for(const profile of profiles){
    const outer=ids(profile.outer).sort();
    for(const id of outer)map.set(id,'');
    for(const hole of profile.holes)for(const id of ids(hole))map.set(id,outer[0]);
  }
  return map;
}

/** Pattern edits may insert/remove loops. Every surviving curve has to stay
 * an outside contour or remain inside its original owner. */
export function checkProfileEdit(before:CadSketch,after:CadSketch){
  const old=analyzePrismProfiles(before);
  const preview={...after};
  refreshSketchPatterns(preview);
  if(!old.ok)return preview;
  const next=analyzePrismProfiles(preview);
  if(next.ok){
    const previous=parents(old.profiles),current=parents(next.profiles);
    const changed=[...current].some(([id,owner])=>previous.has(id)&&previous.get(id)!==owner);
    // A brand new copy has no previous owner to check. It must still be a
    // cutout if its seed was a cutout, including when both loops are copied.
    const inverted=preview.patterns?.some(p=>p.copies.some((id,i)=>{
      const source=p.sources[i%p.sources.length];
      return !previous.has(id)&&current.has(id)&&current.has(source)&&!!current.get(id)!==!!current.get(source);
    }));
    if(!changed&&!inverted)return preview;
  }
  throw Error('Проверьте размеры и шаг массива. Контуры должны сохранять вложенность и не пересекаться.');
}
