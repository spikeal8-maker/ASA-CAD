import { construction } from './construction';
import { CommandPalette, type Palette, type PaletteGroup } from './CommandPalette';
import { useState } from 'react';
import { type Actions, Tool } from '../DocumentBar';
import { usePortable } from '../usePortable';
import './desktop.css';

const files=['system.new','draft.print','system.undo','system.open','draft.printPreview','system.redo','system.save','draft.saveAs'];
const geometry=['draft.autoline','draft.rectangle','draft.line','draft.circle','draft.arc','draft.aux','draft.chamfer','draft.fillet','drawing.hatch',
  'draft.polyline','draft.polygon','draft.ellipse','draft.point','draft.offset'];
const methods=(...ids:(keyof typeof construction)[])=>ids.map(k=>'draft.'+k);
const curveGroups:PaletteGroup[]=[
  ['Вспомогательные построения',['draft.pointGap','draft.allCross','draft.guideOuter','draft.guideCommon']],
  ['Дуги и контуры',['draft.centerAngleRect','draft.arcSweep','draft.splinePoles']],
  ['Эллипсы',['draft.ellipseTangent','draft.ellipseBox','draft.ellipseTilt','draft.ellipsePara','draft.ellipseCenterPara','draft.ellipseFit','draft.ellipseArc']],
  ['Обработка углов',['draft.roundAll','draft.bevelAll']],
  ['Пазы и линии',["draft.slot","draft.arcSlot","draft.multiLine"]],
  ['Кривые по точкам',["draft.splinePoints","draft.bezier","draft.conic","draft.arcEnds","draft.arcTangent"]],
  ['Касания',["draft.circleOn","draft.touchCircle","draft.touchTwo","draft.touchThree","draft.tangentAt","draft.commonTangent"]],
  ['Точки и прямые',["draft.onCurve","draft.crossPoint","draft.dividePoints","draft.guideParallel","draft.guideNormal","draft.guideTouch"]],
  ['Контуры и заливка',["draft.joinChain","draft.likeObject","draft.fillShape"]],
];
const editGroups:PaletteGroup[]=[
  ['Перемещение и копии',["draft.moveBy","draft.copyPath","draft.copyRings"]],
  ['Восстановление',["draft.trimSpan","draft.restoreSpan","draft.alignEdge","draft.removeCorner"]],
  ['Изменение формы',["draft.stretchBox","draft.rotateBox","draft.scaleBox","draft.clearBox","draft.removeGuides","draft.toSpline"]],
];
const moreEdits=['draft.polarArray','draft.copyVector','draft.reflectLine','draft.divide','draft.explode'];
const edits=['draft.trim','draft.move','draft.copy','draft.extend','draft.rotate','draft.array','draft.split','draft.mirror','draft.scale'];
const limits=['draft.horizontal','draft.vertical','draft.parallel','draft.perpendicular','draft.equal','draft.ortho'];
const dimensions=['draft.dimension.linear','draft.horizontalSize','draft.verticalSize','draft.dimension.diameter','draft.dimension.radius','draft.dimension.angular'];
const annotations=['drawing.annotation.leader','drawing.annotation.centerline','draft.text','drawing.annotation.centerMark','drawing.stamp','drawing.sheet'];
const inspection=['draft.distance','draft.length'];
const view=['view.fit','draft.zoomIn','draft.zoomOut','draft.pan','draft.tree','draft.properties'];
const io=['draft.import','draft.dxf','draft.svg','draft.download'];
const projections=['draft.view','draft.standard','draft.section'];
const links=['draft.openSource','draft.linkViews','draft.rebuildViews'];
const manage=['drawing.layer','draft.newSheet','drawing.sheet','drawing.stamp','draft.removeSheet'];
export const menus={
  Правка:['system.undo','system.redo',...edits,...moreEdits,...editGroups.flatMap(g=>g[1]),'draft.offset','draft.delete'],
  Выделить:['draft.select','draft.edit','command.cancel'],
  Вид:[...view,'draft.grid',...links],Вставка:['draft.traceImage','draft.toPart',...projections,'draft.text','draft.import','draft.newSheet'],
  Черчение:[...geometry,...curveGroups.flatMap(g=>g[1]),...Object.keys(construction).map(k=>'draft.'+k)],Ограничения:limits,Оформление:[...dimensions,...annotations],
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
  ['Виды',projections],['Листы',manage.slice(1),true],['Вставка',['draft.traceImage',...io.slice(0,3)],true],['Кривые',geometry.slice(9),true],
  ['Выделение',['draft.select','draft.edit','draft.delete'],true],
];
const compact:Record<string,string>={Обозначения:'Обозн.',Ограничения:'Связи',Листы:'Лист',Диагностика:'Изм.',Выделение:'Выд.',Вставка:'Файл'};
export function DraftRibbon({actions}:{actions:Actions}) {
  const [mode,choose]=useState(0);
  const small=usePortable();
  const [palette,show]=useState<Palette>();
  const curves:PaletteGroup[]=[
    ['Кривые',geometry.slice(0,9)],['Контуры',geometry.slice(9)],['Окружности и дуги',methods('circleTwo','circleThree','arcThree')],
    ['Прямоугольники и точки',methods('centerRect','tiltedRect','halfPoint')],['Построения',methods('normalMid','guideX','guideY')],['Отрезки',methods('parallelLine','normalLine','tangentLine')],['Фигуры',methods('triEllipse','diamond','bisector')],...curveGroups
  ];
  const changes:PaletteGroup[]=[...editGroups,['Преобразования',edits],['Копирование и разбиение',moreEdits],['Углы и смещения',['draft.chamfer','draft.fillet','draft.offset']],['Объект',['draft.select','draft.edit','draft.delete']]];
  const selected:PaletteGroup[]=mode===0?groups:mode===1?[
    groups[0],['Управление',['draft.toPart',...manage]],['Файлы',[...io,'draft.saveAs','draft.printPreview']],['Вид',view],['Диагностика',inspection],
  ]:[groups[0],['Размеры',dimensions],['Обозначения',annotations],['Лист',manage],['Экспорт',io]];
  const popup=palette&&<CommandPalette actions={actions} palette={palette} close={()=>show(undefined)}/>;
  function expand(name:string,sections:PaletteGroup[]){
    return <button key={name} className="kd-expand-group" aria-haspopup="dialog" aria-expanded={palette?.name===name}
      onClick={e=>show({name,anchor:e.currentTarget,groups:sections})}
      title={'Все команды · '+name} aria-label={'Все команды · '+name}>{name} ▾</button>;
  }
  if(small)return <div className="kd-ribbon kd-portable" role="toolbar" aria-label="Черчение">
    {popup}
    {expand('Геометрия',curves)}{expand('Правка',changes)}
    {expand('Размеры',[['Размеры',dimensions],['Обозначения',annotations]])}
    {expand('Ещё',[['Вставка',['draft.traceImage']],['Файл',[...files,...io]],['Управление',manage],['Вид',[...view,'draft.ortho','draft.snap','draft.grid']],['Виды',[...links,'draft.toPart',...projections]],['Ограничения',limits],['Диагностика',inspection],['Справка',['draft.help']]])}
  </div>;
  return <div className="kd-ribbon" role="toolbar" data-palette={mode} aria-label="Черчение">
    {popup}
    <nav>{['Черчение','Управление','Оформление'].map((m,i)=><button key={m} aria-pressed={i===mode} title={i===0?'Основная лента':m} onClick={()=>choose(i)}>
      <span>{['▤','▦','✎'][i]}</span>{m}</button>)}</nav>
    {selected.map(([group,items,icons])=>items.some(id=>actions.has(id))&&<section key={group} aria-label={group}>
      <div className={icons?'kd-icons':'kd-captioned'}>
        {items.map(id=>{
          const a=actions.get(id);
          return a && <Tool key={id} action={a} label={icons?undefined:names[id]??a.label}/>;
        })}
      </div>
      {group==='Геометрия'||group==='Правка'?expand(group,group==='Геометрия'?curves:changes):
        <span title={group} data-short={compact[group]}>{group}</span>}
    </section>)}
  </div>;
}
