import { M, S, type KompasMenuContext, type KompasMenuEntry } from './kompasMenuTypes';
import { choosingPlane, modelDisplay, planesSelectable, setModelDisplay, togglePlaneFilter, type ModelDisplay } from '../viewport/referenceVisibility';
import { guidesHidden, guidesShown, resetGuides, setGuides, type GuideGroup } from '../viewport/referenceVisibility';

/** A single source for the View menu and quick-access dropdowns. */
export function viewMenus(ctx: KompasMenuContext) {
  const OBJ_TYPES=[['Эскизы','ts_sketch'],['Поверхности','patch'],['Полигональные объекты','network'],['Условные изображения резьбы','helix'],['Элементы каркаса','spline'],['Контрольные точки','ctrlpoint'],['Размеры','dimlin'],['Условные обозначения','rough'],['Надписи','textT'],['Таблицы','grid'],['Компоновочную геометрию','collection'],['Надписи объектов','textT'],['Объекты диагностики','checkgeo']];
  const FILTER_TYPES=[['Грани','delface'],['Ребра','medge'],['Вершины','point3'],S,['Компоненты','part'],['Тела','ts_solid'],['Поверхности','patch'],['Полигональные объекты','network'],['Кривые','spline'],['Точки','point3'],['Эскизы','ts_sketch'],['Системы координат','lcs'],['Контрольные точки','ctrlpoint'],S,['Оси','axis'],['Плоскости','plane'],['Элементы оформления','rough'],['Надписи','textT'],['Таблицы','grid'],['Резьбы','helix']];
  const ZOOM_ITEMS=():KompasMenuEntry[]=>[M('Показать все',{i:'zoom',k:'F9',a:()=>ctx.fit()}),S,M('Увеличить масштаб рамкой',{i:'zoomwin',d:true}),M('Приблизить/отдалить',{i:'zoomin',d:true}),M('Увеличить масштаб',{i:'zoomin',k:'Ctrl+NumPad+',a:()=>ctx.requestView('Увеличить масштаб')}),M('Уменьшить масштаб',{i:'zoomout',k:'Ctrl+NumPad-',a:()=>ctx.requestView('Уменьшить масштаб')}),S,M('Масштаб по выделенным объектам',{i:'zoomsel',d:true}),M('Предыдущий масштаб',{i:'zoomsel',d:true}),M('Последующий масштаб',{i:'zoomsel',d:true})];
  const PAN_ITEMS = () => ['Влево', 'Вправо', 'Вверх', 'Вниз'].map(label =>
    M(label, { a: () => ctx.requestView(label) }));
  const ORIENT_ITEMS=():KompasMenuEntry[]=>[...[['Спереди','v_front','front'],['Сзади','v_back','back'],['Сверху','v_top','top'],['Снизу','v_bottom','bottom'],['Слева','v_left','left'],['Справа','v_right','right'],['Изометрия','orient','iso'],['Диметрия','orient','dim']].map(([l,i,v])=>v==='dim'?M(l,{i,a:()=>ctx.view('dim')}):M(l,{i,id:v==='iso'?'view.iso':`view.${v}`})),S,M('Настройка ориентации...',{i:'gear'})];
  const style = (label: string, i: string, value: ModelDisplay) =>
    M(label, { i, on: () => modelDisplay() === value, a: () => setModelDisplay(value) });
  const DISPLAY_ITEMS = (withEdges = true): KompasMenuEntry[] => [
    style('Каркас', 'wire', 'wire'),
    M('Без невидимых линий', { i: 'wire', d: true }),
    M('Невидимые линии тонкие', { i: 'wire', d: true }),
    style('Полутоновое', 'ts_solid', 'shaded'),
    ...(withEdges ? [style('Полутоновое с каркасом', 'shaded', 'shadedEdges')] : []),
  ];
  const guides = (hide: boolean) => [
    ...guideItems(hide), S, ...OBJ_TYPES.map(([l,i])=>M(l,{i,d:true})),
  ];
  const HIDE_ITEMS = () => guides(true);
  const VIS_ITEMS = () => guides(false);
  const FILTER_ITEMS = (): KompasMenuEntry[] => FILTER_TYPES.map(t => {
    if (t === S) return S;
    if (t[1] === 'plane') return M(t[0], {
      i: t[1], on: planesSelectable, d: choosingPlane(), a: togglePlaneFilter,
    });
    return M(t[0], { i: t[1], d: true });
  });
  return { ZOOM_ITEMS, PAN_ITEMS, ORIENT_ITEMS, HIDE_ITEMS, VIS_ITEMS, DISPLAY_ITEMS, FILTER_ITEMS };
}

function guideItems(hide: boolean): KompasMenuEntry[] {
  const entry = (label: string, i: string, group: GuideGroup) => {
    const checked = () => hide ? guidesHidden(group) : guidesShown(group);
    return M(label, {
      i, on: checked, d: choosingPlane(),
      a: () => setGuides(group, hide ? checked() : !checked()),
    });
  };
  return [
    entry('Начало координат', 'origin', 'origin'),
    entry('Конструктивные плоскости', 'plane', 'planes'),
    entry('Конструктивные оси', 'axis', 'axes'),
    S,
    entry('Плоскость XY', 'planeTree', 'XY'),
    entry('Плоскость XZ', 'planeTree', 'XZ'),
    entry('Плоскость YZ', 'planeTree', 'YZ'),
    S,
    M('Видимость по умолчанию', { a: resetGuides, d: choosingPlane() }),
  ];
}
