import type { CadFeature, CadPartDocument } from './document';

export function validatePartDraft(part: Readonly<CadPartDocument>, feature: CadFeature, index: number) {
  const { angle, plane } = feature.parameters;
  if (typeof angle !== 'number' || !Number.isFinite(angle) || Math.abs(angle) < 0.01 || Math.abs(angle) > 89.99) {
    throw Error('Укажите угол уклона от 0,01° до 89,99° в любом направлении');
  }
  if (plane !== 'XY' && plane !== 'XZ' && plane !== 'YZ' && plane !== 'face' && plane !== 'edge') {
    throw Error('Выберите опорную плоскость уклона');
  }
  const ids = feature.inputReferences;
  if (!Array.isArray(ids) || ids.length !== (plane === 'face'||plane==='edge' ? 2 : 1) || new Set(ids).size !== ids.length) {
    throw Error('Выберите грань уклона и опорную плоскость');
  }
  const axes = ids.map((id,i) => {
    const ref = part.stableReferences.find(item => item.id === id);
    if(plane==='edge'&&i===1){
      if(ref?.locator?.kind!=='edge'||ref.locator.curve!=='line')throw Error('Для базовой линии выберите прямое ребро');
    }else if (ref?.locator?.kind !== 'face' || ref.locator.surf !== 'plane') throw Error('Для уклона нужна плоская грань');
    if (!part.features.some((source, n) => n < index && source.id === ref.ownerFeatureId)) {
      throw Error('Не найдена исходная операция для уклона');
    }
    const axis = ref.locator.axis;
    if (!Array.isArray(axis) || axis.length !== 3 || !axis.every(Number.isFinite) || Math.abs(Math.hypot(...axis) - 1) > 1e-7) {
      throw Error('Не определена нормаль плоской грани');
    }
    return axis as number[];
  });
  const normal = plane === 'face'||plane==='edge' ? axes[1] : [+(plane === 'YZ'), +(plane === 'XZ'), +(plane === 'XY')];
  if (Math.abs(axes[0].reduce((sum, value, n) => sum + value * normal[n], 0)) > 1e-7) {
    throw Error('Грань уклона должна быть перпендикулярна опорной плоскости');
  }
}
