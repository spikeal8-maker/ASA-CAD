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
  const limits=e.limits??{},stop=limits.endPlane;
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
    : stop?'До выбранной границы':e.symmetric ? 'Половина высоты с каждой стороны' : 'На расстояние';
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
      {!cut&&stop?<span>{e.stops?.find(s=>s.id===stop)?.name??'Нет опоры'}</span>:
        <NumberField label={cut?'Глубина':'Расстояние'} value={cut?e.cutDistance:e.distance}
          onChange={cut?e.setCutDistance:e.setDistance} onEnter={commit}/>}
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
    <div className="k-extrude-plane">{!cut && (limits.slopeU || limits.slopeV)
      ? 'Наклонное направление относительно эскиза' : 'Нормаль к плоскости эскиза'}</div>
    {!cut&&e.setLimits&&<>
      {!e.symmetric&&<>
        <label className="k-pp-row"><span className="k-pp-label">До объекта</span>
          <select className="k-pp-field" aria-label="Граница выдавливания" style={{gridColumn:'2/-1'}}
            value={stop??''} onChange={ev=>e.setLimits!({...limits,endPlane:ev.target.value||undefined})}>
            <option value="">Заданная длина</option>
            {e.stops?.map(s=><option key={s.id} value={s.id}>{s.normal?'Плоскость':'Точка'} · {s.name}</option>)}
            {!e.stops?.length&&<option disabled>Постройте плоскость или точку</option>}
          </select>
        </label>
        <div className="k-pp-row"><span className="k-pp-label">Вторая сторона</span>
          <NumberField label="Вторая сторона" min={0} value={limits.backDistance??0}
            onChange={v=>e.setLimits!({...limits,backDistance:v})} onEnter={commit}/>мм
        </div>
      </>}
      <details open={limits.slopeU||limits.slopeV?true:undefined}>
        <summary>Направление выдавливания</summary>
        {(['slopeU','slopeV'] as const).map((field,i)=><div className="k-pp-row" key={field}>
          <span className="k-pp-label">Сдвиг {'UV'[i]} / мм</span>
          <NumberField label={'Сдвиг '+('UV'[i])} min={-100} value={limits[field]??0}
            onChange={v=>e.setLimits!({...limits,[field]:v})} onEnter={commit}/>мм
        </div>)}
        <p>Смещение вдоль осей эскиза за 1 мм по нормали. При нулевых значениях выдавливание перпендикулярно эскизу.</p>
      </details>
    </>}
    <details>
      <summary>Область применения и ограничения</summary>
      <p>{cut?'Вырез выполняется в имеющемся теле.':'Первое выдавливание создаёт тело. Следующие выдавливания объединяются с ним.'}</p>
      <p>Используется весь замкнутый профиль. Для смены профиля выберите другой эскиз в списке.</p>
      {!cut&&<p>Для ограничения постройте вспомогательную плоскость или точку. Опора должна находиться за всем профилем. Вторая сторона задаётся отдельно.</p>}
    </details>
  </Frame>;
}
