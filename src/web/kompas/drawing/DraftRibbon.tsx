import { construction } from './construction';
import { useState } from 'react';
import { type Actions, Tool } from '../DocumentBar';
import './desktop.css';

const files=['system.new','draft.print','system.undo','system.open','draft.printPreview','system.redo','system.save','draft.saveAs'];
const geometry=['draft.autoline','draft.rectangle','draft.line','draft.circle','draft.arc','draft.aux','draft.chamfer','draft.fillet','drawing.hatch',
  'draft.polyline','draft.polygon','draft.ellipse','draft.point','draft.offset'];
const methods=(...ids:(keyof typeof construction)[])=>ids.map(k=>'draft.'+k);
const moreEdits=['draft.polarArray','draft.copyVector','draft.reflectLine','draft.divide','draft.explode'];
const edits=['draft.trim','draft.move','draft.copy','draft.extend','draft.rotate','draft.array','draft.split','draft.mirror','draft.scale'];
const limits=['draft.horizontal','draft.vertical','draft.parallel','draft.perpendicular','draft.equal','draft.ortho'];
const dimensions=['draft.dimension.linear','draft.horizontalSize','draft.verticalSize','draft.dimension.diameter','draft.dimension.radius','draft.dimension.angular'];
const annotations=['drawing.annotation.leader','drawing.annotation.centerline','draft.text','drawing.annotation.centerMark','drawing.stamp','drawing.sheet'];
const inspection=['draft.distance','draft.length'];
const view=['view.fit','draft.zoomIn','draft.zoomOut','draft.pan','draft.tree','draft.properties'];
const io=['draft.import','draft.dxf','draft.svg','draft.download'];
const projections=['draft.view','draft.standard','draft.section'];
const manage=['drawing.layer','draft.newSheet','drawing.sheet','drawing.stamp','draft.removeSheet'];
export const menus={
  Правка:['system.undo','system.redo',...edits,...moreEdits,'draft.offset','draft.delete'],
  Выделить:['draft.select','draft.edit','command.cancel'],
  Вид:[...view,'draft.grid'],Вставка:[...projections,'draft.text','draft.import','draft.newSheet'],
  Черчение:[...geometry,...Object.keys(construction).map(k=>'draft.'+k)],Ограничения:limits,Оформление:[...dimensions,...annotations],
  Диагностика:inspection,Управление:manage,Настройка:['draft.grid','draft.snap','draft.ortho','drawing.layer'],
  Приложения:io,Окно:['system.new','system.open','draft.tree','draft.properties'],Справка:['draft.help'],
};
const names:Record<string,string>={
  'draft.aux':'Вспом. прямая','draft.trim':'Усечь кривую','draft.extend':'Удлинить','draft.scale':'Масштаб','draft.mirror':'Отразить',
  'draft.standard':'Стандартные виды','draft.copy':'Копия','draft.offset':'Эквидистанта','draft.move':'Переместить',
  'draft.newSheet':'Новый лист','drawing.sheet':'Параметры листа','drawing.stamp':'Основная надпись',
  'drawing.layer':'Слои','draft.download':'Скачать файл','draft.import':'Импорт файла','draft.svg':'Экспорт SVG',
};
const groups:[string,string[],boolean?][]=[
  ['Системная',files,true],['Геометрия',geometry.slice(0,9)],['Правка',edits],['Размеры',dimensions,true],
  ['Обозначения',annotations,true],['Ограничения',limits,true],['Диагностика',inspection,true],
  ['Виды',projections],['Листы',manage.slice(1),true],['Вставка',io.slice(0,3),true],['Кривые',geometry.slice(9),true],
  ['Выделение',['draft.select','draft.edit','draft.delete'],true],
];
const compact:Record<string,string>={Обозначения:'Обозн.',Ограничения:'Связи',Листы:'Лист',Диагностика:'Изм.',Выделение:'Выд.',Вставка:'Файл'};
export function DraftRibbon({actions}:{actions:Actions}) {
  const [mode,choose]=useState(0);
  const selected:[string,string[],boolean?][]=mode===3?[
    groups[0],['Кривые',geometry.slice(0,9)],['Контуры',geometry.slice(9)],['Окружности и дуги',methods('circleTwo','circleThree','arcThree')],
    ['Прямоугольники и точки',methods('centerRect','tiltedRect','halfPoint')],['Построения',methods('normalMid','guideX','guideY')],['Отрезки',methods('parallelLine','normalLine','tangentLine')],['Фигуры',methods('triEllipse','diamond','bisector')]
  ]:mode===4?[groups[0],['Преобразования',edits],['Копирование и разбиение',moreEdits],['Углы и смещения',['draft.chamfer','draft.fillet','draft.offset']],['Объект',['draft.select','draft.edit','draft.delete']]]:
  mode===0?groups:mode===1?[
    groups[0],['Управление',manage],['Файлы',[...io,'draft.saveAs','draft.printPreview']],['Вид',view],['Диагностика',inspection],
  ]:[groups[0],['Размеры',dimensions],['Обозначения',annotations],['Лист',manage],['Экспорт',io]];
  return <div className="kd-ribbon" role="toolbar" data-palette={mode} aria-label="Черчение">
    <nav>{['Черчение','Управление','Оформление'].map((m,i)=><button key={m} aria-pressed={i===mode} title={i===0?'Основная лента':m} onClick={()=>choose(i)}>
      <span>{i===0&&mode>=3?'←':['▤','▦','✎'][i]}</span>{m}</button>)}</nav>
    {selected.map(([group,items,icons])=>items.some(id=>actions.has(id))&&<section key={group} aria-label={group}>
      <div className={icons?'kd-icons':'kd-captioned'}>
        {items.map(id=>{
          const a=actions.get(id);
          return a && <Tool key={id} action={a} label={icons?undefined:names[id]??a.label}/>;
        })}
      </div>
      {group==='Геометрия'||group==='Правка'?<button className="kd-expand-group" onClick={()=>choose(group==='Геометрия'?3:4)}
        title={'Все команды · '+group} aria-label={'Все команды · '+group}>{group}　▾</button>:
        <span title={group} data-short={compact[group]}>{group}</span>}
    </section>)}
  </div>;
}
