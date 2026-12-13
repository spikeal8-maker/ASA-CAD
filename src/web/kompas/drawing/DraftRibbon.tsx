import type { Actions } from '../DocumentBar';
import { Tool } from '../DocumentBar';

const groups: [string,string[][]][] = [
  ['Выбор',[['draft.select','Выделить'],['draft.pan','Сдвиг'],['view.fit','Показать всё']]],
  ['Геометрия',[
    ['draft.line','Отрезок'],['draft.circle','Окружность'],['draft.arc','Дуга'],
    ['draft.rectangle','Прямоугольник'],['draft.polygon','Многоугольник'],['draft.ellipse','Эллипс'],
    ['draft.polyline','Ломаная'],['draft.point','Точка'],['drawing.hatch','Штриховка'],
  ]],
  ['Размеры',[
    ['draft.dimension.linear','Линейный'],['draft.dimension.angular','Угловой'],
    ['draft.dimension.diameter','Диаметр'],['draft.dimension.radius','Радиус'],
  ]],
  ['Обозначения',[
    ['drawing.annotation.centerline','Осевая линия'],['drawing.annotation.centerMark','Центр'],
    ['drawing.annotation.leader','Выноска'],['draft.text','Текст'],
  ]],
  ['Редактирование',[
    ['draft.trim','Усечь'],['draft.extend','Удлинить'],['draft.offset','Эквидистанта'],
    ['draft.edit','Изменить'],['draft.copy','Копировать'],['draft.delete','Удалить'],
  ]],
  ['Оформление',[['drawing.sheet','Лист и штамп'],['draft.svg','Экспорт SVG'],['draft.print','Печать / PDF']]],
];
export const menus = Object.fromEntries(groups.slice(1).map(([name,tools])=>[name,tools.map(t=>t[0])]));
export function DraftRibbon({actions}:{actions:Actions}) {
  return <div className="kd-ribbon" role="toolbar" aria-label="Черчение">
    {groups.map(([group,items])=><section key={group} aria-label={group}>
      <div className={items.length===4?'kd-four':''}>
        {items.map(([id,label])=>actions.has(id) && <Tool key={id} action={actions.get(id)!} label={label}/>)}
      </div>
      <span>{group}</span>
    </section>)}
  </div>;
}
