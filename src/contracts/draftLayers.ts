import type { DraftEntity } from './drafting';

export type DraftLayer = { name:string; visible:boolean };
export const baseLayer = 'Основной';

export function checkLayers(layers:DraftLayer[] | undefined, entities:DraftEntity[]) {
  const names=new Set([baseLayer]);
  if (layers!==undefined) {
    if (!Array.isArray(layers)) throw Error('Ожидается список слоёв');
    for (const layer of layers) {
      if (typeof layer.name!=='string' || !layer.name.trim() || layer.name.length>64 || typeof layer.visible!=='boolean'
        || names.has(layer.name)) throw Error('Укажите уникальное имя слоя');
      names.add(layer.name);
    }
  }
  if (entities.some(e=>e.layer!==undefined && !names.has(e.layer))) throw Error('Слой не найден или содержит объекты');
}

export function visibleEntities(entities:DraftEntity[],layers:DraftLayer[]) {
  const hidden=new Set(layers.filter(l=>!l.visible).map(l=>l.name));
  if(!hidden.size) return entities;
  const ids=new Set(entities.filter(e=>hidden.has(e.layer ?? baseLayer)).map(e=>e.id));
  return entities.filter(e=>!ids.has(e.id) && !(e.source && ids.has(e.source)) && !e.links?.some(r=>r && ids.has(r.id)));
}
