/* Главное меню — пункты сняты с КОМПАС-3D v23 (2026-10-02), перенесено из прототипа #170 (тег ui-reference-20261004).
   l — подпись, i — значок, k — сочетание клавиш, d — недоступен, s — подменю, a — действие оболочки, id — команда реестра ASA-CAD. */
import { M, S, leaf, NOT_CAPTURED, type KompasMenuContext, type KompasMenuEntry, type KompasViewName } from './kompasMenuTypes';
import { viewMenus } from './kompasViewMenus';
import { kompasApplicationsMenu, kompasModelingMenu } from './kompasModelingMenus';

export interface KompasMenuLists {
  menus: Record<string, () => KompasMenuEntry[]>;
  zoom(): KompasMenuEntry[];
  display(withEdges?: boolean): KompasMenuEntry[];
  hide(): KompasMenuEntry[];
  vis(): KompasMenuEntry[];
  filter(): KompasMenuEntry[];
}

export function kompasMenus(ctx: KompasMenuContext): KompasMenuLists {
  const { ZOOM_ITEMS, PAN_ITEMS, ORIENT_ITEMS, HIDE_ITEMS, VIS_ITEMS, DISPLAY_ITEMS, FILTER_ITEMS } = viewMenus(ctx);
  const menus: Record<string, () => KompasMenuEntry[]> = {
 'Файл':()=>[M('Создать...',{i:'new',k:'Ctrl+N',id:'system.new'}),M('Открыть...',{i:'open',k:'Ctrl+O',id:'system.open'}),M('Открыть с проверкой...'),M('Чертёж из детали',{i:'linkdraw',id:'part.createDrawing'}),S,
   M('Недавние',{s:()=>[M('Нет недавних документов',{d:true}),S,M('Очистить список недавних',{d:true})]}),M('Специализация',{s:NOT_CAPTURED}),S,
   M('Закрыть',{a:ctx.closeTab,d:!ctx.closeTab}),M('Закрыть все документы',{d:true}),S,
   M('Сохранить',{i:'save',k:'Ctrl+S',id:'system.save'}),M('Сохранить как...',{i:'saveas',id:'system.saveAs'}),M('Сохранить все'),M('Сохранить как шаблон...'),S,
   M('Импорт 3D…',{id:'system.importBodies',i:'open'}),M('Экспорт',{id:'system.export'}),S,
   M('Предварительный просмотр...',{i:'preview',id:'part.printPreview'}),M('Отправить выделенное в предварительный просмотр...',{i:'preview',d:true}),M('Настроить предварительный просмотр',{s:NOT_CAPTURED}),M('Задание на печать',{s:NOT_CAPTURED}),M('Печать...',{i:'print',k:'Ctrl+P',id:'part.print'}),M('Специальная печать...',{i:'grid'}),S,
   M('Отправить'),S,M('Информация о документе...',{a:()=>ctx.openDocInfo()}),S,M('Выйти',{a:ctx.home,d:!ctx.home})],
 'Правка':()=>[M('Отменить',{i:'undo',k:'Ctrl+Z',id:'system.undo',d:!ctx.canUndo}),M('Повторить',{i:'redo',k:'Ctrl+Y',id:'system.redo',d:!ctx.canRedo}),S,
   M('Повторить последнюю команду',{k:'F4'}),S,M('Перенести на слой'),S,M('Изолировать связи',{d:true}),S,
   ctx.editSketch?.() ?? M('Редактировать',{i:'pipette',d:true}),M('Разрушить',{d:true}),M('Удалить историю построения'),M('Удалить',{i:'del',k:'Del',id:'sketch.entity.delete'}),S,M('Перестроить',{i:'refresh',id:'system.rebuild'}),S,
   M('Обновить операции копирования',{i:'rotate'}),M('Восстановить операции Контекстных связей',{s:NOT_CAPTURED})],
 'Выделить':()=>[...ctx.selection?.() ?? [],M('Рамкой',{i:'zoomwin'}),M('Секущей рамкой',{i:'zoomwin'}),M('По слою',{s:NOT_CAPTURED}),M('По зоне',{s:NOT_CAPTURED}),M('По видимости',{s:NOT_CAPTURED}),S,M('Фильтровать объекты',{s:FILTER_ITEMS})],
 'Вид':()=>[M('Масштаб',{s:ZOOM_ITEMS}),M('Сдвинуть',{i:'move',s:PAN_ITEMS}),M('Повернуть',{i:'rotate'}),M('Нормально к...',{i:'normal',a:()=>ctx.normal()}),M('Нормально с выравниванием',{i:'normal'}),M('Ориентация модели',{s:ORIENT_ITEMS}),S,
   M('Перспектива',{i:'persp'}),S,M('Отображение модели',{s:()=>DISPLAY_ITEMS(true)}),M('Схема освещения',{s:NOT_CAPTURED}),S,
   M('Скрыть',{s:HIDE_ITEMS}),M('Скрыть в компонентах',{s:NOT_CAPTURED}),S,
   M('Режим сечения модели',{s:NOT_CAPTURED}),S,M('Зоны модели',{s:NOT_CAPTURED}),S,M('Отображать',{s:VIS_ITEMS}),S,
   M('Изолировать объекты',{i:'grid',d:true}),S,M('Упрощенное отображение',{i:'shaded',on:()=>false}),S,M('Обновить изображение',{i:'refresh',k:'Ctrl+F9',a:()=>ctx.refreshView()})],
 'Эскиз':()=>[M('Создать эскиз',{i:'ts_sketch',id:'part.sketch.create'}),M('Рисунок...',{i:'layout',id:'part.datum.canvas'}),S,M('Автолиния',{i:'autoline',id:'sketch.polyline'}),M('Окружность',{s:()=>[M('Окружность',{i:'circle',id:'sketch.circle'})]}),M('Прямоугольник',{s:()=>[M('Прямоугольник',{i:'rectangle',id:'sketch.rectangle'})]}),M('Автоосевая',{i:'autoaxis'}),M('Спроецировать объект',{i:'project',id:'sketch.project'})],
 'Моделирование':kompasModelingMenu,
 'Оформление':()=>[M('Условное изображение резьбы',{i:'helix'}),M('Осевая линия',{i:'centerline'}),S,M('Линейный размер',{i:'dimlin'}),M('Угловой размер',{i:'dimang'}),M('Радиальный размер',{i:'dimrad'}),M('Диаметральный размер',{i:'dimdia'}),M('Размер дуги окружности',{i:'arc'}),S,
   M('Производные размеры',{i:'dimauto'}),M('Разместить производные размеры',{i:'dimh'}),S,M('Шероховатость',{i:'rough'}),M('База',{i:'datum'}),M('Линия-выноска',{i:'leader'}),M('Обозначение позиции',{i:'posnum'}),M('Допуск формы',{i:'tolframe'}),
   M('Знаки',{s:NOT_CAPTURED}),M('Надпись',{i:'textT'}),M('Таблица',{i:'grid'}),S,M('Технические требования',{s:NOT_CAPTURED}),M('Неуказанная шероховатость',{i:'rough'})],
 'Диагностика':()=>[M('Расстояние и угол',{i:'measure',id:'part.measureDistanceAngle'}),M('Длина ребра',{i:'medge',id:'part.measureEdge'}),M('Площадь',{i:'area',id:'part.measureArea'}),M('Взаимное отклонение',{i:'interf'}),S,
   M('МЦХ модели',{i:'mass',id:'part.measure'}),M('Информация об объекте',{i:'helpq',id:'part.objectInfo'}),S,M('Проверка коллизий',{i:'boolean',id:'part.interference'}),M('Проверка гладкости',{id:'part.checkTangency'}),M('Проверка непрерывности',{id:'part.checkContinuity'}),M('Анализ кривых и поверхностей',{s:NOT_CAPTURED}),M('Анализ отклонений',{i:'checkgeo',id:'part.checkGeometry'})],
 'Управление':()=>[M('Свойства редактируемой модели',{i:'params',a:()=>ctx.openDocInfo()}),S,M('Атрибуты...',{d:true}),M('Атрибуты документа...'),S,
   M('Создать чертеж',{i:'linkdraw',id:'part.createDrawing'}),M('Создать чертеж по шаблону',{i:'linkdraw',d:true}),M('Управление связанными чертежами',{i:'linkdraw',id:'part.linkedDrawings',d:true}),S,
   M('Управление исполнениями',{i:'collection'}),M('Создать исполнение',{i:'addpart'}),M('Создать вариант',{i:'copyobj'}),M('Передать в исполнения',{d:true}),S,M('Семейство моделей',{i:'gridpat'}),S,M('Преобразовать в деталь'),S,
   M('Макроэлемент',{s:NOT_CAPTURED}),M('Коллекция геометрии',{i:'collection',id:'part.collection'}),S,M('Управление слоями...',{i:'layers'}),S,M('Пересчет размеров',{s:NOT_CAPTURED}),S,M('Отчеты',{s:NOT_CAPTURED}),S,M('Спецификация',{s:NOT_CAPTURED})],
 'Настройка':()=>[M('Панели',{s:()=>[M('Показывать панели',{ck:()=>ctx.panelsOpen,a:()=>ctx.togglePanels()}),M('Дерево документа',{i:'tree',a:()=>ctx.showTab('tree')}),M('Параметры',{i:'params',a:()=>ctx.showTab('params')}),M('Переменные',{i:'fx',a:()=>ctx.showTab('vars')}),M('Библиотеки',{i:'libs',a:()=>ctx.showTab('libs')}),M('Состав изделия',{i:'tree'})]}),S,
   M('Восстановить лицензии',{d:true}),S,M('Библиотеки стилей',{s:NOT_CAPTURED}),S,M('Параметры...',{i:'gear',a:()=>ctx.openSettings()}),M('Загрузить параметры...'),M('Сохранить параметры...')],
 'Приложения':kompasApplicationsMenu,
 'Окно':()=>[M('Закрыть текущую вкладку',{a:ctx.closeTab,d:!ctx.closeTab}),...ctx.windows?.() ?? []],
 'Справка':()=>[M('Содержание'),S,M('Обучающие материалы'),M('Ресурсы в Интернете'),S,M('Использовать онлайн-справку',{}),S,
   M('Лицензионное соглашение'),M('Утилита ключа защиты...'),M('Просмотр списка обновлений...'),M('О программе...',{a:()=>ctx.openAbout()})],
 /* меню режима эскиза */
 'Вставка':()=>[M('Фрагмент...',{i:'collection'}),M('Изображение из вида другого чертежа...',{i:'linkdraw',d:true}),S,M('Рисунок...',{i:'layout',id:'part.datum.canvas'}),M('Гиперссылка...',{k:'Ctrl+L',d:true})],
 'Черчение':()=>[M('Вспомогательные прямые и точки',{s:()=>[M('Вспомогательная прямая',{i:'auxline',id:'sketch.construction'}),M('Точка',{i:'point3',id:'sketch.point'})]}),M('Локальная система координат',{i:'lcs'}),S,
   M('Спроецировать объект',{i:'project',id:'sketch.project'}),M('Объекты пересечения',{i:'condint',id:'sketch.section'}),S,
   M('Отрезок',{s:()=>[M('Отрезок',{i:'line',id:'sketch.line'})]}),M('Окружность',{s:()=>[M('Окружность',{i:'circle',id:'sketch.circle'})]}),M('Дуга',{s:()=>[M('Дуга',{i:'arc',id:'sketch.arc'})]}),M('Эллипс',{s:()=>[M('Эллипс',{i:'circle',id:'sketch.ellipse'})]}),M('Коническая кривая',{i:'conic'}),S,
   M('Автолиния',{i:'autoline',id:'sketch.polyline'}),S,M('Ломаная',{i:'polyline',id:'sketch.polyline'}),M('Сплайн по точкам',{i:'spline',id:'sketch.spline'}),M('Сплайн по полюсам',{i:'spline',id:'sketch.controlSpline'}),M('Кривая Безье',{i:'spline'}),M('Преобразовать в сплайн',{i:'spline',id:'sketch.toSpline'}),S,
   M('Фаска/Скругление',{s:()=>[M('Фаска',{i:'schamfer',id:'sketch.chamfer'}),M('Скругление',{i:'sfillet',id:'sketch.fillet'})]}),M('Прямоугольник',{s:()=>[M('Прямоугольник',{i:'rectangle',id:'sketch.rectangle'})]}),M('Паз',{s:()=>[M('Паз',{i:'rectangle'})]}),
   M('Надпись',{i:'textT',id:'sketch.text'}),M('Обозначение центра',{i:'connpoint'}),M('Круговая сетка центров',{i:'gridpat'}),M('Линейная сетка центров',{i:'grid'}),M('Автоосевая',{i:'autoaxis',id:'sketch.axisMark'}),S,
   M('Многоугольник',{i:'contour',id:'sketch.polygon'}),S,M('Собрать контур',{i:'contour'}),M('Эквидистанта',{i:'offset',id:'sketch.offset'}),S,
   M('Преобразовать',{s:()=>[M('Сдвиг',{i:'move',id:'sketch.move'}),M('Поворот',{i:'rotate',id:'sketch.rotate'}),M('Масштабирование',{i:'scale',id:'sketch.scale'}),M('Зеркально отразить',{i:'mirror',id:'sketch.mirror'})]}),
   M('Деформировать',{s:()=>[M('Сдвиг вершин в рамке',{id:'sketch.stretch'})]}),M('Копировать',{s:()=>[M('Массив по сетке',{id:'sketch.patternGrid'}),M('Массив по концентрической сетке',{id:'sketch.patternCircle'})]}),M('Усечь',{s:()=>[M('Усечь',{i:'trim',id:'sketch.trim'})]}),M('Удлинить',{i:'extend',id:'sketch.extend'})],
 'Ограничения':()=>[M('Горизонтальность',{i:'horizontal',id:'constraint.horizontal'}),M('Вертикальность',{i:'vertical',id:'constraint.vertical'}),S,M('Объединить точки',{i:'coincident',id:'constraint.coincident'}),M('Точка на середине кривой',{i:'pointon',id:'constraint.midpoint'}),M('Точка на кривой',{i:'pointon',id:'constraint.pointOnCurve'}),M('Симметрия двух точек',{i:'symmetric',id:'constraint.symmetric'}),M('Концентричность',{i:'concentric',id:'constraint.concentric'}),S,
   M('Параллельность',{i:'parallel',id:'constraint.parallel'}),M('Перпендикулярность',{i:'perpendicular',id:'constraint.perpendicular'}),M('Коллинеарность',{i:'line',id:'constraint.collinear'}),M('Биссектриса',{i:'dimang'}),M('Касание',{i:'tangent',id:'constraint.tangent'}),S,
   M('Зафиксировать',{s:()=>[M('Зафиксировать',{i:'fixed',id:'constraint.fixed'})]}),M('Равенство',{i:'equal',id:'constraint.equal'}),M('Установить значение размера',{i:'dimauto',id:'sketch.setDimension'}),M('Параметризовать объекты',{i:'dimang',id:'sketch.autoDimensions'}),S,
   M('Ограничения объекта',{i:'concentric'}),M('Удалить все ограничения',{i:'del'}),S,M('Отображать ограничения',{i:'showcons',id:'sketch.showConstraints'}),M('Отображать степени свободы',{i:'showcons'})]
  };
  return { menus, zoom: ZOOM_ITEMS, display: DISPLAY_ITEMS, hide: HIDE_ITEMS, vis: VIS_ITEMS, filter: FILTER_ITEMS };
}

export const KOMPAS_PART_MENU=['Файл','Правка','Выделить','Вид','Эскиз','Моделирование','Оформление','Диагностика','Управление','Настройка','Приложения','Окно','Справка'];
export const KOMPAS_SKETCH_MENU=['Файл','Правка','Выделить','Вид','Вставка','Черчение','Ограничения','Моделирование','Диагностика','Настройка','Приложения','Окно','Справка'];
