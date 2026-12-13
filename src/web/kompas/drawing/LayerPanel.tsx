import { useState } from 'react';
import { baseLayer, type DraftLayer } from '../../../contracts/draftLayers';
import type { CadApplication } from '../../../contracts/application';
import type { DraftController } from './useDraftCommands';
import { KIcon } from '../KompasIcon';

export function LayerPanel({c,app}:{c:DraftController;app:CadApplication}) {
  const [name,rename]=useState('');
  async function change(layers:DraftLayer[],active?:string) {
    const result=await app.execute({id:'draft.layers',payload:{sheetId:c.sheet?.id,layers}});
    if (!result.ok) {c.warn(result.error?.message ?? 'Ошибка изменения слоёв');return;}
    c.warn(''); rename('');
    if (active) c.chooseLayer(active);
  }
  return <div className="kd-form">
    <form className="kd-switch" onSubmit={e=>{ e.preventDefault(); const value=name.trim();
      void change([...c.layers,{name:value,visible:true}],value); }}>
      <input placeholder="Имя нового слоя" aria-label="Имя нового слоя" maxLength={64} required value={name} onChange={e=>rename(e.target.value)}/>
      <button disabled={!name.trim()} aria-label="Добавить слой">＋</button>
    </form>
    {[{name:baseLayer,visible:true},...c.layers].map(l=><div key={l.name} className="kd-layer">
      <button title="Сделать текущим" disabled={!l.visible} aria-pressed={l.name===c.layer} onClick={()=>c.chooseLayer(l.name)}>{l.name}</button>
      {l.name!==baseLayer && <>
        <button aria-label={(l.visible?'Скрыть ':'Показать ')+l.name}
          onClick={()=>void change(c.layers.map(v=>l===v?{...l,visible:!l.visible}:v))}><KIcon name={l.visible?'eye':'hide'}/></button>
        <button aria-label={'Удалить слой '+l.name} onClick={()=>void change(c.layers.filter(v=>v!==l))}>×</button>
      </>}
    </div>)}
    <p>Новые объекты попадают на текущий слой. Скрытый слой не выводится на печать и в SVG. Удалять можно только пустые слои.</p>
  </div>;
}
