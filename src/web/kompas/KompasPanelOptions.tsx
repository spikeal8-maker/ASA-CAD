import React from 'react';
import { createPortal } from 'react-dom';

const key = 'asa-cad:kompas:parameter-panel';
const defaults = { hints: true, large: false };
type Options = typeof defaults;

function load(): Options {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? '{}');
    return { hints: value.hints !== false, large: value.large === true };
  } catch { return defaults; }
}

let current = load();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function usePanelOptions() {
  return React.useSyncExternalStore(subscribe, () => current, () => defaults);
}

function Popup({title,close,children,accept}:React.PropsWithChildren<{
  title:string; close():void; accept?():void;
}>) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  },[]);
  return createPortal(<dialog className="k-ui k-panel-options" aria-label={title} ref={ref}
    onKeyDown={e => e.stopPropagation()} onCancel={close}>
    <h2>{title}</h2>
    <div>{children}</div>
    <footer>
      <button type="button" onClick={close}>{accept ? 'Отмена' : 'Закрыть'}</button>
      {accept && <button type="button" onClick={accept}>Применить</button>}
    </footer>
  </dialog>,document.body);
}

export function PanelOptions({close}:{close():void}) {
  const [draft, set] = React.useState(current);
  const apply = () => {
    current = draft;
    try { window.localStorage.setItem(key, JSON.stringify(current)); } catch { /* Keep session preferences. */ }
    listeners.forEach(listener => listener());
    close();
  };
  return <Popup title="Настройки панели" close={close} accept={apply}>
    <label><input type="checkbox" checked={draft.large} onChange={e => set({...draft,large:e.target.checked})}/>Крупные поля ввода</label>
    <label><input type="checkbox" checked={draft.hints} onChange={e => set({...draft,hints:e.target.checked})}/>Подсказки к командам</label>
    <small>Сообщения об ошибках показываются всегда.</small>
  </Popup>;
}

const tips: Record<string, string[]> = {
  ts_sketch: ['Выберите плоскость XY, XZ или YZ для первого эскиза. На готовом теле укажите плоскую грань.',
    'Проверьте опорный объект и нажмите галочку. Выберите инструмент для построения контура.'],
  line: ['Задайте начало отрезка на поле или введите координаты первой точки.',
    'Укажите конец отрезка или задайте длину и угол. Чтобы закончить ввод, нажмите Esc.'],
  rectangle: ['Задайте ширину и высоту прямоугольника в миллиметрах. Между полями можно перейти клавишей Tab.',
    'Нажмите галочку для построения. На поле прямоугольник можно задать по двум противоположным углам.'],
  circle: ['Укажите центр окружности, затем точку на ней или введите диаметр.',
    'Для окружности в начале координат сразу введите диаметр и нажмите Enter.'],
  arc: ['Укажите центр дуги и её начальную точку. Чтобы зафиксировать радиус, введите его до выбора начальной точки.',
    'Покажите конечную точку дуги. Для завершения команды нажмите Esc.'],
  cut: ['Создайте эскиз выреза на плоской грани. Замкните контур и завершите эскиз.',
    'Для сквозного выреза выберите «Сквозь всё». Для глухого выберите «На глубину» и введите глубину в миллиметрах.',
    'Подтвердите вырез галочкой.'],
  extrude: ['Завершите эскиз с замкнутым контуром. Проверьте его название в поле «Сечение».',
    'Введите положительное расстояние в миллиметрах. Выберите обратное направление или включите симметричное выдавливание.',
    'Нажмите галочку для построения тела.'],
};

export function CommandHelp({icon,title,close}:{icon:string;title:string;close():void}) {
  return <Popup title={'Справка · '+title} close={close}>
    <ol>{(tips[icon] ?? ['Заполните поля команды и подтвердите построение галочкой.']).map(step => <li key={step}>{step}</li>)}</ol>
    <small>Крестик на панели параметров прерывает текущую команду.</small>
  </Popup>;
}
