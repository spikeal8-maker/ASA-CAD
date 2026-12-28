import type { ParameterPanelProps } from '../ParameterPanel';
import { ExtrudeProfilePicker } from '../ExtrudeProfilePicker';
import { KIcon } from './KompasIcon';
import { KompasParameterFrame as Frame } from './KompasParameterFrame';
import { NumberField } from './KompasSketchToolPanel';
import { kompasShell } from './kompasShellStore';
import './kompas-extrusion.css';

export function KompasExtrusion({p}:{p:ParameterPanelProps}) {
  const e = p.extrude;
  const cut = p.activeCommand === 'part.cutExtrude';
  const blind = cut && e.cutEnd === 'blind';
  const title = e.editingId ? (cut ? 'Правка выреза' : 'Правка выдавливания')
    : cut ? 'Вырезать выдавливанием' : 'Элемент выдавливания';
  const error = cut ? e.cutValidationError ?? kompasShell.commands.unavailable('part.cutExtrude') : e.validationError;
  const canCommit = !!e.profileId && !error;
  const commit = () => {
    if (!canCommit) return;
    if (cut) p.onCut();
    else void e.commit();
  };
  const direction = cut ? blind ? 'Внутрь тела' : 'В обе стороны'
    : e.symmetric ? 'В обе стороны' : e.reverse ? 'Обратное' : 'Прямое';
  const hint = !e.profileId ? 'Выберите эскиз с замкнутым контуром'
    : cut ? blind ? 'Глубина от поверхности тела' : 'Вырез по всей толщине тела'
    : e.symmetric ? 'Половина высоты с каждой стороны' : 'На расстояние';
  return <Frame title={title} icon={cut?'cut':'extrude'} canCommit={canCommit} onCommit={commit} onCancel={p.onCancel}
    cancelLabel={cut?'Отмена':undefined} className={cut?'cut-extrude-parameter-panel k-extrusion':'k-extrusion'}
    data={cut?{'data-cut-profile-id':e.profileId??''}:{'data-extrude-profile-id':e.profileId??''}}
    error={!!error} message={error??hint}>
    <div className="k-extrude-head">{e.editingId?'Редактирование операции':'Основные параметры'}</div>
    <div className="k-pp-row">
      <div className="k-pp-label">Эскиз</div>
      <ExtrudeProfilePicker e={e}/>
    </div>
    {(!cut || blind) && <div className="k-pp-row k-hl">
      <div className="k-pp-label">{cut?'Глубина':'Высота'}, мм{!cut && <small>Расстояние</small>}</div>
      <NumberField label={cut?'Глубина':'Расстояние'} value={cut?e.cutDistance:e.distance}
        onChange={cut?e.setCutDistance:e.setDistance} onEnter={commit}/>
      {!cut && <button type="button" className="k-pp-side" aria-label="Обратное направление"
        title={e.symmetric?'Выключите симметрию, чтобы изменить направление':'Обратное направление'}
        aria-pressed={e.reverse} disabled={e.symmetric} onClick={e.toggleReverse}>
        <KIcon name="arrowR" size={17}/>
      </button>}
    </div>}
    {cut && <div className="k-pp-row">
      <div className="k-pp-label">{blind?'Способ':'Глубина'}</div>
      <div role="group" aria-label="Способ выреза" className="k-cut-method">
        <button type="button" aria-pressed={!blind} onClick={()=>e.setCutEnd('through-all')}>Сквозь всё</button>
        <button type="button" aria-pressed={blind} onClick={()=>e.setCutEnd('blind')}>На глубину</button>
      </div>
    </div>}
    <div className="k-pp-row k-direction">
      <div className="k-pp-label">Направление</div>
      <div className="k-extrude-info">
        <span>{direction}</span>
        {!cut && <button type="button" className="k-toggle" role="switch" aria-checked={e.symmetric}
          aria-label="Симметрично" onClick={()=>e.setSymmetric(!e.symmetric)}>
          <i className="k-knob" /><i className="k-ring" />
        </button>}
        {!cut && <span>Симметрично</span>}
      </div>
    </div>
    <div className="k-pp-row">
      <label className="k-pp-label" htmlFor="k-extrude-operation">Операция</label>
      <select disabled={!!e.editingId} id="k-extrude-operation" className="k-pp-field" value={cut?'cut':'new'} onChange={event=>{
        if(event.target.value==='cut') kompasShell.run('part.cutExtrude','Вырезать выдавливанием');
        else kompasShell.run('part.extrude','Элемент выдавливания');
      }}>
        <option value="new" disabled={!e.canStart}>{e.additive?'Объединение':'Новое тело'}</option>
        <option value="cut" disabled={!!kompasShell.commands.unavailable('part.cutExtrude')}>Вырезание</option>
      </select>
    </div>
    {e.profileFields?.map(f=><label className="k-pp-row" key={f.key}>
      <span className="k-pp-label">{f.name}</span>
      <input type="number" step="any" className="k-pp-field" aria-label={f.name}
        value={Number.isFinite(f.value)?f.value:''} onChange={ev=>f.set(ev.target.valueAsNumber)}/>
      <span>мм</span>
    </label>)}
    <div className="k-extrude-plane">Нормаль к плоскости эскиза</div>
    <details>
      <summary>Область применения и ограничения</summary>
      <p>{cut?'Вырез выполняется в имеющемся теле.':'Первое выдавливание создаёт тело. Следующие выдавливания объединяются с ним.'}</p>
      <p>Используется весь замкнутый профиль. Для смены профиля выберите другой эскиз в списке.</p>
      <p>Не поддерживаются разная длина по сторонам, произвольное направление и ограничение по вершине или поверхности.</p>
    </details>
  </Frame>;
}
