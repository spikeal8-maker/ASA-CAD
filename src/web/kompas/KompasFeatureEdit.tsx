import type {CadFeature} from '../../contracts/document';
import {KIcon} from './KompasIcon';

export const FEATURE_ICON:Record<string,string> = {
  objects:'ts_solid', extrude:'extrude', 'cut-extrude':'cut', fillet:'fillet', chamfer:'chamfer3d',
  shell:'shell', draft:'draft', 'full-fillet':'fullfillet', 'face-prism':'moveface', revolve:'rotate', 'cut-revolve':'rotate',
};

/** Source geometry is addressable even when its faces are covered by later operations. */
export function KompasFeatureEdit({feature,edit}:{feature:CadFeature;edit():void}) {
  const source = feature.type==='objects';
  return <button type="button" className="k-row-edit" data-feature-edit-id={feature.id}
    aria-label={source?'Изменить исходные фигуры':'Редактировать '+feature.name}
    data-edit-objects={source?'':undefined} data-tip={source?'Размеры и положение фигур':'Редактировать операцию'}
    onClick={e=>{ e.stopPropagation(); edit(); }}>
    {source?'Изменить':<KIcon name="pipette" size={14}/>}
  </button>;
}
