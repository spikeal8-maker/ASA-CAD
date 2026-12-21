import {lettering} from './Lettering';
import type { Primitive, PrimitiveKind } from '../../contracts/primitive';

export const colors = [
  '#e9968c', '#fbc59a', '#f8e6b7', '#c8e4bd', '#b0e8ef', '#85cde6', '#aebeed', '#d3bfe5', '#efb1d4', '#e2c095', '#fafafa', '#a7adb1',
  '#e91d2d', '#f5831f', '#ffdd1a', '#46b749', '#75cedb', '#009fd7', '#3b55a3', '#7e3f98', '#d70b8c', '#a97b50', '#dde2e4', '#61676a',
  '#951a21', '#e35b22', '#e1ad34', '#126936', '#1c505a', '#0076a9', '#192e62', '#492e72', '#901c53', '#603913', '#bfc7cc', '#2b2e31',
];

/** Palette and tool defaults. Dimensions are in millimetres. */
const shapes: [PrimitiveKind, string, number, number, number, number][] = [
  ['box', 'Брусок', 12, 60, 40, 10],
  ['cylinder', 'Цилиндр', 13, 24, 24, 24],
  ['sphere', 'Шар', 17, 30, 30, 30],
  ['cone', 'Конус', 19, 28, 28, 32],
  ['hexagon', 'Шестигранник', 30, 30, 34, 20],
  ['star', 'Звезда', 14, 36, 34, 8],
  ['triangle', 'Призма', 15, 36, 30, 22],
  ['tube', 'Труба', 13, 30, 30, 24],
  ['heart', 'Сердце', 32, 32, 30, 8],
  ['torus', 'Тор', 17, 32, 32, 8],
  ['dome', 'Полусфера', 20, 32, 32, 16],
  ['cross', 'Крест', 17, 30, 30, 8],
];
export interface Tile { extra?:boolean; name: string; color: string; value: Primitive }
function tile([kind, name, index, width, length, height]: typeof shapes[number], cut = false): Tile {
  return { name: cut ? kind === 'box' ? 'Прямоугольный вырез' : kind === 'sphere' ? 'Сферический вырез' : 'Круглое отверстие' : name,
    color: colors[index], value: { kind, cut, x: 0, y: 0, width: cut ? 12 : width, length: cut ? 12 : length,
      height, angle: 0, wall: kind === 'torus' ? 8 : 4 } };
}
export const catalog = [tile(shapes[0], true), tile(shapes[1], true), tile(shapes[2], true), ...shapes.map(shape => tile(shape))];

export const architecture:Tile[]=[
  tile(['roof','Крыша',15,24,20,12]),tile(['arch','Арка',17,16,12,20]),
  tile(['wedge','Клин',18,24,20,12]),tile(['lancet','Стрельчатая арка',19,8,12,18]),
  tile(['parapet','Стена с зубцами',22,60,5,24]),
];
const newest:[PrimitiveKind,string,number,number,number,number][]=[
  ['pyramid','Пирамида',14,20,20,22],['text','Текст',12,42,14,5],
  ['roundRoof','Круглая крыша',16,20,20,10],['quarter','Четверть цилиндра',30,20,20,20],
  ['crystal','Икосаэдр',12,23,23,26],['pointStar','Объёмная звезда',5,22,22,7],
  ['pentagon','Пятиугольник',19,20,20,20],['diamond','Ромб',16,20,24,12],
  ['gear','Шестерня',17,22,22,6],['chevron','Стрелка',15,20,24,7],
  ['drop','Капля',7,18,24,12],['trapezoid','Трапеция',13,26,20,16],
  ['frustum','Усечённая пирамида',31,24,24,18],['capsule','Продолговатая пластина',9,36,18,5],
];
const more=newest.map(t=>tile(t));
const [pyramid,text,roundRoof,quarter,crystal,pointStar,...others]=more;
text.value.text='ТЕКСТ';
text.value.outlines=lettering(text.value.text);
const cube={...catalog[3],value:{...catalog[3].value,width:20,height:20,length:20}};
const ring=tile(['tube','Кольцо',33,24,24,4]);
ring.value.wall=1.5;
export const allTiles=[...catalog.slice(0,3),cube,catalog[4],catalog[5],
  catalog[6],pyramid,architecture[0],text,roundRoof,catalog[13],catalog[12],catalog[10],ring,
  architecture[2],catalog[7],crystal,pointStar,catalog[8],catalog[11],catalog[9],quarter,...others,
  ...[catalog[14],architecture[1],architecture[3],architecture[4]].map(t=>({...t,extra:true}))];
export function titleFor(p: Primitive) {
  if(p.kind==='imported')return 'Модель '+p.source!.format.toUpperCase();
  if(p.kind==='hexagon'||p.kind==='octagon'){
    const n=p.sides??(p.kind==='hexagon'?6:8);
    return n===6?'Шестигранник':n===8?'Восьмигранник':'Призма ('+n+')';
  }
  return allTiles.find(t=>!t.value.cut&&t.value.kind===p.kind)!.name;
}

/** Follow the side count only for the default numbered palette name. */
export function polygonName(name:string,before:Primitive,after:Primitive) {
  if((before.kind!=='hexagon'&&before.kind!=='octagon')||before.sides===after.sides)return name;
  const suffix=name.match(/ \d+$/)?.[0];
  return suffix&&name===titleFor(before)+suffix?titleFor(after)+suffix:name;
}

/** Local colours from older releases are read only until a project colour is chosen. */
export function tintFor(documentId: string, bodyId?: string) {
  try {
    const color = bodyId && localStorage.getItem('asa-3d-tint:' + JSON.stringify([documentId, bodyId]));
    if (color && /^#[0-9a-f]{6}$/i.test(color)) return color;
  } catch { /* Private mode */ }
  return colors[12];
}
