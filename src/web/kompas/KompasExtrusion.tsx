import type { ParameterPanelProps } from '../ParameterPanel';
import { KIcon } from './KompasIcon';
import { KompasParameterFrame as Frame } from './KompasParameterFrame';
import { NumberField } from './KompasSketchToolPanel';
import './kompas-extrusion.css';

export function KompasExtrusion({p}:{p:ParameterPanelProps}) {
  const e = p.extrude;
  const cut = p.activeCommand === 'part.cutExtrude';
  const blind = cut && e.cutEnd === 'blind';
  const title = cut ? 'Вырезать выдавливанием' : 'Элемент выдавливания';
  const error = cut ? e.cutValidationError : e.validationError;
  const canCommit = !!e.profileId && !error;
  const commit = () => {
    if (!canCommit) return;
    if (cut) p.onCut();
    else void e.commit();
  };
  const hint = !e.profileId ? 'Выберите эскиз с замкнутым контуром'
    : cut ? blind ? 'Задайте глубину выреза в миллиметрах' : 'Контур будет вырезан насквозь'
    : e.symmetric ? 'Общая длина делится поровну между сторонами эскиза' : 'Укажите расстояние и направление выдавливания';
  return <Frame title={title} icon={cut?'cut':'extrude'} canCommit={canCommit} onCommit={commit} onCancel={p.onCancel}
    cancelLabel={cut?'Отмена':undefined} className={cut?'cut-extrude-parameter-panel k-extrusion':'k-extrusion'}
    data={cut?{'data-cut-profile-id':e.profileId??''}:{'data-extrude-profile-id':e.profileId??''}}
    error={!!error} message={error??hint}>
    <div className="k-extrude-caption">Основные параметры</div>
    <div className="k-pp-row">
      <div className="k-pp-label">Сечение</div>
      <span className="k-extrude-info"><KIcon name="ts_sketch" size={16}/>{e.profileName??'Не выбрано'}</span>
    </div>
    <div className="k-pp-row">
      <div className="k-pp-label">Способ</div>
      {cut ? <div role="group" aria-label="Способ выреза" className="k-cut-method">
        <button type="button" aria-pressed={!blind} onClick={()=>e.setCutEnd('through-all')}>Сквозь всё</button>
        <button type="button" aria-pressed={blind} onClick={()=>e.setCutEnd('blind')}>На глубину</button>
      </div> : <span className="k-extrude-info"><KIcon name="m_dist" size={16}/>На расстояние</span>}
    </div>
    {(!cut || blind) && <div className="k-pp-row k-hl">
      <div className="k-pp-label">{cut?'Глубина':'Расстояние'}, мм
        {!cut && <small>{e.symmetric?'В обе стороны':e.reverse?'Обратное':'Прямое'}</small>}
      </div>
      <NumberField label={cut?'Глубина':'Расстояние'} value={cut?e.cutDistance:e.distance}
        onChange={cut?e.setCutDistance:e.setDistance} onEnter={commit}/>
      {!cut && <button type="button" className="k-pp-side" aria-label="Обратное направление"
        title={e.symmetric?'Выключите симметрию, чтобы изменить направление':'Обратное направление'}
        aria-pressed={e.reverse} disabled={e.symmetric} onClick={e.toggleReverse}>
        <KIcon name="arrowR" size={17}/>
      </button>}
    </div>}
    {!cut && <div className="k-pp-row">
      <div className="k-pp-label">Симметрично</div>
      <button type="button" className="k-toggle" role="switch" aria-checked={e.symmetric}
        aria-label="Симметрично" onClick={()=>e.setSymmetric(!e.symmetric)}>
        <i className="k-knob" /><i className="k-ring" />
      </button>
    </div>}
    <div className="k-pp-row">
      <div className="k-pp-label">Направление</div>
      <span className="k-extrude-info">Нормаль к плоскости эскиза</span>
    </div>
    <details>
      <summary>Область применения и ограничения</summary>
      <p>{cut?'Вырез выполняется в имеющемся теле по выбранному эскизу.':'Первое выдавливание создаёт тело. Следующие выдавливания объединяются с ним.'}</p>
      <p>Используется весь профиль. Чтобы выбрать другой эскиз, отмените команду и укажите его в дереве.</p>
      <p>Ядро пока не поддерживает уклон, тонкую стенку, разную длину по сторонам, произвольное направление и ограничение по вершине или поверхности.</p>
      {!cut && <p>Для вычитания выберите «Вырезать выдавливанием». Пересечение и отдельное второе тело недоступны.</p>}
    </details>
  </Frame>;
}
